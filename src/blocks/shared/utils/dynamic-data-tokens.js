/**
 * Curated {{namespace.path}} tokens for the cross-surface Dynamic Data picker.
 * Mirrors the server namespaces resolved by includes/class-merge-tags.php
 * (form-render context) and includes/submit-actions/abstract-submit-action.php
 * (submit-action context) — see kb/craftforms/ROADMAP.md "Dynamic Data picker".
 *
 * Only the namespaces a given resolver actually supports should be passed to
 * the picker for that surface; showing a token that silently resolves to
 * nothing is worse than not offering it.
 *
 * IMPORTANT: 'post'/'term' are ONLY valid in the form-render context
 * (Merge_Tags — "the post/term this form is currently displayed on", a
 * well-defined concept at page-view time). They must NOT be offered for
 * email/PDF/submit-action pickers: at submit time there is no page being
 * viewed, only the submission, so "which post" has no correct answer for a
 * shortcode-embedded or catalog-connected form shown on any page. Use
 * 'catalog' there instead (the connected resource/product — genuinely
 * well-defined from _resource_id/_wc_product_id) and otherwise route any
 * other external data through an exposed Smart Variable ({{field.varName}};
 * the older {{email.varName}} still resolves).
 */

// Resolved by build_context() via craftforms_submission_source() — the site the
// form was submitted from (an embed's host site, else this one). Unlike
// submission.id these need no earlier action, so they're also offered on their
// own ('source' group) where the Submission/Order group isn't shown.
const SUBMISSION_SOURCE_TOKENS = [
    { label: 'Submitted from (domain)', value: '{{submission.domain}}', hint: 'Domain of the site the form was submitted from — the host site for embedded forms, otherwise this site.' },
    { label: 'Submitted from (URL)', value: '{{submission.url}}', hint: 'Page URL the form was submitted from. For forms embedded on another site, browsers only share that site\'s address, not the full page path.' },
    { label: 'Submitter IP address', value: '{{submission.ip}}', hint: 'IP address the form was submitted from, the same one saved with the submission. It is personal data: include it only where you need it, e.g. an internal notification.' },
];

