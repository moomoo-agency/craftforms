import { addFilter } from '@wordpress/hooks';
import { sprintf, __ } from '@wordpress/i18n';
import { showLockedFeatures } from '../../shared/locked-features';

/**
 * PRO blocks this site can't run (FREE build or inactive license) get a
 * "(PRO)" title suffix. The inserter item's accessible name is its title, so
 * this is what tells screen-reader users the block is locked; it also marks
 * the block in List View and the block toolbar. The list comes from the
 * server (Locked_Pro_Blocks, printed before this bundle), so it always matches
 * what renders as a placeholder.
 *
 * Where locked features are hidden (the WordPress.org package) they are left
 * out of the inserter instead, with no suffix. A form that already has one
 * still loads it, as a neutral placeholder (ProPlaceholder).
 *
 * Must be imported before any block registers.
 */
const locked = window.craftformsLockedProBlocks || {};

/**
 * PRO blocks that have no free placeholder on the server (their PHP ships with
 * PRO only), so Locked_Pro_Blocks can't list them: hidden from the inserter
 * along with the rest where locked features are hidden.
 */
const PRO_ONLY_BLOCKS = ['craftforms/order-items', 'craftforms/payment-details', 'craftforms/add-to-cart'];

addFilter('blocks.registerBlockType', 'craftforms/pro-title-suffix', (settings, name) => {
    const isLocked = Object.prototype.hasOwnProperty.call(locked, name)
        || (PRO_ONLY_BLOCKS.includes(name) && !window.craftformsBlocksData?.features);
    if (!isLocked) {
        return settings;
    }
    if (!showLockedFeatures()) {
        return {
            ...settings,
            supports: { ...settings.supports, inserter: false },
        };
    }
    if (!Object.prototype.hasOwnProperty.call(locked, name) || !settings.title) {
        return settings;
    }
    return {
        ...settings,
        /* translators: %s: block name, e.g. "Payment" */
        title: sprintf(__('%s (PRO)', 'craftforms'), settings.title),
    };
});
