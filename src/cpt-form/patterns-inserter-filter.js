/**
 * JavaScript solution to filter reusable blocks/patterns based on post type
 * This prevents craftforms patterns from being inserted into craftforms_form posts
 */

(function(wp) {
    const { apiFetch } = wp;
    const { postType, postId } = craftformsPatternFilterData

    // Create middleware that runs FIRST
    const addContextMiddleware = function(options, next) {
        // Check if this is a blocks request
        const isBlocksRequest =
            (options.path && (
                options.path.includes('/wp/v2/blocks') ||
                options.path.includes('wp-block')
            )) ||
            (options.url && (
                options.url.includes('/wp/v2/blocks') ||
                options.url.includes('wp-block')
            ));

        if (isBlocksRequest && postId) {
            if (options.path) {
                const separator = options.path.includes('?') ? '&' : '?';
                options.path = options.path + separator + 'context_post_id=' + postId;
            }
        }

        return next(options);
    };

    // Use the middleware - register it immediately
    apiFetch.use(addContextMiddleware);

    // Also try to intercept at dom ready
    wp.domReady(function() {
        // Double-check middleware is registered
        if (!apiFetch.middlewares || !apiFetch.middlewares.includes(addContextMiddleware)) {
            apiFetch.use(addContextMiddleware);
        }
    });

})(window.wp);