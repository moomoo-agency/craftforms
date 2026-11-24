/**
 * Field wrappers only support the Flex (and, for option/repeater groups, Grid) layout.
 *
 * Their block.json used to allow switching to Flow / Constrained. Neither has
 * controls that make sense for a label + input + error stack, and on themes
 * without theme.json core hides the whole Layout panel for those types, so the
 * block could not be switched back. Switching is now off for plain field wrappers;
 * options-group / repeater-group keep it for Grid. This filter snaps any
 * Flow / Constrained / legacy "inherit" layout — picked in those two, or saved
 * earlier on any of them — back to the default vertical stack.
 */
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { useEffect } from '@wordpress/element';
import { useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

const GUARDED_BLOCKS = [
    'craftforms/text-input-field',
    'craftforms/textarea-field',
    'craftforms/select-field',
    'craftforms/radio-field',
    'craftforms/checkboxes-field',
    'craftforms/options-group',
    'craftforms/color-picker-field',
    'craftforms/range-slider-field',
    'craftforms/file-field',
    'craftforms/booking-datepicker-field',
    'craftforms/repeater-group',
    'craftforms/repeater-field',
];

const DEFAULT_LAYOUT = { type: 'flex', orientation: 'vertical' };

const isUnsupportedLayout = (layout) =>
    !!layout && (layout.type === 'default' || layout.type === 'constrained' || (!layout.type && layout.inherit));

const withFieldLayoutGuard = createHigherOrderComponent((BlockEdit) => (props) => {
    const { name, attributes, setAttributes } = props;
    const guarded = GUARDED_BLOCKS.includes(name);
    const unsupported = guarded && isUnsupportedLayout(attributes.layout);
    const { createInfoNotice } = useDispatch('core/notices');

    useEffect(() => {
        if (!unsupported) {
            return;
        }
        setAttributes({ layout: DEFAULT_LAYOUT });
        createInfoNotice(
            __('Fields support the Flex (stack) layout only, so this field was set back to a vertical stack.', 'craftforms'),
            { type: 'snackbar', id: 'craftforms-field-layout-reset' }
        );
    }, [unsupported]); // eslint-disable-line react-hooks/exhaustive-deps

    return <BlockEdit {...props} />;
}, 'withFieldLayoutGuard');

addFilter('editor.BlockEdit', 'craftforms/field-layout-guard', withFieldLayoutGuard);
