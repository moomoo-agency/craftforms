import { dispatch, subscribe, select } from '@wordpress/data';

const FIELD_BLOCK_TYPES = new Set([
    'craftforms/text-input-field',
    'craftforms/textarea-field',
    'craftforms/select-field',
    'craftforms/radio-field',
    'craftforms/checkboxes-field',
    'craftforms/file-field',
    'craftforms/range-slider-field',
    'craftforms/color-picker-field',
    'craftforms/booking-datepicker-field',
    'craftforms/repeater-field',
    'craftforms/signature-field',
        'craftforms/consent-field',
]);

const flat = (blocks) => blocks.flatMap(b => [b, ...flat(b.innerBlocks || [])]);

export function initFieldNameDedup() {
    const blockEditorDispatch = dispatch('core/block-editor');
    const blockEditorSelect = select('core/block-editor');
    const orig = blockEditorDispatch.duplicateBlocks;
    if (!orig) return;

    blockEditorDispatch.duplicateBlocks = function (clientIds, updateSelection) {
        const allBefore = flat(blockEditorSelect.getBlocks());
        const idsBefore = new Set(allBefore.map(b => b.clientId));
        const namesBefore = new Set(allBefore.map(b => b.attributes?.name).filter(Boolean));

        const result = orig.call(this, clientIds, updateSelection);

        let handled = false;
        const unsubscribe = subscribe(() => {
            if (handled) return;
            const newBlocks = flat(blockEditorSelect.getBlocks())
                .filter(b => !idsBefore.has(b.clientId));
            if (!newBlocks.length) return;

            handled = true;
            unsubscribe();

            newBlocks
                .filter(b => FIELD_BLOCK_TYPES.has(b.name) && namesBefore.has(b.attributes?.name))
                .forEach(b => {
                    dispatch('core/block-editor').updateBlockAttributes(b.clientId, {
                        name: b.attributes.name + '_' + Math.random().toString(36).slice(2, 5),
                    });
                });
        });

        // Safety cleanup in case the subscribe never fires
        setTimeout(unsubscribe, 5000);

        return result;
    };
}
