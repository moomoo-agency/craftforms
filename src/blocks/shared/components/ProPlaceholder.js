import { useBlockProps, InspectorControls, useBlockEditContext, store as blockEditorStore } from '@wordpress/block-editor';
import { PanelBody, Button, Flex } from '@wordpress/components';
import { useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';
import { showLockedFeatures } from '../../../shared/locked-features';

/**
 * Canvas placeholder shown in the editor for a block the site can't use.
 *
 * Two different reasons, two different messages:
 *
 * - FREE build (window.craftformsBlocksData.features === false): a "PRO" badge,
 *   the block label/title and an upgrade link.
 * - PRO build, but the site withholds the block's `feature` through the
 *   `craftforms_feature_enabled` filter (a host's plan, a site constant). Buying
 *   PRO changes nothing there, so the copy comes from
 *   `craftformsBlocksData.lockedNotices[feature]` — neutral by default, set by
 *   the host through the `craftforms_locked_block_notice` PHP filter.
 *
 * The real field UI is never built either way, so the block produces no inner
 * content and the server-side free placeholder renders nothing on the frontend.
 *
 * @param {Object} props
 * @param {string} props.title     - Block name shown when no label is set (e.g. "Range Slider").
 * @param {string} [props.label]   - Current field label, preferred over title when present.
 * @param {string} [props.cta]     - Upgrade call-to-action text (PRO upsell only).
 * @param {string} [props.feature] - Feature key ('file_upload', 'payments') for blocks a host may withhold.
 */
export default function ProPlaceholder({ title, label, cta, feature }) {
    const data = window.craftformsBlocksData || {};
    const { clientId } = useBlockEditContext();
    const { removeBlock } = useDispatch(blockEditorStore);
    const notice = feature && data.features ? data.lockedNotices?.[feature] : null;

    if (notice) {
        return (
            <div {...useBlockProps({ className: 'craftforms-pro-placeholder craftforms-pro-placeholder--locked' })}>
                <div className="craftforms-pro-placeholder__inner">
                    {notice.badge && <span className="craftforms-locked-badge">{notice.badge}</span>}
                    <p style={{ margin: '8px 0 0' }}><strong>{label || title}</strong></p>
                    {notice.text && <p style={{ margin: 0 }}>{notice.text}</p>}
                    {notice.ctaLabel && notice.ctaUrl && (
                        <a
                            href={notice.ctaUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="craftforms-pro-placeholder__cta"
                        >
                            {notice.ctaLabel}
                        </a>
                    )}
                </div>
            </div>
        );
    }

    // Locked features hidden (WordPress.org package): the block isn't in the inserter,
    // so this is a form that already had it. Say what happens, no PRO badge or link.
    if (!showLockedFeatures()) {
        return (
            <div {...useBlockProps({ className: 'craftforms-pro-placeholder craftforms-pro-placeholder--locked' })}>
                <div className="craftforms-pro-placeholder__inner">
                    <p style={{ margin: 0 }}><strong>{label || title}</strong></p>
                    <p style={{ margin: 0 }}>
                        {__('This block isn’t available in this version of CraftForms. It shows nothing to visitors, and a published form that contains it can’t be submitted.', 'craftforms')}
                    </p>
                    {clientId && (
                        <Button variant="secondary" isDestructive onClick={() => removeBlock(clientId)}>
                            {__('Remove block', 'craftforms')}
                        </Button>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div {...useBlockProps({ className: 'craftforms-pro-placeholder' })}>
            <InspectorControls>
                <PanelBody title={__('PRO block', 'craftforms')}>
                    <p>
                        {__('This block needs CraftForms PRO. While it’s locked it shows nothing to visitors, and a published form that contains it can’t be submitted.', 'craftforms')}
                    </p>
                    <Flex justify="flex-start" gap={2} wrap>
                        <Button
                            variant="secondary"
                            href={data.upgradeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {__('See what PRO includes', 'craftforms')}
                        </Button>
                        {clientId && (
                            <Button
                                variant="tertiary"
                                isDestructive
                                onClick={() => removeBlock(clientId)}
                            >
                                {__('Remove block', 'craftforms')}
                            </Button>
                        )}
                    </Flex>
                </PanelBody>
            </InspectorControls>
            <div className="craftforms-pro-placeholder__inner">
                <span className="craftforms-pro-badge">{__('PRO', 'craftforms')}</span>
                <p className="craftforms-pro-placeholder__title">{label || title}</p>
                <a
                    href={data.upgradeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="craftforms-pro-placeholder__cta"
                >
                    {cta || __('Upgrade to unlock this block →', 'craftforms')}
                    <span className="screen-reader-text">{__('(opens in a new tab)', 'craftforms')}</span>
                </a>
            </div>
        </div>
    );
}
