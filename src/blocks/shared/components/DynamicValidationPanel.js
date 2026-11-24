import { PanelBody } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

import LockedFeature from '../../../form-editor/components/LockedFeature';
import { showLockedFeatures } from '../../../shared/locked-features';

/** The expression attributes the panel edits (cf* = evaluated in the browser, checked again by PRO on submit). */
const KEYS = ['cfRequired', 'cfMin', 'cfMax', 'cfMinlength', 'cfMaxlength', 'cfStep'];

/**
 * "Dynamic Validation" (PRO, owner's decision 2026-11-19): limits and "required"
 * from expressions. With PRO the panel holds the field's own controls (children);
 * without it a locked upsell, or nothing where locked features are hidden
 * (WordPress.org). Without PRO the form doesn't apply these expressions either:
 * the server leaves their data-cf-* attributes out of the rendered form
 * (Form_Block, `craftforms_dynamic_validation_enabled`) and doesn't check them on submit.
 *
 * @param {Object} props
 * @param {Object} props.attributes The block's attributes, to mention settings it already has.
 * @param {Node}   props.children   The expression controls.
 */
export default function DynamicValidationPanel({ attributes = {}, children }) {
    if (window.craftformsBlocksData?.features) {
        return (
            <PanelBody title={__('Dynamic Validation', 'craftforms')} initialOpen={false}>
                {children}
            </PanelBody>
        );
    }
    if (!showLockedFeatures()) {
        return null;
    }
    const has = KEYS.some((key) => attributes[key] !== undefined && String(attributes[key]).trim() !== '');
    return (
        <PanelBody title={__('Dynamic Validation', 'craftforms')} initialOpen={false}>
            <LockedFeature
                value={__('Make a field required, or set its limits, from other answers.', 'craftforms')}
                example={__('Require “Company” only when “Type” is Business.', 'craftforms')}
                existing={has ? {
                    text: __('This field has dynamic validation. It doesn’t run on the Free version, so the static Validation settings apply.', 'craftforms'),
                } : null}
            />
        </PanelBody>
    );
}
