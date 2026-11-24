import { Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

const OPERATOR_LABELS = {
    'equals':       'equals',
    'not-equals':   'not equals',
    'is-empty':     'is empty',
    'is-not-empty': 'is not empty',
    'one-of':       'is one of',
    'any-of':       'includes any of',
    'all-of':       'includes all of',
    'none-of':      'none of',
};

function conditionSummary(cond) {
    const op = OPERATOR_LABELS[cond.operator] || cond.operator;
    const noVal = cond.operator === 'is-empty' || cond.operator === 'is-not-empty';
    const vals = cond.values?.length ? `"${cond.values.join('", "')}"` : (cond.value ? `"${cond.value}"` : '');
    return `${cond.field || '—'} ${op}${!noVal && vals ? ` ${vals}` : ''}`;
}

const ImageRuleItem = ({ rule, index, total, onEdit, onRemove, onMoveUp, onMoveDown }) => {
    const { image, conditions = [], conditionLogic = 'and' } = rule;

    return (
        <div className="cf-rule-item">
            {image?.thumbUrl || image?.url ? (
                <img
                    src={image.thumbUrl || image.url}
                    alt={image.alt || ''}
                    className="cf-rule-item__thumb"
                />
            ) : (
                <div className="cf-rule-item__thumb-placeholder" />
            )}

            <div className="cf-rule-item__body">
                {conditions.length === 0 ? (
                    <span className="cf-rule-item__conditions--empty">{__('No conditions', 'craftforms')}</span>
                ) : conditions.map((c, i) => (
                    <span key={c.id || i} className="cf-rule-item__condition-line">
                        {i > 0 && (
                            <span className="cf-rule-item__logic-badge">
                                {conditionLogic === 'or' ? __('OR', 'craftforms') : __('AND', 'craftforms')}
                            </span>
                        )}
                        {conditionSummary(c)}
                    </span>
                ))}
            </div>

            <div className="cf-rule-item__actions">
                <div className="cf-rule-item__reorder">
                    <Button
                        icon="arrow-up-alt2"
                        label={__('Move up', 'craftforms')}
                        size="small"
                        disabled={index === 0}
                        onClick={onMoveUp}
                    />
                    <Button
                        icon="arrow-down-alt2"
                        label={__('Move down', 'craftforms')}
                        size="small"
                        disabled={index >= total - 1}
                        onClick={onMoveDown}
                    />
                </div>
                <Button
                    className="cf-rule-item__btn"
                    variant="tertiary"
                    onClick={onEdit}
                >
                    {__('Edit', 'craftforms')}
                </Button>
                <Button
                    className="cf-rule-item__btn"
                    variant="tertiary"
                    isDestructive
                    onClick={onRemove}
                >
                    {__('Remove', 'craftforms')}
                </Button>
            </div>
        </div>
    );
};

export default ImageRuleItem;
