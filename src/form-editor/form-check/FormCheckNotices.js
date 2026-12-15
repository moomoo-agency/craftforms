import { useSelect, useDispatch, select as wpSelect } from '@wordpress/data';
import { useEffect, useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { checkFormReferences } from './check-references';

const PREFIX = 'craftforms-form-check-';

function readFormMeta() {
    const raw = wpSelect('core/editor').getEditedPostAttribute('meta')?._craftforms_form_meta;
    if (!raw) return {};
    if (typeof raw === 'string') {
        try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
    }
    return raw;
}

/**
 * Form check notices (2.5.6). Runs check-references.js when the form opens and
 * after each save (not autosaves), and shows each problem as an editor warning
 * notice. A notice stays until the next check no longer finds its problem; it can
 * be dismissed, and comes back after the next save if the problem is still there.
 * Problems on a block offer "Select the block".
 */
export default function FormCheckNotices() {
    const { postType, ready, isSaving, isAutosaving } = useSelect((select) => {
        const editor = select('core/editor');
        return {
            postType: editor.getCurrentPostType(),
            // Blocks of an existing form arrive after the first render.
            ready: select('core/block-editor').getBlocks().length > 0,
            isSaving: editor.isSavingPost(),
            isAutosaving: editor.isAutosavingPost(),
        };
    }, []);
    const { createWarningNotice, removeNotice } = useDispatch('core/notices');
    const { selectBlock } = useDispatch('core/block-editor');
    const shown = useRef(new Set());
    const checkedOnOpen = useRef(false);
    const wasSaving = useRef(false);

    const run = () => {
        const problems = checkFormReferences({
            blocks: wpSelect('core/block-editor').getBlocks(),
            meta: readFormMeta(),
            site: window.craftformsFormCheck || {},
        });
        const next = new Set();
        problems.forEach((p) => {
            const id = PREFIX + p.id;
            next.add(id);
            const actions = p.clientId && wpSelect('core/block-editor').getBlock(p.clientId)
                ? [{ label: __('Select the block', 'craftforms'), onClick: () => selectBlock(p.clientId) }]
                : [];
            // Same id: replaces the notice, so a dismissed one comes back on the next check.
            createWarningNotice(p.message, { id, isDismissible: true, actions });
        });
        shown.current.forEach((id) => {
            if (!next.has(id)) removeNotice(id);
        });
        shown.current = next;
    };

    // "Rename everywhere" changed settings: read them again (only notices already shown).
    useEffect(() => {
        const recheck = () => { if (shown.current.size) run(); };
        window.addEventListener('craftforms:form-check', recheck);
        return () => window.removeEventListener('craftforms:form-check', recheck);
    }, []);

    useEffect(() => {
        if (postType !== 'craftforms_form' || !ready || checkedOnOpen.current) return;
        checkedOnOpen.current = true;
        run();
    }, [postType, ready]);

    useEffect(() => {
        if (postType !== 'craftforms_form') return;
        const saving = isSaving && !isAutosaving;
        if (wasSaving.current && !isSaving) {
            // Checked after a failed save too: the problems are in the editor either way.
            run();
        }
        wasSaving.current = saving;
    }, [postType, isSaving, isAutosaving]);

    return null;
}
