import { Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';

import { ConditionsEditor, MODE_FORM, toDraft, serializeRule, validateDraft } from '../../../shared/rule-editor';

/**
 * Stand-alone "When…" editor with its own Save, used by the Flows condition step.
 * Field Conditions (form editor) and the WooCommerce panel use the shared RuleList,
 * which edits rules in place under a single modal-level save.
 *
 * Kept API: onSave receives a full saved-shape rule; Flows reads its conditions and
 * conditionLogic.
 *
 * @param {Object}   props
 * @param {Object}   props.rule
 * @param {Array}    props.formFields
 * @param {Array}    [props.smartVariables]
 * @param {Function} props.onSave
 * @param {Function} props.onCancel
 * @param {string}   [props.saveLabel]
 * @param {Function} [props.onRemove]    Removes the whole condition. The rows keep at
 *                                       least one, so without this button a single
 *                                       condition could not be removed in the modal.
 * @param {string}   [props.removeLabel]
 */
const ConditionalRuleEditor = ({ rule, formFields, smartVariables = [], onSave, onCancel, saveLabel, onRemove, removeLabel }) => {
    const [draft, setDraft] = useState(() => toDraft(rule, MODE_FORM));
    const [attempted, setAttempted] = useState(false);

    const problems = validateDraft(draft, MODE_FORM, { conditionsOnly: true });

    const handleSave = () => {
        if (problems.length) {
            setAttempted(true);
            return;
        }
        onSave(serializeRule(draft, MODE_FORM));
    };

    return (
        <div className="cf-rules-standalone">
            <ConditionsEditor
                conditions={draft.conditions}
                conditionLogic={draft.conditionLogic}
                fields={formFields}
                smartVariables={smartVariables}
                mode={MODE_FORM}
                showErrors={attempted}
                problemKeys={new Set(problems.map(p => p.key))}
                onChange={({ conditions, conditionLogic }) => setDraft({ ...draft, conditions, conditionLogic })}
            />
            {attempted && problems.length > 0 && (
                <ul className="cf-rules-problems" role="list">
                    {problems.map(p => <li key={p.key + p.message}>{p.message}</li>)}
                </ul>
            )}
            <div className="cf-rule-editor__footer">
                {onRemove && (
                    <Button variant="link" isDestructive onClick={onRemove} style={{ marginRight: 'auto' }}>
                        {removeLabel || __('Remove', 'craftforms')}
                    </Button>
                )}
                <Button variant="secondary" onClick={onCancel}>
                    {__('Cancel', 'craftforms')}
                </Button>
                <Button variant="primary" onClick={handleSave}>
                    {saveLabel || __('Save Rule', 'craftforms')}
                </Button>
            </div>
        </div>
    );
};

export default ConditionalRuleEditor;
