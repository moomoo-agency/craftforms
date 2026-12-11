/**
 * Rich text for a Textarea Field ("Rich text editor" on): a TipTap editor in place
 * of the textarea. The textarea stays in the form, out of sight, and holds the HTML
 * the visitor wrote, so sending, validation ("required"), conditions and drafts work
 * exactly as for a plain textarea. The server cleans the HTML (Rich_Text_Field).
 *
 * Loaded only on pages with such a field (Text_Area_Block enqueues it).
 */
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';

const SELECTOR = 'textarea[data-cf-rich-text]';
const data = window.craftformsRichText || {};
const t = (key, fallback) => (data.i18n && data.i18n[key]) || fallback;

/** Toolbar buttons: [key, label, run(editor), isActive(editor)]. */
const BUTTONS = {
    heading2: [() => t('heading2', 'Heading'), (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), (e) => e.isActive('heading', { level: 2 }), 'H2'],
    heading3: [() => t('heading3', 'Subheading'), (e) => e.chain().focus().toggleHeading({ level: 3 }).run(), (e) => e.isActive('heading', { level: 3 }), 'H3'],
    bold: [() => t('bold', 'Bold'), (e) => e.chain().focus().toggleBold().run(), (e) => e.isActive('bold'), 'B'],
    italic: [() => t('italic', 'Italic'), (e) => e.chain().focus().toggleItalic().run(), (e) => e.isActive('italic'), 'I'],
    underline: [() => t('underline', 'Underline'), (e) => e.chain().focus().toggleUnderline().run(), (e) => e.isActive('underline'), 'U'],
    strike: [() => t('strike', 'Strikethrough'), (e) => e.chain().focus().toggleStrike().run(), (e) => e.isActive('strike'), 'S'],
    bulletList: [() => t('bulletList', 'Bulleted list'), (e) => e.chain().focus().toggleBulletList().run(), (e) => e.isActive('bulletList'), '•'],
    orderedList: [() => t('orderedList', 'Numbered list'), (e) => e.chain().focus().toggleOrderedList().run(), (e) => e.isActive('orderedList'), '1.'],
    blockquote: [() => t('blockquote', 'Quote'), (e) => e.chain().focus().toggleBlockquote().run(), (e) => e.isActive('blockquote'), '“'],
    link: [() => t('link', 'Link'), null, (e) => e.isActive('link'), '🔗'],
    undo: [() => t('undo', 'Undo'), (e) => e.chain().focus().undo().run(), () => false, '↶'],
    redo: [() => t('redo', 'Redo'), (e) => e.chain().focus().redo().run(), () => false, '↷'],
};

const TOOLBARS = {
    basic: ['bold', 'italic', 'bulletList', 'orderedList', 'link'],
    full: ['heading2', 'heading3', 'bold', 'italic', 'underline', 'strike', 'bulletList', 'orderedList', 'blockquote', 'link', 'undo', 'redo'],
};

/** Only http(s), mailto and tel links, as the server keeps. */
const safeUrl = (raw) => {
    const url = String(raw || '').trim();
    if (!url) return '';
    if (/^(https?:|mailto:|tel:)/i.test(url)) return url;
    if (/^[\w.-]+\.[a-z]{2,}/i.test(url)) return `https://${url}`;
    return '';
};

function linkPanel(editor, toolbar) {
    const panel = document.createElement('div');
    panel.className = 'cf-rich-text__link';
    panel.hidden = true;
    const input = document.createElement('input');
    input.type = 'url';
    input.className = 'cf-rich-text__link-input';
    input.placeholder = 'https://';
    input.setAttribute('aria-label', t('linkAddress', 'Link address'));
    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'cf-rich-text__link-apply';
    apply.textContent = t('apply', 'Apply');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'cf-rich-text__link-remove';
    remove.textContent = t('removeLink', 'Remove link');
    panel.append(input, apply, remove);

    const close = () => { panel.hidden = true; editor.commands.focus(); };
    const doApply = () => {
        const href = safeUrl(input.value);
        if (href) {
            editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
        } else {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
        }
        panel.hidden = true;
    };
    apply.addEventListener('click', doApply);
    remove.addEventListener('click', () => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); panel.hidden = true; });
    input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); doApply(); }
        if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    });
    toolbar.after(panel);

    return {
        open() {
            input.value = editor.getAttributes('link').href || '';
            panel.hidden = false;
            input.focus();
        },
    };
}

