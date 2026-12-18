import { registerBlockType } from '@wordpress/blocks';
import { __ } from '@wordpress/i18n';
import { useBlockProps, useInnerBlocksProps, InspectorControls, InnerBlocks } from '@wordpress/block-editor';
import { useEffect, useRef } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';

import blockMetadata from './block.json';
import { ReInitButton, TextInputFieldPanels, translateBlockMetadata, collectAdoptableAttributes } from '../shared';

// Attributes this wrapper pushes down into craftforms/text-input. Listed once so the
// upward heal below and the downward sync can never disagree about the set.
const SYNCED_ATTRIBUTES = [
    'type', 'placeholder', 'required', 'disabled', 'readOnly', 'minlength', 'maxlength',
    'pattern', 'min', 'max', 'step', 'autoComplete', 'value',
    'cfMin', 'cfMax', 'cfMinlength', 'cfMaxlength', 'cfStep', 'cfRequired',
    'phoneCountryPicker', 'phoneDefaultCountry', 'phonePreferred', 'phoneOnly', 'match'
];

const TEMPLATE = [
    ['craftforms/label', { content: 'Label' }],
    ['craftforms/text-input', {}],
    ['craftforms/form-error', {}]
];

// "Phone" in the inserter: the same block with the country picker on, so it keeps
// everything a text input has (conditions, field links, columns, importers).
const PHONE_ICON = <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>;

const EMAIL_ICON = <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4 7 8 6 8-6" /></svg>;