export const SERVER_TOKEN_GROUPS = {
    post: {
        key: 'post',
        label: 'Post',
        tokens: [
            { label: 'ID', value: '{{post.id}}' },
            { label: 'Title', value: '{{post.title}}' },
            { label: 'Slug', value: '{{post.slug}}' },
            { label: 'URL', value: '{{post.url}}' },
            { label: 'Type', value: '{{post.type}}' },
        ],
    },
    term: {
        key: 'term',
        label: 'Term',
        tokens: [
            { label: 'Name', value: '{{term.name}}' },
            { label: 'Slug', value: '{{term.slug}}' },
            { label: 'Description', value: '{{term.description}}' },
            { label: 'Link', value: '{{term.link}}' },
        ],
    },
    catalog: {
        key: 'catalog',
        label: 'Connected item',
        tokens: [
            { label: 'Title', value: '{{catalog.title}}' },
            { label: 'ID', value: '{{catalog.id}}' },
        ],
    },
    // 'Submission/Order': "which specific records is this submission tied to".
    // submission.id/order.id are NOT resolved by build_context()/flatten_context()
    // like the groups above — they come from the Submit_Action_Context bus (see
    // class-submit-action-context.php), populated by OTHER submit actions as
    // they run. catalog.title/catalog.id ARE resolved by build_context() (same
    // source as the 'catalog' group above) — duplicated here so both "which
    // record" tokens live in one place; kept as their own 'catalog' group too
    // for surfaces that show catalog.* without submission.id/order.id (e.g.
    // ActionSettingsModal.js). getEmailSystemTokenGroup() below is the
    // premium-aware entry point — SERVER_TOKEN_GROUPS.system is the raw list.
    system: {
        key: 'system',
        label: 'Submission/Order',
        tokens: [
            // submission.id needs a Save Submission action configured earlier in
            // this form's action list — there is no auto-injection for it.
            { label: 'Submission ID', value: '{{submission.id}}', hint: 'Resolves once a Save Submission action has run earlier in this form\'s action list.' },
            ...SUBMISSION_SOURCE_TOKENS,
            // order.id is CraftForms Catalog-only. For a Catalog-connected form
            // (premium), Create_Order_Action is auto-injected with order =>
            // PHP_INT_MIN and always runs first (class-submit-actions-manager.php
            // execute_actions()) — no manual placement needed. It's also a normal
            // selectable action type, so a user COULD add their own; only in that
            // edge case does its position in the list matter. Never resolves for a
            // WooCommerce-connected form — WC orders are created via WooCommerce's
            // own checkout-time hooks, outside this context bus entirely.
            { label: 'Order ID', value: '{{order.id}}', hint: 'CraftForms Catalog order only — resolves automatically for a Catalog-connected form. Not available for WooCommerce-connected forms. Premium only.', premium: true },
            // Coupons (2.5): published by Create_Order_Action next to order.id.
            { label: 'Order total', value: '{{order.total}}', hint: 'What the customer pays, after any coupon. CraftForms Catalog order only. Premium only.', premium: true },
            { label: 'Order subtotal (before coupon)', value: '{{order.subtotal}}', hint: 'The price before a coupon; the same as the total when no code was used. CraftForms Catalog order only. Premium only.', premium: true },
            { label: 'Order discount', value: '{{order.discount}}', hint: 'The amount a coupon took off (0 when none). CraftForms Catalog order only. Premium only.', premium: true },
            { label: 'Coupon code', value: '{{coupon.code}}', hint: 'The code used on this order, empty when none. Premium only.', premium: true },
            // Deposits (2.5).
            { label: 'Deposit', value: '{{order.deposit}}', hint: 'The deposit taken at checkout; 0 when the full price was paid. CraftForms Catalog order only. Premium only.', premium: true },
            { label: 'Amount paid', value: '{{order.amount_paid}}', hint: 'What the customer paid at checkout: the deposit, or the full total. Premium only.', premium: true },
            // Booking changes (2.5): readable times, for reschedule emails.
            { label: 'Booking time', value: '{{order.when}}', hint: 'The booking’s date and time as people read it (a stay: arrival – departure). Premium only.', premium: true },
            { label: 'Booking time before the move', value: '{{order.previous_when}}', hint: 'In a flow on “A booking is moved”: the date and time it had before. Premium only.', premium: true },
            { label: 'Balance due', value: '{{order.balance}}', hint: 'What is still to pay after the deposit; 0 when paid in full. Premium only.', premium: true },
            // Resolved directly from the submission data (build_catalog_context()),
            // not the context bus — always available if the form is resource/
            // product-connected, regardless of action order. Works for both a
            // CraftForms Catalog resource and a WooCommerce product (unlike
            // order.id, which is Catalog-only).
            { label: 'Product or catalog item name', value: '{{catalog.title}}', hint: 'The WooCommerce product or CraftForms catalog item the form is for.' },
            { label: 'Catalog ID', value: '{{catalog.id}}' },
            // From the context bus, published by a Deliver File action that ran earlier.
            { label: 'Delivered file URL', value: '{{file.url}}', hint: 'Resolves once a Deliver File action has run earlier in this form\'s action list.' },
            { label: 'Delivered file name', value: '{{file.name}}', hint: 'Resolves once a Deliver File action has run earlier in this form\'s action list.' },
            // 2.5.3: the answers as a link back to the form (Prefill_Link).
            { label: 'Prefill link', value: '{{form.prefill_link}}', hint: 'The page the form was sent from, with every answer filled in again.' },
            // 2.6.3: Form_Availability, on a form with a maximum number of entries.
            { label: 'Places left', value: '{{form.entries_left}}', hint: 'How many entries the form still takes after this one (Availability → Maximum entries).' },
            { label: 'Prefill query', value: '{{form.prefill_query}}', hint: 'Only the answers (?width=400&…), to put after any address: https://shop.example/product/awning/{{form.prefill_query}}' },
            // Request a Quote (2.5.3): published by the quote step where a form asks for quotes.
            { label: 'Quote number', value: '{{quote.number}}', hint: 'Where the form asks for a quote. Premium only.', premium: true },
            { label: 'Quote: product', value: '{{quote.product}}', hint: 'What is quoted: the WooCommerce product’s name, else the catalog item, else the form’s title. Premium only.', premium: true },
            { label: 'Quote order link', value: '{{quote.order_link}}', hint: 'Opens the form with the quote’s choices filled in, to order it. Premium only.', premium: true },
            { label: 'Quote total', value: '{{quote.total}}', hint: 'The quoted price with its currency, for the whole quantity. Premium only.', premium: true },
            { label: 'Quote quantity', value: '{{quote.quantity}}', hint: 'How many (the WooCommerce product’s quantity field), else 1. Premium only.', premium: true },
            { label: 'Quote price of one', value: '{{quote.unit_price}}', hint: 'The price of one, with its currency. Premium only.', premium: true },
            { label: 'Quote validity', value: '{{quote.validity}}', hint: '“Valid until 12 January 2027.”, or the no-end-date text from Quotes → Setup. Premium only.', premium: true },
            { label: 'Quote valid until', value: '{{quote.valid_until}}', hint: 'The quote’s last valid day; empty when quotes have no end date. Premium only.', premium: true },
            { label: 'Quote: still to choose', value: '{{quote.missing}}', hint: 'Fields left empty in the quote, e.g. “Fabric, Valance”. Premium only.', premium: true },
            { label: 'Quote: still to choose (sentence)', value: '{{quote.missing_note}}', hint: '“Still to choose: Fabric, Valance.”, empty when nothing is left to choose. Premium only.', premium: true },
            { label: 'Quote date', value: '{{quote.date}}', hint: 'The day the quote was asked. Premium only.', premium: true },
            { label: 'Quote date (YYYY-MM-DD)', value: '{{quote.date_iso}}', hint: 'The day the quote was asked, as 2026-12-14. Another format: {{ format_date(quote.date_iso, \'j F Y\') }}. Premium only.', premium: true },
            { label: 'Quote valid until (YYYY-MM-DD)', value: '{{quote.valid_until_date}}', hint: 'The quote’s last valid day, as 2027-01-12; empty when quotes have no end date. Premium only.', premium: true },
        ],
    },
    source: {
        key: 'source',
        label: 'Submission',
        tokens: SUBMISSION_SOURCE_TOKENS,
    },
    site: {
        key: 'site',
        label: 'Site',
        tokens: [
            { label: 'Name', value: '{{site.name}}' },
            { label: 'URL', value: '{{site.url}}' },
            { label: 'Tagline', value: '{{site.tagline}}' },
            { label: 'Admin email', value: '{{site.admin_email}}' },
        ],
    },
    user: {
        key: 'user',
        label: 'User',
        tokens: [
            { label: 'ID', value: '{{user.id}}' },
            { label: 'Display name', value: '{{user.display_name}}' },
            { label: 'Email', value: '{{user.email}}' },
            { label: 'Login', value: '{{user.login}}' },
        ],
    },
    date: {
        key: 'date',
        label: 'Date',
        tokens: [
            { label: 'Now', value: '{{date.now}}' },
            { label: 'Date', value: '{{date.date}}' },
            { label: 'Time', value: '{{date.time}}' },
            { label: 'Year', value: '{{date.year}}' },
        ],
    },
};

