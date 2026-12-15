/**
 * Email Template Compiler
 * Compiles Gutenberg editor content to email-safe HTML with inlined CSS
 */

import * as csstree from 'css-tree';
import { convertLayoutsToTables } from './email-tables';

/**
 * Utility: Check if value is nil (null or undefined)
 */
const isNil = (value) => value === null || value === undefined;

/**
 * Utility: Check if value is empty
 */
const isEmpty = (value) => {
    if (isNil(value)) return true;
    if (typeof value === 'string') return value.trim() === '';
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === 'object') return Object.keys(value).length === 0;
    return false;
};

/**
 * Get computed CSS property value
 */
const getCSSProp = (el, prop) => {
    return window.getComputedStyle(el).getPropertyValue(prop);
};

/**
 * Check if element matches a CSS selector
 */
function matchesSelector(el, selector) {
    const queryCheck = s => document.createDocumentFragment().querySelector(s);
    try {
        queryCheck(selector);
        const matcher = el.matches || el.matchesSelector || el.mozMatchesSelector ||
            el.webkitMatchesSelector || el.oMatchesSelector || el.msMatchesSelector;
        return matcher.call(el, selector);
    } catch {
        return false;
    }
}

/**
 * Convert array-like object to array
 */
function toArray(list) {
    return !isNil(list) ? [].slice.call(list) : [];
}

/**
 * Extract CSS rules from a stylesheet
 * Handles extraction of cssRules as an Array from a stylesheet
 */
function getSheetRules(stylesheet) {
    try {
        var sheet_media = stylesheet.media && stylesheet.media.mediaText;
        // if this sheet is disabled skip it
        if (stylesheet.disabled) return [];
        // if this sheet's media is specified and doesn't match the viewport then skip it
        if (sheet_media && sheet_media.length && !window.matchMedia(sheet_media).matches) return [];
        // get the style rules of this sheet
        return toArray(stylesheet.cssRules);
    } catch (err) {
        // Silently handle CORS errors when accessing cross-origin stylesheets
        return [];
    }
}

/**
 * Get all CSS rules that match an element
 */
const getMatchedCSSRulesSimple = (element, styleSheets) => {
    let style_sheets, sheet,
        rules, rule,
        result = [];
    style_sheets = [...styleSheets]; // Clone array

    while (sheet = style_sheets.shift()) {
        rules = getSheetRules(sheet);

        while (rule = rules.shift()) {
            if (rule.media) {
                rules = getSheetRules(rule).concat(rules);
                continue;
            }

            if (rule.selectorText && matchesSelector(element, rule.selectorText)) {
                result.push(rule);
            }
        }
    }

    return result;
};

/**
 * Get applied CSS properties for an element
 * Always use getComputedStyle to get resolved values (including CSS variables)
 */
const getAppliedCssProps = (el, styleSheets) => {
    //console.log('el:', el)
    const stylesheetProps = getMatchedCSSRulesSimple(el, styleSheets)
        .reduce((acc, curStyleRule) => {
            Object.values(curStyleRule.style)
                .filter(prop => !isEmpty(prop))
                .map((prop) => {
                    if (isEmpty(prop)) {
                        return;
                    }

                    // Check if value contains CSS functions (var(), calc(), rgb(), etc.)
                    // If it does, use getComputedStyle to get the resolved value
                    const rawValue = curStyleRule.style[prop];
                    const hasCSSFunction = rawValue && (rawValue.includes('(') || rawValue.startsWith('--'));

                    let propValue = !isEmpty(rawValue) && !hasCSSFunction
                        ? rawValue
                        : getCSSProp(el, prop);
                    //console.log('prop:', prop, propValue, rawValue, 'has function or var?', hasCSSFunction, getCSSProp(el, prop));

                    // exception
                    if (prop === 'cursor' && propValue === 'grab') {
                        return
                    }

                    //console.log('prop:', prop, propValue, '::: ', curStyleRule.style[prop], getCSSProp(el, prop))
                    if (isEmpty(propValue)) {
                        return;
                    }

                    return { prop: prop, value: propValue };
                })
                .filter(o => !isNil(o))
                .map(o => {
                    acc[o.prop] = o.value;
                });
            return acc;
        }, {});

    // Process inline styles (override stylesheet styles)
    if (el.style && el.style.length > 0) {
        Object.values(el.style)
            .filter(prop => !isEmpty(prop))
            .forEach(prop => {
                const rawValue = el.style[prop];

                if (isEmpty(rawValue)) {
                    return;
                }

                // Check if value contains CSS functions (var(), calc(), rgb(), etc.)
                // If it does, use getComputedStyle to get the resolved value
                const hasCSSFunction = rawValue && (rawValue.includes('(') || rawValue.startsWith('--'));

                let propValue = !isEmpty(rawValue) && !hasCSSFunction
                    ? rawValue
                    : getCSSProp(el, prop);

                // exception
                if (prop === 'cursor' && propValue === 'grab') {
                    return;
                }

                if (!isEmpty(propValue)) {
                    stylesheetProps[prop] = propValue;  // Inline overrides stylesheet
                }
            });
    }

    return stylesheetProps;
};

