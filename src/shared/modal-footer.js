import { Button, Spinner } from '@wordpress/components';
import { useState, useCallback, useEffect, useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import './modal-footer.css';

/**
 * Discard guard for editor modals with a local draft.
 *
 * Wire `requestClose` to the Modal's onRequestClose (Esc, X, click outside)
 * and to the footer's Cancel. With unsaved changes the first request shows
 * the footer's inline "Discard unsaved changes?" bar instead of closing; a
 * second Esc while that bar is up means "keep editing", never "discard".
 *
 * @param {Object}   args
 * @param {boolean}  args.isDirty Whether the modal holds unsaved changes.
 * @param {Function} args.onClose Closes the modal, dropping the draft.
 */
export function useDiscardGuard({ isDirty, onClose }) {
    const [confirming, setConfirming] = useState(false);

    // A fresh open (or a save that cleared the draft) starts unguarded.
    useEffect(() => {
        if (!isDirty) setConfirming(false);
    }, [isDirty]);

    const requestClose = useCallback(() => {
        if (confirming) {
            setConfirming(false);
            return;
        }
        if (isDirty) {
            setConfirming(true);
            return;
        }
        onClose();
    }, [confirming, isDirty, onClose]);

    const discard = useCallback(() => {
        setConfirming(false);
        onClose();
    }, [onClose]);

    const keepEditing = useCallback(() => setConfirming(false), []);

    return { confirming, requestClose, discard, keepEditing };
}

/**
 * Stable JSON comparison for "has the draft changed since it was opened".
 *
 * @param {*} a
 * @param {*} b
 * @return {boolean} True when the two values serialise differently.
 */
export function differs(a, b) {
    try {
        return JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
    } catch (e) {
        return a !== b;
    }
}

/**
 * The one footer every CraftForms editor modal uses: pinned to the bottom of
 * the modal while the content scrolls, extra actions (e.g. "+ Add rule") at
 * the start, then Cancel (secondary) and the primary action on the right.
 *
 * Pass `guard` (from useDiscardGuard) to get the inline discard confirmation.
 *
 * @param {Object}   props
 * @param {Function} props.onCancel        Cancel handler (usually guard.requestClose).
 * @param {string}   [props.cancelLabel]   Defaults to "Cancel".
 * @param {boolean}  [props.cancelDisabled]
 * @param {Function} props.onConfirm       Primary action.
 * @param {string}   props.confirmLabel
 * @param {boolean}  [props.confirmDisabled]
 * @param {string}   [props.confirmTitle]  Tooltip explaining a disabled primary action.
 * @param {boolean}  [props.isBusy]        Shows a spinner in the primary action.
 * @param {Node}     [props.start]         Extra actions on the left.
 * @param {Node}     [props.message]       Short status text before the buttons.
 * @param {Object}   [props.guard]         Return value of useDiscardGuard.
 */
export default function CfModalFooter({
    onCancel,
    cancelLabel,
    cancelDisabled = false,
    onConfirm,
    confirmLabel,
    confirmDisabled = false,
    confirmTitle,
    isBusy = false,
    start,
    message,
    guard,
}) {
    const keepEditingRef = useRef(null);
    const confirming = !!guard?.confirming;

    useEffect(() => {
        if (confirming && keepEditingRef.current) {
            keepEditingRef.current.focus();
        }
    }, [confirming]);

    if (confirming) {
        return (
            <div className="cf-modal-sticky-footer is-confirming" role="group" aria-label={__('Unsaved changes', 'craftforms')}>
                <p className="cf-modal-sticky-footer__message" role="alert">
                    {__('Discard unsaved changes?', 'craftforms')}
                </p>
                <div className="cf-modal-sticky-footer__actions">
                    <Button variant="secondary" onClick={guard.keepEditing} ref={keepEditingRef}>
                        {__('Keep editing', 'craftforms')}
                    </Button>
                    <Button variant="primary" isDestructive onClick={guard.discard}>
                        {__('Discard changes', 'craftforms')}
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="cf-modal-sticky-footer">
            {start && <div className="cf-modal-sticky-footer__start">{start}</div>}
            <div className="cf-modal-sticky-footer__actions">
                {message && <span className="cf-modal-sticky-footer__message">{message}</span>}
                <Button variant="secondary" onClick={onCancel} disabled={cancelDisabled}>
                    {cancelLabel || __('Cancel', 'craftforms')}
                </Button>
                <Button
                    variant="primary"
                    onClick={onConfirm}
                    disabled={confirmDisabled || isBusy}
                    title={confirmTitle}
                    aria-busy={isBusy || undefined}
                >
                    {isBusy && <Spinner />}
                    {confirmLabel}
                </Button>
            </div>
        </div>
    );
}
