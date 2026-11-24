import { select } from '@wordpress/data';

/**
 * List of composite block names that contain child blocks
 */
const COMPOSITE_BLOCK_NAMES = [
    'craftforms/text-input-field',
    'craftforms/textarea-field',
    'craftforms/radio-field',
    'craftforms/select-field',
    'craftforms/checkboxes-field',
    'craftforms/file-field',
    'craftforms/booking-datepicker-field',
    'craftforms/signature-field'
];

/**
 * Check if the currently selected block is inside a composite block
 * @returns {boolean} True if inside a composite block, false otherwise
 */
export function isInsideCompositeBlock() {
    const blockEditor = select('core/block-editor');
    if (!blockEditor) return false;

    const selectedClientId = blockEditor.getSelectedBlockClientId();
    if (!selectedClientId) return false;

    const parentIds = blockEditor.getBlockParents(selectedClientId);
    for (const parentId of parentIds) {
        const parentBlock = blockEditor.getBlock(parentId);
        if (parentBlock && COMPOSITE_BLOCK_NAMES.includes(parentBlock.name)) {
            return true;
        }
    }
    return false;
}

/**
 * Get the composite parent block of the currently selected block
 * @returns {Object|null} The parent composite block object or null if not inside a composite
 */
export function getCompositeParentBlock() {
    const blockEditor = select('core/block-editor');
    if (!blockEditor) return null;

    const selectedClientId = blockEditor.getSelectedBlockClientId();
    if (!selectedClientId) return null;

    const parentIds = blockEditor.getBlockParents(selectedClientId);
    for (const parentId of parentIds) {
        const parentBlock = blockEditor.getBlock(parentId);
        if (parentBlock && COMPOSITE_BLOCK_NAMES.includes(parentBlock.name)) {
            return parentBlock;
        }
    }
    return null;
}
