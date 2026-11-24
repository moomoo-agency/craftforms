import { PluginPreviewMenuItem } from '@wordpress/editor';
import { useSelect, useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';
import { external } from '@wordpress/icons';

/**
 * "Preview form in new tab" in the editor's Preview dropdown. Forms have no
 * permalink, so core's own "Preview in new tab" never shows for them; this opens
 * Form_Preview's front-end view instead. Like core, the tab is opened right away
 * (inside the click, so popup blockers allow it), the post is autosaved when it
 * has unsaved changes, and then the tab is pointed at the preview, which shows
 * that autosave. One named tab per form, reused on every click.
 */
const FormPreviewMenuItem = () => {
    const { postId, isDirty } = useSelect((select) => ({
        postId: select('core/editor').getCurrentPostId(),
        isDirty: select('core/editor').isEditedPostDirty(),
    }), []);
    const { autosave } = useDispatch('core/editor');
    const url = window.craftformsFormPreview?.url;

    if (!url) {
        return null;
    }

    const openPreview = async () => {
        const win = window.open('', `craftforms-preview-${postId}`);
        if (win && isDirty) {
            win.document.title = __('Generating preview…', 'craftforms');
            win.document.body.textContent = __('Saving your changes for the preview…', 'craftforms');
        }
        if (isDirty) {
            try {
                await autosave();
            } catch (e) {
                // Preview the saved version rather than nothing.
            }
        }
        if (win) {
            win.location.href = url;
        } else {
            window.open(url, `craftforms-preview-${postId}`);
        }
    };

    return (
        <PluginPreviewMenuItem icon={external} onClick={openPreview}>
            {__('Preview form in new tab', 'craftforms')}
        </PluginPreviewMenuItem>
    );
};

export default FormPreviewMenuItem;
