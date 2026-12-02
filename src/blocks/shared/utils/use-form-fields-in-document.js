import { useSelect } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

/**
 * Discovers named field blocks anywhere in the current post's block tree.
 * Mirrors the discovery walk in src/form-editor/form-editor.js so any block
 * that needs "pick one of this form's fields" (e.g. the Payment block's
 * customer data mapping) can do so without a server round-trip.
 */
const FIELD_BLOCK_TYPES = [
    'craftforms/text-input-field',
    'craftforms/text-input', // "Text Input (Simple)" — the only field block usable standalone (no "-field" wrapper)
    'craftforms/checkboxes-field',
    'craftforms/select-field',
    'craftforms/radio-field',
    'craftforms/textarea-field',
    'craftforms/booking-datepicker-field',
    'craftforms/range-slider-field',
    'craftforms/color-picker-field',
    'craftforms/signature-field',
        'craftforms/consent-field',
];

/**
 * A "-field" wrapper (e.g. text-input-field) and its own nested bare child
 * (e.g. text-input) both carry the same field `name` — form field names are
 * unique per form, so collapse to one entry per name, preferring whichever
 * copy has a real label over one that just fell back to the raw name.
 */
function dedupeFieldsByName(fields) {
    const byName = new Map();
    fields.forEach((field) => {
        const existing = byName.get(field.name);
        const hasRealLabel = field.label && field.label !== field.name;
        if (!existing || (existing.label === existing.name && hasRealLabel)) {
            byName.set(field.name, field);
        }
    });
    return Array.from(byName.values());
}

/**
 * The named fields in a block tree, one per name. Also used outside the form
 * editor, on a linked form's parsed blocks (email/PDF templates).
 */
export function collectFormFields(blocks) {
    const discovered = [];
    const walk = (blockList) => blockList.forEach((block) => {
        if (FIELD_BLOCK_TYPES.includes(block.name) && block.attributes?.name) {
            discovered.push({
                name: block.attributes.name,
                // A Consent box shows its wording, not its label, so several share the
                // default label "Consent": the name tells them apart in pickers.
                label: 'craftforms/consent-field' === block.name
                    ? `${block.attributes.label || __('Consent', 'craftforms')} (${block.attributes.name})`
                    : (block.attributes.label || block.attributes.name),
                type: block.name,
                inputType: block.attributes.type || null,
                options: block.attributes.options || [],
                bookingType: block.attributes.bookingType || null,
                min: block.attributes.min ?? null,
                max: block.attributes.max ?? null,
                step: block.attributes.step ?? null,
                doubleHandles: !!block.attributes.doubleHandles,
                multiple: !!block.attributes.multiple,
            });
        }
        walk(block.innerBlocks || []);
    });
    walk(blocks || []);
    return dedupeFieldsByName(discovered);
}

export default function useFormFieldsInDocument() {
    return useSelect((select) => collectFormFields(select('core/block-editor').getBlocks()), []);
}
