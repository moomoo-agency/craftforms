import { Button } from '@wordpress/components';
import { InspectorControls } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';
import FULL_WIDTH_BUTTON_STYLE from '../../../shared/full-width-button-style';

/**
 * ReInitButton Component
 *
 * Developer-only controls: a button that reinitializes CraftForms form
 * elements in the editor, plus any other controls passed as children (e.g.
 * the form's debug toggle). They go into core's collapsed "Advanced" panel
 * (next to Additional CSS class), which Gutenberg always renders last — so
 * they stay below every CraftForms panel, including ones added by filters
 * such as Field Links.
 *
 * @param {Node} children Extra developer controls (e.g. the form's debug toggle)
 * @return {JSX.Element} An advanced-group fill
 */
const ReInitButton = ({ children }) => {
    /**
     * Handles the Re Init action
     * Searches for craftforms-form elements in the editor iframe
     * Calls reInit() method on all craftforms-form elements in the editor iframe
     */
    const handleReInit = () => {
        // Look for craftforms-form elements in iframe
        const iframe = document.querySelector("iframe[name='editor-canvas']");
        if (iframe && iframe.contentDocument) {
            const formElements = iframe.contentDocument.querySelectorAll('craftforms-form');
            if (formElements.length > 0) {
                formElements.forEach(form => {
                    if (typeof form.reInit === 'function') {
                        form.reInit();
                        console.log('CraftForms: Called reInit() on form element');
                    }
                });
            } else {
                console.warn('CraftForms: No craftforms-form elements found in iframe');
            }
        } else {
            // Fallback: look in main document
            const formElements = document.querySelectorAll('craftforms-form');
            if (formElements.length > 0) {
                formElements.forEach(form => {
                    if (typeof form.reInit === 'function') {
                        form.reInit();
                        console.log('CraftForms: Called reInit() on form element (main document)');
                    }
                });
            } else {
                console.warn('CraftForms: No craftforms-form elements found');
            }
        }
    };

    return (
        <InspectorControls group="advanced">
            {children}
            <Button
                variant="secondary"
                onClick={handleReInit}
                style={FULL_WIDTH_BUTTON_STYLE}
                aria-describedby="craftforms-reinit-help"
            >
                {__('Re Init Form', 'craftforms')}
            </Button>
            <p id="craftforms-reinit-help" className="components-base-control__help" style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', margin: '8px 0 16px' }}>
                {__('Use it to re-initiate form script.', 'craftforms')}
            </p>
        </InspectorControls>
    );
};

export default ReInitButton;
