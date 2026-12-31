import { select as wpSelect, dispatch as wpDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

import { registerCheckSidebar } from '../../shared/check/CheckSidebar';
import { replaceInValue } from '../../shared/check/tags';
import { checkFormReferences } from './check-references';

/**
 * Check form (2.6.1) in the form editor. The checks of check-references.js (2.5.6,
 * shown as notices before) run in the editor; the server adds Submit Actions,
 * templates and, in PRO, payment, bookings and flows (Form_Check).
 */

const flat = (blocks) => (blocks || []).flatMap((b) => [b, ...flat(b.innerBlocks)]);

function readFormMeta() {
    const raw = wpSelect('core/editor').getEditedPostAttribute('meta')?._craftforms_form_meta;
    if (!raw) return {};
    if (typeof raw === 'string') {
        try { return JSON.parse(raw) || {}; } catch (e) { return {}; }
    }
    return raw;
}

// The 2.5.6 checks that stop a form from working; the others make parts of it do nothing.
const PROBLEMS = new Set(['formula', 'formula-syntax', 'payment-no-price', 'payment-condition']);
const PAYMENT = new Set(['payment-no-price', 'payment-condition']);

function localAction(p) {
    if (p.fix) return { type: 'fix', label: __('Use the option prices', 'craftforms'), fix: p.fix };
    return p.clientId ? { type: 'select', label: __('Select block', 'craftforms') } : null;
}

function localChecks() {
    return checkFormReferences({
        blocks: wpSelect('core/block-editor').getBlocks(),
        meta: readFormMeta(),
        site: window.craftformsFormCheck || {},
    }).map((p) => ({
        id: `local-${p.id}`,
        level: PROBLEMS.has(p.id) || p.id.startsWith('formula-choice-') ? 'problem' : 'check',
        area: PAYMENT.has(p.id) ? 'payment' : 'form',
        message: p.message,
        clientId: p.clientId,
        action: localAction(p),
    }));
}

function collectLive() {
    const all = flat(wpSelect('core/block-editor').getBlocks());
    const meta = readFormMeta();
    const fields = [];
    all.forEach((b) => {
        const name = b?.attributes?.name;
        if (typeof name === 'string' && name && b.name !== 'craftforms/section' && !fields.includes(name)) fields.push(name);
    });
    const payment = all.find((b) => b.name === 'craftforms/payment');
    return {
        fields,
        vars: (Array.isArray(meta.transformations) ? meta.transformations : []).map((t) => t?.name).filter(Boolean),
        submitActions: Array.isArray(meta.submitActions) ? meta.submitActions : [],
        flowId: parseInt(meta.flowId, 10) || 0,
        payment: payment ? payment.attributes : null,
        availability: meta.availability && typeof meta.availability === 'object' ? meta.availability : {},
    };
}

/** A fix in the form open here: the price formula, or a tag's letter case in one Submit Action. */
function fixLocal(fix) {
    const meta = readFormMeta();
    if (fix.where === 'formula') {
        // Changed since the check ran: the fix was worked out for another formula.
        if ((meta.formula || '').trim() !== fix.from) return false;
        const transformations = Array.isArray(meta.transformations) ? meta.transformations : [];
        wpDispatch('core/editor').editPost({ meta: { _craftforms_form_meta: {
            ...meta,
            formula: fix.to,
            transformations: fix.newVar ? [...transformations, fix.newVar] : transformations,
        } } });
        return true;
    }
    if (fix.where !== 'action') return false;
    const actions = Array.isArray(meta.submitActions) ? meta.submitActions : [];
    let changed = false;
    const next = actions.map((a, i) => {
        if (String(a?.id ?? i) !== String(fix.action)) return a;
        const settings = replaceInValue(a.settings || {}, fix.from, fix.to);
        if (settings === a.settings) return a;
        changed = true;
        return { ...a, settings };
    });
    if (!changed) return false;
    wpDispatch('core/editor').editPost({ meta: { _craftforms_form_meta: { ...meta, submitActions: next } } });
    return true;
}

export default function registerFormCheck() {
    registerCheckSidebar({
        name: 'craftforms-form-check',
        scope: 'form',
        postType: 'craftforms_form',
        title: () => __('Check form', 'craftforms'),
        collectLive,
        localChecks,
        fixLocal,
    });
}
