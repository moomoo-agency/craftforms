import { PanelBody, TextControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

/**
 * Reusable "Validation Messages" inspector panel.
 *
 * Lets the user override the error message shown for each validation rule a
 * field supports. Each control writes to a `<rule>Message` block attribute
 * (e.g. `requiredMessage`, `minlengthMessage`). The field's save()/PHP render
 * emits these as `data-validate-<rule>-message` attributes, which the runtime
 * (craftforms-form.js) reads — overriding the hardcoded default message.
 *
 * IMPORTANT (static blocks): radio-field and checkboxes-field render their
 * wrapper via save(). Any message attribute surfaced here MUST also be emitted
 * by that block's save() and covered by a deprecation, or existing saved forms
 * throw "Block validation failed". Dynamic (PHP-rendered) fields have no such
 * constraint.
 *
 * @param {Object}   props
 * @param {Object}   props.attributes     Block attributes.
 * @param {Function} props.setAttributes  Block setter.
 * @param {string[]} props.rules          Rule keys to expose, in order.
 * @param {boolean}  [props.initialOpen]  Whether the panel starts expanded.
 */

// rule key → { attr, label, help }. `attr` is the block attribute name.
const RULE_CONTROLS = {
    required: {
        attr: 'requiredMessage',
        label: __('Required', 'craftforms'),
        help: __('Shown when the field is left empty.', 'craftforms'),
    },
    phone: {
        attr: 'phoneMessage',
        label: __('Phone Number', 'craftforms'),
        help: __('Shown when the number is incomplete or not valid for its country.', 'craftforms'),
    },
    minlength: {
        attr: 'minlengthMessage',
        label: __('Minimum Length', 'craftforms'),
        help: __('Shown when the value is too short. {{minlength}} = the limit.', 'craftforms'),
    },
    maxlength: {
        attr: 'maxlengthMessage',
        label: __('Maximum Length', 'craftforms'),
        help: __('Shown when the value is too long. {{maxlength}} = the limit.', 'craftforms'),
    },
    min: {
        attr: 'minMessage',
        label: __('Minimum Value', 'craftforms'),
        help: __('Shown when the number is below the minimum. {{min}} = the limit.', 'craftforms'),
    },
    max: {
        attr: 'maxMessage',
        label: __('Maximum Value', 'craftforms'),
        help: __('Shown when the number is above the maximum. {{max}} = the limit.', 'craftforms'),
    },
    pattern: {
        attr: 'patternMessage',
        label: __('Pattern', 'craftforms'),
        help: __('Shown when the value does not match the required format.', 'craftforms'),
    },
    match: {
        attr: 'matchMessage',
        label: __('Must Match', 'craftforms'),
        help: __('Shown when the value differs from the field it must match. {{matchLabel}} = that field\'s label.', 'craftforms'),
    },
    email: {
        attr: 'emailMessage',
        label: __('Email Format', 'craftforms'),
        help: __('Shown when the value is not a valid email address.', 'craftforms'),
    },
    filetypes: {
        attr: 'filetypesMessage',
        label: __('File Type', 'craftforms'),
        help: __('Shown when an uploaded file has a disallowed type.', 'craftforms'),
    },
    maxsize: {
        attr: 'maxsizeMessage',
        label: __('Maximum File Size', 'craftforms'),
        help: __('Shown when a file exceeds the size limit. {{max}} = MB limit.', 'craftforms'),
    },
    maxfiles: {
        attr: 'maxfilesMessage',
        label: __('Maximum Files', 'craftforms'),
        help: __('Shown when too many files are selected. {{max}} = the limit.', 'craftforms'),
    },
};

const ValidationMessagesPanel = ({ attributes, setAttributes, rules = [], initialOpen = false }) => {
    const controls = rules
        .map((key) => RULE_CONTROLS[key])
        .filter(Boolean);

    if (controls.length === 0) {
        return null;
    }

    return (
        <PanelBody title={__('Validation Messages', 'craftforms')} initialOpen={initialOpen}>
            <p style={{ fontSize: 12, color: 'var(--cf-text-subtle, #646970)', marginBottom: 12 }}>
                {__('Custom error messages for this field. Leave blank to use the default. Mustache variables (e.g. {{min}}) and field names are supported.', 'craftforms')}
            </p>
            {controls.map(({ attr, label, help }) => (
                <TextControl
                    key={attr}
                    label={label}
                    value={attributes[attr] || ''}
                    onChange={(value) => setAttributes({ [attr]: value })}
                    help={help}
                />
            ))}
        </PanelBody>
    );
};

export default ValidationMessagesPanel;
