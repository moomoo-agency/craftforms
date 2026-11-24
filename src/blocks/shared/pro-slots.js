/**
 * PRO parts of free blocks' inspectors: an extension point and the Free version's stand-ins.
 *
 * The free blocks have no PRO code. The PRO package fills these slots from
 * build/pro/editor.js (loaded after this bundle, before the editor renders):
 *
 *     addFilter('craftforms.editor.proComponents', 'my/ns', (c) => ({ ...c, stepLogic: MyPanel }));
 *
 * A slot nobody filled renders its stand-in below (a locked upsell, or nothing
 * where locked features are hidden, as in the WordPress.org package).
 *
 * Slots (props are those the block passes):
 *   catalogItemsSource  { attributes, setAttributes }      Radio / Select: choices from catalog items
 *   customFieldSource   { attributes, setAttributes }      choices from an ACF / Meta Box / ACPT field
 *   postChoicesSource   { attributes, setAttributes, plainList }  choices kept in sync with posts
 *   stepLogic           { attributes, setAttributes, steps, index }  Step: jump rules
 *   postChoicesGenerator { options, optionStyle, onApply, plainList }  Options: "Generate from posts"
 *   jumpRuleModal       { steps, index, rule, goTo, fields, onSave, onRemove, onClose }  Step map: edit a jump
 */
import { applyFilters } from '@wordpress/hooks';
import { PanelBody, Notice, ToggleControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

import LockedFeature from '../../form-editor/components/LockedFeature';
import { ProBadge } from '../../icons/ProIcon';
import { showLockedFeatures } from '../../shared/locked-features';

let registered = null;
const proComponent = (name) => {
    if (registered === null) {
        registered = applyFilters('craftforms.editor.proComponents', {}) || {};
    }
    return registered[name] || null;
};

const slot = (name, StandIn) => {
    const Slot = (props) => {
        const Pro = proComponent(name);
        return Pro ? <Pro {...props} /> : <StandIn {...props} />;
    };
    Slot.displayName = `CraftFormsProSlot(${name})`;
    return Slot;
};

export const CatalogItemsSource = slot('catalogItemsSource', () => null);

export const CustomFieldSource = slot('customFieldSource', ({ attributes }) => {
    const fields = (window.craftformsBlocksData?.customFields?.fields || [])
        .filter((f) => f.kind === 'rows' || f.kind === 'list' || f.hasChoices);
    if (!fields.length || ['catalog', 'posts'].includes(attributes.optionsSource) || !showLockedFeatures()) {
        return null;
    }
    return (
        <ToggleControl
            label={<>{__('Choices from a custom field', 'craftforms')} <ProBadge /></>}
            checked={false}
            disabled
            onChange={() => {}}
            help={__('Use an ACF, Meta Box or ACPT field — a repeater or a list — as the choices.', 'craftforms')}
            __nextHasNoMarginBottom
        />
    );
});

export const PostChoicesSource = slot('postChoicesSource', ({ attributes }) => (attributes.optionsSource === 'posts' ? (
    <Notice status="warning" isDismissible={false}>
        {showLockedFeatures()
            ? __('These options are kept in sync with posts, which needs CraftForms PRO. Until then the form shows the list saved with it.', 'craftforms')
            : __('These options were kept in sync with posts, which this version of CraftForms doesn’t do. The form shows the list saved with it.', 'craftforms')}
    </Notice>
) : null));

export const StepLogicPanel = slot('stepLogic', ({ attributes }) => (showLockedFeatures() ? (
    <PanelBody title={__('After this step', 'craftforms')} initialOpen={false}>
        <LockedFeature
            value={__('Send visitors to different steps depending on their answers.', 'craftforms')}
            example={__('Service is “Repair” → go to “Repair details”; otherwise → “Installation”.', 'craftforms')}
            existing={(attributes.rules || []).length ? {
                text: __('This step has jump rules. They don’t run on the Free version, so the steps show in order.', 'craftforms'),
            } : null}
        />
    </PanelBody>
) : null));

// The step map only opens it with PRO (StepMapModal's canEdit).
export const JumpRuleModal = slot('jumpRuleModal', () => null);

// Shown with PRO only (OptionsEditor's canGenerate).
export const PostChoicesGenerator = slot('postChoicesGenerator', () => null);
