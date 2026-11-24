import { useEffect, useRef } from '@wordpress/element';
import { CloseIcon } from '../Icons';

const { __ } = wp.i18n;

// Open dialogs, oldest first. Only the last one (top-most) owns the keyboard,
// the focus guard and Esc, so a modal stacked on another closes alone.
const stack = [];
let nextId = 0;

// The control the user last focused on the page. Some lists re-render (and drop
// focus to <body>) in the same tick that opens the modal, so the trigger is
// remembered here rather than read from document.activeElement at mount.
let lastFocused = null;
if (typeof document !== 'undefined') {
    document.addEventListener('focusin', (event) => {
        if (!event.target.closest || !event.target.closest('.craftforms-admin-modal')) {
            lastFocused = event.target;
        }
    }, true);
}

const TABBABLE = [
    'a[href]', 'area[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])', 'textarea:not([disabled])', 'iframe', '[contenteditable="true"]',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

const tabbables = (root) => Array.from(root.querySelectorAll(TABBABLE)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
);

const Dialog = ({ onClose, title, children, className }) => {
    const dialogRef = useRef(null);
    const titleId = useRef(`craftforms-admin-modal-title-${++nextId}`).current;
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    const isTop = () => stack[stack.length - 1] === dialogRef;

    const focusFirst = () => {
        const dialog = dialogRef.current;
        if (!dialog || dialog.contains(document.activeElement)) return;
        // A dialog can name its starting control (data-autofocus) — e.g. a view
        // dialog whose first control would change data. Otherwise the first
        // control in the body; fall back to the close button.
        const body = dialog.querySelector('.craftforms-admin-modal__body');
        const named = dialog.querySelector('[data-autofocus]');
        const first = named || (body && tabbables(body)[0]) || tabbables(dialog)[0] || dialog;
        first.focus({ preventScroll: true });
        // A control can refuse focus while its row is still settling; the dialog
        // itself always takes it, so keyboard users start inside either way.
        if (!dialog.contains(document.activeElement)) {
            dialog.focus({ preventScroll: true });
        }
    };

    // Scroll lock, focus in on open, keyboard and focus guard while open,
    // focus back to the trigger on close.
    useEffect(() => {
        const active = document.activeElement;
        const trigger = (active && active !== document.body) ? active : lastFocused;
        // A list that re-renders while the modal is open replaces its row buttons,
        // so remember how to find the trigger again by its accessible name.
        const triggerName = trigger && trigger.getAttribute ? trigger.getAttribute('aria-label') : null;
        const triggerTag  = trigger && trigger.tagName;
        const triggerText = trigger && trigger.textContent ? trigger.textContent.trim() : '';
        const findByName = () => {
            if (triggerName) {
                return document.querySelector(`[aria-label="${window.CSS && CSS.escape ? CSS.escape(triggerName) : triggerName}"]`);
            }
            if (triggerTag && triggerText) {
                return Array.from(document.querySelectorAll(triggerTag))
                    .find(el => el.textContent.trim() === triggerText) || null;
            }
            return null;
        };
        stack.push(dialogRef);
        document.body.style.overflow = 'hidden';

        focusFirst();
        // Some lists move focus after their click handler; settle after the frame.
        const raf = window.requestAnimationFrame(focusFirst);

        // Focus that leaves the top-most dialog (a script, a stray click on the
        // page behind) comes straight back.
        const onFocusIn = (event) => {
            const dialog = dialogRef.current;
            if (isTop() && dialog && !dialog.contains(event.target)) {
                focusFirst();
            }
        };
        // Esc closes the top-most dialog; Tab and Shift+Tab cycle inside it.
        // A control inside that wants Esc for itself (a discard prompt, a
        // popover) calls preventDefault() first.
        const onKeyDown = (event) => {
            if (!isTop()) return;
            if (event.key === 'Escape') {
                if (event.defaultPrevented) return;
                event.stopPropagation();
                onCloseRef.current();
                return;
            }
            if (event.key !== 'Tab') return;
            const dialog = dialogRef.current;
            const items = tabbables(dialog);
            if (!items.length) {
                event.preventDefault();
                dialog.focus();
                return;
            }
            const first = items[0];
            const last = items[items.length - 1];
            const active = document.activeElement;
            if (!dialog.contains(active)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            } else if (event.shiftKey && (active === first || active === dialog)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && active === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('focusin', onFocusIn);
        document.addEventListener('keydown', onKeyDown);

        return () => {
            window.cancelAnimationFrame(raf);
            document.removeEventListener('focusin', onFocusIn);
            document.removeEventListener('keydown', onKeyDown);
            const at = stack.indexOf(dialogRef);
            if (at !== -1) stack.splice(at, 1);
            if (stack.length === 0) {
                document.body.style.overflow = '';
            }
            const restore = () => {
                const back = (trigger && document.contains(trigger)) ? trigger : findByName();
                if (back && typeof back.focus === 'function') {
                    back.focus({ preventScroll: true });
                }
            };
            restore();
            // A list that re-renders right after the modal closes replaces the
            // trigger again; once it settles, put focus back if it fell to the page.
            window.setTimeout(() => {
                if (document.activeElement === document.body || !document.activeElement) {
                    restore();
                }
            }, 300);
        };
    }, []);

    const handleBackdropClick = (event) => {
        if (event.target === event.currentTarget) {
            onCloseRef.current();
        }
    };

    return (
        <div className="craftforms-admin-modal-backdrop" onClick={handleBackdropClick}>
            <div
                ref={dialogRef}
                className={`craftforms-admin-modal ${className}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                tabIndex={-1}
            >
                <div className="craftforms-admin-modal__header">
                    <h2 id={titleId} className="craftforms-admin-modal__title">{title}</h2>
                    <button
                        type="button"
                        className="craftforms-admin-modal__close"
                        onClick={() => onCloseRef.current()}
                        aria-label={__('Close dialog', 'craftforms')}
                    >
                        <CloseIcon />
                    </button>
                </div>
                <div className="craftforms-admin-modal__body">
                    {children}
                </div>
            </div>
        </div>
    );
};

const Modal = ({ isOpen, onClose, title, children, className = '' }) => {
    if (!isOpen) {
        return null;
    }
    return (
        <Dialog onClose={onClose} title={title} className={className}>
            {children}
        </Dialog>
    );
};

export default Modal;
