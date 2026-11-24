import { useSelect, useDispatch } from '@wordpress/data';
import { useEffect, useState } from '@wordpress/element';
import { __experimentalConfirmDialog as ConfirmDialog } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';
import { showLockedFeatures } from '../shared/locked-features';

const NOTICE_ID = 'craftforms-locked-pro-blocks';

/**
 * A published form that contains PRO blocks the site can't run is shown to
 * visitors as "temporarily unavailable" and its submissions are refused (see
 * Locked_Pro_Blocks in PHP). Say so in the editor, by name, while it's true,
 * and offer the way out: remove them all in one go (after a confirm; undo
 * still works). Drives one non-dismissible editor notice plus the dialog.
 */
export default function LockedProBlocksNotice() {
    const locked = window.craftformsLockedProBlocks || {};
    const hasLocked = Object.keys(locked).length > 0;
    const [confirming, setConfirming] = useState(false);

    const { titles, clientIds, isPublished, postType } = useSelect((select) => {
        const editor = select('core/editor');
        const found = [];
        const ids = [];
        if (hasLocked) {
            const walk = (blocks) => blocks.forEach((b) => {
                if (locked[b.name]) {
                    ids.push(b.clientId);
                    if (!found.includes(locked[b.name])) {
                        found.push(locked[b.name]);
                    }
                }
                if (b.innerBlocks?.length) {
                    walk(b.innerBlocks);
                }
            });
            walk(select('core/block-editor').getBlocks());
        }
        return {
            titles: found,
            clientIds: ids,
            isPublished: editor.getEditedPostAttribute('status') === 'publish',
            postType: editor.getCurrentPostType(),
        };
    }, [hasLocked]);

    const { createWarningNotice, removeNotice } = useDispatch('core/notices');
    const { removeBlocks } = useDispatch('core/block-editor');
    const key = titles.join('|') + '#' + clientIds.length;

    useEffect(() => {
        if (postType !== 'craftforms_form' || !isPublished || !titles.length) {
            removeNotice(NOTICE_ID);
            return;
        }
        const actions = [
            { label: showLockedFeatures() ? __('Remove all locked blocks', 'craftforms') : __('Remove these blocks', 'craftforms'), onClick: () => setConfirming(true) },
        ];
        if (window.craftformsBlocksData?.upgradeUrl && showLockedFeatures()) {
            actions.push({ label: __('See what PRO includes', 'craftforms'), url: window.craftformsBlocksData.upgradeUrl });
        }
        createWarningNotice(
            showLockedFeatures()
                ? sprintf(
                    /* translators: %s: comma-separated block names, e.g. "Payment, Booking Datepicker" */
                    __('This form is live, but it contains PRO blocks that are locked: %s. Visitors can’t submit it until you upgrade or remove them.', 'craftforms'),
                    titles.join(', ')
                )
                : sprintf(
                    /* translators: %s: comma-separated block names, e.g. "Payment, Booking Datepicker" */
                    __('This form is live, but it contains blocks this version of CraftForms can’t run: %s. Visitors can’t submit it until you remove them.', 'craftforms'),
                    titles.join(', ')
                ),
            { id: NOTICE_ID, isDismissible: false, actions }
        );
    }, [postType, isPublished, key]);

    if (!confirming) {
        return null;
    }

    return (
        <ConfirmDialog
            isOpen
            confirmButtonText={__('Remove blocks', 'craftforms')}
            cancelButtonText={__('Keep them', 'craftforms')}
            onConfirm={() => {
                removeBlocks(clientIds, false);
                setConfirming(false);
            }}
            onCancel={() => setConfirming(false)}
        >
            {sprintf(
                /* translators: 1: number of blocks, 2: comma-separated block names */
                _n(
                    'Remove %1$d locked block (%2$s) from this form? Save the form afterwards to make it work for visitors again. You can undo this before saving.',
                    'Remove %1$d locked blocks (%2$s) from this form? Save the form afterwards to make it work for visitors again. You can undo this before saving.',
                    clientIds.length,
                    'craftforms'
                ),
                clientIds.length,
                titles.join(', ')
            )}
        </ConfirmDialog>
    );
}
