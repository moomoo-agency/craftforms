import { select as wpSelect, dispatch as wpDispatch } from '@wordpress/data';
import { serialize } from '@wordpress/blocks';
import { __ } from '@wordpress/i18n';

import { registerCheckSidebar } from './CheckSidebar';
import { replaceInValue } from './tags';

/**
 * Check form (2.6.1) in the email and PDF template editors: the template's {{tags}}
 * against the forms that fill it (its linked form, forms whose Submit Actions send
 * it, PRO: flows that send it), its recipient, whether anything sends it.
 */

const META = {
    email: { linked: '_craftforms_linked_form_id', texts: { subject: '_craftforms_template_subject', recipient: '_craftforms_template_recipient', replyTo: '_craftforms_template_reply_to' } },
    pdf: { linked: '_craftforms_pdf_linked_form_id', texts: {} },
};

const flat = (blocks) => (blocks || []).flatMap((b) => [b, ...flat(b.innerBlocks)]);

export default function registerTemplateCheck(type) {
    const cfg = META[type];

    const collectLive = () => {
        const meta = wpSelect('core/editor').getEditedPostAttribute('meta') || {};
        const live = {
            content: serialize(wpSelect('core/block-editor').getBlocks()),
            linkedForm: parseInt(meta[cfg.linked], 10) || 0,
        };
        Object.entries(cfg.texts).forEach(([key, metaKey]) => { live[key] = String(meta[metaKey] || ''); });
        return live;
    };

    // A tag's letter case in the template open here: its settings and its blocks.
    const fixLocal = (fix) => {
        if (fix.where !== 'template') return false;
        let changed = false;
        const meta = wpSelect('core/editor').getEditedPostAttribute('meta') || {};
        const metaPatch = {};
        Object.values(cfg.texts).forEach((metaKey) => {
            const next = replaceInValue(meta[metaKey], fix.from, fix.to);
            if (next !== meta[metaKey]) { metaPatch[metaKey] = next; changed = true; }
        });
        if (Object.keys(metaPatch).length) {
            wpDispatch('core/editor').editPost({ meta: { ...meta, ...metaPatch } });
        }
        const { updateBlockAttributes } = wpDispatch('core/block-editor');
        flat(wpSelect('core/block-editor').getBlocks()).forEach((b) => {
            const patch = {};
            Object.keys(b.attributes || {}).forEach((k) => {
                const next = replaceInValue(b.attributes[k], fix.from, fix.to);
                if (next !== b.attributes[k]) patch[k] = next;
            });
            if (Object.keys(patch).length) { updateBlockAttributes(b.clientId, patch); changed = true; }
        });
        return changed;
    };

    registerCheckSidebar({
        name: `craftforms-${type}-check`,
        scope: type,
        postType: type === 'email' ? 'craftforms_email' : 'craftforms_pdf',
        title: () => __('Check template', 'craftforms'),
        collectLive,
        fixLocal,
    });
}
