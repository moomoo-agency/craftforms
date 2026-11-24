import { select } from '@wordpress/data';
import { isTokenNamespaceEnabled } from './dynamic-data-tokens';

/**
 * Discover all CraftForms field blocks in the editor
 * @returns {Object} Object with field names as keys and field metadata as values
 */
export function discoverFormFields() {
    // Check if block editor is available
    const blockEditor = select('core/block-editor');
    if (!blockEditor || typeof blockEditor.getBlocks !== 'function') {
        return {};
    }

    const blocks = blockEditor.getBlocks();
    const fields = {};

    function collectRepeaterSubFields(innerBlocks) {
        const subFields = {};
        const subFieldTypes = ['text-input', 'textarea', 'select', 'radio-field', 'checkboxes-field',
            'color-picker-field', 'range-slider-field'];
        function walk(list) {
            if (!list) return;
            list.forEach(b => {
                if (b.name && b.name.startsWith('craftforms/') &&
                    subFieldTypes.some(t => b.name.includes(t)) &&
                    b.attributes?.name) {
                    subFields[b.attributes.name] = {
                        type: b.name,
                        label: b.attributes.label || formatFieldLabel(b.attributes.name),
                        doubleHandles: b.attributes.doubleHandles || false,
                    };
                }
                if (b.innerBlocks?.length) walk(b.innerBlocks);
            });
        }
        walk(innerBlocks);
        return subFields;
    }

    function traverse(blockList) {
        if (!blockList || !Array.isArray(blockList)) return;

        blockList.forEach(block => {
            if (block.name && block.name.startsWith('craftforms/')) {
                const fieldTypes = [
                    'text-input', 'textarea', 'select', 'radio-field', 'checkboxes-field',
                    'booking-datepicker-field', 'color-picker-field', 'range-slider-field',
                ];
                const isFieldBlock = fieldTypes.some(type => block.name.includes(type));
                const isRepeater = block.name === 'craftforms/repeater-field';

                if (isFieldBlock && block.attributes?.name) {
                    const fieldName = block.attributes.name;
                    if (fieldName) {
                        fields[fieldName] = {
                            type: block.name,
                            label: block.attributes.label || formatFieldLabel(fieldName),
                            bookingType: block.attributes.bookingType || 'day-based',
                            slotGranularity: block.attributes.slotGranularity || 'times',
                            doubleHandles: block.attributes.doubleHandles || false,
                        };
                    }
                } else if (isRepeater && block.attributes?.name) {
                    const fieldName = block.attributes.name;
                    if (fieldName) {
                        fields[fieldName] = {
                            type: block.name,
                            label: block.attributes.label || formatFieldLabel(fieldName),
                            isRepeater: true,
                            subFields: collectRepeaterSubFields(block.innerBlocks || []),
                        };
                    }
                }
            }

            // Traverse inner blocks (except repeater — sub-fields handled above)
            if (block.name !== 'craftforms/repeater-field' &&
                block.innerBlocks && block.innerBlocks.length > 0) {
                traverse(block.innerBlocks);
            }
        });
    }

    traverse(blocks);
    return fields;
}

/**
 * Generate flat array of tag options from discovered fields
 * @param {Object} fields - Object with field names and metadata from discoverFormFields()
 * @returns {Array} Array of option objects for the completer
 */
export function generateDynamicTagOptions(fields) {
    const options = [];
    const categories = [
        { id: 'field', label: 'Field' },
        { id: 'error', label: 'Field error' }
        // { id: 'formatted', label: 'Formatted' },
        // { id: 'transformations', label: 'Transformations' }
    ];

    Object.keys(fields).forEach(fieldName => {
        const field = fields[fieldName];

        if (field.type && field.type.includes('booking-datepicker-field')) {
            const bookingType = field.bookingType || 'day-based';
            const bookingSubTags = getBookingSubTags(fieldName, field.label, bookingType, 'field', field.slotGranularity);
            bookingSubTags.forEach(t => options.push(t));

        } else if (field.isRepeater) {
            // Section loop tags for repeater fields
            options.push({
                value: `{{#field.${fieldName}}}`,
                label: `${field.label} (Loop start)`,
                fieldName,
                category: 'field'
            });
            options.push({
                value: `{{/field.${fieldName}}}`,
                label: `${field.label} (Loop end)`,
                fieldName,
                category: 'field'
            });
            // Sub-field tags — referenced without namespace inside the loop context
            Object.entries(field.subFields || {}).forEach(([subName, subMeta]) => {
                if (subMeta.doubleHandles) {
                    options.push({ value: `{{${subName}.from}}`, label: `${subMeta.label} From (inside ${field.label})`, fieldName: subName, category: 'field' });
                    options.push({ value: `{{${subName}.to}}`,   label: `${subMeta.label} To (inside ${field.label})`,   fieldName: subName, category: 'field' });
                } else {
                    options.push({ value: `{{${subName}}}`,       label: `${subMeta.label} (inside ${field.label})`,      fieldName: subName, category: 'field' });
                }
            });

        } else if (field.type && field.type.includes('range-slider-field') && field.doubleHandles) {
            // Double-handle range slider: expose .from and .to sub-tags
            options.push({ value: `{{field.${fieldName}.from}}`, label: `${field.label} From (Field)`, fieldName, category: 'field' });
            options.push({ value: `{{field.${fieldName}.to}}`,   label: `${field.label} To (Field)`,   fieldName, category: 'field' });
            options.push({ value: `{{error.${fieldName}}}`,      label: `${field.label} (Field error)`, fieldName, category: 'error' });

        } else {
            categories.forEach(category => {
                options.push({
                    value: `{{${category.id}.${fieldName}}}`,
                    label: `${field.label} (${category.label})`,
                    fieldName: fieldName,
                    category: category.id
                });
            });
        }
    });

    return options;
}

