import { Modal, Button, TextControl, TextareaControl, SelectControl, CheckboxControl, Spinner } from '@wordpress/components';
import { useState, useEffect } from '@wordpress/element';
import CfModalFooter, { useDiscardGuard } from '../../../shared/modal-footer';
import { __, sprintf } from '@wordpress/i18n';
import FieldMappingControl from './FieldMappingControl';
import { ConnectionControl, RemoteSelectControl, RunIfControl } from './integrations/controls';
import IntegrationMappingControl from './integrations/IntegrationMappingControl';
import ProIcon from '../../../icons/ProIcon';
import { showLockedFeatures } from '../../../shared/locked-features';
import DynamicDataPicker from '../../shared/components/DynamicDataPicker';
import { getServerTokenGroups, buildEmailFieldGroup, CUSTOM_NAMESPACE_OPTIONS, SERVER_TOKEN_GROUPS, isTokenNamespaceEnabled } from '../../shared/utils/dynamic-data-tokens';
import '../../../shared/settings-ui.css';

// Resolved by Abstract_Submit_Action::build_context() when the action actually runs (same
// resolver every submit action shares) — catalog/site/date, plus the submitted-field group
// built per-modal from this form's own fields. No 'post'/'term': at submit time there's no
// page being viewed, only the submission, so "which post" has no well-defined answer.
const SUBMIT_ACTION_SERVER_GROUPS = [
    ...getServerTokenGroups(['source', 'catalog', 'site']),
    // The logged-in submitter, resolved server-side (craftforms_submission_user()).
    // Empty for guests and for forms embedded on other sites — and left out where
    // the site withholds the namespace (merge_tags:user), as on a host whose forms
    // are only ever embedded.
    ...(isTokenNamespaceEnabled('user') ? [{
        ...SERVER_TOKEN_GROUPS.user,
        tokens: [
            ...SERVER_TOKEN_GROUPS.user.tokens,
            { label: 'Role', value: '{{user.role}}', hint: 'Primary role, e.g. customer. Empty for guests.' },
            { label: 'All roles', value: '{{user.roles}}', hint: 'Comma-separated.' },
            { label: 'Logged in (1/0)', value: '{{user.logged_in}}' },
        ],
    }] : []),
    ...getServerTokenGroups(['date']),
];

// These settings (custom SMTP, attach PDF/files, booking calendar invite) sit at the
// bottom of the email actions' schema and read as one cramped block at the default
// 8px field gap — group them with extra breathing room instead.
const SPACED_FIELD_IDS = new Set([
    'use_smtp',
    'smtp_server',
    'attach_pdf_templates',
    'attach_media_files',
    'skip_upload_attachments',
    'max_attachment_mb',
    'attach_booking_ics',
    'run_if',
]);

const isEmptyValue = (value) => value === undefined || value === null || value === ''
    || (Array.isArray(value) && value.length === 0);

/**
 * Map an `options_source` to the REST endpoint that lists its items and a
 * function that shapes the response into { label, value } option objects.
 *
 * CraftForms CPTs (PDF / email templates) are queried through the plugin's own
 * management endpoints rather than `/wp/v2/{cpt}`. Only **published** templates
 * are offered — a template must be explicitly published before it can be used by
 * a submit action — but the plugin endpoint is used (with `status=publish`) for a
 * consistent `{ID, post_title}` shape with the rest of the admin.
 */
export const resolveOptionsEndpoint = (source) => {
    switch (source) {
        case 'craftforms_smtp':
            return {
                path: '/craftforms/v1/smtp-servers?per_page=100',
                map: (items) => items.map(item => ({
                    label: item.title?.rendered || item.name || `#${item.id ?? item.ID}`,
                    value: (item.id ?? item.ID).toString(),
                })),
            };
        case 'craftforms_pdf':
            return {
                path: '/craftforms/v1/pdf-templates?per_page=100&status=publish',
                map: (items) => items.map(item => ({
                    label: item.post_title || `#${item.ID}`,
                    value: item.ID.toString(),
                })),
            };
        case 'craftforms_email':
            return {
                path: '/craftforms/v1/email-templates?per_page=100&status=publish',
                map: (items) => items.map(item => ({
                    label: item.post_title || `#${item.ID}`,
                    value: item.ID.toString(),
                })),
            };
        default:
            return {
                path: `/wp/v2/${source}?per_page=100`,
                map: (items) => items.map(item => ({
                    label: item.title?.rendered || item.name || `#${item.id}`,
                    value: item.id.toString(),
                })),
            };
    }
};