/**
 * Main compiler class
 */
class EmailCompiler {
    constructor() {
        this.editorMode = null; // 'iframe' or 'iframeless'
        // Which template this compiler builds: 'email' here, 'pdf' in PdfCompiler.
        // Extensions read it in the compile actions below.
        this.kind = 'email';
    }

    /**
     * Run an action extensions can hook into (wp.hooks), with the cloned canvas and
     * this compiler. PRO adds email layouts here (Columns as tables, Custom HTML).
     *
     * - craftforms.templateCompile.cloned: right after the canvas is cloned, before
     *   the editor elements are cleaned; blocks still carry data-block.
     * - craftforms.templateCompile.beforeClassStrip: styles are inlined, classes still on.
     *
     * @param {string}      name
     * @param {HTMLElement} container
     */
    runCompileAction(name, container) {
        const hooks = (typeof window !== 'undefined') ? window.wp?.hooks : null;
        if (hooks?.doAction) {
            hooks.doAction(name, container, this);
        }
    }

    /**
     * Columns, Media & Text, Row groups and Buttons rows as tables (email-tables.js):
     * Outlook reads neither flexbox nor grid. Filter craftforms.templateCompile.stackOnPhones
     * (PRO) marks the cells that its phone CSS stacks.
     *
     * @param {HTMLElement} container Styles inlined, classes still on.
     */
    convertLayouts(container) {
        const hooks = (typeof window !== 'undefined') ? window.wp?.hooks : null;
        const stack = !!(hooks?.applyFilters && hooks.applyFilters('craftforms.templateCompile.stackOnPhones', false, this));
        this.layouts = convertLayoutsToTables(container, { stack });
    }

    /**
     * Detect editor mode and get document reference
     * @returns {Object} { mode: 'iframe'|'iframeless', document: Document }
     */
    detectEditorMode() {
        // Try iframe mode first (modern Gutenberg)
        const iframe = document.querySelector('iframe[name="editor-canvas"]');

        if (iframe && iframe.contentDocument) {
            return {
                mode: 'iframe',
                document: iframe.contentDocument
            };
        }

        // Fallback to iframeless mode (legacy)
        const editorCanvas = document.querySelector('.block-editor-writing-flow');
        if (editorCanvas) {
            return {
                mode: 'iframeless',
                document: document
            };
        }

        throw new Error('Could not detect Gutenberg editor mode');
    }

    /**
     * Get editor content element
     * @param {Document} editorDoc - Editor document
     * @param {string} mode - Editor mode
     * @returns {HTMLElement}
     */
    getEditorContent(editorDoc, mode) {
        if (mode === 'iframe') {
            // In iframe mode, get the .is-root-container (actual content blocks)
            const rootContainer = editorDoc.querySelector('.is-root-container');
            if (rootContainer) {
                return rootContainer;
            }
            // Fallback to editor-styles-wrapper
            return editorDoc.querySelector('.editor-styles-wrapper');
        } else {
            // In iframeless mode, get the writing flow
            return editorDoc.querySelector('.block-editor-writing-flow');
        }
    }

