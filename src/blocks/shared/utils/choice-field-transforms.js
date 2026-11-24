import { createBlock, cloneBlock, getBlockType } from '@wordpress/blocks';
import { select, dispatch, subscribe } from '@wordpress/data';
import { __, sprintf } from '@wordpress/i18n';

/**
 * Block transforms between the three choice fields — Select (select-field),
 * Radio (radio-field) and Checkboxes (checkboxes-field) — keeping the
 * field name, label, options (label + value) and validation settings.
 *
 * Everything carried over is filtered against the TARGET's registered schema:
 * field attributes by getBlockType(target).attributes, option data by what the
 * target can hold (a select option is only label + value; radio/checkbox
 * options share the option-block schema, so prices, images, colours and rich
 * option content move between those two intact).
 *
 * Keeping `name` unchanged means formulas, conditions, submit actions and merge
 * tags that reference the field keep pointing at it.
 */

const SELECT     = 'craftforms/select-field';
const RADIO      = 'craftforms/radio-field';
const CHECKBOXES = 'craftforms/checkboxes-field';
const CHOICE_FIELDS = [SELECT, RADIO, CHECKBOXES];

const OPTION_BLOCK = {
    [RADIO]:      'craftforms/radio-option',
    [CHECKBOXES]: 'craftforms/checkbox-option',
};

// Option data only radio/checkbox options can hold.
const OPTION_EXTRAS = ['price', 'color', 'image', 'annotation', 'description'];

// Display settings a select has no equivalent for (only reported when changed).
const STYLE_PREFIXES = ['option', 'textSwatch', 'fieldBorder'];

const hasValue = (key, v) => {
    if (key === 'image') return !!v?.url;
    return v !== undefined && v !== null && v !== '';
};

const isMultiValue = (blockName, attributes) =>
    blockName === CHECKBOXES || (blockName === SELECT && !!attributes.multiple);

const fieldTitle = (blockName) => getBlockType(blockName)?.title || blockName;

/**
 * Normalised option list of a source field: [{ label, value, checked, extras, children }].
 * Radio/checkbox read their option blocks (they carry `checked` and the rich
 * choice-label children); the `options` attribute is the fallback.
 */
function readSourceOptions(sourceName, attributes, innerBlocks) {
    const defaultValue = attributes.defaultValue ?? '';

    if (OPTION_BLOCK[sourceName]) {
        const group = innerBlocks.find(b => b.name === 'craftforms/options-group');
        const optionBlocks = (group?.innerBlocks || []).filter(b => b.name === OPTION_BLOCK[sourceName]);
        if (optionBlocks.length) {
            return optionBlocks.map(b => ({
                label:    b.attributes.label || '',
                value:    b.attributes.value || '',
                checked:  sourceName === RADIO
                    ? defaultValue !== '' && b.attributes.value === defaultValue
                    : !!b.attributes.checked,
                extras:   Object.fromEntries(OPTION_EXTRAS
                    .filter(k => hasValue(k, b.attributes[k]))
                    .map(k => [k, b.attributes[k]])),
                children: b.innerBlocks || [],
            }));
        }
    }

    return (attributes.options || []).map(opt => ({
        label:    opt.label || '',
        value:    opt.value || '',
        checked:  sourceName === CHECKBOXES ? !!opt.checked : defaultValue !== '' && opt.value === defaultValue,
        extras:   Object.fromEntries(OPTION_EXTRAS.filter(k => hasValue(k, opt[k])).map(k => [k, opt[k]])),
        children: [],
    }));
}

// An option's children are "rich" unless they're just the auto-seeded plain choice-label.
const hasRichContent = (opt) => {
    if (!opt.children.length) return false;
    if (opt.children.length > 1) return true;
    const [only] = opt.children;
    if (only.name !== 'craftforms/choice-label') return true;
    const content = only.attributes.content || '';
    return content.replace(/<[^>]*>/g, '') !== content;
};

/**
 * Human-readable list of what the conversion dropped or changed. Computed in
 * the transform, shown only once the converted block actually lands in the
 * editor (see queueNotice) — never for the switcher's hover preview.
 */
function describeChanges(sourceName, targetName, attributes, options, targetAttrKeys) {
    const lines = [];
    const fieldName = attributes.name || '';

    if (targetName === SELECT) {
        const lossy = options.filter(o => Object.keys(o.extras).length || hasRichContent(o)).length;
        if (lossy) {
            lines.push(sprintf(
                /* translators: %d: number of options */
                __('%d option(s) had prices, images, colours, annotations or rich content that a Select field can’t show — removed.', 'craftforms'),
                lossy
            ));
        }
        const sourceSchema = getBlockType(sourceName)?.attributes || {};
        const styleChanged = Object.keys(attributes).some(k =>
            STYLE_PREFIXES.some(p => k.startsWith(p))
            && !targetAttrKeys.includes(k)
            && JSON.stringify(attributes[k]) !== JSON.stringify(sourceSchema[k]?.default)
        );
        if (styleChanged) {
            lines.push(__('Option display settings (swatches, cards, text styles, field border) were removed.', 'craftforms'));
        }
    }

    if (sourceName === CHECKBOXES && ((attributes.min || 0) > 0 || (attributes.max || 0) > 0) && targetName !== CHECKBOXES) {
        lines.push(__('Minimum / maximum selection limits were removed.', 'craftforms'));
    }

    const wasMulti = isMultiValue(sourceName, attributes);
    const willBeMulti = targetName === CHECKBOXES || (targetName === SELECT && wasMulti);
    if (!wasMulti && willBeMulti) {
        lines.push(sprintf(
            /* translators: %s: field name */
            __('“%s” now submits a list of values instead of one — check formulas, conditions and email/PDF tags that use it.', 'craftforms'),
            fieldName
        ));
    } else if (wasMulti && !willBeMulti) {
        lines.push(sprintf(
            /* translators: %s: field name */
            __('“%s” now submits a single value instead of a list — check formulas, conditions and email/PDF tags that use it.', 'craftforms'),
            fieldName
        ));
    }
    if (targetName !== CHECKBOXES && options.filter(o => o.checked).length > 1) {
        lines.push(__('Only the first pre-selected option was kept as the default.', 'craftforms'));
    }

    return lines;
}

