/**
 * PDF Template Compiler
 *
 * Reuses the email compiler (computed-CSS inlining, Mustache preservation,
 * editor-chrome cleanup) and adds a "table-mode" pass: Gutenberg columns/
 * buttons/groups compile to `display:flex`, which Dompdf does not support, so
 * we rewrite flex containers into CSS tables (display:table / table-cell) that
 * Dompdf renders reliably.
 */

import EmailCompiler from '../email-template-editor/email-compiler';
import { convertLayoutsToTables } from '../email-template-editor/email-tables';

// Flex properties Dompdf ignores — stripped so they don't pollute output.
const FLEX_CONTAINER_PROPS = [
    'justify-content', 'align-items', 'align-content',
    'flex-wrap', 'flex-flow', 'flex-direction',
    'gap', 'column-gap', 'row-gap',
];
const FLEX_ITEM_PROPS = ['flex', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-self'];

class PdfCompiler extends EmailCompiler {

    constructor() {
        super();
        this.kind = 'pdf';
    }

    /**
     * PDF keeps its own flex→CSS-table pass for Columns, Row groups and Buttons
     * (convertFlexToTable, below). Media & Text is a CSS grid, which that pass and
     * Dompdf don't read: it becomes a real table here (2.5.6).
     *
     * @param {HTMLElement} container
     */
    convertLayouts(container) {
        this.layouts = convertLayoutsToTables(container, { only: ['media-text'] });
    }

    /**
     * Strip QR/barcode editor previews so they never reach the compiled HTML.
     *
     * The craftforms/qr-barcode block draws a throwaway bwip-js preview marked
     * `data-cf-preview`; the authoritative barcode is generated server-side from
     * the surviving `<div data-cf-barcode>` marker (see PDF_Generator). Removing
     * the preview here — before computed styles are collected/applied — keeps the
     * marker empty and the server free to inject the real SVG.
     *
     * @param {HTMLElement} container
     */
    cleanEditorElements(container) {
        super.cleanEditorElements(container);
        container.querySelectorAll('[data-cf-preview]').forEach((el) => el.remove());
    }

    /**
     * Keep the chosen fonts: the PDF generator auto-embeds them into Dompdf, so
     * unlike email we do NOT downgrade to web-safe stacks.
     *
     * @param {HTMLElement} container
     */
    normalizeFonts(container) {
        // Intentionally a no-op for PDF templates.
    }

    /**
     * Inline the captured root font-family onto top-level blocks so it survives
     * compilation and the generator can detect + embed it. Themes apply their
     * font at the root, so without this the compiled HTML carries no font-family
     * and the PDF falls back to DejaVu. Children inherit; blocks that already
     * declare their own font keep it.
     *
     * @param {HTMLElement} container
     */
    applyRootTypography(container) {
        const root = {
            fontFamily: (this._rootFontFamily || '').trim(),
            // The canvas is drawn at the PDF's scale (96 dpi), so px sizes carry over.
            fontSize: (this._rootFontSize || '').trim(),
            lineHeight: (this._rootLineHeight || '').trim(),
            color: (this._rootColor || '').trim(),
        };
        // A value the block doesn't really set itself: the copied computed style
        // writes `revert` / `inherit` for a size it inherits.
        const unset = (v) => !v || /^(revert|revert-layer|inherit|initial|unset)$/i.test(String(v).trim());
        Array.from(container.children).forEach((el) => {
            if (el.nodeType !== 1 || !el.style) {
                return;
            }
            Object.keys(root).forEach((prop) => {
                if (root[prop] !== '' && unset(el.style[prop])) {
                    el.style[prop] = root[prop];
                }
            });
        });
    }

    /**
     * Hook the table-mode conversion in right before classes are stripped —
     * at that point styles are already inlined on every element.
     *
     * @param {HTMLElement} container
     */
    removeAllClasses(container) {
        this.convertFlexToTable(container);
        super.removeAllClasses(container);
    }

    /**
     * Rewrite inlined flex layouts into Dompdf-safe CSS tables.
     *
     * Dompdf ignores flexbox, so a horizontal flex row is turned into a CSS table
     * and its children into table-cells. Crucially we translate each child's
     * flex sizing (`flex-basis` / the `flex` shorthand) into an explicit cell
     * `width` and the container `gap` into cell padding — otherwise multi-column
     * proportions and spacing collapse.
     *
     * @param {HTMLElement} container
     */
    convertFlexToTable(container) {
        container.querySelectorAll('*').forEach((el) => {
            const display = (el.style.display || '').trim();

            if (display === 'flex' || display === 'inline-flex') {
                const direction = (el.style.flexDirection || 'row').trim();
                const align = (el.style.alignItems || '').trim();

                if (direction.startsWith('column')) {
                    // A vertical stack is just block flow in print.
                    el.style.display = 'block';
                } else {
                    // A horizontal row becomes a CSS table; direct children become cells.
                    el.style.display = 'table';
                    el.style.width = '100%';
                    // Drop the theme's content-width cap: Dompdf honours an inline
                    // max-width on a <table> (even against !important rules), which
                    // would shrink the row below the page width and break flush
                    // alignment. The page margins already constrain the content.
                    el.style.setProperty('max-width', 'none');
                    el.style.setProperty('border-collapse', 'collapse');

                    const gap = this.columnGapValue(el);
                    const elementChildren = Array.from(el.children).filter((c) => c.nodeType === 1);
                    const valign = align === 'center' ? 'middle' : (align === 'flex-end' ? 'bottom' : 'top');
                    const count = elementChildren.length || 1;

                    // flex-basis is the authoritative column width; it must override
                    // the generic width:100% the editor inlines on every column.
                    const flexible = elementChildren.map((c) => this.flexBasisWidth(c) === '');
                    const hasFixed = flexible.includes(false);

                    // KEY: when a fixed-width column (e.g. QR 180px) is mixed with a
                    // flexible one, Dompdf's `table-layout:fixed` ignores the px width
                    // and splits 50/50. `table-layout:auto` honours the fixed width
                    // and lets the flexible column (width:100%) take the rest. With
                    // no fixed column we keep `fixed` + equal % for even columns.
                    el.style.setProperty('table-layout', hasFixed ? 'auto' : 'fixed');

                    // Gutenberg columns carry their alignment as classes (column
                    // `is-vertically-aligned-*`, row `are-vertically-aligned-*`); the
                    // inline align-items the compiler sees can come from the generic
                    // `.is-layout-flex { align-items: center }` instead, which centred
                    // every column row. Default for columns = top, like the editor.
                    const isColumnsRow = el.classList.contains('wp-block-columns');
                    const fromClass = (node, prefix) => {
                        const m = Array.from(node.classList || []).map((c) => c.match(new RegExp(`^${prefix}-(top|center|bottom)$`))).find(Boolean);
                        return m ? { top: 'top', center: 'middle', bottom: 'bottom' }[m[1]] : '';
                    };
                    const rowValign = isColumnsRow ? (fromClass(el, 'are-vertically-aligned') || 'top') : valign;

                    elementChildren.forEach((child, i) => {
                        child.style.display = 'table-cell';
                        child.style.setProperty('vertical-align', isColumnsRow ? (fromClass(child, 'is-vertically-aligned') || rowValign) : valign);
                        if (hasFixed) {
                            child.style.width = flexible[i] ? '100%' : this.flexBasisWidth(child);
                        } else {
                            child.style.width = `${(100 / count).toFixed(4)}%`;
                        }
                        FLEX_ITEM_PROPS.forEach((p) => child.style.removeProperty(p));
                    });

                    // Recreate the flex gap as padding placed on the flexible
                    // neighbour, so it adds space BETWEEN columns only without
                    // shrinking a fixed-width column.
                    if (gap) {
                        for (let i = 0; i < elementChildren.length - 1; i++) {
                            const a = elementChildren[i];
                            const b = elementChildren[i + 1];
                            if (flexible[i]) {
                                a.style.setProperty('padding-right', gap);
                            } else if (flexible[i + 1]) {
                                b.style.setProperty('padding-left', gap);
                            } else {
                                b.style.setProperty('box-sizing', 'border-box');
                                b.style.setProperty('padding-left', gap);
                            }
                        }
                    }
                }

                FLEX_CONTAINER_PROPS.forEach((p) => el.style.removeProperty(p));
            }

            // Neutralise per-item flex props even outside a recognised flex parent.
            FLEX_ITEM_PROPS.forEach((p) => el.style.removeProperty(p));
        });
    }

    /**
     * True when a CSS length value is present and not `auto`/`0`.
     *
     * @param {string} value
     * @returns {boolean}
     */
    hasLength(value) {
        const v = (value || '').trim();
        return v !== '' && v !== 'auto' && v !== '0' && v !== '0px';
    }

    /**
     * Return the first non-empty length among the given values.
     *
     * @param {...string} values
     * @returns {string}
     */
    firstLength(...values) {
        for (const v of values) {
            if ((v || '').trim() !== '') {
                return v.trim();
            }
        }
        return '';
    }

    /**
     * Resolve the horizontal (column) gap of a flex container. Handles the
     * `gap: <row> <col>` shorthand (column gap is the 2nd value) and the explicit
     * `column-gap`.
     *
     * @param {HTMLElement} el
     * @returns {string} A CSS length, or '' when there is no column gap.
     */
    columnGapValue(el) {
        const cg = (el.style.columnGap || '').trim();
        if (cg) {
            return cg;
        }
        const g = (el.style.gap || '').trim();
        if (!g) {
            return '';
        }
        const parts = g.split(/\s+/);
        return parts.length > 1 ? parts[1] : parts[0];
    }

    /**
     * Halve a single `px`/`%`/`em`/`rem` length (used to split a flex gap into
     * symmetric cell spacing). Returns '' for values it can't safely halve.
     *
     * @param {string} value
     * @returns {string}
     */
    halfLength(value) {
        const m = (value || '').trim().match(/^(-?[\d.]+)(px|rem|em|%)$/);
        if (!m) {
            return '';
        }
        return `${(parseFloat(m[1]) / 2)}${m[2]}`;
    }

    /**
     * Derive a width-like value for a flex item from `flex-basis` or the basis
     * component of the `flex` shorthand. Ignores `auto`/`content`/`0`.
     *
     * @param {HTMLElement} child
     * @returns {string} A CSS length (px/%/…), or '' when none applies.
     */
    flexBasisWidth(child) {
        const isWidth = (v) => /^[\d.]+(px|%|rem|em)$/.test(v) && parseFloat(v) > 0;
        const basis = (child.style.flexBasis || '').trim();
        if (isWidth(basis)) {
            return basis;
        }
        // `flex: <grow> <shrink> <basis>` — pull a width-like basis if present.
        const flex = (child.style.flex || '').trim();
        const parts = flex.split(/\s+/);
        const last = parts[parts.length - 1] || '';
        if (isWidth(last)) {
            return last;
        }
        return '';
    }
}

export default PdfCompiler;