    /**
     * Clean editor-specific elements from cloned content
     * @param {HTMLElement} container - Cloned container
     */
    /**
     * Blocks with a "Show if" condition (shared/show-if-block.js) carry their
     * expression in data-cf-show-if on the canvas. Wrap each in
     * {{#if <expr>}} … {{/if}} text, which Template_Logic resolves when the email
     * or PDF is generated. Runs before the Mustache placeholders are taken, so
     * the markers survive like any other tag.
     */
    wrapShowIf(container) {
        container.querySelectorAll('[data-cf-show-if]').forEach((el) => {
            const expr = (el.getAttribute('data-cf-show-if') || '').replace(/\}\}/g, '} }').trim();
            el.removeAttribute('data-cf-show-if');
            el.removeAttribute('data-cf-show-if-label');
            if (!expr) return;
            const doc = el.ownerDocument;
            el.parentNode.insertBefore(doc.createTextNode(`{{#if ${expr}}}`), el);
            el.parentNode.insertBefore(doc.createTextNode('{{/if}}'), el.nextSibling);
        });
    }

    cleanEditorElements(container) {
        // STEP 0: Buttons. In the editor the link is a RichText
        // <div role="textbox" class="wp-block-button__link"> and the URL lives only in the
        // block's attributes, so STEP 1 would unwrap it and drop the background, padding
        // and href. Swap it for a real <a> first; it keeps data-compile-index so its
        // styles are still inlined.
        container.querySelectorAll('.wp-block-button__link').forEach(el => {
            if (el.tagName === 'A') {
                return;
            }
            const link = document.createElement('a');
            const skip = ['role', 'contenteditable', 'aria-label', 'aria-multiline', 'aria-readonly', 'tabindex', 'data-wp-block-attribute-key'];
            [...el.attributes].forEach(attr => {
                if (!skip.includes(attr.name)) {
                    link.setAttribute(attr.name, attr.value);
                }
            });
            const clientId = el.closest('[data-block]')?.getAttribute('data-block');
            const attrs = clientId ? window.wp?.data?.select('core/block-editor')?.getBlockAttributes(clientId) : null;
            if (attrs?.url) {
                link.setAttribute('href', attrs.url);
            }
            if (attrs?.linkTarget) {
                link.setAttribute('target', attrs.linkTarget);
            }
            if (attrs?.rel) {
                link.setAttribute('rel', attrs.rel);
            }
            while (el.firstChild) {
                link.appendChild(el.firstChild);
            }
            el.replaceWith(link);
        });

        // STEP 0b: Image blocks. The canvas shows the editor's own alt text ("This image
        // has an empty alt attribute; its file name is …") and no link: take both from
        // the block's attributes, while the block id is still on the element.
        container.querySelectorAll('figure.wp-block-image img, .wp-block-image > img').forEach(img => {
            const clientId = img.closest('[data-block]')?.getAttribute('data-block');
            const attrs = clientId ? window.wp?.data?.select('core/block-editor')?.getBlockAttributes(clientId) : null;
            if (!attrs) {
                return;
            }
            img.setAttribute('alt', attrs.alt || '');
            if (attrs.href && !img.closest('a')) {
                const link = document.createElement('a');
                link.setAttribute('href', attrs.href);
                if (attrs.linkTarget) {
                    link.setAttribute('target', attrs.linkTarget);
                }
                if (attrs.rel) {
                    link.setAttribute('rel', attrs.rel);
                }
                img.replaceWith(link);
                link.appendChild(img);
            }
        });

        // STEP 1: Unwrap editor DIV wrappers (BEFORE removing editor elements)
        // This preserves content inside list items and other blocks
        // Only unwrap DIV elements, not semantic HTML like <p>, <h1>, <ul>, etc.
        container.querySelectorAll('div[role="textbox"], div.block-editor-rich-text__editable').forEach(wrapper => {
            const parent = wrapper.parentElement;
            if (parent) {
                // Move all children to parent (before the wrapper)
                while (wrapper.firstChild) {
                    parent.insertBefore(wrapper.firstChild, wrapper);
                }
                // Remove empty wrapper
                wrapper.remove();
            }
        });

        // Remove block toolbars and UI elements
        container.querySelectorAll('.block-editor-block-toolbar').forEach(el => el.remove());
        container.querySelectorAll('.block-list-appender').forEach(el => el.remove());
        container.querySelectorAll('.block-editor-block-list__insertion-point').forEach(el => el.remove());

        // Remove post title wrapper
        container.querySelectorAll('.editor-visual-editor__post-title-wrapper').forEach(el => el.remove());

        // Remove Gutenberg service elements
        container.querySelectorAll('.components-drop-zone').forEach(el => el.remove());
        container.querySelectorAll('[data-rich-text-placeholder]').forEach(el => el.remove());

        // Remove editor UI elements with aria-hidden
        container.querySelectorAll('[aria-hidden="true"]').forEach(el => {
            const classes = Array.from(el.classList);

            // Check if it's an editor UI element OR empty utility div
            const isEditorUI = classes.some(cls =>
                cls.includes('components-') ||
                cls.includes('block-editor-') ||
                cls.includes('editor-')
            );

            const isEmpty = !el.textContent.trim() && el.children.length === 0;
            const hasStyles = el.hasAttribute('style');

            // Remove if: (1) editor UI, OR (2) empty with styles (utility div)
            if (isEditorUI || (isEmpty && hasStyles)) {
                el.remove();
            }
        });

        // Remove contenteditable indicators
        container.querySelectorAll('[role="textbox"]').forEach(el => {
            el.removeAttribute('role');
        });

        // Remove elements with editor-specific classes (use more precise selectors)
        const editorClassPrefixes = ['block-editor-', 'editor-', 'components-', 'rich-text'];
        editorClassPrefixes.forEach(prefix => {
            // Find elements where ALL classes start with the prefix (likely pure editor UI)
            container.querySelectorAll(`[class*="${prefix}"]`).forEach(el => {
                const classes = Array.from(el.classList);
                const allClassesAreEditor = classes.every(cls =>
                    editorClassPrefixes.some(p => cls.startsWith(p))
                );

                // Only remove if ALL classes are editor-related (avoid removing wp-block-* elements)
                if (allClassesAreEditor && !classes.some(cls => cls.startsWith('wp-block'))) {
                    el.remove();
                }
            });
        });

        // Remove selection indicators
        container.querySelectorAll('.is-selected').forEach(el => {
            el.classList.remove('is-selected');
        });

        // Remove data attributes used by editor
        container.querySelectorAll('[data-block]').forEach(el => {
            el.removeAttribute('data-block');
            el.removeAttribute('data-type');
            el.removeAttribute('data-title');
        });

        // Remove contenteditable attributes
        container.querySelectorAll('[contenteditable]').forEach(el => {
            el.removeAttribute('contenteditable');
        });

        // Remove aria-label attributes from editor blocks
        container.querySelectorAll('[aria-label^="Block:"]').forEach(el => {
            el.removeAttribute('aria-label');
        });

        // Remove role="document" from editor blocks
        container.querySelectorAll('[role="document"]').forEach(el => {
            el.removeAttribute('role');
        });

        // Remove data-empty attribute
        container.querySelectorAll('[data-empty]').forEach(el => {
            el.removeAttribute('data-empty');
        });

        // Remove data-wp-block-attribute-key
        container.querySelectorAll('[data-wp-block-attribute-key]').forEach(el => {
            el.removeAttribute('data-wp-block-attribute-key');
        });

        // Remove draggable and data-draggable attributes
        container.querySelectorAll('[draggable], [data-draggable]').forEach(el => {
            el.removeAttribute('draggable');
            el.removeAttribute('data-draggable');
        });

        // Remove tabindex from list items and other block elements
        container.querySelectorAll('li[tabindex], [tabindex]').forEach(el => {
            el.removeAttribute('tabindex');
        });
    }

    /**
     * Images that look the same in every email client and in the PDF (2.5.7).
     *
     * - A centered or right-aligned image block is centered by the editor with
     *   display:table + auto side margins. Outlook ignores auto margins on a figure, and
     *   the PDF document resets the side margins of top-level blocks: the logo came out
     *   on the left. The figure becomes a full-width block that aligns its content with
     *   text-align, which every client and Dompdf read.
     * - width/height attributes take the size the image is shown at: Outlook uses them
     *   and ignores CSS width, so a 200px logo kept its file's 960px.
     *
     * @param {HTMLElement} container Cloned canvas, classes still on.
     */
    fixImages(container) {
        container.querySelectorAll('img').forEach(img => {
            const size = img.getAttribute('data-cf-render-size');
            img.removeAttribute('data-cf-render-size');
            if (size) {
                const [w, h] = size.split('x').map(Number);
                img.setAttribute('width', String(w));
                if (h > 0) {
                    img.setAttribute('height', String(h));
                }
            }
        });

        container.querySelectorAll('figure.wp-block-image, .wp-block-image').forEach(figure => {
            const align = figure.classList.contains('aligncenter') ? 'center'
                : figure.classList.contains('alignright') ? 'right'
                : figure.classList.contains('alignleft') ? 'left'
                : '';
            const img = figure.querySelector('img');
            if (!align || !img) {
                return;
            }
            if (align === 'center') {
                figure.style.setProperty('display', 'block');
                figure.style.setProperty('float', 'none');
                figure.style.setProperty('margin-left', '0px');
                figure.style.setProperty('margin-right', '0px');
                figure.style.setProperty('width', 'auto');
                figure.style.setProperty('text-align', 'center');
                figure.querySelectorAll('figcaption').forEach(c => c.style.setProperty('display', 'block'));
            }
            // Left / right keep their float (text flows around them); Outlook reads align.
            if (align !== 'center') {
                img.setAttribute('align', align);
            }
            img.style.setProperty('display', 'inline-block');
            const link = img.parentElement?.tagName === 'A' ? img.parentElement : null;
            if (link) {
                link.style.setProperty('display', 'inline-block');
            }
        });
    }

    /**
     * Preserve Mustache variables before processing
     * @param {HTMLElement} container - Container element
     * @returns {Map} Map of placeholders to original values
     */
    preserveMustacheVariables(container) {
        const placeholders = new Map();
        const walker = document.createTreeWalker(
            container,
            NodeFilter.SHOW_TEXT,
            null,
            false
        );

        const textNodes = [];
        let node;
        while (node = walker.nextNode()) {
            textNodes.push(node);
        }

        textNodes.forEach(textNode => {
            const originalText = textNode.textContent;
            const mustacheRegex = /\{\{([^}]+)\}\}/g;

            if (mustacheRegex.test(originalText)) {
                let newText = originalText;
                let match;
                mustacheRegex.lastIndex = 0;

                while ((match = mustacheRegex.exec(originalText)) !== null) {
                    const placeholder = `___MUSTACHE_${placeholders.size}___`;
                    placeholders.set(placeholder, match[0]);
                    newText = newText.replace(match[0], placeholder);
                }

                textNode.textContent = newText;
            }
        });

        return placeholders;
    }

    /**
     * Restore Mustache variables after processing
     * @param {string} html - Processed HTML
     * @param {Map} placeholders - Map of placeholders
     * @returns {string} HTML with restored Mustache variables
     */
    restoreMustacheVariables(html, placeholders) {
        let restoredHtml = html;

        placeholders.forEach((original, placeholder) => {
            const escapedPlaceholder = placeholder.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
            restoredHtml = restoredHtml.replace(new RegExp(escapedPlaceholder, 'g'), original);
        });

        return restoredHtml;
    }

    /**
     * Remove all class attributes from HTML elements
     * @param {HTMLElement} container - Container element
     */
    removeAllClasses(container) {
        container.querySelectorAll('[class]').forEach(el => {
            // Code an author wrote (data-cf-raw) keeps its classes for its own CSS.
            if (el.closest('[data-cf-raw]')) {
                return;
            }
            el.removeAttribute('class');
        });
        // Classes an extension asked to keep (data-cf-keep-class), for CSS sent with the email.
        container.querySelectorAll('[data-cf-keep-class]').forEach(el => {
            const keep = el.getAttribute('data-cf-keep-class').trim();
            el.removeAttribute('data-cf-keep-class');
            if (keep) {
                el.setAttribute('class', keep);
            }
        });
        container.querySelectorAll('[data-cf-raw]').forEach(el => el.removeAttribute('data-cf-raw'));
    }

    /**
     * Translate CSS logical box properties to physical equivalents.
     *
     * Themes emit `margin-block`/`margin-inline` (and padding variants), but
     * Dompdf — and many email clients — don't implement logical properties, so
     * they're dropped and the element falls back to large UA default margins.
     * Rewriting them to top/right/bottom/left keeps the intended spacing and
     * stops headings/paragraphs from ballooning (which pushed PDFs to page 2).
     *
     * @param {HTMLElement} container
     */
    translateLogicalProps(container) {
        const pairs = [
            ['margin-block', 'margin-top', 'margin-bottom'],
            ['margin-inline', 'margin-left', 'margin-right'],
            ['padding-block', 'padding-top', 'padding-bottom'],
            ['padding-inline', 'padding-left', 'padding-right'],
        ];

        container.querySelectorAll('[style]').forEach((el) => {
            pairs.forEach(([logical, startProp, endProp]) => {
                const val = el.style.getPropertyValue(logical);
                if (!val) {
                    return;
                }
                const parts = val.trim().split(/\s+/);
                const start = parts[0];
                const end = parts.length > 1 ? parts[1] : parts[0];
                // Logical props are the theme's authoritative spacing and, in the
                // cascade, win over any `margin`/`padding` shorthand. So OVERRIDE
                // the physical longhands (a shorthand makes getPropertyValue report
                // a value, so a "don't clobber" guard would wrongly keep the
                // shorthand's side — e.g. margin:…1.75em beating margin-block:…0,
                // which bloated height and overflowed the page).
                if (start) {
                    el.style.setProperty(startProp, start);
                }
                if (end) {
                    el.style.setProperty(endProp, end);
                }
                el.style.removeProperty(logical);
            });
        });
    }

    /**
     * Apply the captured root font-family to top-level blocks.
     *
     * Base (email) implementation is a no-op: email output downgrades to web-safe
     * stacks anyway. Overridden by PdfCompiler, which embeds the real font.
     *
     * @param {HTMLElement} container
     */
    applyRootTypography(container) {
        // no-op for email
    }

    /**
     * Rewrite inlined `font-family` values to email-safe stacks.
     *
     * Email clients can't load web fonts (Manrope, etc.) reliably, so a font
     * the editor showed would silently fall back to a client default. We map any
     * non-web-safe family to a matching web-safe stack so the rendered email
     * matches the editor preview. Overridden to a no-op by PdfCompiler, which
     * embeds the real fonts into the PDF instead.
     *
     * @param {HTMLElement} container
     */
    normalizeFonts(container) {
        const SANS = 'Arial, Helvetica, sans-serif';
        const SERIF = 'Georgia, "Times New Roman", Times, serif';
        const MONO = '"Courier New", Courier, monospace';

        // First-token families that render natively in major email clients.
        const SAFE = new Set([
            'arial', 'helvetica', 'helvetica neue', 'verdana', 'tahoma',
            'trebuchet ms', 'gill sans', 'times new roman', 'times', 'georgia',
            'garamond', 'courier new', 'courier', 'lucida console',
            'lucida sans unicode', 'palatino linotype', 'book antiqua',
            'segoe ui', 'system-ui', '-apple-system', 'sans-serif', 'serif',
            'monospace',
        ]);

        container.querySelectorAll('[style]').forEach((el) => {
            const stack = (el.style.fontFamily || '').trim();
            if (stack === '') {
                return;
            }
            const first = stack.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();
            if (SAFE.has(first)) {
                return;
            }
            const lower = stack.toLowerCase();
            if (lower.includes('mono')) {
                el.style.fontFamily = MONO;
            } else if (/(^|[\s,])serif/.test(lower) && !lower.includes('sans')) {
                el.style.fontFamily = SERIF;
            } else {
                el.style.fontFamily = SANS;
            }
        });
    }

    /**
     * Clean excessive whitespace while preserving structure
     * @param {string} html - HTML string
     * @returns {string} Cleaned HTML
     */
    cleanWhitespace(html) {
        let cleaned = html;

        // Don't collapse spaces between words - only structural whitespace
        // Remove spaces at start/end of lines
        cleaned = cleaned.replace(/^[ \t]+|[ \t]+$/gm, '');

        // Remove completely empty lines
        cleaned = cleaned.replace(/\n\s*\n\s*\n/g, '\n\n');

        // Remove whitespace between block-level tags only
        // Preserve whitespace inside text content
        cleaned = cleaned.replace(/(<\/(div|p|figure|h[1-6])>)\s+(<(div|p|figure|h[1-6]))/g, '$1\n$3');

        // Trim start and end
        cleaned = cleaned.trim();

        return cleaned;
    }

    /**
     * Compile editor content to email HTML
     * @returns {Promise<Object>} { success: boolean, html?: string, error?: string }
     */
    async compile() {
        // A block left in "Edit as HTML" shows a textarea on the canvas and keeps its
        // real markup in a hidden (display:none) copy, so compiling then sends the
        // block invisible: a button vanished from the email. Show such blocks
        // visually while compiling, then put them back as the author left them.
        const htmlBlocks = this.blocksInHtmlMode();
        if (!htmlBlocks.length) {
            return this.compileCanvas();
        }
        const { toggleBlockMode } = window.wp.data.dispatch('core/block-editor');
        htmlBlocks.forEach(id => toggleBlockMode(id));
        try {
            await this.waitForVisualCanvas();
            return await this.compileCanvas();
        } finally {
            htmlBlocks.forEach(id => toggleBlockMode(id));
        }
    }

    /**
     * Client ids of blocks shown as HTML ("Edit as HTML") in the editor.
     * @returns {string[]}
     */
    blocksInHtmlMode() {
        const editor = window.wp?.data?.select('core/block-editor');
        if (!editor?.getClientIdsWithDescendants || !editor.getBlockMode) {
            return [];
        }
        return editor.getClientIdsWithDescendants().filter(id => editor.getBlockMode(id) === 'html');
    }

    /**
     * Wait until the canvas no longer shows an HTML textarea (React re-render), at most ~1 s.
     */
    async waitForVisualCanvas() {
        const frame = () => new Promise(resolve => (window.requestAnimationFrame || setTimeout)(resolve));
        for (let i = 0; i < 60; i++) {
            await frame();
            let doc;
            try {
                doc = this.detectEditorMode().document;
            } catch (e) {
                return;
            }
            if (!doc.querySelector('.block-editor-block-list__block-html-textarea')) {
                await frame();
                return;
            }
        }
    }

    /**
     * Compile what the canvas shows.
     * @returns {Promise<Object>} { success: boolean, html?: string, error?: string }
     */
    async compileCanvas() {
        try {
            // Step 1: Detect editor mode
            const { mode, document: editorDoc } = this.detectEditorMode();

            // Step 2: Get editor content
            const contentElement = this.getEditorContent(editorDoc, mode);
            if (!contentElement) {
                throw new Error('Could not find editor content element');
            }

            // Capture the root typography. The chosen font is usually inherited
            // from the theme root and never declared on individual blocks, so it
            // would be lost on compile. PdfCompiler re-applies it so the PDF can
            // embed/match the editor font (email ignores this — see normalizeFonts).
            try {
                const rootStyle = window.getComputedStyle(contentElement);
                this._rootFontFamily = (rootStyle.getPropertyValue('font-family') || '').trim();
                // PdfCompiler also keeps the base size, line height and text colour:
                // a paragraph without its own size would otherwise get the PDF's
                // default (smaller than a "small" preset next to it).
                this._rootFontSize   = (rootStyle.getPropertyValue('font-size') || '').trim();
                this._rootLineHeight = (rootStyle.getPropertyValue('line-height') || '').trim();
                this._rootColor      = (rootStyle.getPropertyValue('color') || '').trim();
            } catch (e) {
                this._rootFontFamily = '';
                this._rootFontSize = this._rootLineHeight = this._rootColor = '';
            }

            // Step 3: Get all stylesheets from editor document (before cloning)
            let styleSheets = [];
            if (mode === 'iframe') {
                // Iframe mode: get stylesheets from editor iframe
                styleSheets = [
                    ...toArray(editorDoc.styleSheets),
                    ...(editorDoc.adoptedStyleSheets ? toArray(editorDoc.adoptedStyleSheets) : [])
                ];
            } else {
                // Iframeless mode: get stylesheets from main document
                styleSheets = [
                    ...toArray(document.styleSheets),
                    ...(document.adoptedStyleSheets ? toArray(document.adoptedStyleSheets) : [])
                ];
            }

            // Step 3b: The "Show if" badge/outline is editor-only: take its class off
            // while styles are collected, so it isn't inlined into the email/PDF.
            const showIfEls = [...contentElement.querySelectorAll('.has-cf-show-if')];
            showIfEls.forEach(el => el.classList.remove('has-cf-show-if'));

            // Step 4: Collect computed styles from original elements (while in DOM)
            const originalElements = contentElement.querySelectorAll('*');
            const stylesMap = new Map();

            originalElements.forEach((el, index) => {
                // Skip editor UI elements that don't need CSS collected
                const elClasses = [...el.classList];
                const isDropZoneEl = elClasses.filter(v => v.startsWith('components-drop-zone')).length > 0
                if (isDropZoneEl) {
                    return;
                }

                // Add temporary data attribute for matching after clone
                el.setAttribute('data-compile-index', index);

                // Collect computed styles using getComputedStyle (resolves CSS variables)
                //console.log('==== el:', el)
                const appliedStyles = getAppliedCssProps(el, styleSheets);
                //console.log('appliedStyles', appliedStyles);
                stylesMap.set(index, appliedStyles);
            });

            // Step 4b: The size each image is shown at, for its width/height attributes
            // (Outlook sizes an image by them, not by CSS).
            const imageEls = [...contentElement.querySelectorAll('img')];
            imageEls.forEach(img => {
                const box = img.getBoundingClientRect();
                if (box.width > 0) {
                    img.setAttribute('data-cf-render-size', `${Math.round(box.width)}x${Math.round(box.height)}`);
                }
            });

            // Step 5: Clone content (avoid modifying live editor)
            const clonedContainer = contentElement.cloneNode(true);
            imageEls.forEach(img => img.removeAttribute('data-cf-render-size'));

            // Remove data attributes from original elements (cleanup)
            originalElements.forEach(el => {
                el.removeAttribute('data-compile-index');
            });
            showIfEls.forEach(el => el.classList.add('has-cf-show-if'));

            this.runCompileAction('craftforms.templateCompile.cloned', clonedContainer);

            // Step 6: Clean editor-specific elements
            this.cleanEditorElements(clonedContainer);

            // Step 6b: Block-level "Show if" → {{#if}} … {{/if}} around the block.
            this.wrapShowIf(clonedContainer);

            // Step 7: Preserve Mustache variables
            const mustachePlaceholders = this.preserveMustacheVariables(clonedContainer);

            // Step 8: Apply collected styles to cloned elements
            const clonedElements = clonedContainer.querySelectorAll('[data-compile-index]');
            clonedElements.forEach(el => {
                const index = parseInt(el.getAttribute('data-compile-index'));
                const appliedStyles = stylesMap.get(index);

                if (appliedStyles) {
                    // Apply styles to element
                    Object.keys(appliedStyles).forEach(prop => {
                        // Editor-only: pointer-events:none on a linked image made the
                        // link unclickable where a mail app reads it (2.5.7).
                        if (prop === 'pointer-events' || prop === 'cursor') {
                            return;
                        }
                        const value = appliedStyles[prop];
                        el.style.setProperty(prop, value);
                    });
                }

                // Remove the temporary data attribute
                el.removeAttribute('data-compile-index');
            });

            // Step 8-img: Images as every email client and Dompdf show them (2.5.7).
            this.fixImages(clonedContainer);

            // Step 8-btn: Button links render as padded pills, not underlined text.
            clonedContainer.querySelectorAll('a.wp-block-button__link').forEach(link => {
                link.style.setProperty('display', 'inline-block');
                link.style.setProperty('text-decoration', 'none');
            });

            // Step 8a0: Translate CSS logical properties (margin-block, …) to
            // physical ones. Dompdf and many email clients ignore logical props
            // and fall back to large default margins, bloating block heights.
            this.translateLogicalProps(clonedContainer);

            // Step 8a: Re-apply the inherited root font (no-op for email).
            this.applyRootTypography(clonedContainer);

            // Step 8b: Normalize fonts to email-safe stacks (no-op for PDF, which
            // embeds the real fonts) so the sent email matches the preview.
            this.normalizeFonts(clonedContainer);

            // Step 8c: Rows as tables (2.5.6).
            this.convertLayouts(clonedContainer);

            this.runCompileAction('craftforms.templateCompile.beforeClassStrip', clonedContainer);

            // Step 9: Remove all CSS classes (since styles are now inlined)
            this.removeAllClasses(clonedContainer);

            // Step 10: Extract HTML
            let compiledHTML = clonedContainer.innerHTML;

            // Step 11: Restore Mustache variables
            compiledHTML = this.restoreMustacheVariables(compiledHTML, mustachePlaceholders);

            // Step 12: Clean up excessive whitespace
            compiledHTML = this.cleanWhitespace(compiledHTML);

            return {
                success: true,
                html: compiledHTML
            };

        } catch (error) {
            console.error('[EmailCompiler] Compilation failed:', error);
            return {
                success: false,
                error: error.message || 'Unknown compilation error'
            };
        }
    }
}

export default EmailCompiler;
