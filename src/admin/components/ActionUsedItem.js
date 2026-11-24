import { useState, useEffect } from '@wordpress/element';

const { __ } = wp.i18n;

const ActionUsedItem = ({ action, actionsSchema }) => {
    const schema = actionsSchema[action.type] || {};
    const title = schema.title || action.type;
    const [postTitles, setPostTitles] = useState({});
    const [loadingTitles, setLoadingTitles] = useState(true);

    // Fetch post titles for settings that reference posts
    useEffect(() => {
        const fetchPostTitles = async () => {
            const { settings = {} } = action;
            const settingsSchema = schema.settings_schema || [];

            // Find all settings that reference posts (have options_source)
            const postReferences = [];
            settingsSchema.forEach(field => {
                const value = settings[field.id];
                if (field.options_source && value && typeof value === 'string') {
                    postReferences.push({
                        fieldId: field.id,
                        postId: value,
                        postType: field.options_source
                    });
                }
            });

            if (postReferences.length === 0) {
                setLoadingTitles(false);
                return;
            }

            // Fetch all post titles
            const titles = {};
            await Promise.all(
                postReferences.map(async ({ fieldId, postId, postType }) => {
                    try {
                        let post;
                        if (postType === 'craftforms_email') {
                            // Email templates use standard WordPress REST API
                            post = await wp.apiFetch({
                                path: `/wp/v2/craftforms_email/${postId}`
                            });
                            titles[fieldId] = post.title?.rendered || postId;
                        } else if (postType === 'craftforms_smtp') {
                            // SMTP servers use custom REST API endpoint
                            post = await wp.apiFetch({
                                path: `/craftforms/v1/smtp-servers/${postId}`
                            });
                            titles[fieldId] = post.name || postId;
                        } else {
                            // Generic fallback for other post types
                            post = await wp.apiFetch({
                                path: `/wp/v2/${postType}/${postId}`
                            });
                            titles[fieldId] = post.title?.rendered || postId;
                        }
                    } catch (error) {
                        console.error(`Error fetching post ${postId}:`, error);
                        titles[fieldId] = postId; // Fallback to ID if fetch fails
                    }
                })
            );

            setPostTitles(titles);
            setLoadingTitles(false);
        };

        fetchPostTitles();
    }, [action, schema.settings_schema]);

    // Get summary of settings for display: the first 2 non-empty settings, then, for
    // actions that send email, how it is sent (SMTP server or the site's own mail) and
    // its language when it isn't the site's.
    const getSettingsSummary = () => {
        const { settings = {} } = action;
        const settingsSchema = schema.settings_schema || [];
        const sendsMail = settingsSchema.some(field => field.id === 'use_smtp');

        // Create a map of field IDs to labels and options_source
        const fieldLabels = {};
        const fieldOptionsSource = {};
        settingsSchema.forEach(field => {
            fieldLabels[field.id] = field.label;
            if (field.options_source) {
                fieldOptionsSource[field.id] = field.options_source;
            }
        });

        const settingsArray = Object.entries(settings)
            .filter(([key, value]) => {
                // Filter out empty values and internal flags like use_smtp; the SMTP
                // server and language get their own lines below.
                if (!value || key === 'use_smtp') return false;
                // Never a secret, even if one reaches the list (the server leaves them out).
                if (key === 'secret_key' || settingsSchema.find((f) => f.id === key)?.type === 'password') return false;
                if (sendsMail && (key === 'smtp_server' || key === 'language')) return false;
                // Filter out boolean false values
                if (value === false) return false;
                // Filter out arrays/objects (e.g. field_mapping) — not renderable as text
                if (typeof value === 'object') return false;
                return true;
            })
            .slice(0, 2);

        const extra = [];
        if (sendsMail) {
            const viaSmtp = settings.use_smtp && settings.smtp_server;
            extra.push(['__sent_via', viaSmtp
                ? (postTitles.smtp_server || (loadingTitles ? __('Loading...', 'craftforms') : settings.smtp_server))
                : __('Site default mail', 'craftforms')]);
            if (settings.language && settings.language !== 'site') {
                const field = settingsSchema.find(f => f.id === 'language');
                const option = (field?.options || []).find(o => o.value === settings.language);
                extra.push(['__language', (option?.label || settings.language).replace(/\s*\(.*\)$/, '')]);
            }
        }
        const extraLabels = {
            __sent_via: __('Sent via', 'craftforms'),
            __language: __('Language', 'craftforms'),
        };

        if (settingsArray.length === 0 && extra.length === 0) {
            return null;
        }

        return [...settingsArray, ...extra].map(([key, value]) => {
            if (extraLabels[key]) {
                return (
                    <div key={key} className="craftforms-action-item__setting">
                        <span className="craftforms-action-item__setting-label">{extraLabels[key]}:</span> {value}
                    </div>
                );
            }
            const label = fieldLabels[key] || key;
            let displayValue = value;

            // If this field references a post and we have the title, use it
            if (fieldOptionsSource[key] && postTitles[key]) {
                displayValue = postTitles[key];
            } else if (fieldOptionsSource[key] && loadingTitles) {
                displayValue = __('Loading...', 'craftforms');
            }

            // Truncate long strings
            if (typeof displayValue === 'string' && displayValue.length > 40) {
                displayValue = displayValue.substring(0, 37) + '...';
            }

            // Format boolean values
            if (typeof displayValue === 'boolean') {
                displayValue = displayValue ? __('Yes', 'craftforms') : __('No', 'craftforms');
            }

            return (
                <div key={key} className="craftforms-action-item__setting">
                    <span className="craftforms-action-item__setting-label">{label}:</span> {displayValue}
                </div>
            );
        });
    };

    const settingsSummary = getSettingsSummary();

    return (
        <div className="craftforms-action-item">
            <div className={`craftforms-action-item__title ${settingsSummary ? 'craftforms-action-item__title--with-settings' : ''}`}>
                {title}
            </div>
            {settingsSummary}
        </div>
    );
};

const ActionsUsedCell = ({ actions = [], actionsSchema = {} }) => {
    if (!actions || actions.length === 0) {
        return (
            <div className="craftforms-actions-used__empty">
                {__('No actions configured', 'craftforms')}
            </div>
        );
    }

    // Sort actions by order
    const sortedActions = [...actions].sort((a, b) => (a.order || 0) - (b.order || 0));

    return (
        <div className="craftforms-actions-used">
            {sortedActions.map((action) => (
                <ActionUsedItem
                    key={action.id}
                    action={action}
                    actionsSchema={actionsSchema}
                />
            ))}
        </div>
    );
};

export default ActionsUsedCell;