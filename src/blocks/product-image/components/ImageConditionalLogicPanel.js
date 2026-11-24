import { PanelBody, Button, Spinner } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { useEffect } from '@wordpress/element';

import ImageRuleEditor from './ImageRuleEditor';
import ImageRuleItem from './ImageRuleItem';

function generateId() {
    return 'xxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

const ImageConditionalLogicPanel = ({ connectedForm, rules, onChange }) => {
    const [formFields, setFormFields] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [addingNew, setAddingNew] = useState(false);

    useEffect(() => {
        if (!connectedForm) {
            setFormFields([]);
            return;
        }
        setIsLoading(true);
        apiFetch({ path: `/craftforms/v1/forms/${connectedForm}/schema` })
            .then((schema) => {
                const fields = [
                    ...(schema.fields || []),
                    ...(schema.datepicker_fields || []),
                ].map(f => ({
                    ...f,
                    options: f.choices || f.options || [],
                }));
                setFormFields(fields);
                setIsLoading(false);
            })
            .catch(() => {
                setFormFields([]);
                setIsLoading(false);
            });
    }, [connectedForm]);

    const handleAdd = (ruleData) => {
        onChange([...rules, { ...ruleData, id: generateId() }]);
        setAddingNew(false);
    };

    const handleEdit = (ruleData) => {
        onChange(rules.map(r => r.id === editingId ? { ...ruleData, id: editingId } : r));
        setEditingId(null);
    };

    const handleRemove = (id) => {
        onChange(rules.filter(r => r.id !== id));
    };

    const handleMoveUp = (index) => {
        if (index === 0) return;
        const next = [...rules];
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
        onChange(next);
    };

    const handleMoveDown = (index) => {
        if (index >= rules.length - 1) return;
        const next = [...rules];
        [next[index], next[index + 1]] = [next[index + 1], next[index]];
        onChange(next);
    };

    const noForm = !connectedForm;

    return (
        <PanelBody
            title={__('Image Conditional Logic', 'craftforms')}
            initialOpen={false}
        >
            <p className="cf-icl-hint">
                {__('Show a specific image based on field values. Rules are checked in order — first match wins. If no rule matches, the default images are used.', 'craftforms')}
            </p>

            {noForm && (
                <p className="cf-icl-no-form">
                    {__('Connect a form first to use field-based conditions.', 'craftforms')}
                </p>
            )}

            {isLoading && (
                <div className="cf-icl-loading">
                    <Spinner />
                    <span className="cf-icl-loading__text">{__('Loading fields…', 'craftforms')}</span>
                </div>
            )}

            {rules.length > 0 && (
                <div className="cf-icl-list">
                    {rules.map((rule, index) =>
                        editingId === rule.id ? (
                            <ImageRuleEditor
                                key={rule.id}
                                rule={rule}
                                formFields={formFields}
                                onSave={handleEdit}
                                onCancel={() => setEditingId(null)}
                            />
                        ) : (
                            <ImageRuleItem
                                key={rule.id}
                                rule={rule}
                                index={index}
                                total={rules.length}
                                onEdit={() => { setAddingNew(false); setEditingId(rule.id); }}
                                onRemove={() => handleRemove(rule.id)}
                                onMoveUp={() => handleMoveUp(index)}
                                onMoveDown={() => handleMoveDown(index)}
                            />
                        )
                    )}
                </div>
            )}

            {rules.length === 0 && !addingNew && (
                <p className="cf-icl-empty">
                    {__('No rules yet.', 'craftforms')}
                </p>
            )}

            {addingNew && (
                <ImageRuleEditor
                    rule={null}
                    formFields={formFields}
                    onSave={handleAdd}
                    onCancel={() => setAddingNew(false)}
                />
            )}

            {!addingNew && (
                <Button
                    className="cf-icl-add-btn"
                    variant="secondary"
                    onClick={() => { setAddingNew(true); setEditingId(null); }}
                >
                    {__('+ Add Rule', 'craftforms')}
                </Button>
            )}
        </PanelBody>
    );
};

export default ImageConditionalLogicPanel;
