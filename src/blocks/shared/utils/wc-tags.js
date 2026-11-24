import { __ } from '@wordpress/i18n';

/**
 * WooCommerce dynamic tags / smart variables surfaced in the form editor.
 *
 * These vars (`wc_price`, `wc_sku`, `wc_stock`) are injected server-side as
 * exposed smart-variable transformations at render time on the WC product page
 * (see includes/woocommerce/class-wc-product-page__premium_only.php). The form
 * editor has no other way to know they exist, so we advertise them here.
 *
 * Gated on WooCommerce being active AND CraftForms premium being enabled — the
 * vars are only ever injected by the premium WC integration, so a free user
 * would otherwise see tags that never resolve at render.
 */

export const isWcTagsEnabled = () =>
    !!window.craftformsBlocksData?.wcActive && !!window.craftformsBlocksData?.features;

// Expression contexts (Price Formula / Smart Variables modals) — bare names.
export const WC_SMART_VARS = [
    { name: 'wc_price', label: __('Product price (WooCommerce)', 'craftforms') },
    { name: 'wc_sku',   label: __('Dynamic SKU', 'craftforms') },
    { name: 'wc_stock', label: __('Available stock', 'craftforms') },
];

// Display contexts (Infoblock tags / autocomplete) — field namespace, since
// the vars are exposed smart variables ({{field.name}} is the canonical path).
export const WC_INFOBLOCK_TAGS = [
    { value: '{{field.wc_price}}', label: __('Product price (WC)', 'craftforms'),  fieldName: 'field.wc_price', category: 'woocommerce' },
    { value: '{{field.wc_sku}}',   label: __('Dynamic SKU (WC)', 'craftforms'),    fieldName: 'field.wc_sku',   category: 'woocommerce' },
    { value: '{{field.wc_stock}}', label: __('Available stock (WC)', 'craftforms'), fieldName: 'field.wc_stock', category: 'woocommerce' },
];