/**
 * Label with a red asterisk appended for required fields, so the requirement is
 * visible before the user hits Save (matches the inline validation message).
 */
const fieldLabel = (field) => (
    field.required
        ? (
            <>
                {field.label}
                <span className="cf-required-asterisk" style={{ color: 'var(--cf-danger, #b32d2e)', marginLeft: '2px' }} aria-hidden="true">*</span>
            </>
        )
        : field.label
);

const ActionSettingsModal = ({
    isOpen,
    onClose,
    action,
    actionSchema,
    onSave,
    isEditing,
    formFields = [],
}) => {
    const [settings, setSettings] = useState({});
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const [selectOptions, setSelectOptions] = useState({});
    const [loadingOptions, setLoadingOptions] = useState({});
    // Set by the user's own edits only — option loading fills defaults too,
    // and that must not count as an unsaved change.
    const [touched, setTouched] = useState(false);
    // The action whose saved settings are loaded. Fields render only after that: a
    // control that fills itself in on mount (Field Mapping's required rows) would
    // otherwise see the empty first render and overwrite the saved mappings.
    const [loadedFor, setLoadedFor] = useState(null);

    // Initialize settings when modal opens
    useEffect(() => {
        if (isOpen && action) {
            const initialSettings = {};

            if (actionSchema?.settings_schema) {
                actionSchema.settings_schema.forEach(field => {
                    if (action.settings?.[field.id] !== undefined) {
                        initialSettings[field.id] = action.settings[field.id];
                    } else if (field.default !== undefined) {
                        initialSettings[field.id] = field.default;
                    }
                });
            }

            setSettings(initialSettings);
            setErrors({});
            setTouched(false);
            setLoadedFor(action);
        } else if (!isOpen) {
            setLoadedFor(null);
        }
    }, [isOpen, action, actionSchema]);

    // Fetch options for select fields with options_source
    useEffect(() => {
        if (!isOpen || !actionSchema?.settings_schema) return;

        const selectFields = actionSchema.settings_schema.filter(
            field => (field.type === 'select' || field.type === 'pdf_multiselect') && field.options_source
        );

        // Fetch all options in parallel
        const fetchAllOptions = async () => {
            const fieldsToFetch = selectFields.filter(field => !selectOptions[field.id]);

            if (fieldsToFetch.length === 0) return;

            // Set all as loading
            const loadingState = {};
            fieldsToFetch.forEach(field => {
                loadingState[field.id] = true;
            });
            setLoadingOptions(loadingState);

            // Fetch all in parallel
            const fetchPromises = fieldsToFetch.map(async (field) => {
                try {
                    const { path, map } = resolveOptionsEndpoint(field.options_source);
                    const response = await wp.apiFetch({ path });
                    const options = map(Array.isArray(response) ? response : []);

                    return { fieldId: field.id, options, error: null };
                } catch (error) {
                    console.error(`Error fetching options for ${field.id}:`, error);
                    return { fieldId: field.id, options: [], error };
                }
            });

            // Wait for all fetches to complete
            const results = await Promise.all(fetchPromises);

            // Update state once with all results
            const newSelectOptions = {};
            const newLoadingOptions = {};

            results.forEach(result => {
                newSelectOptions[result.fieldId] = result.options;
                newLoadingOptions[result.fieldId] = false;
            });

            setSelectOptions(prev => ({ ...prev, ...newSelectOptions }));
            setLoadingOptions(newLoadingOptions);
        };

        fetchAllOptions();
    }, [isOpen, actionSchema, selectOptions]);

    const validateSettings = () => {
        const newErrors = {};

        if (!actionSchema?.settings_schema) return true;

        actionSchema.settings_schema.forEach(field => {
            if (field.required) {
                const value = settings[field.id];
                if (field.type === 'field_mapping') {
                    const mappings = Array.isArray(value) ? value : [];
                    const requiredFields = field.required_wp_fields || [];
                    const mappedWpFields = mappings.map(m => m.wpField);
                    const missingRequired = requiredFields.filter(wf => !mappedWpFields.includes(wf));
                    if (requiredFields.length > 0 && missingRequired.length > 0) {
                        newErrors[field.id] = __('Field mappings must include all required fields', 'craftforms');
                    }
                } else if (field.type === 'remote_field_mapping') {
                    const rows = Array.isArray(value) ? value : [];
                    // Update mode changes only what is mapped; the record's required fields are already set.
                    const missing = settings.record_mode === 'update' ? [] : rows.filter(r => r.required && !String(r.value || '').trim());
                    if (rows.length === 0) {
                        newErrors[field.id] = __('Map at least the required fields', 'craftforms');
                    } else if (missing.length) {
                        newErrors[field.id] = sprintf(
                            /* translators: %s: comma-separated field names */
                            __('Choose a source for: %s', 'craftforms'),
                            missing.map(r => r.label || r.target).join(', ')
                        );
                    }
                } else if (isEmptyValue(value)) {
                    newErrors[field.id] = __('This field is required', 'craftforms');
                }
            }
        });

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSave = () => {
        if (!validateSettings()) return;

        setSaving(true);
        // Simulate async operation
        setTimeout(() => {
            onSave(settings);
            setSaving(false);
        }, 100);
    };

    const handleSettingChange = (fieldId, value) => {
        setTouched(true);
        setSettings(prev => {
            const next = { ...prev, [fieldId]: value };
            // A new connection means a different account: its lists/audiences don't carry over.
            (actionSchema?.settings_schema || []).forEach(f => {
                if (f.type === 'remote_select' && (f.depends_on || []).includes(fieldId) && prev[fieldId] !== value) {
                    delete next[f.id];
                }
            });
            return next;
        });

        // Clear error for this field
        if (errors[fieldId]) {
            setErrors(prev => {
                const newErrors = { ...prev };
                delete newErrors[fieldId];
                return newErrors;
            });
        }
    };

    const shouldShowField = (field) => {
        if (!field.conditional) return true;

        // One condition, or a list that must all hold (e.g. "editing" and "chosen roles").
        const conditions = Array.isArray(field.conditional) ? field.conditional : [field.conditional];
        // A checkbox nobody has touched is unset, which a condition on `false` must match.
        return conditions.every(({ field: condField, value: condValue }) => (settings[condField] ?? false) === condValue);
    };

    const renderField = (field) => {
        if (!shouldShowField(field)) return null;

        const supportsPicker = field.supports_dynamic_data && (field.type === 'text' || field.type === 'textarea');

        const commonProps = {
            label: supportsPicker ? (
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    {fieldLabel(field)}
                    <DynamicDataPicker
                        groups={[...SUBMIT_ACTION_SERVER_GROUPS, buildEmailFieldGroup(formFields, { includeAll: !!field.supports_all_fields })]}
                        customNamespaces={CUSTOM_NAMESPACE_OPTIONS.submitAction}
                        onInsert={(token) => handleSettingChange(field.id, (settings[field.id] || '') + token)}
                    />
                </span>
            ) : fieldLabel(field),
            // A field that shouldn't hold a merge tag (e.g. From) says so once one is typed.
            help: field.warn_if_dynamic && String(settings[field.id] || '').includes('{{') ? (
                <>
                    {field.help}
                    <span className="cf-modal-field-warning" role="status"> {field.warn_if_dynamic}</span>
                </>
            ) : field.help,
            value: settings[field.id] || '',
            onChange: (value) => handleSettingChange(field.id, value)
        };

        switch (field.type) {
            case 'text':
                return (
                    <TextControl
                        key={field.id}
                        {...commonProps}
                        placeholder={field.placeholder}
                        className={errors[field.id] ? 'has-error' : ''}
                    />
                );

            case 'number':
                return (
                    <TextControl
                        key={field.id}
                        {...commonProps}
                        type="number"
                        min={0}
                        value={settings[field.id] ?? ''}
                        className={errors[field.id] ? 'has-error' : ''}
                    />
                );

            case 'textarea':
                return (
                    <TextareaControl
                        key={field.id}
                        {...commonProps}
                        rows={field.rows || 5}
                        placeholder={field.placeholder}
                        className={errors[field.id] ? 'has-error' : ''}
                    />
                );

            case 'checkbox':
                return (
                    <CheckboxControl
                        key={field.id}
                        label={fieldLabel(field)}
                        help={field.help}
                        checked={settings[field.id] || false}
                        onChange={(value) => handleSettingChange(field.id, value)}
                    />
                );

            case 'select':
                const options = field.options_source
                    ? selectOptions[field.id] || []
                    : field.options || [];

                return (
                    <SelectControl
                        key={field.id}
                        {...commonProps}
                        value={settings[field.id] || ''}
                        options={[
                            { label: __('Select...', 'craftforms'), value: '' },
                            ...options
                        ]}
                        disabled={loadingOptions[field.id]}
                        className={errors[field.id] ? 'has-error' : ''}
                    />
                );

            case 'info':
                return (
                    <div key={field.id} className="cf-modal-info-field">
                        <strong>{field.label}</strong>
                        <p className="cf-modal-info-field-text">
                            {field.value}
                        </p>
                    </div>
                );

            case 'pro_upgrade':
                // Locked features hidden (WordPress.org): an action this form already had
                // and this version can't run. Say so, without a PRO pitch.
                if (!showLockedFeatures()) {
                    return (
                        <p key={field.id} className="cf-modal-info-field-text">
                            {__('This action isn’t available in this version of CraftForms, so it doesn’t run. You can delete it from the form.', 'craftforms')}
                        </p>
                    );
                }
                return (
                    <div key={field.id} className="cf-modal-pro-upgrade">
                        <span className="cf-modal-pro-icon"><ProIcon width={32} height={32} /></span>
                        <h3 className="cf-modal-pro-heading">{__('PRO Feature', 'craftforms')}</h3>
                        <p className="cf-modal-pro-desc">
                            {`${actionSchema.title} ${__('is available in the PRO version of CraftForms.', 'craftforms')}`}
                        </p>
                        <a
                            href={window.craftformsBlocksData?.upgradeUrl || '#'}
                            className="components-button is-primary"
                            target="_blank"
                            rel="noreferrer"
                        >
                            {__('Upgrade to pro', 'craftforms')}
                        </a>
                    </div>
                );

            case 'connection':
                return (
                    <ConnectionControl
                        key={field.id}
                        field={field}
                        value={settings[field.id]}
                        onChange={(v) => handleSettingChange(field.id, v)}
                        hasError={!!errors[field.id]}
                    />
                );

            case 'remote_select':
                return (
                    <RemoteSelectControl
                        key={field.id}
                        field={field}
                        value={settings[field.id]}
                        connectionId={settings.connection}
                        settings={settings}
                        schema={actionSchema?.settings_schema || []}
                        onChange={(v) => handleSettingChange(field.id, v)}
                        hasError={!!errors[field.id]}
                    />
                );

            case 'remote_field_mapping': {
                const resources = {};
                (field.resource_ids || []).forEach(id => {
                    resources[id.replace(/^resource_/, '')] = settings[id] ?? '';
                });
                const waiting = (field.depends_on || []).filter(dep => isEmptyValue(settings[dep]));
                const ready = waiting.length === 0;
                const waitingFor = waiting.map(dep => actionSchema.settings_schema.find(f => f.id === dep)?.label || dep);
                return (
                    <IntegrationMappingControl
                        key={field.id}
                        field={field}
                        value={settings[field.id] || []}
                        onChange={(v) => handleSettingChange(field.id, v)}
                        formFields={formFields}
                        connectionId={settings.connection}
                        resources={resources}
                        ready={ready}
                        waitingFor={waitingFor}
                        tokenGroups={[...SUBMIT_ACTION_SERVER_GROUPS, buildEmailFieldGroup(formFields)]}
                        customNamespaces={CUSTOM_NAMESPACE_OPTIONS.submitAction}
                    />
                );
            }

            case 'run_if':
                return (
                    <RunIfControl
                        key={field.id}
                        field={field}
                        value={settings[field.id]}
                        onChange={(v) => handleSettingChange(field.id, v)}
                        formFields={formFields}
                    />
                );

            case 'field_mapping':
                return (
                    <FieldMappingControl
                        key={field.id}
                        label={fieldLabel(field)}
                        help={field.help}
                        value={settings[field.id] || []}
                        formFields={formFields}
                        wpUserFields={field.taxonomy_fields || field.wp_user_fields || []}
                        requiredMappings={(field.required_wp_fields || []).map(wf => ({
                            wpField: wf,
                            label: (field.wp_user_fields || []).find(f => f.value === wf)?.label || wf,
                        }))}
                        metaMode={field.meta_mode || false}
                        targetLabel={field.target_label || null}
                        onChange={(value) => handleSettingChange(field.id, value)}
                    />
                );

            case 'multiselect': {
                // A list of checkboxes over fixed options; saves the chosen values.
                const chosen = Array.isArray(settings[field.id]) ? settings[field.id].map(String) : [];
                return (
                    <div key={field.id} className="cf-modal-pdf-multiselect">
                        <span className="cf-inspector-label">{fieldLabel(field)}</span>
                        {field.help && <p className="cf-modal-info-field-text">{field.help}</p>}
                        {(field.options || []).map(opt => (
                            <CheckboxControl
                                key={opt.value}
                                label={opt.label}
                                checked={chosen.includes(String(opt.value))}
                                onChange={(checked) => handleSettingChange(field.id, checked
                                    ? [...new Set([...chosen, String(opt.value)])]
                                    : chosen.filter(v => v !== String(opt.value)))}
                            />
                        ))}
                    </div>
                );
            }

            case 'pdf_multiselect': {
                const pdfOptions = field.options_source
                    ? selectOptions[field.id] || []
                    : field.options || [];
                const selectedPdf = Array.isArray(settings[field.id])
                    ? settings[field.id].map(String)
                    : [];

                const togglePdf = (value, checked) => {
                    const next = checked
                        ? [...new Set([...selectedPdf, value])]
                        : selectedPdf.filter(v => v !== value);
                    handleSettingChange(field.id, next);
                };

                return (
                    <div key={field.id} className="cf-modal-pdf-multiselect">
                        <span className="cf-inspector-label">{fieldLabel(field)}</span>
                        {field.help && <p className="cf-modal-info-field-text">{field.help}</p>}
                        {loadingOptions[field.id] ? (
                            <Spinner />
                        ) : pdfOptions.length === 0 ? (
                            <p className="cf-modal-info-field-text">
                                {__('No PDF templates found. Create one under PDF Templates first.', 'craftforms')}
                            </p>
                        ) : (
                            pdfOptions.map(opt => (
                                <CheckboxControl
                                    key={opt.value}
                                    label={pdfOptions.filter(o => o.label === opt.label).length > 1
                                        /* translators: 1: PDF template title, 2: its ID. Shown when two templates share a title. */
                                        ? sprintf(__('%1$s (#%2$s)', 'craftforms'), opt.label, opt.value)
                                        : opt.label}
                                    checked={selectedPdf.includes(String(opt.value))}
                                    onChange={(checked) => togglePdf(String(opt.value), checked)}
                                />
                            ))
                        )}
                    </div>
                );
            }

            case 'media_files': {
                const files = Array.isArray(settings[field.id]) ? settings[field.id] : [];

                const openMedia = () => {
                    if (!window.wp || !wp.media) {
                        console.error('wp.media is not available');
                        return;
                    }
                    const frame = wp.media({
                        title: field.label || __('Select files', 'craftforms'),
                        multiple: 'add',
                        button: { text: __('Add to attachments', 'craftforms') },
                    });
                    frame.on('select', () => {
                        const selection = frame.state().get('selection').toJSON();
                        const picked = selection.map(a => ({
                            id: a.id,
                            name: a.filename || a.title || `#${a.id}`,
                        }));
                        const merged = [...files];
                        picked.forEach(p => {
                            if (!merged.find(f => f.id === p.id)) merged.push(p);
                        });
                        handleSettingChange(field.id, merged);
                    });
                    frame.open();
                };

                const removeFile = (id) => {
                    handleSettingChange(field.id, files.filter(f => f.id !== id));
                };

                return (
                    <div key={field.id} className="cf-modal-media-files">
                        <span className="cf-inspector-label">{fieldLabel(field)}</span>
                        {field.help && <p className="cf-modal-info-field-text">{field.help}</p>}
                        {files.length > 0 && (
                            <ul className="cf-modal-media-list">
                                {files.map(f => (
                                    <li key={f.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                                        <Button variant="tertiary" isDestructive size="small" onClick={() => removeFile(f.id)}>
                                            {__('Remove', 'craftforms')}
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <Button variant="secondary" onClick={openMedia}>
                            {__('Select files', 'craftforms')}
                        </Button>
                    </div>
                );
            }

            default:
                return null;
        }
    };

    // Render the flat settings_schema list, but pull consecutive SPACED_FIELD_IDS
    // fields out into their own gap:16px group instead of the default gap:8px flow.
    const renderSettingsFields = (fields) => {
        const elements = [];
        let buffer = [];

        const flushBuffer = () => {
            if (buffer.length) {
                elements.push(
                    <div className="cf-modal-settings-group" key={`spaced-group-${elements.length}`}>
                        {buffer}
                    </div>
                );
                buffer = [];
            }
        };

        fields.forEach((field) => {
            if (SPACED_FIELD_IDS.has(field.id)) {
                buffer.push(renderField(field));
            } else {
                flushBuffer();
                elements.push(renderField(field));
            }
        });
        flushBuffer();

        return elements;
    };

    const icon = actionSchema && actionSchema.icon || 'dashicons-admin-generic';

    // If schema contains a pro_upgrade placeholder the action is locked — Save makes no sense
    const isProLocked = actionSchema?.settings_schema?.some(f => f.type === 'pro_upgrade');

    // Check if any required field_mapping rows are unfilled
    const hasRequiredMappingErrors = (() => {
        for (const field of (actionSchema?.settings_schema || [])) {
            if (field.type !== 'field_mapping' || !field.required_wp_fields?.length) continue;
            const mappings = settings[field.id] || [];
            for (const requiredWpField of field.required_wp_fields) {
                const mapped = mappings.find(m => m.wpField === requiredWpField);
                if (!mapped) return true;
                const hasValue = mapped.useStatic
                    ? !!mapped.staticValue?.trim()
                    : !!mapped.formField;
                if (!hasValue) return true;
            }
        }
        return false;
    })();

    const guard = useDiscardGuard({ isDirty: !!isOpen && touched && !saving, onClose });

    if (!isOpen || !actionSchema) return null;

    return (
        <Modal
            title={isEditing ? __('Edit Action', 'craftforms') : __('Configure Action', 'craftforms')}
            onRequestClose={guard.requestClose}
            className="craftforms-action-settings-modal"
        >
            <div className="cf-modal-action-header">
                <div className="cf-modal-action-title-row">
                    <span className={`dashicons ${icon} cf-modal-action-icon`} />
                    <h3>{actionSchema.title}</h3>
                </div>
                <p className="cf-modal-action-desc">
                    {actionSchema.description}
                </p>
            </div>

            {actionSchema.settings_schema?.length === 0 ? (
                <div className="cf-modal-no-settings">
                    {__('This action has no configurable settings', 'craftforms')}
                </div>
            ) : (
                <div className="cf-modal-settings-fields">
                    {loadedFor === action && renderSettingsFields(actionSchema.settings_schema || [])}
                </div>
            )}

            {Object.keys(errors).length > 0 && (
                <div className="cf-modal-errors">
                    <strong>{__('Please fix the following errors:', 'craftforms')}</strong>
                    <ul className="cf-modal-error-list">
                        {Object.entries(errors).map(([field, error]) => (
                            <li key={field}>{error}</li>
                        ))}
                    </ul>
                </div>
            )}

            <CfModalFooter
                guard={guard}
                onCancel={guard.requestClose}
                cancelDisabled={saving}
                onConfirm={handleSave}
                confirmDisabled={isProLocked || hasRequiredMappingErrors}
                confirmTitle={hasRequiredMappingErrors ? __('Fill in all required field mappings to save.', 'craftforms') : undefined}
                isBusy={saving}
                confirmLabel={saving ? __('Saving...', 'craftforms') : __('Save', 'craftforms')}
            />
        </Modal>
    );
};

export default ActionSettingsModal;