/**
 * @param {string[]} keys Subset of SERVER_TOKEN_GROUPS to include, in order.
 * @returns {Array} group objects for DynamicDataPicker's `groups` prop.
 */
export const getServerTokenGroups = (keys = []) =>
    keys.flatMap((key) => (key === 'custom_fields'
        ? getCustomFieldTokenGroups()
        : (isTokenNamespaceEnabled(key) && SERVER_TOKEN_GROUPS[key] ? [SERVER_TOKEN_GROUPS[key]] : [])));

/**
 * {{acf.x}} / {{mb.x}} / {{acpt.box.field}} tokens, one group per active plugin, from
 * the fields it has registered (window.craftformsBlocksData.customFields, built by
 * Custom_Fields::editor_data()). Resolved by Merge_Tags for the page the form is on;
 * a list or repeater reads as "a, b, c". Form-render context only, like post.*.
 *
 * @returns {Array<{key:string,label:string,tokens:Array}>}
 */
export const getCustomFieldTokenGroups = () => {
    const data = window.craftformsBlocksData?.customFields;
    if (!data?.fields?.length) return [];
    return (data.providers || [])
        .filter((p) => isTokenNamespaceEnabled(p.key))
        .map((p) => ({
            key: p.key,
            label: p.label,
            tokens: data.fields
                .filter((f) => f.provider === p.key)
                .map((f) => ({
                    label: `${f.group ? `${f.group} › ` : ''}${f.label}${f.scope === 'option' ? ' (options page)' : ''}`,
                    value: f.tag,
                })),
        }))
        .filter((g) => g.tokens.length);
};

/**
 * Whether the site offers a {{namespace.*}} token at all.
 *
 * A host can withhold a namespace through the `craftforms_feature_enabled`
 * PHP filter (key `merge_tags:<ns>`) when it can never resolve there — e.g. a
 * managed host whose forms are only ever shown as embeds on other sites has no
 * WordPress post, term or logged-in visitor to read. Merge_Tags resolves a
 * withheld namespace to an empty string, so offering it would only let an
 * author build on a token that renders nothing.
 *
 * Unlike featureEnabled(), a missing flag means ENABLED: these tokens are not a
 * PRO capability, so the build flag has nothing to say about them.
 *
 * @param {string} ns Namespace key ('post', 'term', 'user', 'meta', 'query', …).
 * @return {boolean}
 */