const DATE_ICON = <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>;
const TIME_ICON = <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    variations: [
        {
            // "Email" in the inserter: a Text Input Field with type email, so it keeps
            // the browser's email check and works everywhere a text input does.
            name: 'email',
            title: __('Email', 'craftforms'),
            description: __('An email address, checked by the browser when the form is sent.', 'craftforms'),
            icon: EMAIL_ICON,
            keywords: [__('email', 'craftforms'), __('e-mail', 'craftforms'), __('mail', 'craftforms'), __('address', 'craftforms')],
            attributes: { type: 'email', label: __('Email', 'craftforms'), autoComplete: 'email', emailDomainCheck: true },
            scope: ['inserter', 'transform'],
            isActive: (attrs) => attrs.type === 'email',
        },
        {
            name: 'phone',
            title: __('Phone', 'craftforms'),
            description: __('Phone number with country flag and dial code, checked for the chosen country.', 'craftforms'),
            icon: PHONE_ICON,
            keywords: [__('phone', 'craftforms'), __('telephone', 'craftforms'), __('mobile', 'craftforms'), 'whatsapp', 'tel'],
            attributes: { type: 'tel', phoneCountryPicker: true, label: __('Phone', 'craftforms'), autoComplete: 'tel' },
            scope: ['inserter', 'transform'],
            isActive: (attrs) => attrs.type === 'tel' && !!attrs.phoneCountryPicker,
        },
        {
            name: 'date',
            title: __('Date', 'craftforms'),
            description: __('A date picked from a calendar. Earliest and Latest can be "today" or another date field.', 'craftforms'),
            icon: DATE_ICON,
            keywords: [__('date', 'craftforms'), __('day', 'craftforms'), __('birthday', 'craftforms'), __('calendar', 'craftforms')],
            attributes: { type: 'date', label: __('Date', 'craftforms') },
            scope: ['inserter', 'transform'],
            isActive: (attrs) => attrs.type === 'date',
        },
        {
            name: 'time',
            title: __('Time', 'craftforms'),
            description: __('A time of day.', 'craftforms'),
            icon: TIME_ICON,
            keywords: [__('time', 'craftforms'), __('hour', 'craftforms')],
            attributes: { type: 'time', label: __('Time', 'craftforms') },
            scope: ['inserter', 'transform'],
            isActive: (attrs) => attrs.type === 'time',
        },
        {
            name: 'datetime',
            title: __('Date and time', 'craftforms'),
            description: __('A date and a time in one field.', 'craftforms'),
            icon: DATE_ICON,
            keywords: [__('date', 'craftforms'), __('time', 'craftforms'), __('appointment', 'craftforms')],
            attributes: { type: 'datetime-local', label: __('Date and time', 'craftforms') },
            scope: ['inserter', 'transform'],
            isActive: (attrs) => attrs.type === 'datetime-local',
        },
    ],
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 15"><path fill="currentColor" fillRule="evenodd" d="M6.5 1a.5.5 0 0 0 0 1c.627 0 .957.2 1.156.478C7.878 2.79 8 3.288 8 4v7c0 .712-.122 1.21-.344 1.522c-.199.278-.53.478-1.156.478a.5.5 0 0 0 0 1c.873 0 1.543-.3 1.97-.897l.03-.044l.03.044c.427.597 1.097.897 1.97.897a.5.5 0 0 0 0-1c-.627 0-.957-.2-1.156-.478C9.122 12.21 9 11.712 9 11V4c0-.712.122-1.21.344-1.522C9.543 2.2 9.874 2 10.5 2a.5.5 0 0 0 0-1c-.873 0-1.543.3-1.97.897l-.03.044l-.03-.044C8.042 1.3 7.372 1 6.5 1ZM14 5h-3V4h3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-3v-1h3V5ZM6 4v1H1v5h5v1H1a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5Z" clipRule="evenodd"/></svg>
    },
    edit({ attributes, setAttributes, clientId }) {
        const blockProps = useBlockProps({
            className: [
                'wp-block-craftforms-field wp-block-craftforms-text-input-field form-field',
                attributes.type === 'hidden' ? 'cf-field-is-hidden' : ''
            ].filter(Boolean).join(' ')
        });

        const innerBlocksProps = useInnerBlocksProps(blockProps, {
            template: TEMPLATE,
            templateLock: 'all',
            allowedBlocks: ['craftforms/label', 'craftforms/text-input', 'craftforms/form-error']
        });

        // Get inner blocks to sync name attribute to text-input
        const { innerBlocks } = useSelect(
            (select) => ({
                innerBlocks: select('core/block-editor').getBlocks(clientId)
            }),
            [clientId]
        );

        const { updateBlockAttributes } = useDispatch('core/block-editor');

        // Sync name attribute to text-input child block
        useEffect(() => {
            if (!attributes.name || !innerBlocks.length) return;

            const textInputBlock = innerBlocks.find(block => block.name === 'craftforms/text-input');
            if (textInputBlock && textInputBlock.attributes.name !== attributes.name) {
                updateBlockAttributes(textInputBlock.clientId, { name: attributes.name });
            }
        }, [attributes.name, innerBlocks, updateBlockAttributes]);

        // Adopt inner-only values upward once, BEFORE the first downward sync — see
        // collectAdoptableAttributes(). Declared ahead of that effect so it runs first
        // in the same commit, and it flips the gate even when there is nothing to heal,
        // so the downward sync is never blocked for good.
        const healedRef = useRef(false);
        useEffect(() => {
            if (healedRef.current || !innerBlocks.length) return;

            const textInputBlock = innerBlocks.find(block => block.name === 'craftforms/text-input');
            if (!textInputBlock) return;

            healedRef.current = true;

            const adopt = collectAdoptableAttributes(
                'craftforms/text-input-field',
                'craftforms/text-input',
                SYNCED_ATTRIBUTES,
                attributes,
                textInputBlock.attributes
            );
            if (Object.keys(adopt).length > 0) {
                setAttributes(adopt);
            }
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [innerBlocks]);

        // Sync other relevant attributes to text-input
        useEffect(() => {
            // Hold off until the heal above has had its look at the inner block;
            // otherwise this would push the wrapper's defaults down first and there
            // would be nothing left to adopt.
            if (!innerBlocks.length || !healedRef.current) return;

            const textInputBlock = innerBlocks.find(block => block.name === 'craftforms/text-input');
            if (textInputBlock) {
                const updates = {};

                if (attributes.type && textInputBlock.attributes.type !== attributes.type) {
                    updates.type = attributes.type;
                }
                if (attributes.placeholder !== undefined && textInputBlock.attributes.placeholder !== attributes.placeholder) {
                    updates.placeholder = attributes.placeholder;
                }
                if (attributes.required !== undefined && textInputBlock.attributes.required !== attributes.required) {
                    updates.required = attributes.required;
                }
                if (attributes.disabled !== undefined && textInputBlock.attributes.disabled !== attributes.disabled) {
                    updates.disabled = attributes.disabled;
                }
                if (attributes.readOnly !== undefined && textInputBlock.attributes.readOnly !== attributes.readOnly) {
                    updates.readOnly = attributes.readOnly;
                }
                if (attributes.minlength !== undefined && textInputBlock.attributes.minlength !== attributes.minlength) {
                    updates.minlength = attributes.minlength;
                }
                if (attributes.maxlength !== undefined && textInputBlock.attributes.maxlength !== attributes.maxlength) {
                    updates.maxlength = attributes.maxlength;
                }
                if (attributes.pattern !== undefined && textInputBlock.attributes.pattern !== attributes.pattern) {
                    updates.pattern = attributes.pattern;
                }
                if (attributes.min !== undefined && textInputBlock.attributes.min !== attributes.min) {
                    updates.min = attributes.min;
                }
                if (attributes.max !== undefined && textInputBlock.attributes.max !== attributes.max) {
                    updates.max = attributes.max;
                }
                if (attributes.step !== undefined && textInputBlock.attributes.step !== attributes.step) {
                    updates.step = attributes.step;
                }
                if (attributes.autoComplete !== undefined && textInputBlock.attributes.autoComplete !== attributes.autoComplete) {
                    updates.autoComplete = attributes.autoComplete;
                }
                if (attributes.value !== undefined && textInputBlock.attributes.value !== attributes.value) {
                    updates.value = attributes.value;
                }
                if (attributes.cfMin !== undefined && textInputBlock.attributes.cfMin !== attributes.cfMin) {
                    updates.cfMin = attributes.cfMin;
                }
                if (attributes.cfMax !== undefined && textInputBlock.attributes.cfMax !== attributes.cfMax) {
                    updates.cfMax = attributes.cfMax;
                }
                if (attributes.cfMinlength !== undefined && textInputBlock.attributes.cfMinlength !== attributes.cfMinlength) {
                    updates.cfMinlength = attributes.cfMinlength;
                }
                if (attributes.cfMaxlength !== undefined && textInputBlock.attributes.cfMaxlength !== attributes.cfMaxlength) {
                    updates.cfMaxlength = attributes.cfMaxlength;
                }
                if (attributes.cfStep !== undefined && textInputBlock.attributes.cfStep !== attributes.cfStep) {
                    updates.cfStep = attributes.cfStep;
                }
                if (attributes.cfRequired !== undefined && textInputBlock.attributes.cfRequired !== attributes.cfRequired) {
                    updates.cfRequired = attributes.cfRequired;
                }
                // Sync custom validation messages down to the inner text-input,
                // which is the block that emits data-validate-*-message to the DOM.
                // Phone field settings (type "tel") are read by the inner input's render.
                ['phoneCountryPicker', 'phoneDefaultCountry', 'phonePreferred', 'phoneOnly', 'match'].forEach((k) => {
                    if (attributes[k] !== undefined && textInputBlock.attributes[k] !== attributes[k]) {
                        updates[k] = attributes[k];
                    }
                });
                ['requiredMessage', 'minlengthMessage', 'maxlengthMessage', 'minMessage', 'maxMessage', 'patternMessage', 'emailMessage', 'phoneMessage', 'matchMessage'].forEach((k) => {
                    if (attributes[k] !== undefined && textInputBlock.attributes[k] !== attributes[k]) {
                        updates[k] = attributes[k];
                    }
                });

                if (Object.keys(updates).length > 0) {
                    updateBlockAttributes(textInputBlock.clientId, updates);
                }
            }
        }, [
            attributes.type,
            attributes.placeholder,
            attributes.required,
            attributes.disabled,
            attributes.readOnly,
            attributes.minlength,
            attributes.maxlength,
            attributes.pattern,
            attributes.min,
            attributes.max,
            attributes.step,
            attributes.autoComplete,
            attributes.value,
            attributes.cfMin,
            attributes.cfMax,
            attributes.cfMinlength,
            attributes.cfMaxlength,
            attributes.cfStep,
            attributes.cfRequired,
            attributes.requiredMessage,
            attributes.minlengthMessage,
            attributes.maxlengthMessage,
            attributes.minMessage,
            attributes.maxMessage,
            attributes.patternMessage,
            attributes.emailMessage,
            attributes.phoneMessage,
            attributes.phoneCountryPicker,
            attributes.phoneDefaultCountry,
            attributes.phonePreferred,
            attributes.phoneOnly,
            attributes.match,
            attributes.matchMessage,
            innerBlocks,
            updateBlockAttributes
        ]);

        // Auto-generate field name on first insertion
        // eslint-disable-next-line react-hooks/exhaustive-deps
        useEffect(() => {
            if (!attributes.name) {
                setAttributes({ name: 'field_' + Math.random().toString(36).slice(2, 7) });
            }
        }, []);

        // Sync label content
        useEffect(() => {
            if (!innerBlocks.length) return;

            const labelBlock = innerBlocks.find(block => block.name === 'craftforms/label');
            if (labelBlock && labelBlock.attributes.content !== (attributes.label ?? '')) {
                updateBlockAttributes(labelBlock.clientId, { content: attributes.label ?? '' });
            }
        }, [attributes.label, innerBlocks, updateBlockAttributes]);

        // Sync form-error content when field name changes
        useEffect(() => {
            if (!innerBlocks.length || !attributes.name) return;

            const errorBlock = innerBlocks.find(block => block.name === 'craftforms/form-error');
            if (errorBlock) {
                const templatePattern = /^\{\{field\.\w+\}\}$/;
                const currentContent = errorBlock.attributes.content || '';
                const expectedContent = `{{field.${attributes.name}}}`;

                // Only update if content is still in template format and differs
                if (templatePattern.test(currentContent) && currentContent !== expectedContent) {
                    updateBlockAttributes(errorBlock.clientId, { content: expectedContent });
                }
            }
        }, [attributes.name, innerBlocks, updateBlockAttributes]);

        return (
            <>
                <InspectorControls>
                    <TextInputFieldPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                    <ReInitButton />
                </InspectorControls>
                <div {...innerBlocksProps} />
            </>
        );
    },
    save() {
        return <InnerBlocks.Content />;
    },
    deprecated: [
        {
            attributes: blockMetadata.attributes,
            save() {
                return (
                    <div {...useBlockProps.save()}>
                        <InnerBlocks.Content />
                    </div>
                );
            }
        },
        {
            attributes: blockMetadata.attributes,
            save() {
                return <InnerBlocks.Content />;
            }
        }
    ]
});
