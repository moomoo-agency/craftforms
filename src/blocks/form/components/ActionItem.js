import { Button, FormToggle } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';

const ActionItem = ({
    action,
    index,
    actionsSchema,
    onEdit,
    onRemove,
    onToggle,
    onMoveUp,
    onMoveDown,
    canMoveUp,
    canMoveDown
}) => {
    const schema = actionsSchema[action.type] || {};
    // No schema = the action isn't registered here (withheld by the host, or its
    // plugin/licence is gone). The server skips it; say so instead of a bare slug.
    const unavailable = Object.keys(actionsSchema).length > 0 && !actionsSchema[action.type];
    const title = schema.title || action.type;
    // Off: kept in the list, skipped when the form is sent.
    const isOff = false === action.enabled;
    const icon = schema.icon || 'dashicons-admin-generic';
    const [resolvedValues, setResolvedValues] = useState({});

    // Fetch post titles for select fields with options_source
    useEffect(() => {
        const fetchPostTitles = async () => {
            const { settings = {} } = action;
            const settingsSchema = schema.settings_schema || [];
            const resolved = {};

            // Find select fields with options_source that have values
            const fieldsToFetch = settingsSchema.filter(field =>
                field.type === 'select' &&
                field.options_source &&
                settings[field.id]
            );

            // Fetch all post titles in parallel
            const fetchPromises = fieldsToFetch.map(async (field) => {
                const postId = settings[field.id];
                try {
                    // Determine the correct API path based on options_source
                    let apiPath;
                    if (field.options_source === 'craftforms_smtp') {
                        apiPath = `/craftforms/v1/smtp-servers/${postId}`;
                    } else {
                        apiPath = `/wp/v2/${field.options_source}/${postId}`;
                    }

                    const response = await wp.apiFetch({
                        path: apiPath
                    });
                    resolved[field.id] = response.title?.rendered || response.name || `#${postId}`;
                } catch (error) {
                    // Post doesn't exist or error fetching
                    resolved[field.id] = __('Item Deleted (!)', 'craftforms');
                }
            });

            // Integration connection → its name (the minimal list is editor-readable).
            const connectionField = settingsSchema.find(field => field.type === 'connection' && settings[field.id]);
            if (connectionField) {
                fetchPromises.push(
                    wp.apiFetch({ path: `/craftforms/v1/integration-connections?minimal=1&provider=${encodeURIComponent(connectionField.provider)}` })
                        .then(list => {
                            const match = (list || []).find(c => String(c.id) === String(settings[connectionField.id]));
                            resolved[connectionField.id] = match ? match.name : __('Connection deleted (!)', 'craftforms');
                        })
                        .catch(() => {})
                );
            }

            // Remote lists (audience, lists, tags) → their names, or a count for multi-selects.
            settingsSchema.filter(field => field.type === 'remote_select' && settings[field.id]).forEach(field => {
                const value = settings[field.id];
                if (Array.isArray(value)) {
                    resolved[field.id] = sprintf(_n('%d selected', '%d selected', value.length, 'craftforms'), value.length);
                    return;
                }
                const qs = `provider=${encodeURIComponent(field.provider)}&type=${encodeURIComponent(field.resource_type)}`
                    + (settings.connection ? `&connection_id=${encodeURIComponent(settings.connection)}` : '');
                fetchPromises.push(
                    wp.apiFetch({ path: `/craftforms/v1/integrations/resources?${qs}` })
                        .then(res => {
                            const match = (res.options || []).find(o => String(o.value) === String(value));
                            // "Newsletter — 4,182 contacts" → "Newsletter"
                            resolved[field.id] = match ? match.label.split(' — ')[0] : String(value);
                        })
                        .catch(() => {})
                );
            });

            await Promise.all(fetchPromises);
            setResolvedValues(resolved);
        };

        if (schema.settings_schema) {
            fetchPostTitles();
        }
    }, [action, schema]);

    // Get summary of settings for display
    const getSettingsSummary = () => {
        const { settings = {} } = action;
        const settingsSchema = schema.settings_schema || [];

        // Create a map of field IDs to labels
        const fieldLabels = {};
        settingsSchema.forEach(field => {
            fieldLabels[field.id] = field.label;
        });

        // Only short scalar settings make a useful one-line summary; flags and
        // structured values (mappings, run-if, list selections) are left out.
        const HIDDEN_KEYS = ['use_smtp', 'async', 'required', 'context_prefix', 'run_if'];
        const settingsArray = Object.entries(settings)
            .filter(([key, value]) => value && !HIDDEN_KEYS.includes(key) && (typeof value !== 'object' || (resolvedValues[key] && !(Array.isArray(value) && value.length === 0))))
            .filter(([key, value]) => typeof value !== 'boolean')
            .slice(0, 2);

        if (settingsArray.length === 0) {
            return __('No settings', 'craftforms');
        }

        return settingsArray.map(([key, value]) => {
            const label = fieldLabels[key] || key;

            // Use resolved value (post title) if available
            const displayValue = resolvedValues[key] || value;

            if (typeof displayValue === 'string' && displayValue.length > 30) {
                return `${label}: ${displayValue.substring(0, 27)}...`;
            }
            return `${label}: ${displayValue}`;
        }).join(', ');
    };

    return (
        <div style={{
            padding: '12px',
            border: '1px solid var(--cf-border, #dcdcde)',
            borderRadius: '4px',
            marginBottom: '8px',
            backgroundColor: 'var(--cf-surface-subtle, #f6f7f7)',
            opacity: isOff ? 0.65 : 1
        }}>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
                <span className={`dashicons ${icon}`} style={{ marginRight: '8px', fontSize: '16px' }} />
                <strong style={{ flex: 1, textDecoration: isOff ? 'line-through' : 'none' }}>{title}</strong>
                {onToggle && (
                    <span style={{ display: 'inline-flex', marginRight: '10px' }}>
                        <FormToggle
                            checked={!isOff}
                            onChange={onToggle}
                            /* translators: %s: submit action name */
                            aria-label={sprintf(isOff ? __('Turn %s on', 'craftforms') : __('Turn %s off', 'craftforms'), title)}
                        />
                    </span>
                )}
                <span style={{
                    fontSize: '12px',
                    color: 'var(--cf-text-muted, #50575e)',
                    marginRight: '8px'
                }}>
                    #{action.order}
                </span>
            </div>

            <div style={{
                fontSize: '12px',
                color: 'var(--cf-text-muted, #50575e)',
                marginBottom: '8px',
                wordBreak: 'break-word'
            }}>
                {isOff && (
                    <div style={{ marginBottom: '4px', fontWeight: 600 }}>
                        {__('Off: skipped when the form is sent.', 'craftforms')}
                    </div>
                )}
                {unavailable
                    ? __('Not available on this site — this action is skipped when the form is submitted. You can remove it.', 'craftforms')
                    : getSettingsSummary()}
                {action.settings?.run_if?.field && (
                    <div style={{ marginTop: '4px' }}>
                        {sprintf(
                            /* translators: 1: form field name, 2: value */
                            __('Runs only if %1$s is %2$s', 'craftforms'),
                            action.settings.run_if.field,
                            action.settings.run_if.value === '__any__' ? __('(any value)', 'craftforms')
                                : action.settings.run_if.value === '__empty__' ? __('(empty)', 'craftforms')
                                : action.settings.run_if.value
                        )}
                    </div>
                )}
            </div>

            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                <Button
                    variant="secondary"
                    size="small"
                    onClick={onEdit}
                    /* translators: %s: submit action name */
                    aria-label={sprintf(__('Edit %s', 'craftforms'), title)}
                >
                    {__('Edit', 'craftforms')}
                </Button>

                <Button
                    isDestructive
                    variant="secondary"
                    size="small"
                    onClick={onRemove}
                    /* translators: %s: submit action name */
                    aria-label={sprintf(__('Remove %s', 'craftforms'), title)}
                >
                    {__('Remove', 'craftforms')}
                </Button>

                <div style={{ marginLeft: 'auto', display: 'flex', gap: '4px' }}>
                    <Button
                        variant="secondary"
                        size="small"
                        icon="arrow-up-alt2"
                        onClick={onMoveUp}
                        disabled={!canMoveUp}
                        /* translators: %s: submit action name */
                        label={sprintf(__('Move %s up', 'craftforms'), title)}
                    />
                    <Button
                        variant="secondary"
                        size="small"
                        icon="arrow-down-alt2"
                        onClick={onMoveDown}
                        disabled={!canMoveDown}
                        /* translators: %s: submit action name */
                        label={sprintf(__('Move %s down', 'craftforms'), title)}
                    />
                </div>
            </div>
        </div>
    );
};

export default ActionItem;
