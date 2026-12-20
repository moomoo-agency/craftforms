/**
 * On the canvas: cf-own-gap on a container or field whose "Block spacing" is set,
 * as the server adds it on the page (Form_Styles::mark_own_gap). The form's Spacing
 * rules and the skins' label-to-field gap skip such blocks, so the value set on
 * the block wins in the editor too.
 */
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { hasOwnGap } from './utils/has-own-gap';

const CONTAINERS = ['core/group', 'core/columns', 'core/column'];

const withOwnGap = createHigherOrderComponent((BlockListBlock) => (props) => {
    const name = props.name || '';
    if (!(CONTAINERS.includes(name) || name.startsWith('craftforms/')) || !hasOwnGap(props.attributes)) {
        return <BlockListBlock {...props} />;
    }
    return <BlockListBlock {...props} className={[props.className, 'cf-own-gap'].filter(Boolean).join(' ')} />;
}, 'withOwnGap');

addFilter('editor.BlockListBlock', 'craftforms/own-gap', withOwnGap);
