import { useSelect } from '@wordpress/data';

/**
 * Radio / Checkboxes option groups (2.5), editor canvas: the heading the front end
 * prints before the first option of a run with the same Group (PHP
 * Base_Block::option_group_heading), so the canvas shows the groups too.
 */
export default function useOptionGroupHeading(clientId, group) {
    const name = String(group || '').trim();
    const previous = useSelect((select) => {
        if (!name) return null;
        const store = select('core/block-editor');
        const order = store.getBlockOrder(store.getBlockRootClientId(clientId));
        const at = order.indexOf(clientId);
        return at > 0 ? String(store.getBlockAttributes(order[at - 1])?.group || '').trim() : '';
    }, [clientId, name]);
    if (!name || previous === name) return null;
    return <div className="cf-option-group-heading" data-cf-group={name}>{name}</div>;
}