function mount(textarea) {
    if (textarea.dataset.cfRichMounted) return;
    textarea.dataset.cfRichMounted = '1';

    const toolbarKind = textarea.dataset.cfRichText === 'full' ? 'full' : 'basic';
    const label = textarea.id ? document.querySelector(`label[for="${CSS.escape(textarea.id)}"]`) : null;
    const rows = parseInt(textarea.getAttribute('rows') || '4', 10) || 4;

    const wrap = document.createElement('div');
    wrap.className = 'cf-rich-text';
    wrap.style.setProperty('--cf-rich-text-rows', String(rows));
    const toolbar = document.createElement('div');
    toolbar.className = 'cf-rich-text__toolbar';
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', t('toolbar', 'Formatting'));
    const surface = document.createElement('div');
    surface.className = 'cf-rich-text__editor';
    wrap.append(toolbar, surface);
    textarea.after(wrap);
    textarea.classList.add('cf-rich-text__source');
    textarea.tabIndex = -1;
    textarea.setAttribute('aria-hidden', 'true');

    const editable = !textarea.disabled && !textarea.readOnly;
    const editor = new Editor({
        element: surface,
        editable,
        content: textarea.value || '',
        extensions: [
            StarterKit.configure({
                heading: { levels: [2, 3] },
                code: false,
                codeBlock: false,
                horizontalRule: false,
                link: { openOnClick: false, autolink: true, protocols: ['mailto', 'tel'], HTMLAttributes: { rel: 'nofollow ugc noopener', target: null } },
            }),
            Placeholder.configure({ placeholder: textarea.getAttribute('placeholder') || '' }),
        ],
        editorProps: {
            attributes: {
                class: 'cf-rich-text__content',
                role: 'textbox',
                'aria-multiline': 'true',
                ...(label ? { 'aria-label': label.textContent.replace(/\s*\*\s*$/, '').trim() } : {}),
                ...(textarea.required ? { 'aria-required': 'true' } : {}),
            },
        },
    });

    const panel = linkPanel(editor, toolbar);
    const buttons = TOOLBARS[toolbarKind].map((key) => {
        const [title, run, , text] = BUTTONS[key];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `cf-rich-text__button cf-rich-text__button--${key}`;
        b.textContent = text;
        b.title = title();
        b.setAttribute('aria-label', title());
        b.disabled = !editable;
        b.addEventListener('mousedown', (ev) => ev.preventDefault()); // keep the selection
        b.addEventListener('click', () => (key === 'link' ? panel.open() : run(editor)));
        toolbar.append(b);
        return [key, b];
    });

    const syncButtons = () => buttons.forEach(([key, b]) => {
        const active = BUTTONS[key][2](editor);
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // The textarea carries the value: what the form sends and validates.
    let fromEditor = false;
    const sync = () => {
        fromEditor = true;
        textarea.value = editor.isEmpty ? '' : editor.getHTML();
        fromEditor = false;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
    };
    // A value the form puts in without an event (a post being edited, the page address,
    // a cart line, a reset) shows in the editor too.
    const native = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    Object.defineProperty(textarea, 'value', {
        configurable: true,
        get() {
            return native.get.call(this);
        },
        set(next) {
            native.set.call(this, next);
            if (!fromEditor && String(next ?? '') !== (editor.isEmpty ? '' : editor.getHTML())) {
                editor.commands.setContent(String(next ?? ''), { emitUpdate: false });
            }
        },
    });
    editor.on('update', () => { sync(); syncButtons(); });
    editor.on('selectionUpdate', syncButtons);
    editor.on('focus', () => wrap.classList.add('is-focused'));
    editor.on('blur', () => {
        wrap.classList.remove('is-focused');
        textarea.dispatchEvent(new Event('change', { bubbles: true }));
        textarea.dispatchEvent(new Event('blur', { bubbles: true }));
    });

    // A label click, or the form focusing the first invalid field, lands in the editor.
    textarea.addEventListener('focus', () => editor.commands.focus());
    if (label) label.addEventListener('click', (ev) => { ev.preventDefault(); editor.commands.focus(); });

    // Mirror the field's validity look (the form sets classes / :user-invalid on the textarea).
    const mirror = () => wrap.classList.toggle('is-invalid', textarea.classList.contains('invalid') || textarea.matches('[data-cf-touched]:invalid'));
    new MutationObserver(mirror).observe(textarea, { attributes: true, attributeFilter: ['class', 'data-cf-touched'] });

    const form = textarea.form;
    if (form) {
        form.addEventListener('reset', () => setTimeout(() => editor.commands.setContent(textarea.value || ''), 0));
    }
    syncButtons();
}

function scan(root = document) {
    root.querySelectorAll(SELECTOR).forEach(mount);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => scan());
} else {
    scan();
}
// Forms added later (popups, AJAX-loaded builders).
new MutationObserver((mutations) => {
    mutations.forEach((m) => m.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return;
        if (node.matches && node.matches(SELECTOR)) mount(node);
        else if (node.querySelectorAll) scan(node);
    }));
}).observe(document.documentElement, { childList: true, subtree: true });
