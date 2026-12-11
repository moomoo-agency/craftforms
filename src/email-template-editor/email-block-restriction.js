/**
 * Email Template Block Restrictions
 * Limits blocks to email-safe ones only
 *
 * @package CraftForms
 * @since 1.0.0
 */
(function(wp) {
    const { addFilter } = wp.hooks;
    const { dispatch } = wp.data;

    // Allowed blocks for email templates
    const ALLOWED_BLOCKS = [
        'core/paragraph',
        'core/heading',
        'core/image',
        'core/button',
        'core/buttons',
        'core/list',
        'core/list-item',
        'core/separator',
        'core/spacer',
        'core/group',
        'core/quote',
        'craftforms/all-form-data',
        'craftforms/order-items',
        'craftforms/payment-details'
    ];

    // Hide non-allowed blocks from inserter (but keep them in registry)
    addFilter(
        'blocks.registerBlockType',
        'craftforms/email-block-restrictions',
        function(settings, name) {
            // Only allow explicitly listed blocks
            if (ALLOWED_BLOCKS.includes(name)) {
                return settings;
            }

            // Hide all other blocks from inserter
            return {
                ...settings,
                supports: {
                    ...settings.supports,
                    inserter: false
                }
            };
        }
    );

    // Show notice about restrictions
    wp.domReady(function() {
        dispatch('core/notices').createInfoNotice(
            'Only email-safe blocks are available in email templates.',
            { isDismissible: true, type: 'snackbar' }
        );
    });

})(window.wp);
