import { registerBlockType, createBlock } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InspectorControls, InnerBlocks } from '@wordpress/block-editor';
import { useEffect, useRef, useMemo, useState } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { getChoiceFilterWrapperProps } from '../shared/utils/choice-filter-config';
import FieldBorderPanel from '../shared/components/FieldBorderPanel';
import { ReInitButton, CheckboxesFieldPanels, translateBlockMetadata, choiceFieldTransformsTo } from '../shared';


// Facet values that are all blank count as "no facets", so an option whose facet
// inputs were cleared round-trips identically to one that never had any.
const isEmptyFacets = (facets) => !facets || !Object.values(facets).some(v => String(v ?? '').trim() !== '');

/**
 * Generate inner blocks template from options array
 */
const generateTemplate = (options, label) => {
    // NOTE: each option entry intentionally OMITS an inner-blocks template (the
    // 3rd array element). Under templateLock:'all', synchronizeBlocksWithTemplate
    // recurses into each option using this template; a missing inner template means
    // "leave the option's existing children alone" — so rich option content
    // (core/image, paragraphs, a formatted choice-label) survives import/reload
    // instead of being truncated to a bare choice-label. Brand-new options still
    // get a seeded choice-label from the option block's own edit() template.
    const optionBlocks = options.map(opt => [
        'craftforms/checkbox-option',
        {
            label:       opt.label,
            value:       opt.value,
            checked:     opt.checked || false,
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
        ['craftforms/label', { content: label || 'Checkbox Group', tagName: 'span' }],
        ['craftforms/options-group', {}, optionBlocks],
        ['craftforms/form-error', {}]
    ];
};

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M7 12l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
    },
    // Switch between Select / Radio / Checkboxes, keeping options + settings.
    transforms: {
        to: choiceFieldTransformsTo(blockMetadata.name),
    },
    edit({ attributes, setAttributes, clientId }) {
        const blockProps = useBlockProps({
            className: 'wp-block-craftforms-field wp-block-craftforms-checkboxes-field'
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
            () => generateTemplate(attributes.options || [], attributes.label),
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

            const existing = optionsGroup.innerBlocks.filter(b => b.name === 'craftforms/checkbox-option');
            const opts = attributes.options || [];

            const optAttrs = (opt) => ({
                label:       opt.label,
                value:       opt.value,
                checked:     opt.checked || false,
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
                // Update attributes in place; preserve each option's inner blocks.
                existing.forEach((b, i) => {
                    const next = optAttrs(opts[i]);
                    const changed = Object.keys(next).some(
                        k => JSON.stringify(b.attributes[k]) !== JSON.stringify(next[k])
                    );
                    if (changed) updateBlockAttributes(b.clientId, next);
                    reseedChoiceLabel(b, opts[i].label);
                });
            } else {
                // Reconcile: reuse existing option blocks (with their inner content) by
                // value where possible; create fresh (seeded) blocks for new values.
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
                        'craftforms/checkbox-option',
                        optAttrs(opt),
                        [createBlock('craftforms/choice-label', { content: opt.label || '' })]
                    );
                });
                replaceInnerBlocks(optionsGroup.clientId, newBlocks, false);
            }

            releaseSync();
        }, [syncTick, attributes.options, attributes.name, attributes.optionStyle, attributes.optionShape, clientId, innerBlocks, replaceInnerBlocks, updateBlockAttributes]);

        // SYNC 2: Inner blocks -> Options attribute (when user edits labels inline)
        useEffect(() => {
            if (isSyncingRef.current) return;
            if (!innerBlocks.length) return;

            // Get options from within options-group
            const optionsGroupBlock = innerBlocks.find(b => b.name === 'craftforms/options-group');
            const checkboxOptionBlocks = optionsGroupBlock
                ? optionsGroupBlock.innerBlocks.filter(b => b.name === 'craftforms/checkbox-option')
                : [];

            const newOptions = checkboxOptionBlocks.map(b => ({
                label:   b.attributes.label   || '',
                value:   b.attributes.value   || '',
                checked: b.attributes.checked || false,
                ...(b.attributes.price  !== undefined ? { price: b.attributes.price }  : {}),
                ...(b.attributes.annotation ? { annotation: b.attributes.annotation } : {}),
                ...(b.attributes.color  ? { color: b.attributes.color }  : {}),
                ...(b.attributes.image?.url ? { image: b.attributes.image } : {}),
                ...(b.attributes.description ? { description: b.attributes.description } : {}),
                ...(!isEmptyFacets(b.attributes.facets) ? { facets: b.attributes.facets } : {}),
                ...(b.attributes.group ? { group: b.attributes.group } : {}),
            }));

            const normalize = (opts) => (opts || []).map(o => ({
                label:      o.label   || '',
                value:      o.value   || '',
                checked:    o.checked || false,
                price:      o.price   ?? null,
                annotation: o.annotation || '',
                color:      o.color   || '',
                image:      { id: o.image?.id ?? null, url: o.image?.url || '', alt: o.image?.alt || '' },
                description: o.description || '',
                facets:     isEmptyFacets(o.facets) ? {} : o.facets,
                group:      o.group || '',
            }));
            const newOptionsJson     = JSON.stringify(normalize(newOptions));
            const currentOptionsJson = JSON.stringify(normalize(attributes.options));

            if (newOptionsJson !== currentOptionsJson && checkboxOptionBlocks.length > 0) {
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

        // SYNC 3: Sync field name to child option blocks
        useEffect(() => {
            if (!innerBlocks.length) return;

            const optionsGroupBlock = innerBlocks.find(b => b.name === 'craftforms/options-group');
            if (!optionsGroupBlock) return;

            const checkboxOptionBlocks = optionsGroupBlock.innerBlocks.filter(
                b => b.name === 'craftforms/checkbox-option'
            );

            const expectedName = attributes.name ? `${attributes.name}` : undefined;

            checkboxOptionBlocks.forEach(block => {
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
                .filter(b => b.name === 'craftforms/checkbox-option')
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

        // SYNC 6: options[].checked -> option `checked` (checkbox is multi-select).
        // Drives the editor's checked visual for every style (default/card/swatch).
        // SYNC 1 only fires when the options JSON changes; this also covers initial
        // mount so the configured default-checked state is reliably reflected.
        useEffect(() => {
            if (!innerBlocks.length) return;

            const optionsGroup = innerBlocks.find(b => b.name === 'craftforms/options-group');
            if (!optionsGroup) return;

            const opts = attributes.options || [];
            optionsGroup.innerBlocks
                .filter(b => b.name === 'craftforms/checkbox-option')
                .forEach((block, i) => {
                    const opt = opts.find(o => o.value === block.attributes.value) || opts[i];
                    const shouldCheck = !!(opt && opt.checked);
                    if (block.attributes.checked !== shouldCheck) {
                        updateBlockAttributes(block.clientId, { checked: shouldCheck });
                    }
                });
        }, [attributes.options, innerBlocks, updateBlockAttributes]);

        // Auto-set message attributes when validation conditions are first enabled (new blocks)
        // eslint-disable-next-line react-hooks/exhaustive-deps
        useEffect(() => {
            const updates = {};
            if (attributes.required && !attributes.requiredMessage) {
                updates.requiredMessage = __('This field is required', 'craftforms');
            }
            if (attributes.min > 0 && !attributes.minMessage) {
                updates.minMessage = __('Please select at least {{min}} option(s)', 'craftforms');
            }
            if (attributes.max > 0 && !attributes.maxMessage) {
                updates.maxMessage = __('Please select at most {{max}} option(s)', 'craftforms');
            }
            if (Object.keys(updates).length) {
                setAttributes(updates);
            }
        }, [attributes.required, attributes.min, attributes.max]);

        // Build validation data attributes for editor preview
        const validationAttrs = {};
        const { name, min, max, required } = attributes;

        if (name) {
            validationAttrs['data-fieldname'] = name;
        }

        // Determine effective minimum: when required=true, ensure at least 1
        const effectiveMin = required ? Math.max(1, min || 0) : min;

        if (effectiveMin > 0) {
            validationAttrs['data-validate-minselected'] = effectiveMin;

            // Use generic "required" message for simple required case (min=1)
            // Use specific count message when user explicitly wants min>1
            if (effectiveMin === 1 && required && (!min || min <= 1)) {
                validationAttrs['data-validate-minselected-message'] =
                    attributes.requiredMessage || __('This field is required', 'craftforms');
            } else {
                validationAttrs['data-validate-minselected-message'] =
                    attributes.minMessage || __('Please select at least {{min}} option(s)', 'craftforms');
            }
        }

        if (max > 0) {
            validationAttrs['data-validate-maxselected'] = max;
            validationAttrs['data-validate-maxselected-message'] =
                attributes.maxMessage || __('Please select at most {{max}} option(s)', 'craftforms');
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
                    <CheckboxesFieldPanels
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
        const { name, min, max, required, requiredMessage, minMessage, maxMessage, cfRequired, fieldBorderWidth } = attributes;

        // Build validation data attributes
        const validationAttrs = {};

        if (name) {
            validationAttrs['data-fieldname'] = name;
            validationAttrs['aria-describedby'] = `${name}-error`;
        }

        // Determine effective minimum: when required=true, ensure at least 1
        const effectiveMin = required ? Math.max(1, min || 0) : min;

        if (effectiveMin > 0) {
            validationAttrs['data-validate-minselected'] = effectiveMin;

            // Use generic "required" message for simple required case (min=1)
            // Use specific count message when user explicitly wants min>1
            const msg = (effectiveMin === 1 && required && (!min || min <= 1))
                ? requiredMessage
                : minMessage;
            if (msg) validationAttrs['data-validate-minselected-message'] = msg;
        }

        if (max > 0) {
            validationAttrs['data-validate-maxselected'] = max;
            if (maxMessage) validationAttrs['data-validate-maxselected-message'] = maxMessage;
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
            // Custom-message generation: the validation messages lived only in the HTML
            // (data-validate-minselected-message / data-validate-maxselected-message) and
            // never in the block-comment JSON, so the current save() regenerates without
            // them and validation fails. Source the messages back out of the HTML so
            // save() reproduces the stored markup exactly, then migrate() routes each one
            // into the correct attribute (requiredMessage vs minMessage, and maxMessage).
            // Must come BEFORE the __() deprecations below, which would otherwise clobber
            // the custom messages with translated defaults.
            attributes: {
                ...blockMetadata.attributes,
                __cfMinMsg: {
                    type: 'string',
                    source: 'attribute',
                    // Without a selector WordPress reads the parser's <body>, not the wrapper, and finds nothing.
                    selector: '[data-validate-minselected-message]',
                    attribute: 'data-validate-minselected-message',
                },
                __cfMaxMsg: {
                    type: 'string',
                    source: 'attribute',
                    // Without a selector WordPress reads the parser's <body>, not the wrapper, and finds nothing.
                    selector: '[data-validate-maxselected-message]',
                    attribute: 'data-validate-maxselected-message',
                },
            },
            isEligible(attributes) {
                return !!attributes.__cfMinMsg || !!attributes.__cfMaxMsg;
            },
            migrate(attributes) {
                const { min, max, required, __cfMinMsg, __cfMaxMsg } = attributes;
                const effectiveMin = required ? Math.max(1, min || 0) : min;
                const isSimpleRequired = effectiveMin === 1 && required && (!min || min <= 1);
                const next = { ...attributes };
                if (__cfMinMsg) {
                    if (isSimpleRequired) {
                        next.requiredMessage = __cfMinMsg;
                    } else {
                        next.minMessage = __cfMinMsg;
                    }
                }
                if (__cfMaxMsg) {
                    next.maxMessage = __cfMaxMsg;
                }
                delete next.__cfMinMsg;
                delete next.__cfMaxMsg;
                return next;
            },
            save({ attributes }) {
                const { name, min, max, required, __cfMinMsg, __cfMaxMsg, fieldBorderWidth } = attributes;
                const validationAttrs = {};
                if (name) {
                    validationAttrs['data-fieldname'] = name;
                    validationAttrs['aria-describedby'] = `${name}-error`;
                }
                const effectiveMin = required ? Math.max(1, min || 0) : min;
                if (effectiveMin > 0) {
                    validationAttrs['data-validate-minselected'] = effectiveMin;
                    if (__cfMinMsg) {
                        validationAttrs['data-validate-minselected-message'] = __cfMinMsg;
                    }
                }
                if (max > 0) {
                    validationAttrs['data-validate-maxselected'] = max;
                    if (__cfMaxMsg) {
                        validationAttrs['data-validate-maxselected-message'] = __cfMaxMsg;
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
            // Previous save: had data-craftforms-field but used __() for messages.
            // isEligible bypasses HTML comparison so migrate() runs even when the stored
            // HTML has a different locale's translation than __() currently returns.
            attributes: blockMetadata.attributes,
            isEligible(attributes) {
                const { required, min, max } = attributes;
                const effectiveMin = required ? Math.max(1, min || 0) : min;
                if (effectiveMin > 0) {
                    const neededMsg = (effectiveMin === 1 && required && (!min || min <= 1))
                        ? attributes.requiredMessage
                        : attributes.minMessage;
                    if (!neededMsg) return true;
                }
                if (max > 0 && !attributes.maxMessage) return true;
                return false;
            },
            migrate(attributes) {
                return {
                    ...attributes,
                    requiredMessage: attributes.requiredMessage || __('This field is required', 'craftforms'),
                    minMessage: attributes.minMessage || __('Please select at least {{min}} option(s)', 'craftforms'),
                    maxMessage: attributes.maxMessage || __('Please select at most {{max}} option(s)', 'craftforms'),
                };
            },
            save({ attributes }) {
                const { name, min, max, required } = attributes;
                const validationAttrs = {};
                if (name) {
                    validationAttrs['data-fieldname'] = name;
                    validationAttrs['aria-describedby'] = `${name}-error`;
                }
                const effectiveMin = required ? Math.max(1, min || 0) : min;
                if (effectiveMin > 0) {
                    validationAttrs['data-validate-minselected'] = effectiveMin;
                    if (effectiveMin === 1 && required && (!min || min <= 1)) {
                        validationAttrs['data-validate-minselected-message'] =
                            __('This field is required', 'craftforms');
                    } else {
                        validationAttrs['data-validate-minselected-message'] =
                            __('Please select at least {{min}} option(s)', 'craftforms');
                    }
                }
                if (max > 0) {
                    validationAttrs['data-validate-maxselected'] = max;
                    validationAttrs['data-validate-maxselected-message'] =
                        __('Please select at most {{max}} option(s)', 'craftforms');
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
                const { name, min, max, required } = attributes;
                const validationAttrs = {};
                if (name) {
                    validationAttrs['data-fieldname'] = name;
                    validationAttrs['aria-describedby'] = `${name}-error`;
                }
                const effectiveMin = required ? Math.max(1, min || 0) : min;
                if (effectiveMin > 0) {
                    validationAttrs['data-validate-minselected'] = effectiveMin;
                    if (effectiveMin === 1 && required && (!min || min <= 1)) {
                        validationAttrs['data-validate-minselected-message'] =
                            __('This field is required', 'craftforms');
                    } else {
                        validationAttrs['data-validate-minselected-message'] =
                            __('Please select at least {{min}} option(s)', 'craftforms');
                    }
                }
                if (max > 0) {
                    validationAttrs['data-validate-maxselected'] = max;
                    validationAttrs['data-validate-maxselected-message'] =
                        __('Please select at most {{max}} option(s)', 'craftforms');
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
