import { useSelect, useDispatch, select as wpSelect } from '@wordpress/data';
import { useEffect, useRef } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import { planRename } from './rename-references';

const PREFIX = 'craftforms-field-rename-';
// Field Names are typed letter by letter: offer the update once typing stops.
const SETTLE_MS = 900;

function readFormMeta() {
    const raw = wpSelect('core/editor').getEditedPostAttribute('meta')?._craftforms_form_meta;
    if (!raw) return {};
    if (typeof raw === 'string') {
        try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
    }
    return raw;
}

const flat = (blocks) => (blocks || []).flatMap(b => [b, ...flat(b.innerBlocks)]);

/** clientId → { name, section } for every block with a name, as one string for useSelect. */
function namedBlocks(blocks) {
    const out = {};
    flat(blocks).forEach((b) => {
        const name = b?.attributes?.name;
        if (typeof name === 'string') out[b.clientId] = { name, section: b.name === 'craftforms/section' };
    });
    return out;
}

function placesText(places) {
    const labels = {
        formula: () => __('price formula', 'craftforms'),
        smartVariables: (n) => sprintf(_n('%d smart variable', '%d smart variables', n, 'craftforms'), n),
        conditions: (n) => sprintf(_n('%d Field Conditions rule', '%d Field Conditions rules', n, 'craftforms'), n),
        fieldLinks: (n) => sprintf(_n('%d Field Link', '%d Field Links', n, 'craftforms'), n),
        submitActions: (n) => sprintf(_n('%d Submit Action', '%d Submit Actions', n, 'craftforms'), n),
        presets: (n) => sprintf(_n('%d Value Presets button', '%d Value Presets buttons', n, 'craftforms'), n),
        payment: () => __('Payment block', 'craftforms'),
        steps: (n) => sprintf(_n('%d step jump rule', '%d step jump rules', n, 'craftforms'), n),
        tags: (n) => sprintf(_n('tags in %d block', 'tags in %d blocks', n, 'craftforms'), n),
    };
    return Object.keys(labels).filter(k => places[k]).map(k => labels[k](places[k])).join(', ');
}

/**
 * Rename everywhere (2.5.6). When a Field Name (or a Section name) changes and
 * settings still use the old name, an editor notice offers to update them:
 * "Update them" applies planRename(), "Keep the old name there" leaves them (the
 * form check then warns on save). Renaming the field back removes the notice.
 * A name another block still has is not a rename (duplicated blocks get a new name).
 */
export default function FieldRenameNotices() {
    const { postType, named } = useSelect((select) => ({
        postType: select('core/editor').getCurrentPostType(),
        named: JSON.stringify(namedBlocks(select('core/block-editor').getBlocks())),
    }), []);
    const { createNotice, createSuccessNotice, removeNotice } = useDispatch('core/notices');
    const { editPost } = useDispatch('core/editor');
    const { updateBlockAttributes } = useDispatch('core/block-editor');
    // The name each block had when its settings last matched: the old name of a rename.
    const baseline = useRef(null);
    const open = useRef(new Map());
    const timer = useRef(null);

    // Open notices by rename: key "f:from>to" (or "s:" for a Section) → { from, to, section, ids }.
    // A field and the input inside it carry the same name: one rename, one notice.
    const noticeId = (key) => PREFIX + key.replace(/[^\w:>-]/g, '_');

    const settle = (ids, name) => {
        ids.forEach((id) => { if (baseline.current) baseline.current[id] = name; });
    };

    const close = (key) => {
        removeNotice(noticeId(key));
        open.current.delete(key);
    };

    const leave = (key) => {
        const r = open.current.get(key);
        if (r) settle(r.ids, r.to);
        close(key);
    };

    const apply = (key) => {
        const r = open.current.get(key);
        if (!r) return;
        const plan = planRename({
            blocks: wpSelect('core/block-editor').getBlocks(),
            meta: readFormMeta(),
            from: r.from,
            to: r.to,
            section: r.section,
        });
        if (plan.meta) editPost({ meta: { _craftforms_form_meta: plan.meta } });
        plan.blocks.forEach(({ clientId, attributes }) => updateBlockAttributes(clientId, attributes));
        settle(r.ids, r.to);
        close(key);
        createSuccessNotice(
            sprintf(
                /* translators: 1: number of settings, 2: new field name */
                _n('Updated %1$d setting to “%2$s”.', 'Updated %1$d settings to “%2$s”.', plan.count, 'craftforms'),
                plan.count,
                r.to
            ),
            { type: 'snackbar', id: PREFIX + 'done' }
        );
        // The form check notices read the settings again.
        window.dispatchEvent(new CustomEvent('craftforms:form-check'));
    };

    const evaluate = () => {
        const blocks = wpSelect('core/block-editor').getBlocks();
        const current = namedBlocks(blocks);
        const names = Object.values(current).map(b => b.name);
        const renames = new Map();
        Object.entries(current).forEach(([clientId, { name, section }]) => {
            const from = baseline.current[clientId];
            if (from === undefined || from === name) return;
            // Still the name of another block (a duplicate), or no name: nothing to move.
            if (!from || !name || names.includes(from)) {
                settle([clientId], name);
                return;
            }
            const key = `${section ? 's' : 'f'}:${from}>${name}`;
            const r = renames.get(key) || { from, to: name, section, ids: [] };
            r.ids.push(clientId);
            renames.set(key, r);
        });

        // Renamed back, or renamed again: the old notice goes.
        [...open.current.keys()].forEach((key) => { if (!renames.has(key)) close(key); });

        const meta = readFormMeta();
        renames.forEach((r, key) => {
            const plan = planRename({ blocks, meta, from: r.from, to: r.to, section: r.section });
            if (!plan.count) {
                settle(r.ids, r.to);
                close(key);
                return;
            }
            open.current.set(key, r);
            createNotice('info', sprintf(
                /* translators: 1: old field name, 2: new field name, 3: list such as "price formula, 2 Value Presets buttons" */
                __('“%1$s” is now “%2$s”, but these settings still use “%1$s”: %3$s. They stop working until they use the new name.', 'craftforms'),
                r.from,
                r.to,
                placesText(plan.places)
            ), {
                id: noticeId(key),
                isDismissible: false,
                actions: [
                    {
                        label: sprintf(
                            /* translators: %s: new field name */
                            __('Update them to “%s”', 'craftforms'),
                            r.to
                        ),
                        variant: 'primary',
                        onClick: () => apply(key),
                    },
                    { label: __('Leave them', 'craftforms'), onClick: () => leave(key) },
                ],
            });
        });

        // Removed blocks: forget them.
        Object.keys(baseline.current).forEach((clientId) => {
            if (!current[clientId]) delete baseline.current[clientId];
        });
    };

    useEffect(() => {
        if (postType !== 'craftforms_form') return;
        const current = JSON.parse(named);
        if (!baseline.current) {
            if (!Object.keys(current).length) return; // blocks not loaded yet
            baseline.current = Object.fromEntries(Object.entries(current).map(([id, b]) => [id, b.name]));
            return;
        }
        // New blocks start from the name they come with.
        Object.entries(current).forEach(([id, b]) => {
            if (!(id in baseline.current)) baseline.current[id] = b.name;
        });
        clearTimeout(timer.current);
        timer.current = setTimeout(evaluate, SETTLE_MS);
    }, [postType, named]);

    useEffect(() => () => clearTimeout(timer.current), []);

    return null;
}
