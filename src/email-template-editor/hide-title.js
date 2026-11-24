import { useEffect } from '@wordpress/element';
import { useSelect } from '@wordpress/data';

/**
 * Hide title field for email templates and form editor
 */
const HideTitle = () => {
    const postType = useSelect((select) => {
        return select('core/editor').getCurrentPostType();
    }, []);

    useEffect(() => {
        if (postType !== 'craftforms_email' && postType !== 'craftforms_form') return;

        const styleId = 'craftforms-hide-title-style';
        const cssRules = `
            .post-type-craftforms_email .editor-post-title,
            .post-type-craftforms_email .editor-post-title__block,
            .post-type-craftforms_email .editor-post-title__input,
            .post-type-craftforms_email .editor-visual-editor__post-title-wrapper,
            .post-type-craftforms_form .editor-post-title,
            .post-type-craftforms_form .editor-post-title__block,
            .post-type-craftforms_form .editor-post-title__input,
            .post-type-craftforms_form .editor-visual-editor__post-title-wrapper {
                display: none !important;
            }
        `;

        const injectStyles = (doc) => {
            if (!doc || !doc.head) return;
            if (!doc.getElementById(styleId)) {
                const style = doc.createElement('style');
                style.id = styleId;
                style.textContent = cssRules;
                doc.head.appendChild(style);
            }
        };

        const attachToIframe = (iframe) => {
            if (iframe._cfTitleAttached) return;
            iframe._cfTitleAttached = true;

            iframe.addEventListener('load', () => {
                const doc = iframe.contentDocument || iframe.contentWindow?.document;
                if (doc) injectStyles(doc);
            });

            const doc = iframe.contentDocument || iframe.contentWindow?.document;
            if (doc && doc.readyState === 'complete') {
                injectStyles(doc);
            }
        };

        // Inject into parent document (non-iframed editors)
        injectStyles(document);

        // Inject into iframe if already present
        const existingIframe = document.querySelector('iframe[name="editor-canvas"]');
        if (existingIframe) attachToIframe(existingIframe);

        // Watch persistently for new iframes (handles code → visual switches)
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                mutation.addedNodes.forEach((node) => {
                    if (node.nodeType !== 1) return;
                    let iframe = null;
                    if (node.tagName === 'IFRAME' && node.name === 'editor-canvas') {
                        iframe = node;
                    } else {
                        iframe = node.querySelector?.('iframe[name="editor-canvas"]') ?? null;
                    }
                    if (iframe) attachToIframe(iframe);
                });
            });
        });

        observer.observe(document.body, { childList: true, subtree: true });

        return () => {
            observer.disconnect();

            document.getElementById(styleId)?.remove();

            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            iframe?.contentDocument?.getElementById(styleId)?.remove();
        };
    }, [postType]);

    return null;
};

export default HideTitle;
