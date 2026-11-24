/**
 * The form editor's PRO panels: an extension point and the Free version's stand-ins.
 *
 * The free form editor has no PRO code. The PRO package adds its panels with
 *
 *     addFilter('craftforms.formEditor.proPanels', 'my/ns', (panels) => ({ ...panels, conditions: MyPanel }));
 *
 * from a script that loads after this one (build/pro/form-editor.js). The form
 * editor renders each key in its own place in the sidebar, with these props:
 * { formMeta, editPost, updateFormMeta, formFields, postId, onSaveSubmissionSettings }.
 *
 * Keys: conditions, fieldLinks, shareLink, smartVariables, pricing, formCss,
 * submissionSettings (inside Advanced Settings), flowPicker (inside Submit Actions). A key nobody filled in renders
 * the stand-in below: what the feature does, as a locked upsell (nothing where
 * locked features are hidden, as in the WordPress.org package).
 */
import { PluginDocumentSettingPanel } from '@wordpress/edit-post';
import { applyFilters } from '@wordpress/hooks';
import { __, _n, sprintf } from '@wordpress/i18n';

import LockedFeature from './components/LockedFeature';
import { showLockedFeatures } from '../shared/locked-features';

/** The PRO panels registered on this page (read once, on the first render). */
export function getProPanels() {
    return applyFilters('craftforms.formEditor.proPanels', {}) || {};
}

const LockedPanel = ({ name, title, children }) => (showLockedFeatures() ? (
    <PluginDocumentSettingPanel name={name} title={title} className={`${name}-panel`} initialOpen={false}>
        {children}
    </PluginDocumentSettingPanel>
) : null);

const LOCKED = {
    conditions: ({ formMeta }) => (
        <LockedPanel name="craftforms-form-conditions" title={__('Field Conditions', 'craftforms')}>
            <LockedFeature
                value={__('Show or hide fields based on what the visitor picks.', 'craftforms')}
                example={__('Show “Delivery address” only when Delivery is Yes.', 'craftforms')}
                existing={(formMeta.conditionalLogicRules || []).length ? {
                    text: sprintf(
                        /* translators: %d: number of field condition rules */
                        _n('This form has %d field condition. It doesn’t run on the Free version, so every field shows.', 'This form has %d field conditions. They don’t run on the Free version, so every field shows.', (formMeta.conditionalLogicRules || []).length, 'craftforms'),
                        (formMeta.conditionalLogicRules || []).length
                    ),
                } : null}
            />
        </LockedPanel>
    ),
    fieldLinks: ({ formMeta }) => {
        const links = formMeta.fieldLinks || [];
        return (
            <LockedPanel name="craftforms-form-field-links" title={__('Field Links', 'craftforms')}>
                <LockedFeature
                    value={__('Change a field automatically when another one changes.', 'craftforms')}
                    example={__('Set “Check-out” to the day after “Check-in”.', 'craftforms')}
                    existing={links.length ? {
                        text: sprintf(
                            /* translators: %d: number of field links */
                            _n('This form has %d field link. It doesn’t run on the Free version.', 'This form has %d field links. They don’t run on the Free version.', links.length, 'craftforms'),
                            links.length
                        ),
                    } : null}
                />
            </LockedPanel>
        );
    },
    shareLink: () => (
        <LockedPanel name="craftforms-share-link" title={__('Full-screen link', 'craftforms')}>
            <LockedFeature
                value={__('Give the form its own full-screen page, without the theme, to share as a link or a QR code.', 'craftforms')}
                example={__('yoursite.com/f/quote — a conversational quote form that fills the screen.', 'craftforms')}
            />
        </LockedPanel>
    ),
    smartVariables: ({ formMeta }) => {
        const vars = formMeta.transformations || [];
        return (
            <LockedPanel name="craftforms-form-transformations" title={__('Smart Variables', 'craftforms')}>
                <LockedFeature
                    value={__('Name a value once and reuse it in prices and messages.', 'craftforms')}
                    example={__('“size_price” is 35 for Small and 60 for Large.', 'craftforms')}
                    existing={vars.length ? {
                        text: sprintf(
                            /* translators: %d: number of smart variables */
                            _n('This form has %d smart variable. It isn’t calculated on the Free version.', 'This form has %d smart variables. They aren’t calculated on the Free version.', vars.length, 'craftforms'),
                            vars.length
                        ),
                        code: vars.map((v) => v.name).filter(Boolean).join(', '),
                    } : null}
                />
            </LockedPanel>
        );
    },
    pricing: ({ formMeta }) => (
        <LockedPanel name="craftforms-price-formula" title={__('Pricing', 'craftforms')}>
            <LockedFeature
                value={__('Calculate a total from the visitor’s choices and show it as they fill in the form.', 'craftforms')}
                example={__('width × height × 0.12', 'craftforms')}
                existing={formMeta.formula ? {
                    text: __('This form has a price formula. It won’t calculate on the Free version, so visitors see no total.', 'craftforms'),
                    code: formMeta.formula,
                } : null}
            />
        </LockedPanel>
    ),
    // Free packages take no author-written CSS and have no flows: no stand-ins.
    formCss: () => null,
    flowPicker: () => null,
    submissionSettings: () => (showLockedFeatures() ? (
        <LockedFeature
            value={__('Rename the form’s REST endpoint and accept submissions from other websites and apps.', 'craftforms')}
        />
    ) : null),
};

/**
 * One PRO panel: the registered one, or the Free stand-in.
 *
 * @param {Object} props
 * @param {Object} props.panels  getProPanels() of this page.
 * @param {string} props.name    Key (see above).
 */
export function ProPanel({ panels, name, ...props }) {
    const Panel = panels[name] || LOCKED[name];
    return Panel ? <Panel {...props} /> : null;
}