// clientId → change lines, for converted blocks not yet seen in the editor store.
// The block switcher also calls transform() for its hover preview; those blocks
// never enter the store, so they never produce a notice (capped to stay small).
const pendingNotices = new Map();
let unsubscribe = null;

function queueNotice(clientId, targetName, lines) {
    if (!lines.length) return;
    pendingNotices.set(clientId, { targetName, lines });
    if (pendingNotices.size > 20) pendingNotices.delete(pendingNotices.keys().next().value);

    if (unsubscribe) return;
    unsubscribe = subscribe(() => {
        if (!pendingNotices.size) return;
        const editor = select('core/block-editor');
        if (!editor) return;
        for (const [id, { targetName: t, lines: l }] of pendingNotices) {
            if (!editor.getBlock(id)) continue;
            pendingNotices.delete(id);
            const intro = sprintf(
                /* translators: %s: block title, e.g. "Select Field" */
                __('Converted to %s.', 'craftforms'),
                fieldTitle(t)
            );
            dispatch('core/notices').createWarningNotice(
                [intro, ...l, __('Undo (Ctrl/⌘+Z) restores the original field.', 'craftforms')].join(' '),
                { id: `craftforms-choice-transform-${id}`, isDismissible: true }
            );
        }
    });
}

function convertChoiceField(sourceName, targetName, attributes, innerBlocks) {
    const targetAttrKeys = Object.keys(getBlockType(targetName)?.attributes || {});
    const options = readSourceOptions(sourceName, attributes, innerBlocks);

    // Field attributes the target declares (name, label, required, requiredMessage,
    // cfRequired, disabled, style/layout supports, and — radio ↔ checkboxes — all
    // option display settings). Options/defaults are rebuilt below.
    const next = {};
    targetAttrKeys.forEach(k => {
        if (k in attributes && !['options', 'defaultValue', 'multiple'].includes(k)) next[k] = attributes[k];
    });

    const firstChecked = options.find(o => o.checked)?.value ?? '';

    if (targetName === SELECT) {
        next.options = options.map(o => ({ label: o.label, value: o.value }));
        next.defaultValue = firstChecked;
        next.multiple = isMultiValue(sourceName, attributes);
    } else {
        next.options = options.map(o => ({
            label: o.label,
            value: o.value,
            ...(targetName === CHECKBOXES ? { checked: o.checked } : {}),
            ...o.extras,
        }));
        if (targetName === RADIO) next.defaultValue = firstChecked;
    }

    const labelBlock = innerBlocks.find(b => b.name === 'craftforms/label');
    const errorBlock = innerBlocks.find(b => b.name === 'craftforms/form-error');

    const label = createBlock(
        'craftforms/label',
        {
            ...(labelBlock?.attributes || { content: attributes.label || '' }),
            // Select labels its <select>; groups use a span referenced by aria-labelledby.
            tagName: targetName === SELECT ? 'label' : 'span',
        },
        (labelBlock?.innerBlocks || []).map(b => cloneBlock(b))
    );
    const error = errorBlock ? cloneBlock(errorBlock) : createBlock('craftforms/form-error', {});

    let body;
    if (targetName === SELECT) {
        body = createBlock('craftforms/select', {
            name:            next.name,
            options:         next.options,
            defaultValue:    next.defaultValue,
            required:        !!next.required,
            disabled:        !!next.disabled,
            multiple:        next.multiple,
            requiredMessage: next.requiredMessage,
            cfRequired:      next.cfRequired,
        });
    } else {
        const sourceGroup = innerBlocks.find(b => b.name === 'craftforms/options-group');
        const canKeepChildren = !!OPTION_BLOCK[sourceName];
        body = createBlock(
            'craftforms/options-group',
            sourceGroup ? { ...sourceGroup.attributes } : {},
            options.map(o => createBlock(
                OPTION_BLOCK[targetName],
                {
                    label:       o.label,
                    value:       o.value,
                    checked:     targetName === RADIO ? o.value === firstChecked && firstChecked !== '' : o.checked,
                    name:        next.name || undefined,
                    optionStyle: next.optionStyle || 'default',
                    optionShape: next.optionShape || 'square',
                    ...o.extras,
                },
                canKeepChildren && o.children.length
                    ? o.children.map(b => cloneBlock(b))
                    : [createBlock('craftforms/choice-label', { content: o.label })]
            ))
        );
    }

    const block = createBlock(targetName, next, [label, body, error]);
    queueNotice(block.clientId, targetName, describeChanges(sourceName, targetName, attributes, options, targetAttrKeys));
    return block;
}

/**
 * `transforms.to` entries for a choice field block: one per other choice field.
 *
 * @param {string} sourceName This block's name.
 */
export function choiceFieldTransformsTo(sourceName) {
    return CHOICE_FIELDS
        .filter(target => target !== sourceName)
        .map(target => ({
            type: 'block',
            blocks: [target],
            transform: (attributes, innerBlocks) => convertChoiceField(sourceName, target, attributes, innerBlocks),
        }));
}
