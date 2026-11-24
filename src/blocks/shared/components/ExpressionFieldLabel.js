import { useSelect } from '@wordpress/data';
import { __ } from '@wordpress/i18n';
import DynamicDataPicker from './DynamicDataPicker';
import useFormFieldsInDocument from '../utils/use-form-fields-in-document';
import { SYSTEM_EXPRESSION_VARS } from '../utils/dynamic-data-tokens';

/**
 * Label decorator for the bare-identifier "expression" TextControls in a
 * Dynamic Validation panel (cfMin/cfMax/cfRequired/etc.) — these are evaluated
 * against craftforms-form.js's flat client pool (_buildFinalPool), same as
 * Price Formula and Field Conditions, so tokens here are bare names (`qty`,
 * `mnth`, `_booking_capacity`) NOT `{{namespace.key}}` merge tags. Same icon
 * as every other insert picker (one affordance); the label says what it inserts.
 *
 * Used as JSX (`<ExpressionFieldLabel .../>`), not called as a plain function —
 * it reads sibling fields/transformations via hooks, so it must actually render.
 *
 * @param {Object}   props
 * @param {string}   props.label    Field label text
 * @param {string}   props.value    Current TextControl value
 * @param {Function} props.onChange Called with the new value after insert
 */
const ExpressionFieldLabel = ({ label, value, onChange }) => {
    const fields = useFormFieldsInDocument();

    const transformations = useSelect((select) => {
        const meta = select('core/editor')?.getEditedPostAttribute('meta') || {};
        let formMeta = meta._craftforms_form_meta || {};
        if (typeof formMeta === 'string') {
            try { formMeta = JSON.parse(formMeta); } catch (e) { formMeta = {}; }
        }
        return formMeta.transformations || [];
    }, []);

    const fieldTokens = fields.map((f) => ({ label: `${f.label} (${f.name})`, value: f.name }));
    const smartVarTokens = transformations
        .filter((t) => t.expose)
        .map((t) => ({ label: t.name, value: t.name }));

    const groups = [
        { key: 'fields', label: __('Fields', 'craftforms'), tokens: fieldTokens },
        { key: 'smartvars', label: __('Smart Variables', 'craftforms'), tokens: smartVarTokens },
        { key: 'system', label: __('System values', 'craftforms'), tokens: SYSTEM_EXPRESSION_VARS },
    ];

    return (
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            {label}
            <DynamicDataPicker
                label={__('Insert field or variable', 'craftforms')}
                groups={groups}
                onInsert={(token) => onChange((value || '') + token)}
            />
        </span>
    );
};

export default ExpressionFieldLabel;
