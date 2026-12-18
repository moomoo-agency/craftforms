import { registerPlugin } from '@wordpress/plugins';
import { PluginDocumentSettingPanel } from '@wordpress/edit-post';
import { TextareaControl, Button, Spinner, ToggleControl, TextControl, CheckboxControl, Notice, SelectControl } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';
import { useMemo, useState, useEffect, useRef } from '@wordpress/element';
import domReady from '@wordpress/dom-ready';
import { initFieldNameDedup } from './field-name-dedup';
import apiFetch from '@wordpress/api-fetch';

import HideTitle from '../email-template-editor/hide-title';
import { showLockedFeatures } from '../shared/locked-features';
import LockedProBlocksNotice from './LockedProBlocksNotice';
import registerFormCheck from './form-check/form-check-sidebar';
import FieldRenameNotices from './form-check/FieldRenameNotices';
import ActionItem from '../blocks/form/components/ActionItem';
import ActionsLibraryModal from '../blocks/form/components/ActionsLibraryModal';
import ActionSettingsModal from '../blocks/form/components/ActionSettingsModal';
import Translations from './functionalities/Translations';
import { getProPanels, ProPanel } from './pro-panels';
import { FormStarterModal } from './form-starter-modal';
import GetHelpModal, { withFairUseLink } from './GetHelpModal';
import DynamicDataPicker from '../blocks/shared/components/DynamicDataPicker';
import { discoverFormFields, generateDynamicTagOptions, generateSmartVariableTagOptions } from '../blocks/shared/utils/field-discovery';
import { groupFlatTags } from '../blocks/shared/utils/dynamic-data-tokens';
import ExportPanel from './ExportPanel';
import FormPreviewMenuItem from './FormPreviewMenuItem';
import { describeAfterSubmit, afterSubmitFacts } from '../shared/after-submit';
import './form-editor.css';
import FULL_WIDTH_BUTTON_STYLE from '../shared/full-width-button-style';
import { getRoleChoices } from '../blocks/shared/components/RoleRulesEditor';
import AvailabilitySettings from './AvailabilitySettings';

/** The After Submission rule in words (shared/after-submit.js), kept next to its settings. */
function AfterSubmitSummary({ formMeta }) {
    const blocks = useSelect(select => select('core/block-editor').getBlocks(), []);
    const { text, warning } = describeAfterSubmit(afterSubmitFacts(blocks, formMeta));
    return (
        <>
            <p className="cf-after-submit__summary">{text}</p>
            {warning && (
                <Notice status="warning" isDismissible={false}>{warning}</Notice>
            )}
        </>
    );
}

/** The form's "Who can send this form" (Form_Access on the server). */
function AccessSettings({ access, onChange }) {
    const who = access.who || 'everyone';
    const roles = Array.isArray(access.roles) ? access.roles : [];
    const set = patch => onChange({ ...access, ...patch });
    // Real roles only: the pseudo-roles (@guest, @logged_in) are the options above.
    const roleChoices = getRoleChoices().filter(r => !String(r.value).startsWith('@'));
    return (
        <>
            <SelectControl
                __next40pxDefaultSize
                __nextHasNoMarginBottom
                label={__('Who can send it', 'craftforms')}
                value={who}
                options={[
                    { label: __('Everyone', 'craftforms'), value: 'everyone' },
                    { label: __('Logged-in users', 'craftforms'), value: 'logged_in' },
                    { label: __('Logged-in users with these roles', 'craftforms'), value: 'roles' },
                ]}
                onChange={value => set({ who: value })}
                help={__('Checked on the server for every submit. Others see a message in place of the form, with a Log in link for guests.', 'craftforms')}
            />
            {who === 'roles' && (
                <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                    {roleChoices.map(r => (
                        <CheckboxControl
                            key={r.value}
                            __nextHasNoMarginBottom
                            label={r.label}
                            checked={roles.includes(r.value)}
                            onChange={checked => set({ roles: checked ? [...roles, r.value] : roles.filter(x => x !== r.value) })}
                        />
                    ))}
                    {!roles.length && (
                        <Notice status="warning" isDismissible={false}>{__('Choose at least one role, or nobody can send the form.', 'craftforms')}</Notice>
                    )}
                </div>
            )}
            {who !== 'everyone' && (
                <TextControl
                    __next40pxDefaultSize
                    __nextHasNoMarginBottom
                    label={__('Message for everyone else', 'craftforms')}
                    placeholder={__('Please log in to use this form.', 'craftforms')}
                    value={access.message || ''}
                    onChange={value => set({ message: value })}
                />
            )}
        </>
    );
}