/**
 * Return sub-tags for a booking datepicker field based on its booking type.
 * prefix is either 'field' (for InfoBlock) or 'email' (for email templates).
 * granularity is only meaningful for 'seasonal': whole-day periods carry no time.
 */
function getBookingSubTags(fieldName, fieldLabel, bookingType, prefix, granularity = 'times') {
    if (bookingType === 'seasonal' && granularity === 'date') {
        return [
            { value: `{{${prefix}.${fieldName}.date}}`, label: `${fieldLabel} (Date)`, fieldName, category: prefix },
        ];
    }
    switch (bookingType) {
        case 'single-date':
            return [
                { value: `{{${prefix}.${fieldName}.date}}`, label: `${fieldLabel} (Date)`, fieldName, category: prefix },
            ];
        case 'fixed-slots':
        case 'seasonal':
            return [
                { value: `{{${prefix}.${fieldName}.date}}`, label: `${fieldLabel} (Date)`,      fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.time}}`, label: `${fieldLabel} (Time Slot)`, fieldName, category: prefix },
            ];
        case 'flexible-range':
            return [
                { value: `{{${prefix}.${fieldName}.date}}`,     label: `${fieldLabel} (Start Date)`, fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.time}}`,     label: `${fieldLabel} (Start Time)`, fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.end_date}}`, label: `${fieldLabel} (End Date)`,   fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.end_time}}`, label: `${fieldLabel} (End Time)`,   fieldName, category: prefix },
            ];
        case 'continuous-range':
            return [
                { value: `{{${prefix}.${fieldName}.date}}`,  label: `${fieldLabel} (Date)`,          fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.start}}`, label: `${fieldLabel} (Start Time)`,    fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.end}}`,   label: `${fieldLabel} (End Time)`,      fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.count}}`, label: `${fieldLabel} (Slots Booked)`,  fieldName, category: prefix },
            ];
        default: // 'day-based'
            return [
                { value: `{{${prefix}.${fieldName}.checkin}}`,  label: `${fieldLabel} (Check-in)`,  fieldName, category: prefix },
                { value: `{{${prefix}.${fieldName}.checkout}}`, label: `${fieldLabel} (Check-out)`, fieldName, category: prefix },
            ];
    }
}

/**
 * Generate site tag options for email templates
 * @returns {Array} Array of site tag option objects
 */
export function generateSiteTagOptions() {
    // Withheld by the host (merge_tags:site) — see isTokenNamespaceEnabled().
    if (!isTokenNamespaceEnabled('site')) {
        return [];
    }
    return [
        { value: '{{site.name}}', label: 'Site Title', fieldName: 'site.name', category: 'site' },
        { value: '{{site.url}}', label: 'Site URL', fieldName: 'site.url', category: 'site' },
        { value: '{{site.tagline}}', label: 'Site Tagline', fieldName: 'site.tagline', category: 'site' },
        { value: '{{site.admin_email}}', label: 'Admin Email', fieldName: 'site.admin_email', category: 'site' }
    ];
}

/**
 * Generate email tag options for email templates
 * @param {Object} fields - Object with field names and metadata
 * @returns {Array} Array of email tag option objects
 */
export function generateEmailTagOptions(fields) {
    const options = [];
    Object.keys(fields).forEach(fieldName => {
        const field = fields[fieldName];

        if (field.isRepeater) {
            // No tags for repeaters here: email/PDF templates are filled by a flat
            // {{tag}} pass (Mail::parseAsMustache) that can't expand {{#section}}
            // loops, so loop and row tags would print nothing. The All Form Data
            // block lists repeater rows instead.
        } else if (field.type && field.type.includes('booking-datepicker-field')) {
            const bookingType = field.bookingType || 'day-based';
            getBookingSubTags(fieldName, field.label, bookingType, 'field', field.slotGranularity).forEach(t => options.push({ ...t, category: 'email' }));
        } else if (field.type && field.type.includes('range-slider-field') && field.doubleHandles) {
            options.push({ value: `{{field.${fieldName}.from}}`, label: `${field.label} From`, fieldName, category: 'email' });
            options.push({ value: `{{field.${fieldName}.to}}`,   label: `${field.label} To`,   fieldName, category: 'email' });
        } else {
            options.push({
                value: `{{field.${fieldName}}}`,
                label: field.label,
                fieldName: `field.${fieldName}`,
                category: 'email'
            });
        }
    });
    return options;
}

/**
 * Generate autocomplete options for Smart Variables
 * @param {Array} transformations - Array of { name, value, defValue } from formMeta.transformations
 * @returns {Array} Array of option objects for the completer
 */
export function generateSmartVariableTagOptions(transformations) {
    if (!Array.isArray(transformations)) return [];
    return transformations
        .filter(item => item.expose)
        .map(item => ({
            value: `{{field.${item.name}}}`,
            label: item.name,
            fieldName: item.name,
            category: 'field'
        }));
}

/**
 * Discover field blocks in an arbitrary form's raw post content (as fetched
 * over the REST API, e.g. `{content: {raw}}` from `/wp/v2/craftforms_form/:id`).
 * Unlike discoverFormFields() above — which reads the CURRENTLY-open editor's
 * live block-editor state — this parses a form that isn't the post being
 * edited, e.g. the form connected to an email/PDF template via
 * `_craftforms_linked_form_id`.
 *
 * @param {string} content Raw block markup.
 * @param {Object} [options]
 * @param {boolean} [options.includeGeneratedImages] Also list images saved by Image Cropper /
 *   Layered Image / Picture Frame (type 'generated-image') — for email/PDF templates only.
 * @returns {Object} Field name => {type, label, bookingType} metadata, same shape as discoverFormFields().
 */
export function extractFieldsFromRawContent(content, { includeGeneratedImages = false } = {}) {
    const blocks = wp.blocks.parse(content || '');
    const fields = {};
    const fieldTypes = [
        'craftforms/text-input', 'craftforms/text-input-field',
        'craftforms/textarea', 'craftforms/textarea-field',
        'craftforms/select', 'craftforms/select-field',
        'craftforms/radio-field',
        'craftforms/checkboxes-field',
        'craftforms/booking-datepicker-field',
        'craftforms/file-field', 'craftforms/file',
        'craftforms/signature-field',
        'craftforms/consent-field',
    ];

    // Interactive elements that save a generated image with the submission. Their
    // image is stored as a file, so templates can use {{email.<key>.image_url}}.
    const GENERATED_IMAGE_BLOCKS = {
        'craftforms/image-cropper': { keyAttr: 'targetField', fallback: 'croppedImg', label: 'Cropped image', saveDefault: false },
        'craftforms/layered-image': { keyAttr: 'saveResultField', fallback: 'layeredImg', label: 'Configured product image', saveDefault: false },
        'craftforms/picture-frame': { keyAttr: 'saveResultField', fallback: 'framedImg', label: 'Framed picture', saveDefault: true },
    };

    function traverse(blockList) {
        if (!blockList || !Array.isArray(blockList)) return;
        blockList.forEach((block) => {
            const gen = GENERATED_IMAGE_BLOCKS[block.name];
            if (includeGeneratedImages && gen && (block.attributes?.saveOnSubmit ?? gen.saveDefault)) {
                const key = block.attributes?.[gen.keyAttr] || gen.fallback;
                fields[key] = { type: 'generated-image', label: gen.label };
            }
            if (fieldTypes.includes(block.name) && block.attributes?.name) {
                fields[block.attributes.name] = {
                    type: block.name,
                    label: block.attributes.label || formatFieldLabel(block.attributes.name),
                    bookingType: block.attributes.bookingType || 'day-based',
                    slotGranularity: block.attributes.slotGranularity || 'times',
                };
            }
            if (block.innerBlocks?.length) {
                traverse(block.innerBlocks);
            }
        });
    }

    traverse(blocks);
    return fields;
}

/**
 * Format field name for display (camelCase -> Title Case)
 * @param {string} fieldName - The field name in camelCase or snake_case
 * @returns {string} Formatted field name in Title Case
 */
export function formatFieldLabel(fieldName) {
    // Add spaces before capital letters for camelCase
    const withSpaces = fieldName.replace(/([A-Z])/g, ' $1');
    // Replace underscores and hyphens with spaces
    const normalized = withSpaces.replace(/[_-]/g, ' ');
    // Capitalize first letter of each word
    return normalized
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ')
        .trim();
}
