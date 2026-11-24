import { useSelect, useDispatch } from '@wordpress/data';
import { useEffect, useRef } from '@wordpress/element';
import { parse } from '@wordpress/blocks';
import { __, _n, sprintf } from '@wordpress/i18n';

const NOTICE_ID = 'craftforms-legacy-tags';

/*
 * Old template tags → the names the editors teach now. The reverse of
 * Mail::token_alias() (PHP), which keeps every old tag resolving, so this is a
 * tidy-up, never a fix: a template renders the same before and after.
 *
 * Only plain variables are rewritten: {{email.x}} with optional inner spaces.
 * Section markers ({{#email.x}}, {{/email.x}}, {{^email.x}}) are left alone,
 * as is anything outside the email namespace (site.*, submission.*, pdf.*, …).
 */
const PRICE_MAP = {
    price_raw: 'form.price',
    price: 'form.priceFormatted',
    currency: 'form.currency',
};

const LEGACY_TAG = /\{\{\s*email\.([\w.-]+)\s*\}\}/g;

export function renameLegacyTags(text) {
    if (typeof text !== 'string' || text.indexOf('email.') === -1) {
        return { text, count: 0 };
    }
    let count = 0;
    const next = text.replace(LEGACY_TAG, (match, name) => {
        count++;
        return `{{${PRICE_MAP[name] || `field.${name}`}}}`;
    });
    return { text: next, count };
}

export function countLegacyTags(text) {
    if (typeof text !== 'string' || text.indexOf('email.') === -1) {
        return 0;
    }
    return (text.match(LEGACY_TAG) || []).length;
}

/**
 * Editor notice for email/PDF templates that still use {{email.*}} tags: says
 * the old tags keep working, and offers a one-click rename in the content and
 * in the given meta fields (subject, recipient…). The change goes into editor
 * state only; the user reviews and saves it, and Undo reverts it.
 *
 * @param {Object}   props
 * @param {string[]} [props.metaKeys] Post meta fields that may contain tags.
 */
export default function LegacyTagMigration({ metaKeys = [] }) {
    const { content, meta } = useSelect((select) => {
        const editor = select('core/editor');
        return {
            content: editor.getEditedPostContent(),
            meta: editor.getEditedPostAttribute('meta') || {},
        };
    }, []);

    const total = countLegacyTags(content)
        + metaKeys.reduce((n, key) => n + countLegacyTags(meta[key]), 0);

    // The action reads the latest content when clicked; the notice itself is only
    // (re)created when the count changes, so a dismissed notice stays dismissed
    // while the user types.
    const latest = useRef({ content, meta });
    latest.current = { content, meta };

    const { createInfoNotice, removeNotice, createSuccessNotice } = useDispatch('core/notices');
    const { resetBlocks } = useDispatch('core/block-editor');
    const { editPost } = useDispatch('core/editor');

    useEffect(() => {
        if (!total) {
            removeNotice(NOTICE_ID);
            return;
        }

        const migrate = () => {
            const { content: currentContent, meta: currentMeta } = latest.current;
            const renamed = renameLegacyTags(currentContent);
            if (renamed.count) {
                resetBlocks(parse(renamed.text));
            }
            const metaEdits = {};
            metaKeys.forEach((key) => {
                const r = renameLegacyTags(currentMeta[key]);
                if (r.count) {
                    metaEdits[key] = r.text;
                }
            });
            if (Object.keys(metaEdits).length) {
                editPost({ meta: { ...currentMeta, ...metaEdits } });
            }
            removeNotice(NOTICE_ID);
            createSuccessNotice(
                __('Tags updated. Review the template and save it to keep the change.', 'craftforms'),
                { id: `${NOTICE_ID}-done`, type: 'snackbar' }
            );
        };

        createInfoNotice(
            sprintf(
                /* translators: %d: number of old-style tags in this template */
                _n(
                    'This template uses %d tag with an old name ({{email.…}}). It still works; update it to the current names ({{field.…}}, {{form.price}}) so it matches the tag list.',
                    'This template uses %d tags with old names ({{email.…}}). They still work; update them to the current names ({{field.…}}, {{form.price}}) so they match the tag list.',
                    total,
                    'craftforms'
                ),
                total
            ),
            {
                id: NOTICE_ID,
                isDismissible: true,
                actions: [{ label: __('Update tags to the new names', 'craftforms'), onClick: migrate }],
            }
        );
    }, [total]);

    return null;
}