// Redirect URL is resolved client-side (craftforms-form.js), so it takes the
// same LIVE {{field.*}}/{{form.*}} tokens as a dynamic label — not the server
// {{post.*}}/{{site.*}} namespaces used elsewhere in this picker family.
const REDIRECT_URL_FORM_TAGS = [
    { value: '{{form.price}}', label: __('Form price', 'craftforms'), category: 'form' },
    { value: '{{form.currency}}', label: __('Form currency', 'craftforms'), category: 'form' },
];

// A "-field" wrapper (e.g. text-input-field) and its own nested bare child
// (e.g. text-input) both carry the same field `name` — form field names are
// unique per form, so collapse to one entry per name, preferring whichever
// copy has a real label over one that just fell back to the raw name.
const dedupeFieldsByName = (fields) => {
    const byName = new Map();
    fields.forEach((field) => {
        const existing = byName.get(field.name);
        const hasRealLabel = field.label && field.label !== field.name;
        if (!existing || (existing.label === existing.name && hasRealLabel)) {
            byName.set(field.name, field);
        }
    });
    return Array.from(byName.values());
};

// Sanitize REST name to match WordPress sanitize_key() behavior
const sanitizeRestName = (value) => {
    return value
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9\-_]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
};

const FormEditor = () => {
    const { formMeta, craftformsFormUuid, postType, formFields, formSections, postId } = useSelect((select) => {
        const { getEditedPostAttribute, getCurrentPostType, getCurrentPostId } = select('core/editor');
        const postMeta = getEditedPostAttribute('meta');

        // Try multiple sources for form data
        let formData = {};
        if (postMeta?._craftforms_form_meta) {
            try {
                formData = typeof postMeta._craftforms_form_meta === 'string'
                    ? JSON.parse(postMeta._craftforms_form_meta)
                    : postMeta._craftforms_form_meta;
            } catch (e) {
                formData = {};
            }
        }

        // Fallback to window.craftformsFormData
        if (!formData.rest_name && window.craftformsFormData?.rest_name) {
            formData.rest_name = window.craftformsFormData.rest_name;
        }

        // Discover named field blocks
        const fieldTypes = [
            'craftforms/text-input-field',
            'craftforms/text-input', // "Text Input (Simple)" — the only field block usable standalone (no "-field" wrapper)
            'craftforms/checkboxes-field',
            'craftforms/select-field',
            'craftforms/radio-field',
            'craftforms/textarea-field',
            'craftforms/booking-datepicker-field',
            'craftforms/file-field',
            'craftforms/color-picker-field',
            'craftforms/range-slider-field',
            'craftforms/signature-field',
        'craftforms/consent-field',
        ];
        const discovered = [];
        // Sections (craftforms/section): Field Conditions can target them as a whole.
        // `repeater`: the Repeater a field sits in ({ name, label }); Field Conditions
        // check such a field row by row.
        const sections = [];
        const walk = (blockList, repeater = null) => blockList.forEach(block => {
            if (block.name === 'craftforms/section' && block.attributes.name) {
                sections.push({ name: block.attributes.name, label: block.attributes.legend || block.attributes.name });
            }
            if (fieldTypes.includes(block.name) && block.attributes.name) {
                discovered.push({
                    repeater,
                    name: block.attributes.name,
                    label: block.attributes.label || block.attributes.name,
                    type: block.name,
                    inputType: block.attributes.type || null,
                    // color-picker-field stores its choices as a flat hex-string array
                    // ("swatches"), not {label,value} pairs — normalize so it can use
                    // the same chip-based value picker as select/radio/checkboxes.
                    options: block.attributes.options
                        || (block.attributes.swatches || []).map(c => ({ label: c, value: c }))
                        || [],
                    bookingType: block.attributes.bookingType || null,
                    // Multi-select holds a list, like a checkbox group — conditions compare it
                    // with includes(), see isMultiValueField() in ConditionalLogicModal.
                    multiple: !!block.attributes.multiple,
                });
            }
            const inRepeater = block.name === 'craftforms/repeater-field' && block.attributes.name
                ? { name: block.attributes.name, label: block.attributes.label || block.attributes.name }
                : repeater;
            walk(block.innerBlocks || [], inRepeater);
        });
        walk(select('core/block-editor').getBlocks());

        return {
            formMeta: formData,
            craftformsFormUuid: window.craftformsFormUuid || postMeta?._craftforms_form_uuid || '',
            postType: getCurrentPostType(),
            formFields: dedupeFieldsByName(discovered),
            formSections: sections,
            postId: getCurrentPostId()
        };
    }, []);

    // Find craftforms/form block for the starter modal
    const { formClientId, formHasInnerBlocks, isBlankForm } = useSelect((select) => {
        const blocks = select('core/block-editor').getBlocks();
        const formBlock = blocks.find(b => b.name === 'craftforms/form');
        const editor = select('core/editor');
        return {
            formClientId:       formBlock?.clientId,
            formHasInnerBlocks: (formBlock?.innerBlocks?.length || 0) > 0,
            // Judge "blank" from the saved post, not the block tree: while the editor is
            // still loading an existing form, its form block briefly has no inner blocks.
            isBlankForm:        editor.isEditedPostNew() || !(editor.getCurrentPostAttribute('content') || '').trim(),
        };
    }, []);

    const formStarterStorageKey = postId ? `craftforms_form_starter_dismissed_${postId}` : null;
    const [isStarterModalOpen, setIsStarterModalOpen] = useState(false);
    const hasAutoShownRef = useRef(false);

    // Auto-show starter modal for a new/empty form whose form block has no inner blocks
    useEffect(() => {
        if (
            !hasAutoShownRef.current &&
            formClientId &&
            isBlankForm &&
            !formHasInnerBlocks &&
            formStarterStorageKey &&
            localStorage.getItem(formStarterStorageKey) !== '1'
        ) {
            setIsStarterModalOpen(true);
            hasAutoShownRef.current = true;
        }
    }, [formClientId, formHasInnerBlocks, isBlankForm, formStarterStorageKey]);

    const closeStarterModal = () => {
        setIsStarterModalOpen(false);
        if (formStarterStorageKey) {
            localStorage.setItem(formStarterStorageKey, '1');
        }
    };

    // Dispatch function for updating post meta
    // IMPORTANT: Must be called before any conditional returns (React Rules of Hooks)
    const { editPost } = useDispatch('core/editor');
    const { createNotice } = useDispatch('core/notices');

    // Return null if wrong post type
    if (postType !== 'craftforms_form') {
        return null;
    }

    // Pass an object to update several keys in one write (separate calls would
    // each spread the same stale formMeta and drop the earlier key).
    const updateFormMeta = (key, value) => {
        const newFormMeta = key && typeof key === 'object'
            ? { ...formMeta, ...key }
            : { ...formMeta, [key]: value };

        const metaUpdate = {
            _craftforms_form_meta: newFormMeta
        };

        // Also update the separate rest_name meta for database queries
        if (key === 'rest_name') {
            metaUpdate._craftforms_rest_name = value;
        }

        editPost({ meta: metaUpdate });
    };

    // Submit Actions state management
    const [actionsSchema, setActionsSchema] = useState({});
    const [loadingActions, setLoadingActions] = useState(true);
    const [showLibraryModal, setShowLibraryModal] = useState(false);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [editingAction, setEditingAction] = useState(null);
    const [editingIndex, setEditingIndex] = useState(null);
    const [showGetHelpModal, setShowGetHelpModal] = useState(false);
    const setupOffer = window.craftformsBlocksData?.setupOffer || 'paid';
    // PRO panels (pro-panels.js): registered by build/pro/form-editor.js, if this package has it.
    const [proPanels] = useState(getProPanels);

    const handleSaveSubmissionSettings = (newMeta) => {
        const metaUpdate = { _craftforms_form_meta: newMeta };
        if (newMeta.rest_name !== formMeta.rest_name) {
            metaUpdate._craftforms_rest_name = newMeta.rest_name || '';
        }
        editPost({ meta: metaUpdate });
    };

    // Get current submit actions from form meta
    const submitActions = formMeta.submitActions || [];

    // Fetch actions schema on mount
    useEffect(() => {
        const fetchSchema = async () => {
            try {
                const response = await wp.apiFetch({
                    path: '/craftforms/v1/submit-actions/schema'
                });
                setActionsSchema(response);
            } catch (error) {
                console.error('Error fetching actions schema:', error);
            } finally {
                setLoadingActions(false);
            }
        };
        fetchSchema();
    }, []);

    // Submit Actions handlers
    const handleAddNew = () => {
        setShowLibraryModal(true);
    };

    const handleSelectAction = (actionType) => {
        setEditingAction({ type: actionType, settings: {} });
        setEditingIndex(null);
        setShowLibraryModal(false);
        setShowSettingsModal(true);
    };

    const handleEditAction = (action, index) => {
        setEditingAction(action);
        setEditingIndex(index);
        setShowSettingsModal(true);
    };

    const handleSaveAction = (settings) => {
        const newActions = [...submitActions];

        if (editingIndex !== null) {
            // Update existing
            newActions[editingIndex] = {
                ...newActions[editingIndex],
                settings
            };
        } else {
            // Add new
            newActions.push({
                id: generateUUID(),
                type: editingAction.type,
                order: newActions.length + 1,
                settings
            });
        }

        updateFormMeta('submitActions', newActions);
        setShowSettingsModal(false);
        setEditingAction(null);
        setEditingIndex(null);
    };

    // On/off: an action that is off stays in the list and is skipped when the form is sent.
    const handleToggleAction = (index) => {
        const newActions = submitActions.map((action, i) => (
            i === index ? { ...action, enabled: false === action.enabled } : action
        ));
        updateFormMeta('submitActions', newActions);
    };

    const handleRemoveAction = (index) => {
        const newActions = submitActions.filter((_, i) => i !== index);
        // Reorder
        newActions.forEach((action, i) => {
            action.order = i + 1;
        });
        updateFormMeta('submitActions', newActions);
    };

    const handleMoveAction = (index, direction) => {
        const newIndex = direction === 'up' ? index - 1 : index + 1;
        if (newIndex < 0 || newIndex >= submitActions.length) return;

        const newActions = [...submitActions];
        [newActions[index], newActions[newIndex]] = [newActions[newIndex], newActions[index]];

        // Update order
        newActions.forEach((action, i) => {
            action.order = i + 1;
        });

        updateFormMeta('submitActions', newActions);
    };

    // Calculate the craftforms key (rest_name or uuid)
    const craftformsKey = useMemo(() => {
        if (formMeta.rest_name) {
            return formMeta.rest_name;
        } else if (craftformsFormUuid) {
            return craftformsFormUuid;
        } else {
            return '';
        }
    }, [formMeta.rest_name, craftformsFormUuid]);

    // Calculate the submission URL
    const submissionUrl = useMemo(() => {
        // Check for custom form action first
        if (formMeta.customFormAction && formMeta.formAction) {
            return formMeta.formAction;
        }

        if (craftformsKey) {
            const baseUrl = window.craftformsBlocksData?.rest_url || window.location.origin + '/wp-json/';
            return `${baseUrl}craftforms/v1/submit/${craftformsKey}`;
        }
        return '';
    }, [craftformsKey, formMeta.customFormAction, formMeta.formAction]);

    const proPanelProps = {
        panels: proPanels,
        formMeta,
        editPost,
        updateFormMeta,
        formFields,
        formSections,
        postId,
        onSaveSubmissionSettings: handleSaveSubmissionSettings,
    };

    return (
        <>
            <HideTitle />

            <PluginDocumentSettingPanel
                name="craftforms-form-general"
                title={__('General', 'craftforms')}
                className="craftforms-form-general-panel"
            >
                <TextareaControl
                    label={__('Description', 'craftforms')}
                    value={formMeta.description || ''}
                    onChange={(value) => updateFormMeta('description', value)}
                    help={__('Enter a description for this form', 'craftforms')}
                />
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-form-submit-actions"
                title={__('Submit Actions', 'craftforms')}
                className="craftforms-form-submit-actions-panel"
                initialOpen={false}
            >
                {loadingActions ? (
                    <div className="cf-panel-spinner">
                        <Spinner />
                    </div>
                ) : (
                    <>
                        <p className="cf-panel-description">
                            {__('Configure actions to execute when form is submitted. Actions run in order from top to bottom.', 'craftforms')}
                        </p>

                        {formMeta.flowId && formMeta.flowMode === 'replace' && window.craftformsBlocksData?.flows?.enabled && (
                            <p className="cf-panel-description cf-flow-replaced-note">
                                {__('The flow replaces these actions — they’re kept but don’t run. Automatic steps (order creation, add to cart) still run first.', 'craftforms')}
                            </p>
                        )}

                        <div className={formMeta.flowId && formMeta.flowMode === 'replace' && window.craftformsBlocksData?.flows?.enabled ? 'cf-actions-replaced' : ''}>
                        {submitActions.length === 0 ? (
                            <div className="cf-panel-empty-state">
                                {__('No actions configured yet', 'craftforms')}
                            </div>
                        ) : (
                            <div className="cf-panel-list">
                                {submitActions.map((action, index) => (
                                    <ActionItem
                                        key={action.id}
                                        action={action}
                                        index={index}
                                        actionsSchema={actionsSchema}
                                        onEdit={() => handleEditAction(action, index)}
                                        onRemove={() => handleRemoveAction(index)}
                                        onToggle={() => handleToggleAction(index)}
                                        onMoveUp={() => handleMoveAction(index, 'up')}
                                        onMoveDown={() => handleMoveAction(index, 'down')}
                                        canMoveUp={index > 0}
                                        canMoveDown={index < submitActions.length - 1}
                                    />
                                ))}
                            </div>
                        )}

                        <Button
                            variant="secondary"
                            onClick={handleAddNew}
                            className="cf-panel-btn-full"
                        >
                            {__('Add Action', 'craftforms')}
                        </Button>
                        </div>

                        {/* A flow runs after the actions above (or instead of them) — so it sits below them. */}
                        <ProPanel name="flowPicker" {...proPanelProps} />
                    </>
                )}
            </PluginDocumentSettingPanel>

            {/* Hosts where nobody logs in switch it off: `form_access` (2.5.4). */}
            {window.craftformsBlocksData?.featureFlags?.form_access !== false && <PluginDocumentSettingPanel
                name="craftforms-form-access"
                title={__('Who can send this form', 'craftforms')}
                className="craftforms-form-access-panel"
                initialOpen={false}
            >
                <AccessSettings
                    access={formMeta.access || {}}
                    onChange={(value) => updateFormMeta('access', value)}
                />
            </PluginDocumentSettingPanel>}

            <PluginDocumentSettingPanel
                name="craftforms-form-availability"
                title={__('Availability', 'craftforms')}
                className="craftforms-form-availability-panel"
                initialOpen={false}
            >
                <AvailabilitySettings
                    postId={postId}
                    availability={formMeta.availability || {}}
                    onChange={(value) => updateFormMeta('availability', value)}
                />
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-form-after-submit"
                title={__('After Submission', 'craftforms')}
                className="craftforms-form-after-submit-panel"
                initialOpen={false}
            >
                <TextareaControl
                    label={
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            {__('Redirect URL', 'craftforms')}
                            <DynamicDataPicker
                                label={__('Insert field or variable', 'craftforms')}
                                groups={[
                                    ...groupFlatTags([
                                        ...REDIRECT_URL_FORM_TAGS,
                                        // A redirect only ever fires after a successful submit, so
                                        // per-field error tokens (never populated at that point) are
                                        // excluded here — unlike the general Fields/Errors picker.
                                        ...generateDynamicTagOptions(discoverFormFields()).filter((tag) => tag.category !== 'error'),
                                    ]),
                                    // Built as its own always-present group (like the Dynamic
                                    // Validation expression picker) rather than folded into Fields
                                    // via groupFlatTags — which would drop the section entirely
                                    // when the form has no exposed Smart Variables yet.
                                    // Smart Variables are PRO: left out where locked features are hidden.
                                    ...(window.craftformsBlocksData?.features || showLockedFeatures() ? [{
                                        key: 'smartvars',
                                        label: __('Smart Variables', 'craftforms'),
                                        tokens: generateSmartVariableTagOptions(formMeta.transformations).map(({ value, label }) => ({ value, label })),
                                    }] : []),
                                ]}
                                onInsert={(token) => updateFormMeta('redirectUrl', (formMeta.redirectUrl || '') + token)}
                            />
                        </span>
                    }
                    value={formMeta.redirectUrl || ''}
                    onChange={(value) => updateFormMeta('redirectUrl', value)}
                    help={__('Redirect the browser to this URL after a successful submission, and after an online payment. Leave empty to show the Confirmation block or the notification message instead. Insert submitted values as {{field.name}}, e.g. https://example.com/thank-you?email={{field.email}}', 'craftforms')}
                    placeholder="https://example.com/thank-you"
                    rows={3}
                />
                <AfterSubmitSummary formMeta={formMeta} />
            </PluginDocumentSettingPanel>

            <ProPanel name="conditions" {...proPanelProps} />
            <ProPanel name="fieldLinks" {...proPanelProps} />
            <Translations />
            <ProPanel name="shareLink" {...proPanelProps} />

            <ProPanel name="smartVariables" {...proPanelProps} />
            <ProPanel name="pricing" {...proPanelProps} />

            {formClientId && (
                <PluginDocumentSettingPanel
                    name="craftforms-form-starters"
                    title={__('Starters & Import', 'craftforms')}
                    className="craftforms-form-starters-panel"
                    initialOpen={false}
                >
                    <Button
                        variant="secondary"
                        onClick={() => setIsStarterModalOpen(true)}
                        style={FULL_WIDTH_BUTTON_STYLE}
                    >
                        {__('Choose starter or import', 'craftforms')}
                    </Button>
                </PluginDocumentSettingPanel>
            )}

            <PluginDocumentSettingPanel
                name="craftforms-form-analytics"
                title={__('Track Submissions', 'craftforms')}
                className="craftforms-form-analytics-panel"
                initialOpen={false}
            >
                <div className="cf-panel-stack">
                <ToggleControl
                    label={__('Track submissions (Google Tag Manager / GA4)', 'craftforms')}
                    checked={formMeta.analyticsEnabled !== false}
                    onChange={(value) => updateFormMeta('analyticsEnabled', value)}
                    help={__('On a successful submission, pushes an event to the dataLayer for Google Tag Manager, and sends it to GA4 directly when a Google tag (gtag.js, e.g. Site Kit) is on the page.', 'craftforms')}
                    __nextHasNoMarginBottom
                />
                {formMeta.analyticsEnabled !== false && (
                    <div className="cf-panel-stack cf-panel-stack--group">
                        <TextControl
                            label={__('Event name', 'craftforms')}
                            value={formMeta.analyticsEvent || ''}
                            placeholder="craftforms_submit"
                            onChange={(value) => updateFormMeta('analyticsEvent', value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 40))}
                            help={__('Letters, numbers and underscores, starting with a letter. E.g. generate_lead to use GA4’s recommended lead event. Failed submissions send <name>_error to the dataLayer. Sent with form_id, form_name, submission_id and, for priced forms, value + currency.', 'craftforms')}
                            __nextHasNoMarginBottom
                        />
                        <CheckboxControl
                            label={__('Also send directly to GA4 via gtag()', 'craftforms')}
                            checked={formMeta.analyticsGtag !== false}
                            onChange={(value) => updateFormMeta('analyticsGtag', value)}
                            help={__('Untick if a GTM tag already forwards this event to GA4, so it isn’t counted twice.', 'craftforms')}
                            __nextHasNoMarginBottom
                        />
                        <CheckboxControl
                            label={__('Include field values in the dataLayer event', 'craftforms')}
                            checked={!!formMeta.analyticsFields}
                            onChange={(value) => updateFormMeta('analyticsFields', value)}
                            help={__('Off by default: submitted values are personal data, and Google’s terms forbid sending personal data to GA4. Never sent through gtag().', 'craftforms')}
                            __nextHasNoMarginBottom
                        />
                    </div>
                )}
                </div>
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-form-spam"
                title={__('Spam Protection', 'craftforms')}
                className="craftforms-form-spam-panel"
                initialOpen={false}
            >
                <div className="cf-panel-stack">
                    <p className="components-base-control__help" style={{ marginTop: 0 }}>
                        {__('Every form already has invisible checks: a hidden trap field, a time check and limits on how often one visitor can send.', 'craftforms')}
                    </p>
                    <ToggleControl
                        label={__('Cloudflare Turnstile', 'craftforms')}
                        checked={!!formMeta.turnstile}
                        onChange={(value) => updateFormMeta('turnstile', value)}
                        help={__('Adds Cloudflare’s check above the submit button. Most visitors pass without clicking anything. Free, with your own Cloudflare keys.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                    {!!formMeta.turnstile && !window.craftformsTurnstile?.configured && (
                        <Notice status="warning" isDismissible={false}>
                            {__('Not active yet: the site has no Turnstile keys.', 'craftforms')}{' '}
                            {window.craftformsTurnstile?.settingsUrl
                                ? <a href={window.craftformsTurnstile.settingsUrl} target="_blank" rel="noreferrer">{__('Add them in Settings → Spam Protection', 'craftforms')}</a>
                                : __('Ask an administrator to add them in Settings → Spam Protection.', 'craftforms')}
                        </Notice>
                    )}
                    {!!formMeta.turnstile && !!formMeta.allowExternalSubmissions && (
                        <Notice status="info" isDismissible={false}>
                            {__('This form takes submissions from other websites. Add those websites to the widget’s hostnames in Cloudflare. Apps or servers that post without a browser will be refused.', 'craftforms')}
                        </Notice>
                    )}
                </div>
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-form-export"
                title={__('Export', 'craftforms')}
                className="craftforms-form-export-panel"
                initialOpen={false}
            >
                <ExportPanel postId={postId} />
            </PluginDocumentSettingPanel>

            <ProPanel name="formCss" {...proPanelProps} />

            <PluginDocumentSettingPanel
                name="craftforms-form-submission-settings"
                title={__('Advanced Settings', 'craftforms')}
                className="craftforms-form-submission-settings-panel"
                initialOpen={false}
            >
                <p className="cf-panel-description">
                    {__('Submission URL: ', 'craftforms')}
                    <code className="cf-panel-code-url">{submissionUrl}</code>
                </p>
                <ProPanel name="submissionSettings" {...proPanelProps} />
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-form-get-help"
                title={setupOffer === 'free' ? __('Free form setup', 'craftforms') : __('Need Help?', 'craftforms')}
                className="craftforms-form-get-help-panel"
                initialOpen={false}
            >
                <div className="cf-get-help-panel">
                    {setupOffer === 'free' ? (
                        <>
                            <p className="cf-get-help-panel__title">
                                {__('We’ll build this form for you', 'craftforms')}
                            </p>
                            <p className="cf-get-help-panel__text">
                                {withFairUseLink(__('Included with your PRO license (<a>fair use</a>). Tell us what the form should do (fields, conditional logic, price calculations) and we’ll set it up for you, free.', 'craftforms'))}
                            </p>
                            <Button
                                variant="primary"
                                onClick={() => setShowGetHelpModal(true)}
                                className="cf-get-help-panel__btn"
                            >
                                {__('Request free setup', 'craftforms')}
                            </Button>
                        </>
                    ) : setupOffer === 'upgrade' ? (
                        <>
                            <p className="cf-get-help-panel__title">
                                {__('Get Your Form Built by Experts', 'craftforms')}
                            </p>
                            <p className="cf-get-help-panel__text">
                                {withFairUseLink(__('Price calculations, conditional logic or tricky field setup? We’ll configure your form for you. Free with PRO (<a>fair use</a>), or from €35 as a one-off.', 'craftforms'))}
                            </p>
                            <Button
                                variant="primary"
                                href={window.craftformsBlocksData?.upgradeUrl || '#'}
                                target="_blank"
                                className="cf-get-help-panel__btn"
                            >
                                {__('Upgrade for free setup', 'craftforms')}
                            </Button>
                            <Button
                                variant="link"
                                onClick={() => setShowGetHelpModal(true)}
                                className="cf-get-help-panel__link"
                            >
                                {__('Request a one-off setup (from €35)', 'craftforms')}
                            </Button>
                        </>
                    ) : (
                        <>
                            <p className="cf-get-help-panel__title">
                                {__('Get Your Form Built by Experts', 'craftforms')}
                            </p>
                            <p className="cf-get-help-panel__text">
                                {__('Struggling with complex price calculations, conditional logic, or field setup? We\'ll configure your form for you — starting from €35.', 'craftforms')}
                            </p>
                            <Button
                                variant="primary"
                                onClick={() => setShowGetHelpModal(true)}
                                className="cf-get-help-panel__btn"
                            >
                                {__('Contact Us', 'craftforms')}
                            </Button>
                        </>
                    )}
                </div>
            </PluginDocumentSettingPanel>

            {/* Starter modal */}
            {isStarterModalOpen && formClientId && (
                <FormStarterModal
                    clientId={formClientId}
                    isOpen={isStarterModalOpen}
                    onClose={closeStarterModal}
                />
            )}

            {/* Modals */}
            <ActionsLibraryModal
                isOpen={showLibraryModal}
                onClose={() => setShowLibraryModal(false)}
                actionsSchema={Object.fromEntries(Object.entries(actionsSchema).filter(([, s]) => (s?.supported_triggers || ['form_submitted']).includes('form_submitted')))}
                onSelectAction={handleSelectAction}
            />

            <ActionSettingsModal
                isOpen={showSettingsModal}
                onClose={() => {
                    setShowSettingsModal(false);
                    setEditingAction(null);
                    setEditingIndex(null);
                }}
                action={editingAction}
                actionSchema={editingAction ? actionsSchema[editingAction.type] : null}
                onSave={handleSaveAction}
                isEditing={editingIndex !== null}
                formFields={formFields}
            />

            <GetHelpModal
                isOpen={showGetHelpModal}
                offer={setupOffer}
                onClose={() => setShowGetHelpModal(false)}
            />
        </>
    );
};

// Helper function to generate UUID
function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

// Register the plugin after DOM is ready and React is initialized
domReady(() => {
    initFieldNameDedup();
    registerPlugin('craftforms-form-editor', {
        render: FormEditor,
        icon: null
    });
    registerPlugin('craftforms-form-preview', {
        render: FormPreviewMenuItem,
        icon: null
    });
    registerPlugin('craftforms-locked-pro-blocks', {
        render: LockedProBlocksNotice,
        icon: null
    });
    // Check form (2.6.1): top bar icon + sidebar, replaces the 2.5.6 notices.
    registerFormCheck();
    registerPlugin('craftforms-field-rename', {
        render: FieldRenameNotices,
        icon: null
    });
});