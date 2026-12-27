import { registerBlockType, createBlock } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InspectorControls, InnerBlocks } from '@wordpress/block-editor';
import { useEffect, useRef, useMemo, useState } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { getChoiceFilterWrapperProps } from '../shared/utils/choice-filter-config';
import FieldBorderPanel from '../shared/components/FieldBorderPanel';
import { ReInitButton, RadioFieldPanels, translateBlockMetadata, choiceFieldTransformsTo } from '../shared';


// Facet values that are all blank count as "no facets", so an option whose facet
// inputs were cleared round-trips identically to one that never had any.
const isEmptyFacets = (facets) => !facets || !Object.values(facets).some(v => String(v ?? '').trim() !== '');

/**
 * Generate inner blocks template from options array
 */
const generateTemplate = (options, label, defaultValue = '') => {
    // NOTE: each option entry intentionally OMITS an inner-blocks template (the
    // 3rd array element). Under templateLock:'all', synchronizeBlocksWithTemplate
    // recurses into each option using this template; a missing inner template means
    // "leave the option's existing children alone" — so rich option content
    // (core/image, paragraphs, a formatted choice-label) survives import/reload
    // instead of being truncated to a bare choice-label. Brand-new options still
    // get a seeded choice-label from the option block's own edit() template.
    const optionBlocks = options.map(opt => [
        'craftforms/radio-option',
        {
            label:       opt.label,
            value:       opt.value,
            // Radio is single-select: the checked option is the one matching the
            // field's defaultValue (radio options[] carry no per-option checked).
            checked:     defaultValue !== '' && opt.value === defaultValue,
            price:       opt.price,
            annotation:  opt.annotation || '',
            color:       opt.color || '',
            image:       opt.image || {},
            description: opt.description || '',
            facets:      opt.facets || {},
            group:       opt.group || '',
        }
    ]);

    return [
        ['craftforms/label', { content: label || 'Radio Group', tagName: 'span' }],
        ['craftforms/options-group', {}, optionBlocks],
        ['craftforms/form-error', {}]
    ];
};

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx="12" cy="12" r="5" fill="currentColor"/></svg>
    },
    // Switch between Select / Radio / Checkboxes, keeping options + settings.
    transforms: {
        to: choiceFieldTransformsTo(blockMetadata.name),
    },
    edit({ attributes, setAttributes, clientId }) {
        const blockProps = useBlockProps({
            className: 'wp-block-craftforms-field wp-block-craftforms-radio-field'
        });
        const isSyncingRef = useRef(false);
        // A change that came while a sync was running is not dropped: releasing the
        // lock bumps this, so both syncs look again (typing a value fast left the
        // option block with its first letter, and the page and the server apart).
        const [syncTick, setSyncTick] = useState(0);
        const releaseSync = () => setTimeout(() => {
            isSyncingRef.current = false;
            setSyncTick(t => t + 1);
        }, 0);
        const prevOptionsRef = useRef(JSON.stringify(attributes.options));

        // Get inner blocks
        const { innerBlocks } = useSelect(
            (select) => ({
                innerBlocks: select('core/block-editor').getBlocks(clientId)
            }),
            [clientId]
        );

        const { replaceInnerBlocks, updateBlockAttributes } = useDispatch('core/block-editor');

        // Generate initial template
        const template = useMemo(
            () => generateTemplate(attributes.options || [], attributes.label, attributes.defaultValue || ''),
            [] // Only on initial mount
        );

        const innerBlocksProps = useInnerBlocksProps(blockProps, {
            template,
            templateLock: 'all',  // Keep protection, replaceInnerBlocks bypasses this
            allowedBlocks: ['craftforms/label', 'craftforms/options-group', 'craftforms/form-error']
        });

        // SYNC 1: Options attribute -> option blocks (when options change via Inspector panel).
        // Non-destructive: reconciles by `value` so each option's nested content
        // (the rich choice-label) is preserved across Inspector edits.
        useEffect(() => {
            if (isSyncingRef.current) return;
            if (!innerBlocks.length) return; // Wait for initial render

            const currentOptionsJson = JSON.stringify(attributes.options);
            if (currentOptionsJson === prevOptionsRef.current) return;
            prevOptionsRef.current = currentOptionsJson;

            const optionsGroup = innerBlocks.find(b => b.name === 'craftforms/options-group');
            if (!optionsGroup) return;

            const existing = optionsGroup.innerBlocks.filter(b => b.name === 'craftforms/radio-option');
            const opts = attributes.options || [];

            const optAttrs = (opt) => ({
                label:       opt.label,
                value:       opt.value,
                checked:     attributes.defaultValue === opt.value,
                name:        attributes.name || undefined,
                price:       opt.price,
                annotation:  opt.annotation || '',
                color:       opt.color || '',
                image:       opt.image || {},
                description: opt.description || '',
                facets:      opt.facets || {},
                group:       opt.group || '',
                optionStyle: attributes.optionStyle || 'default',
                optionShape: attributes.optionShape || 'square',
            });

            // Re-seed an option's choice-label from its (Inspector-edited) label, but
            // only while that label is still plain text — never clobber user-added
            // links/formatting living in the rich child.
            const reseedChoiceLabel = (block, newLabel) => {
                const cl = (block.innerBlocks || []).find(b => b.name === 'craftforms/choice-label');
                if (!cl) return;
                const content = cl.attributes.content || '';
                const plain = content.replace(/<[^>]*>/g, '');
                if (plain === content && content !== (newLabel || '')) {
                    updateBlockAttributes(cl.clientId, { content: newLabel || '' });
                }
            };

            isSyncingRef.current = true;

            const sameSet = existing.length === opts.length
                && existing.every((b, i) => b.attributes.value === opts[i].value);

            if (sameSet) {
                existing.forEach((b, i) => {
                    const next = optAttrs(opts[i]);
                    const changed = Object.keys(next).some(
                        k => JSON.stringify(b.attributes[k]) !== JSON.stringify(next[k])
                    );
                    if (changed) updateBlockAttributes(b.clientId, next);
                    reseedChoiceLabel(b, opts[i].label);
                });
            } else {
                const byValue = new Map();
                existing.forEach(b => {
                    if (!byValue.has(b.attributes.value)) byValue.set(b.attributes.value, b);
                });

                const newBlocks = opts.map(opt => {
                    const reuse = byValue.get(opt.value);
                    if (reuse) {
                        return { ...reuse, attributes: { ...reuse.attributes, ...optAttrs(opt) } };
                    }
                    return createBlock(
                        'craftforms/radio-option',
                        optAttrs(opt),
                        [createBlock('craftforms/choice-label', { content: opt.label || '' })]
                    );
                });
                replaceInnerBlocks(optionsGroup.clientId, newBlocks, false);
            }

            releaseSync();
        }, [syncTick, attributes.options, attributes.defaultValue, attributes.name, attributes.optionStyle, attributes.optionShape, clientId, innerBlocks, replaceInnerBlocks, updateBlockAttributes]);

        // SYNC 2: Inner blocks -> Options attribute (when user edits labels inline)
        useEffect(() => {
            if (isSyncingRef.current) return;
            if (!innerBlocks.length) return;

            // Get options from within options-group
            const optionsGroupBlock = innerBlocks.find(b => b.name === 'craftforms/options-group');
            const radioOptionBlocks = optionsGroupBlock
                ? optionsGroupBlock.innerBlocks.filter(b => b.name === 'craftforms/radio-option')
                : [];

            const newOptions = radioOptionBlocks.map(b => ({
                label: b.attributes.label || '',
                value: b.attributes.value || '',
                ...(b.attributes.price !== undefined ? { price: b.attributes.price } : {}),
                ...(b.attributes.annotation ? { annotation: b.attributes.annotation } : {}),
                ...(b.attributes.color ? { color: b.attributes.color } : {}),
                ...(b.attributes.image?.url ? { image: b.attributes.image } : {}),
                ...(b.attributes.description ? { description: b.attributes.description } : {}),
                ...(!isEmptyFacets(b.attributes.facets) ? { facets: b.attributes.facets } : {}),
                ...(b.attributes.group ? { group: b.attributes.group } : {}),
            }));

            const normalize = (opts) => (opts || []).map(o => ({
                label:      o.label || '',
                value:      o.value || '',
                price:      o.price ?? null,
                annotation: o.annotation || '',
                color:      o.color || '',
                image:      { id: o.image?.id ?? null, url: o.image?.url || '', alt: o.image?.alt || '' },
                description: o.description || '',
                facets:     isEmptyFacets(o.facets) ? {} : o.facets,
                group:      o.group || '',
            }));
            const newOptionsJson     = JSON.stringify(normalize(newOptions));
            const currentOptionsJson = JSON.stringify(normalize(attributes.options));

            if (newOptionsJson !== currentOptionsJson && radioOptionBlocks.length > 0) {
                isSyncingRef.current = true;
                prevOptionsRef.current = newOptionsJson;
                setAttributes({ options: newOptions });

                releaseSync();
            }
        }, [syncTick, innerBlocks, attributes.options, setAttributes]);

        // Auto-generate field name on first insertion
        // eslint-disable-next-line react-hooks/exhaustive-deps
        useEffect(() => {
            if (!attributes.name) {
                setAttributes({ name: 'field_' + Math.random().toString(36).slice(2, 7) });
            }
        }, []);

        // Sync label content to legend block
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

        // SYNC 4: Sync field name to child option blocks
        useEffect(() => {
            if (!innerBlocks.length) return;

            const optionsGroupBlock = innerBlocks.find(b => b.name === 'craftforms/options-group');
            if (!optionsGroupBlock) return;

            const radioOptionBlocks = optionsGroupBlock.innerBlocks.filter(
                b => b.name === 'craftforms/radio-option'
            );

            const expectedName = attributes.name || undefined;

            radioOptionBlocks.forEach(block => {
                if (block.attributes.name !== expectedName) {
                    updateBlockAttributes(block.clientId, {
                        name: expectedName
                    });
                }
            });
        }, [attributes.name, innerBlocks, updateBlockAttributes]);

        // SYNC 5: Sync optionStyle/optionShape to child option blocks
        useEffect(() => {
            if (!innerBlocks.length) return;

            const optionsGroupBlock = innerBlocks.find(b => b.name === 'craftforms/options-group');
            if (!optionsGroupBlock) return;

            const expectedStyle = attributes.optionStyle || 'default';
            const expectedShape = attributes.optionShape || 'square';

            optionsGroupBlock.innerBlocks
                .filter(b => b.name === 'craftforms/radio-option')
                .forEach(block => {
                    if (block.attributes.optionStyle !== expectedStyle ||
                        block.attributes.optionShape !== expectedShape) {
                        updateBlockAttributes(block.clientId, {
                            optionStyle: expectedStyle,
                            optionShape: expectedShape,
                        });
                    }
                });
        }, [attributes.optionStyle, attributes.optionShape, innerBlocks, updateBlockAttributes]);

        // SYNC 6: defaultValue -> option `checked` (radio is single-select).
        // Drives the editor's checked visual for every style (default/card/swatch);
        // SYNC 1 only fires when the options array changes, so this handles the
        // "default value alone changed" case and initial mount.
        useEffect(() => {
            if (!innerBlocks.length) return;

            const optionsGroup = innerBlocks.find(b => b.name === 'craftforms/options-group');
            if (!optionsGroup) return;

            const def = attributes.defaultValue || '';
            optionsGroup.innerBlocks
                .filter(b => b.name === 'craftforms/radio-option')
                .forEach(block => {
                    const shouldCheck = def !== '' && block.attributes.value === def;
                    if (block.attributes.checked !== shouldCheck) {
                        updateBlockAttributes(block.clientId, { checked: shouldCheck });
                    }
                });
        }, [attributes.defaultValue, innerBlocks, updateBlockAttributes]);

        // Auto-set requiredMessage when required is first enabled (new blocks)
        // eslint-disable-next-line react-hooks/exhaustive-deps
        useEffect(() => {
            if (attributes.required && !attributes.requiredMessage) {
                setAttributes({ requiredMessage: __('This field is required', 'craftforms') });
            }
        }, [attributes.required]);

        // Build validation data attributes for editor preview
        const validationAttrs = {};
        const { name, required } = attributes;

        if (name) {
            validationAttrs['data-fieldname'] = name;
        }

        if (required) {
            validationAttrs['data-validate-minselected'] = '1';
            validationAttrs['data-validate-minselected-message'] =
                attributes.requiredMessage || __('This field is required', 'craftforms');
        }

        // Build swatch size CSS vars for editor preview
        const swatchSizeStyle = {};
        if (attributes.optionStyle === 'color' || attributes.optionStyle === 'image' || attributes.optionStyle === 'text') {
            swatchSizeStyle['--cf-swatch-width']  = attributes.optionSwatchWidth  > 0 ? `${attributes.optionSwatchWidth}px`  : 'auto';
            swatchSizeStyle['--cf-swatch-height'] = attributes.optionSwatchHeight > 0 ? `${attributes.optionSwatchHeight}px` : 'auto';
        }
        if (attributes.optionStyle === 'card') {
            if (attributes.optionCardImgWidth  > 0) swatchSizeStyle['--cf-card-img-width']  = `${attributes.optionCardImgWidth}px`;
            if (attributes.optionCardImgHeight > 0) swatchSizeStyle['--cf-card-img-height'] = `${attributes.optionCardImgHeight}px`;
        }
        if (attributes.optionStyle === 'text') {
            const ts = attributes;
            if (ts.textSwatchFontSize > 0)            swatchSizeStyle['--cf-ts-font-size']    = `${ts.textSwatchFontSize}px`;
            if (ts.textSwatchFontWeight)               swatchSizeStyle['--cf-ts-font-weight']  = ts.textSwatchFontWeight;
            if (ts.textSwatchLineHeight > 0)           swatchSizeStyle['--cf-ts-line-height']  = ts.textSwatchLineHeight;
            if (ts.textSwatchColor)                    swatchSizeStyle['--cf-ts-color']        = ts.textSwatchColor;
            if (ts.textSwatchBackground)               swatchSizeStyle['--cf-ts-bg']           = ts.textSwatchBackground;
            if (ts.textSwatchColorChecked)             swatchSizeStyle['--cf-ts-color-checked']= ts.textSwatchColorChecked;
            if (ts.textSwatchBackgroundChecked)        swatchSizeStyle['--cf-ts-bg-checked']   = ts.textSwatchBackgroundChecked;
            if (ts.textSwatchBorderColor)              swatchSizeStyle['--cf-ts-border-color'] = ts.textSwatchBorderColor;
            if (ts.textSwatchBorderWidth > 0)          swatchSizeStyle['--cf-ts-border-width'] = `${ts.textSwatchBorderWidth}px`;
            if (ts.textSwatchBorderStyle)              swatchSizeStyle['--cf-ts-border-style'] = ts.textSwatchBorderStyle;
            if (ts.textSwatchBorderRadius > 0)         swatchSizeStyle['--cf-ts-border-radius']= `${ts.textSwatchBorderRadius}px`;
            if (ts.textSwatchPaddingV > 0 || ts.textSwatchPaddingH > 0)
                swatchSizeStyle['--cf-ts-padding'] = `${ts.textSwatchPaddingV || 0}px ${ts.textSwatchPaddingH || 0}px`;
        }
        if (attributes.optionFontSize > 0) swatchSizeStyle['--cf-option-font-size'] = `${attributes.optionFontSize}px`;

        // Field container border CSS vars (independent of swatch mode)
        const fieldBorderVars = {};
        if (attributes.fieldBorderWidth > 0) {
            fieldBorderVars['--cf-field-border-width'] = `${attributes.fieldBorderWidth}px`;
            if (attributes.fieldBorderStyle) fieldBorderVars['--cf-field-border-style'] = attributes.fieldBorderStyle;
            if (attributes.fieldBorderColor) fieldBorderVars['--cf-field-border-color'] = attributes.fieldBorderColor;
            if (attributes.fieldBorderRadius > 0) fieldBorderVars['--cf-field-border-radius'] = `${attributes.fieldBorderRadius}px`;
        }

        // Filter & Search: same wrapper classes / scroll-box height as the PHP renderer.
        const choiceFilterProps = getChoiceFilterWrapperProps(attributes);

        // Merge validation attributes with innerBlocksProps
        const fieldsetProps = {
            ...innerBlocksProps,
            role: 'group',
            'aria-labelledby': name ? `${name}-label` : undefined,
            ...validationAttrs,
            className: [innerBlocksProps.className, attributes.fieldBorderWidth > 0 ? 'has-field-border' : '', attributes.optionStyle === 'card' ? 'cf-field-card' : '', choiceFilterProps.className].filter(Boolean).join(' '),
            style: { ...(innerBlocksProps.style || {}), ...swatchSizeStyle, ...fieldBorderVars, ...choiceFilterProps.style },
        };

        return (
            <>
                <InspectorControls>
                    <RadioFieldPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                    <ReInitButton />
                </InspectorControls>
                <InspectorControls group="styles">
                    <FieldBorderPanel attributes={attributes} setAttributes={setAttributes} />
                </InspectorControls>
                <div {...fieldsetProps} />
            </>
        );
    },
    save({ attributes }) {
        const { name, required, requiredMessage, cfRequired, fieldBorderWidth } = attributes;

        // Build validation data attributes
        const validationAttrs = {};

        if (name) {
            validationAttrs['data-fieldname'] = name;
            validationAttrs['aria-describedby'] = `${name}-error`;
        }

        // For radio fields, required means minselected=1
        if (required) {
            validationAttrs['data-validate-minselected'] = '1';
            if (requiredMessage) {
                validationAttrs['data-validate-minselected-message'] = requiredMessage;
            }
        }

        // Dynamic-required expression (read off the wrapper by the runtime).
        if (cfRequired) {
            validationAttrs['data-cf-required'] = cfRequired;
        }

        const saveProps = useBlockProps.save({
            ...validationAttrs,
            role: 'group',
            'aria-labelledby': name ? `${name}-label` : undefined,
            'data-craftforms-field': name || undefined,
            className: [fieldBorderWidth > 0 ? 'has-field-border' : '', attributes.optionStyle === 'card' ? 'cf-field-card' : ''].filter(Boolean).join(' ') || undefined,
        });
        return (
            <div {...saveProps}>
                <InnerBlocks.Content />
            </div>
        );
    },
    deprecated: [
        {
            // Custom-message generation: the required message lived only in the HTML
            // (data-validate-minselected-message) and never in the block-comment JSON,
            // so the current save() regenerates without it and validation fails. Source
            // the message back out of the HTML so save() reproduces the stored markup
            // exactly, then migrate() persists it into the requiredMessage attribute.
            // This must come BEFORE the __() deprecations below, which would otherwise
            // clobber the custom message with the translated default.
            attributes: {
                ...blockMetadata.attributes,
                requiredMessage: {
                    type: 'string',
                    source: 'attribute',
                    // Without a selector WordPress reads the parser's <body>, not the wrapper, and finds nothing.
                    selector: '[data-validate-minselected-message]',
                    attribute: 'data-validate-minselected-message',
                },
            },
            isEligible(attributes) {
                return !!attributes.requiredMessage;
            },
            migrate(attributes) {
                return { ...attributes };
            },
            save({ attributes }) {
                const { name, required, requiredMessage, fieldBorderWidth } = attributes;
                const validationAttrs = {};
                if (name) {
                    validationAttrs['data-fieldname'] = name;
                    validationAttrs['aria-describedby'] = `${name}-error`;
                }
                if (required) {
                    validationAttrs['data-validate-minselected'] = '1';
                    if (requiredMessage) {
                        validationAttrs['data-validate-minselected-message'] = requiredMessage;
                    }
                }
                const saveProps = useBlockProps.save({
                    ...validationAttrs,
                    role: 'group',
                    'aria-labelledby': name ? `${name}-label` : undefined,
                    'data-craftforms-field': name || undefined,
                    className: fieldBorderWidth > 0 ? 'has-field-border' : undefined,
                });
                return (
                    <div {...saveProps}>
                        <InnerBlocks.Content />
                    </div>
                );
            }
        },
        {
            // Previous save: had data-craftforms-field but used __() for the message.
            // isEligible bypasses HTML comparison so migrate() runs even when the stored
            // HTML has a different locale's translation than __() currently returns.
            attributes: blockMetadata.attributes,
            isEligible(attributes) {
                return !!attributes.required && !attributes.requiredMessage;
            },
            migrate(attributes) {
                return {
                    ...attributes,
                    requiredMessage: __('This field is required', 'craftforms')
                };
            },
            save({ attributes }) {
                const { name, required } = attributes;
                const validationAttrs = {};
                if (name) {
                    validationAttrs['data-fieldname'] = name;
                    validationAttrs['aria-describedby'] = `${name}-error`;
                }
                if (required) {
                    validationAttrs['data-validate-minselected'] = '1';
                    validationAttrs['data-validate-minselected-message'] =
                        __('This field is required', 'craftforms');
                }
                const saveProps = useBlockProps.save({
                    ...validationAttrs,
                    role: 'group',
                    'aria-labelledby': name ? `${name}-label` : undefined,
                    'data-craftforms-field': name || undefined,
                });
                return (
                    <div {...saveProps}>
                        <InnerBlocks.Content />
                    </div>
                );
            }
        },
        {
            // Oldest save: no data-craftforms-field attribute on the wrapper.
            attributes: blockMetadata.attributes,
            save({ attributes }) {
                const { name, required } = attributes;
                const validationAttrs = {};
                if (name) {
                    validationAttrs['data-fieldname'] = name;
                    validationAttrs['aria-describedby'] = `${name}-error`;
                }
                if (required) {
                    validationAttrs['data-validate-minselected'] = '1';
                    validationAttrs['data-validate-minselected-message'] =
                        __('This field is required', 'craftforms');
                }
                const saveProps = useBlockProps.save({
                    ...validationAttrs,
                    role: 'group',
                    'aria-labelledby': name ? `${name}-label` : undefined,
                });
                return (
                    <div {...saveProps}>
                        <InnerBlocks.Content />
                    </div>
                );
            }
        }
    ],
});
