import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';
import { useEffect, useRef, useState } from '@wordpress/element';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
    },
    edit({ attributes, setAttributes, context }) {
        const { content } = attributes;
        const fieldName = context['craftforms/fieldName'] || '';
        const errorMessagesStyle = context['craftforms/errorMessagesStyle'] || 'default';

        const isModern = errorMessagesStyle === 'modern';
        const templateContent = content || (fieldName ? `{{error.${fieldName}}}` : __('Error message template', 'craftforms'));

        const [isVisible, setIsVisible] = useState(false);
        const ref = useRef(null);

        // Sync content attribute with field name template
        useEffect(() => {
            if (fieldName) {
                const expected = `{{error.${fieldName}}}`;
                if (content !== expected) {
                    setAttributes({ content: expected });
                }
            }
        }, [fieldName]);

        // Listen for craftforms-form submit/input events to toggle visibility in the editor.
        // The craftforms-form web component dispatches 'onsubmit' with validation error data;
        // we show this block whenever there is an error for our field, mirroring frontend behaviour.
        // On fieldName change, reset and re-bind.
        useEffect(() => {
            setIsVisible(false);
            const el = ref.current;
            if (!el) return;

            const formEl = el.closest('craftforms-form');
            if (!formEl) return;

            const handleEvent = (event) => {
                const data = event?.detail?.data;
                if (!data) {
                    setIsVisible(true);
                    return;
                }
                const hasError = fieldName
                    ? !!data.error?.[fieldName]
                    : Object.keys(data.error || {}).length > 0;
                setIsVisible(hasError);
            };

            formEl.addEventListener('onsubmit', handleEvent);
            formEl.addEventListener('oninput', handleEvent);
            return () => {
                formEl.removeEventListener('onsubmit', handleEvent);
                formEl.removeEventListener('oninput', handleEvent);
            };
        }, [fieldName]);

        const blockProps = useBlockProps({
            className: 'wp-block-craftforms-form-error',
            contentEditable: false,
            has: 'infoblock',
            'data-hide-empty': '',
            ...(isModern ? {
                popover: 'manual',
                'data-cf-error-popover': '',
                'aria-live': 'polite',
                'aria-atomic': 'true',
            } : {})
        });

        // Visibility is React-driven. When hidden: display:none matches frontend CSS default.
        // When visible: display:block overrides it; position:relative replaces position:fixed so
        // the error renders inline in the editor canvas instead of jumping to a viewport corner.
        // color/backgroundColor are stripped: color is owned by --cf-color-error-text CSS var.
        // Even without color.text support, WordPress still serialises pre-existing style.color.text
        // from the generic `style` attribute into blockProps.style, so we explicitly unset them.
        const { color, backgroundColor, ...restStyle } = blockProps.style || {};
        const style = {
            ...restStyle,
            display: isVisible ? 'block' : 'none',
            ...(isVisible && isModern ? { position: 'relative' } : {}),
        };

        return (
            <p {...blockProps} ref={ref} style={style}>
                {templateContent}
            </p>
        );
    },
    save() {
        return null;
    }
});
