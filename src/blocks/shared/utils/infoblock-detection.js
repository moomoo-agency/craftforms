import { select } from '@wordpress/data';

/**
 * Check if the currently selected block is inside an InfoBlock
 * @returns {boolean} True if inside an InfoBlock, false otherwise
 */
export function isInsideInfoBlock() {
    const blockEditor = select('core/block-editor');
    if (!blockEditor) return false;

    const selectedClientId = blockEditor.getSelectedBlockClientId();
    if (!selectedClientId) return false;

    const parentIds = blockEditor.getBlockParents(selectedClientId);
    for (const parentId of parentIds) {
        const parentBlock = blockEditor.getBlock(parentId);
        if (parentBlock?.name === 'craftforms/infoblock') return true;
    }
    return false;
}

/**
 * Check if the currently selected block is a field or choice label — the blocks
 * that support live-data tokens ({{field.*}}, {{form.*}}) in their text. Used to
 * enable the {{ token autocomplete inside these labels, the same way it works
 * inside an InfoBlock.
 * @returns {boolean}
 */
export function isInsideDynamicLabel() {
    const blockEditor = select('core/block-editor');
    if (!blockEditor) return false;

    const selectedBlock = blockEditor.getSelectedBlock?.();
    return selectedBlock?.name === 'craftforms/label' ||
        selectedBlock?.name === 'craftforms/choice-label';
}

/**
 * Is the selected block inside a form's Confirmation block (the message shown
 * after the submit, rendered with the email template tags)?
 * @returns {boolean}
 */
export function isInsideConfirmation() {
    const blockEditor = select('core/block-editor');
    const selected = blockEditor?.getSelectedBlockClientId();
    if (!selected) return false;
    return blockEditor.getBlockParents(selected).some(id => blockEditor.getBlockName(id) === 'craftforms/confirmation');
}
