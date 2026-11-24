/**
 * Editor helpers shared by the Steps and Step blocks.
 */
import { __, sprintf } from '@wordpress/i18n';
import { describeCondition, listFormat } from '../../shared/rule-editor/model';

export const STEPS_ICON = (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path fill="currentColor" d="M4 4h7v7H4V4zm2 2v3h3V6H6zm7-2h7v7h-7V4zm2 2v3h3V6h-3zM4 13h7v7H4v-7zm2 2v3h3v-3H6zm9.5-2.5L20 17l-4.5 4.5-1.4-1.4 2.1-2.1H13v-2h3.2l-2.1-2.1 1.4-1.4z" />
    </svg>
);

export const COLLAPSE_EVENT = 'craftforms-steps-collapse';

/** Collapse or expand every step of one Steps block (editor-only view state). */
export function setStepsCollapsed(stepsClientId, collapsed) {
    window.dispatchEvent(new CustomEvent(COLLAPSE_EVENT, { detail: { stepsClientId, collapsed } }));
}

export function newStepId() {
    return 'st_' + Math.random().toString(36).slice(2, 8);
}

/** Field blocks are the "*-field" wrappers; their inner input blocks aren't counted again. */
export function countFields(blocks) {
    return blocks.reduce((n, block) => {
        const own = /^craftforms\/.+-field$/.test(block.name) ? 1 : 0;
        return n + own + countFields(block.innerBlocks || []);
    }, 0);
}

/** Step title as shown in the editor and in "go to" pickers. */
export function stepTitle(step, index) {
    const title = step?.attributes?.title || '';
    /* translators: %d: step number */
    return title || sprintf(__('Step %d', 'craftforms'), index + 1);
}

/**
 * Where each step can lead: rule targets plus its "otherwise" target (by default
 * the next step, or Submit for the last one). Indices, or 'submit'.
 */
export function stepTargets(steps, index) {
    const attrs = steps[index]?.attributes || {};
    const indexOf = id => steps.findIndex(s => s.attributes.stepId === id);
    const resolve = (target) => {
        if (target === 'submit') return 'submit';
        const i = indexOf(target);
        return i === -1 ? null : i;
    };
    const next = index + 1 < steps.length ? index + 1 : 'submit';
    const targets = (attrs.rules || []).map(r => resolve(r.goTo)).filter(t => t !== null);
    const fallback = attrs.defaultGoTo ? resolve(attrs.defaultGoTo) : null;
    targets.push(fallback === null ? next : fallback);
    return targets;
}

/** Indices of steps a visitor can reach from step 1. */
export function reachableSteps(steps) {
    const seen = new Set();
    const queue = steps.length ? [0] : [];
    while (queue.length) {
        const i = queue.shift();
        if (seen.has(i)) continue;
        seen.add(i);
        stepTargets(steps, i).forEach(t => { if (t !== 'submit' && !seen.has(t)) queue.push(t); });
    }
    return seen;
}

/** Field name → index of the step holding it. */
export function fieldSteps(steps) {
    const map = new Map();
    const walk = (blocks, i) => blocks.forEach((b) => {
        if (b.attributes?.name && b.name.startsWith('craftforms/') && !map.has(b.attributes.name)) {
            map.set(b.attributes.name, i);
        }
        walk(b.innerBlocks || [], i);
    });
    steps.forEach((s, i) => walk(s.innerBlocks || [], i));
    return map;
}

/** Plain-text summary of a rule's conditions: "Service is “Repair” and Size is not empty". */
export function conditionsText(rule, fields) {
    const parts = (rule.conditions || []).map((c) => {
        const { template, args } = describeCondition(c, fields);
        return template.replace(/%(\d+)\$s/g, (m, n) => args[n - 1]?.text ?? '');
    });
    return listFormat(parts, rule.conditionLogic === 'or' ? 'disjunction' : 'conjunction');
}

/**
 * Nodes and edges for the step map and strip. Edge kinds: 'rule' (a jump rule,
 * labelled with its conditions), 'otherwise' (an explicit "otherwise" target),
 * 'next' (the implicit next step / Submit). `to` is a step index or 'submit'.
 */
export function buildStepGraph(steps, fields = []) {
    const reachable = reachableSteps(steps);
    const indexOf = id => steps.findIndex(s => s.attributes.stepId === id);
    const nodes = steps.map((s, i) => ({
        index: i,
        clientId: s.clientId,
        stepId: s.attributes.stepId,
        title: stepTitle(s, i),
        fieldCount: countFields(s.innerBlocks || []),
        ruleCount: (s.attributes.rules || []).length,
        reachable: reachable.has(i),
    }));
    const edges = [];
    steps.forEach((s, i) => {
        (s.attributes.rules || []).forEach((rule, r) => {
            const to = rule.goTo === 'submit' ? 'submit' : indexOf(rule.goTo);
            if (to === -1) return;
            edges.push({ from: i, to, kind: 'rule', ruleIndex: r, label: conditionsText(rule, fields) });
        });
        const fallback = s.attributes.defaultGoTo || '';
        const explicit = fallback === 'submit' ? 'submit' : (fallback ? indexOf(fallback) : -1);
        if (fallback && explicit !== -1) {
            edges.push({ from: i, to: explicit, kind: 'otherwise' });
        } else {
            edges.push({ from: i, to: i + 1 < steps.length ? i + 1 : 'submit', kind: 'next' });
        }
    });
    return { nodes, edges };
}