export function isTokenNamespaceEnabled(ns) {
    const flags = window.craftformsBlocksData?.featureFlags;
    const key = `merge_tags:${ns}`;
    if (flags && Object.prototype.hasOwnProperty.call(flags, key)) {
        return !!flags[key];
    }
    return true;
}

/**
 * Flatten DynamicDataPicker-shaped groups ({key,label,tokens:[{label,value}]})
 * into the flat {value,label,fieldName,category} shape the `{{` block-editor
 * autocomplete completer (src/index.js) and generateSiteTagOptions()/
 * generateEmailTagOptions() already use — so a group built for the picker can
 * feed both surfaces from one definition instead of drifting apart.
 *
 * @param {Array<{key:string,tokens:Array<{label:string,value:string}>}>} groups
 * @returns {Array<{value:string,label:string,fieldName:string,category:string}>}
 */
export const flattenTokenGroups = (groups = []) =>
    groups.flatMap((g) => g.tokens.map((t) => ({
        value: t.value,
        label: t.label,
        fieldName: t.value,
        category: g.key,
    })));

/**
 * The 'system' group ("Submission/Order": submission.id, order.id,
 * catalog.title, catalog.id), premium-gated — showing {{order.id}} on a free
 * install would offer a token that can never resolve, since Create Order is
 * a premium-only submit action.
 *
 * @param {boolean} isPremium
 * @returns {{key:string,label:string,tokens:Array}}
 */
export const getEmailSystemTokenGroup = (isPremium) => ({
    ...SERVER_TOKEN_GROUPS.system,
    tokens: SERVER_TOKEN_GROUPS.system.tokens.filter((t) => !t.premium || isPremium),
});

/**
 * WooCommerce order tokens — resolved when an email/PDF step runs from a flow's
 * WooCommerce order trigger (Flows\WC_Order_Trigger::order_context()). Offered only
 * where flows + WooCommerce are active, since nothing else fills them.
 *
 * @returns {{key:string,label:string,tokens:Array}|null}
 */
export const getWcOrderTokenGroup = () => (
    window.craftformsBlocksData?.flows?.enabled && window.craftformsBlocksData?.wcActive
        ? {
            key: 'wc_order',
            label: 'WooCommerce order',
            tokens: [
                { label: 'Order number', value: '{{order.number}}' },
                { label: 'Order date', value: '{{order.date_formatted}}' },
                { label: 'Order date & time', value: '{{order.date_time}}' },
                { label: 'Status', value: '{{order.status}}' },
                { label: 'Customer first name', value: '{{order.first_name}}' },
                { label: 'Customer last name', value: '{{order.last_name}}' },
                { label: 'Customer name', value: '{{order.customer_name}}' },
                { label: 'Customer email', value: '{{order.customer_email}}' },
                { label: 'Customer phone', value: '{{order.billing_phone}}' },
                { label: 'Company', value: '{{order.billing_company}}' },
                { label: 'Billing address', value: '{{order.billing_address}}' },
                { label: 'Shipping name', value: '{{order.shipping_name}}' },
                { label: 'Shipping address', value: '{{order.shipping_address}}' },
                { label: 'Shipping phone', value: '{{order.shipping_phone}}' },
                { label: 'Shipping method', value: '{{order.shipping_method}}' },
                { label: 'Payment method', value: '{{order.payment_method_title}}' },
                { label: 'Customer note', value: '{{order.customer_note}}' },
                { label: 'Subtotal', value: '{{order.subtotal}}' },
                { label: 'Discount', value: '{{order.discount}}', hint: 'Empty when the order has no discount.' },
                { label: 'Shipping cost', value: '{{order.shipping_total}}' },
                { label: 'Fees', value: '{{order.fees_total}}' },
                { label: 'Tax', value: '{{order.tax_total}}' },
                { label: 'Refunded', value: '{{order.refunded}}' },
                { label: 'Total', value: '{{order.total}}' },
                { label: 'Totals (table)', value: '{{order.totals_table}}', hint: 'Subtotal, discount, shipping, payment method and total — the same rows as WooCommerce’s emails.' },
                { label: 'Items (table)', value: '{{order.items_table}}', hint: 'Every line item with its configuration, as a ready-made table. For more control use the Order Items block.' },
                { label: 'Items (list)', value: '{{order.items_list}}' },
                { label: 'View order URL', value: '{{order.view_url}}', hint: 'The customer’s My Account page for this order.' },
                { label: 'Pay for order URL', value: '{{order.pay_url}}', hint: 'Only filled while the order still needs payment.' },
                { label: 'Edit order URL (admin)', value: '{{order.edit_url}}' },
            ],
        }
        : null
);

