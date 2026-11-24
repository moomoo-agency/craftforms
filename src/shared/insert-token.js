/**
 * Insert a {{token}} where the user is typing, instead of appending it to the
 * end of a value or copying it to the clipboard.
 *
 * Two targets:
 *  - a plain <input>/<textarea> (sidebar and modal TextControls): the token is
 *    spliced in at the caret and the change is reported through React's own
 *    input event, so the control's onChange runs as if it had been typed.
 *  - the block canvas (email/PDF/InfoBlock text): the token goes into the
 *    RichText attribute at the block editor's stored selection, which survives
 *    clicking a button in the sidebar.
 */
import { select, dispatch } from '@wordpress/data';
import { create, insert, toHTMLString } from '@wordpress/rich-text';

const TEXT_INPUT_TYPES = ['text', 'search', 'url', 'email', 'tel', ''];

export const isTextField = (el) =>
    !!el &&
    (el.tagName === 'TEXTAREA' ||
        (el.tagName === 'INPUT' && TEXT_INPUT_TYPES.includes((el.getAttribute('type') || '').toLowerCase())));

/**
 * Remember the text field a picker belongs to, and where its caret was.
 * Call from the picker button's onMouseDown — before focus moves to the button.
 *
 * @param {HTMLElement} anchor The picker button.
 * @return {{el: HTMLElement, start: number, end: number}|null}
 */
export const captureFieldTarget = (anchor) => {
    const active = anchor?.ownerDocument?.activeElement;
    const control = anchor?.closest('.components-base-control, .cf-token-target');
    const field = control?.querySelector('input, textarea');
    if (!isTextField(field)) {
        return null;
    }
    const focused = active === field;
    const len = field.value.length;
    return {
        el: field,
        start: focused ? field.selectionStart ?? len : len,
        end: focused ? field.selectionEnd ?? len : len,
    };
};

/**
 * Splice text into a React-controlled input at a range and fire its onChange.
 *
 * @param {{el: HTMLElement, start: number, end: number}} target
 * @param {string} text
 * @return {boolean} False when the field is gone.
 */
export const insertIntoField = (target, text) => {
    const el = target?.el;
    if (!el || !el.isConnected) {
        return false;
    }
    const value = el.value || '';
    const start = Math.min(target.start ?? value.length, value.length);
    const end = Math.min(target.end ?? start, value.length);
    const next = value.slice(0, start) + text + value.slice(end);

    const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));

    const caret = start + text.length;
    el.focus();
    try {
        el.setSelectionRange(caret, caret);
    } catch (e) {
        // type="email" inputs don't support selection ranges.
    }
    return true;
};

/**
 * Insert text at the block editor's current RichText selection.
 *
 * @param {string} text
 * @return {boolean} False when no text block has a caret (nothing was inserted).
 */
export const insertIntoBlockSelection = (text) => {
    const be = select('core/block-editor');
    if (!be) {
        return false;
    }
    const start = be.getSelectionStart();
    const end = be.getSelectionEnd();
    if (!start?.clientId || !start.attributeKey || start.offset === undefined) {
        return false;
    }
    if (end?.clientId !== start.clientId || end.attributeKey !== start.attributeKey) {
        return false;
    }

    const { clientId, attributeKey } = start;
    const current = be.getBlockAttributes(clientId)?.[attributeKey];
    const html = current && typeof current === 'object' && typeof current.toHTMLString === 'function'
        ? current.toHTMLString()
        : String(current ?? '');

    const from = Math.min(start.offset, end.offset ?? start.offset);
    const to = Math.max(start.offset, end.offset ?? start.offset);
    const next = insert(create({ html }), text, from, to);

    const { updateBlockAttributes, selectionChange } = dispatch('core/block-editor');
    updateBlockAttributes(clientId, { [attributeKey]: toHTMLString({ value: next }) });
    const caret = from + text.length;
    selectionChange(clientId, attributeKey, caret, caret);
    return true;
};

/**
 * Copy text to the clipboard; resolves false when the browser refuses.
 *
 * @param {string} text
 * @return {Promise<boolean>}
 */
export const copyText = (text) =>
    navigator.clipboard?.writeText
        ? navigator.clipboard.writeText(text).then(() => true, () => false)
        : Promise.resolve(false);

/**
 * Remember the last text field focused inside a container (spread the returned
 * onFocusCapture on it), so a chip/button click elsewhere can insert at that
 * field's caret. A field keeps its selection after it loses focus.
 *
 * @param {import('react').MutableRefObject} ref A ref owned by the caller.
 * @return {{onFocusCapture: Function, insertText: (text: string) => boolean}}
 */
export const caretMemory = (ref) => ({
    onFocusCapture: (e) => {
        if (isTextField(e.target)) {
            ref.current = e.target;
        }
    },
    // `spaced`: for expressions — pad with a space where the name would
    // otherwise run into a neighbouring name or operator ("a+b" → "a + b"),
    // but not next to brackets, commas, a property dot or existing whitespace.
    insertText: (text, { spaced = false } = {}) => {
        const el = ref.current;
        if (!el || !el.isConnected) {
            return false;
        }
        const len = el.value.length;
        const start = el.selectionStart ?? len;
        const end = el.selectionEnd ?? len;
        let out = text;
        if (spaced) {
            const before = el.value.slice(0, start).slice(-1);
            const after = el.value.slice(end, end + 1);
            if (before && !/[\s(\[,]/.test(before)) {
                out = ' ' + out;
            }
            if (after && !/[\s()\],.]/.test(after)) {
                out = out + ' ';
            }
        }
        return insertIntoField({ el, start, end }, out);
    },
});
