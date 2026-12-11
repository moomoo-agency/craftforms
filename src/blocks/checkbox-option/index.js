import { registerBlockType, createBlock } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InnerBlocks } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import useOptionGroupHeading from '../shared/components/useOptionGroupHeading';
import { translateBlockMetadata, formatCardPrice } from '../shared';

// Inner blocks a user may add to compose a rich option label.
const ALLOWED_INNER = ['craftforms/choice-label', 'core/image', 'core/html', 'core/paragraph'];

// Seed a default choice-label child from a (plain or HTML) label string.
const seedChild = (label) => [createBlock('craftforms/choice-label', { content: label || '' })];

// Old saved option blocks stored the visible label in attributes/static markup.
// Each deprecation migrates that into a choice-label inner block so the option
// becomes an InnerBlocks container without a validation/recovery prompt.
const migrateToContainer = (attributes) => [attributes, seedChild(attributes.label)];

const deprecated = [
    // Most recent prior shape: dynamic option, save() === null (label rendered by
    // the parent field from its options[] array). Matches existing saved forms.
    {
        attributes: blockMetadata.attributes,
        save() { return null; },
        migrate: migrateToContainer,
    },
    // v3 → v4: options emitted static <label> markup.
    {
        attributes: blockMetadata.attributes,
        migrate: migrateToContainer,
        save({ attributes }) {
            const blockProps = useBlockProps.save();
            const { value, checked, label, annotation, name, optionStyle, optionShape, color, image } = attributes;
            const fieldName  = name || 'checkbox';
            const inputName  = `${fieldName}[]`;

            const isText    = optionStyle === 'text';
            const isColor   = optionStyle === 'color';
            const isImage   = optionStyle === 'image';
            const isSwatch  = isColor || isImage || isText;
            const hasVisual = isText || (isColor && color) || (isImage && image?.url);
            const tooltipId = !isText && name && value ? `cf-tip-${name}-${value}` : undefined;

            const labelClass = [
                blockProps.className,
                isSwatch ? `cf-is-swatch-${optionStyle}` : '',
                isSwatch && !isText ? `cf-swatch-shape-${optionShape || 'square'}` : ''
            ].filter(Boolean).join(' ');

            return (
                <label {...blockProps} className={labelClass}>
                    <input type="checkbox" name={inputName} value={value} defaultChecked={checked} />
                    {isText ? (
                        <span className="cf-swatch-visual" aria-hidden="true" data-label={label}>
                            {label}
                        </span>
                    ) : isSwatch && hasVisual ? (
                        <>
                            <span
                                className="cf-swatch-visual"
                                style={isColor ? { backgroundColor: color } : undefined}
                                data-label={label}
                                aria-label={label}
                                tabIndex={0}
                            >
                                {isImage && image?.url && (
                                    <img src={image.url} alt={image.alt || label} />
                                )}
                            </span>
                            {tooltipId && (
                                <span className="cf-swatch-tooltip" id={tooltipId} popover="auto" role="tooltip">
                                    {label}
                                </span>
                            )}
                        </>
                    ) : (
                        <span>{label}</span>
                    )}
                    {annotation && (
                        <span className="cf-option-annotation" data-cf-template={annotation}>
                            {annotation}
                        </span>
                    )}
                </label>
            );
        }
    },
    // v2 → v3: pre-swatch save (original attribute shape)
    {
        attributes: {
            label:   { type: 'string', default: 'Option' },
            value:   { type: 'string', default: '' },
            checked: { type: 'boolean', default: false },
            name:    { type: 'string' }
        },
        migrate: migrateToContainer,
        save({ attributes }) {
            const blockProps = useBlockProps.save();
            const fieldName  = attributes.name || 'checkbox';
            const name       = `${fieldName}[]`;
            return (
                <label {...blockProps}>
                    <input type="checkbox" name={name} value={attributes.value}
                        defaultChecked={attributes.checked} />
                    <span>{attributes.label}</span>
                </label>
            );
        }
    },
    // v1: original save (null)
    {
        attributes: {
            label:   { type: 'string', default: 'Option' },
            value:   { type: 'string', default: '' },
            checked: { type: 'boolean', default: false },
            name:    { type: 'string' }
        },
        migrate: migrateToContainer,
        save() { return null; }
    }
];

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    deprecated,
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M7 12l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
    },
    edit({ attributes, context, clientId }) {
        const { value, checked, label, annotation, optionStyle, optionShape, color, image, price, description } = attributes;
        const fieldName  = context['craftforms/checkboxFieldName'] || 'checkbox-preview';
        const isDisabled = context['craftforms/checkboxFieldDisabled'] || false;

        const isText    = optionStyle === 'text';
        const isColor   = optionStyle === 'color';
        const isImage   = optionStyle === 'image';
        const isCard    = optionStyle === 'card';
        const isSwatch  = isColor || isImage || isText;
        const hasVisual = isText || (isColor && color) || (isImage && image?.url);
        const hasPrice  = price !== undefined && price !== null && price !== '';
        // Mirror the field-level "annotation inside swatch" setting (read from context)
        // so the editor preview matches the PHP-rendered front end.
        const annotationInside = isText && !!context['craftforms/textSwatchAnnotationInside'] && !!annotation;

        const swatchClasses = [
            isSwatch ? `cf-is-swatch-${optionStyle}` : '',
            isSwatch && !isText ? `cf-swatch-shape-${optionShape || 'square'}` : '',
            annotationInside ? 'cf-annotation-inside' : '',
            isCard ? 'cf-card-option' : ''
        ].filter(Boolean).join(' ');

        const groupHeading = useOptionGroupHeading(clientId, attributes.group);
        const blockProps = useBlockProps({
            className: swatchClasses || undefined
        });

        // The rich label lives in InnerBlocks (default style). Mounted on exactly
        // one node; hidden when a swatch/card visual is shown so children are preserved.
        const innerBlocksProps = useInnerBlocksProps(
            { className: 'cf-choice-label-wrap' },
            {
                template: [['craftforms/choice-label', { content: label || '' }]],
                templateLock: false,
                allowedBlocks: ALLOWED_INNER,
            }
        );

        // Card renders from option data; InnerBlocks are hidden (like swatches).
        const showInner = !isCard && (!isSwatch || !hasVisual);

        return (
            <>
            {groupHeading}
            <label {...blockProps}>
                <input
                    type="checkbox"
                    name={`${fieldName}[]`}
                    value={value}
                    checked={checked}
                    disabled={isDisabled}
                    onChange={() => {}}
                    aria-label={isCard ? (label || undefined) : undefined}
                    style={{ marginRight: (isCard || (isSwatch && hasVisual)) ? '0' : '8px' }}
                />
                {isCard ? (
                    <>
                        {image?.url ? (
                            <figure className="cf-card-img"><img src={image.url} alt={image.alt || ''} /></figure>
                        ) : (
                            <figure className="cf-card-img is-empty" aria-hidden="true"></figure>
                        )}
                        {label && <span className="cf-card-title">{label}</span>}
                        {description && <span className="cf-card-desc">{description}</span>}
                        {hasPrice && <span className="cf-card-price">{formatCardPrice(price)}</span>}
                    </>
                ) : isText ? (
                    <span className="cf-swatch-visual" aria-label={label} tabIndex={0}>
                        {label || __('Option label…', 'craftforms')}
                        {annotationInside && (
                            <span className="cf-option-annotation" data-cf-template={annotation}>
                                {annotation}
                            </span>
                        )}
                    </span>
                ) : isSwatch && hasVisual ? (
                    <span
                        className="cf-swatch-visual"
                        style={isColor ? { backgroundColor: color } : undefined}
                        data-label={label}
                        aria-label={label}
                        tabIndex={0}
                    >
                        {isImage && image?.url && (
                            <img src={image.url} alt={image.alt || label} />
                        )}
                    </span>
                ) : null}
                <span {...innerBlocksProps} style={{ display: showInner ? undefined : 'none' }} />
                {annotation && !annotationInside && (
                    <span className="cf-option-annotation" data-cf-template={annotation}>
                        {annotation}
                    </span>
                )}
            </label>
            </>
        );
    },
    save() {
        // Uniform container: the parent field renders all frontend markup from its
        // options[] array, borrowing this option's inner HTML (the choice-label) as
        // the visible label keyed by `value`. A style-independent save() avoids
        // block-validation churn when the option style changes, and persists the
        // rich label as body HTML (synced-pattern safe).
        const blockProps = useBlockProps.save();
        return (
            <div {...blockProps}>
                <InnerBlocks.Content />
            </div>
        );
    }
});