/**
 * {{field.<fieldName>}} tokens for the submit-action context — the canonical
 * template namespace, shared with InfoBlocks. The server resolves it through
 * Mail::token_alias() onto the submitted data Abstract_Submit_Action::
 * build_context() exposes as email.* (still accepted) — built from the flat formFields list already available
 * to ActionSettingsModal, not the live block-tree walk DynamicLabelTokenPanel
 * uses (that panel's discoverFormFields() needs the editor's block tree,
 * which the settings modal doesn't have).
 *
 * `includeAll` prepends {{all_fields.text}} — every filled-in field as plain-text
 * "Label: value" lines (Abstract_Submit_Action::build_all_fields_context()). Only
 * for multi-line plain-text settings (the Send Email Body); an HTML template uses
 * the All Form Data block instead.
 *
 * @param {Array<{name:string,label?:string}>} formFields
 * @param {{includeAll?:boolean}} [options]
 * @returns {{key:string,label:string,tokens:Array}}
 */
export const buildEmailFieldGroup = (formFields = [], { includeAll = false } = {}) => ({
    key: 'email',
    label: 'Submitted fields',
    tokens: [
        ...(includeAll ? [{
            label: 'All submitted fields',
            value: '{{all_fields.text}}',
            hint: 'Every filled-in field as “Field name: value”, one per line. Empty fields are skipped.',
        }] : []),
        ...(formFields || [])
            .filter((f) => f?.name)
            .map((f) => ({ label: f.label || f.name, value: `{{field.${f.name}}}` })),
    ],
});

/** Namespaces offered in the custom-key composer, keyed by picker context. */
export const CUSTOM_NAMESPACE_OPTIONS = {
    formRender: [
        { label: 'meta.…', value: 'meta' },
        { label: 'query.…', value: 'query' },
    ].filter((o) => isTokenNamespaceEnabled(o.value)),
    submitAction: [
        { label: 'field.…', value: 'field' },
    ],
};

/**
 * System-injected variables usable as BARE identifiers in expression contexts
 * (Price Formula, Field Conditions, Dynamic Validation) — resolved against the
 * flat client pool built by craftforms-form.js's _buildFinalPool(), same as a
 * real field name or an exposed Smart Variable. Not every var applies to every
 * form (booking/catalog vars only resolve on a resource-linked form; wc_* only
 * on a WooCommerce-connected one) — shown together since there's no reliable
 * client-side signal in the block editor for which resource type a form uses.
 */
export const SYSTEM_EXPRESSION_VARS = [
    { label: '_booking_capacity', value: '_booking_capacity', hint: 'Remaining capacity for a booking/appointment resource' },
    { label: '_entries_left', value: '_entries_left', hint: 'Places left on a form with a maximum number of entries' },
    { label: '_catalog_stock', value: '_catalog_stock', hint: 'Stock for a plain Catalog resource' },
    { label: 'wc_stock', value: 'wc_stock', hint: 'Stock for a WooCommerce-connected product' },
    { label: 'wc_sku', value: 'wc_sku', hint: 'SKU for a WooCommerce-connected product' },
    { label: 'wc_price', value: 'wc_price', hint: 'Price for a WooCommerce-connected product' },
];

const CLIENT_CATEGORY_LABELS = {
    field: 'Fields',
    error: 'Field error',
    form: 'Form',
    site: 'Site',
    email: 'Email loop',
    smartvars: 'Smart Variables',
};

/**
 * Group a flat `generateDynamicTagOptions()`-shaped array ({value,label,category})
 * into DynamicDataPicker's `groups` shape, preserving first-seen category order.
 *
 * @param {Array<{value:string,label:string,category?:string}>} tags
 * @returns {Array<{key:string,label:string,tokens:Array<{label:string,value:string}>}>}
 */
export const groupFlatTags = (tags = []) => {
    const order = [];
    const byCategory = {};
    tags.forEach(({ value, label, category = 'other' }) => {
        if (!byCategory[category]) {
            byCategory[category] = [];
            order.push(category);
        }
        byCategory[category].push({ label, value });
    });
    return order.map((category) => ({
        key: category,
        label: CLIENT_CATEGORY_LABELS[category] || category,
        tokens: byCategory[category],
    }));
};
