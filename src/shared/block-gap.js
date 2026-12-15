/**
 * "Space between blocks" for email and PDF templates (2.5.7).
 *
 * The space came from the theme (24px on many), and a classic theme offers no control
 * for it, so a quote PDF spread over two pages. The setting is CSS on the editor
 * canvas: the compilers copy the spacing they see there, so the email and the PDF get
 * what the editor shows. A block's own margin (Dimensions panel) still wins.
 */
import { useEffect } from '@wordpress/element';
import { RangeControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

export const BLOCK_GAP_META = '_craftforms_block_gap';

const STYLE_ID = 'craftforms-block-gap';

/**
 * The canvas CSS for a gap, '' for the theme's own spacing.
 *
 * Blocks at the top level and inside groups and columns get the space below them;
 * the last one none. A block with its own top / bottom margin keeps it.
 *
 * @param {string|number} gap Pixels, or '' for the theme's.
 * @return {string}
 */
export function blockGapCss(gap) {
    if (gap === '' || gap === null || gap === undefined || Number.isNaN(Number(gap))) {
        return '';
    }
    const px = Math.max(0, Math.min(200, Math.round(Number(gap))));
    const scopes = [
        '.is-root-container',
        '.is-root-container .wp-block-group.is-layout-flow',
        '.is-root-container .wp-block-group.is-layout-constrained',
        '.is-root-container .wp-block-column',
    ];
    const children = (extra = '') => scopes.map((scope) => `${scope} > *${extra}`).join(',\n');
    return `${children(':not([style*="margin-top"])')} { margin-top: 0 !important; }
${children(':not([style*="margin-bottom"])')} { margin-bottom: ${px}px !important; }
${children(':last-child:not([style*="margin-bottom"])')} { margin-bottom: 0 !important; }`;
}

/**
 * Keep the gap's CSS on the editor canvas (the iframe, or the page in the older
 * non-iframe editor).
 *
 * @param {string|number} gap
 */
export function useCanvasBlockGap(gap) {
    useEffect(() => {
        const css = blockGapCss(gap);
        const apply = () => {
            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            const doc = iframe?.contentDocument?.head ? iframe.contentDocument : document;
            let style = doc.getElementById(STYLE_ID);
            if (!css) {
                style?.remove();
                return;
            }
            if (!style) {
                style = doc.createElement('style');
                style.id = STYLE_ID;
                doc.head.appendChild(style);
            }
            if (style.textContent !== css) {
                style.textContent = css;
            }
        };
        apply();
        // The canvas iframe can be rebuilt (device preview, template mode): put it back.
        const interval = setInterval(apply, 800);
        return () => {
            clearInterval(interval);
            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            iframe?.contentDocument?.getElementById(STYLE_ID)?.remove();
            document.getElementById(STYLE_ID)?.remove();
        };
    }, [gap]);
}

/**
 * The sidebar control: a slider in px, with Reset back to the theme's spacing.
 *
 * @param {Object}   props
 * @param {string}   props.value    Stored meta value ('' = the theme's).
 * @param {Function} props.onChange Gets the new meta value.
 */
export function BlockGapControl({ value, onChange }) {
    const hasValue = value !== '' && value !== undefined && value !== null;
    return (
        <RangeControl
            __nextHasNoMarginBottom
            __next40pxDefaultSize
            label={__('Space between blocks (px)', 'craftforms')}
            value={hasValue ? Number(value) : undefined}
            onChange={(next) => onChange(next === undefined || next === null ? '' : String(next))}
            min={0}
            max={60}
            allowReset
            resetFallbackValue={undefined}
            placeholder={__('Theme', 'craftforms')}
            help={hasValue
                ? __('Applies to the whole template. A block’s own margin (Block → Dimensions) still wins.', 'craftforms')
                : __('Uses your theme’s spacing. Set a value to make the template tighter or roomier.', 'craftforms')}
        />
    );
}
