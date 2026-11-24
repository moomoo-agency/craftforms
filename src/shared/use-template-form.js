/**
 * Which form an email/PDF template belongs to.
 *
 * The template's own "Form" meta is usually empty: the form points at the
 * template from a submit action instead. The preview-sources endpoint finds
 * those forms, so the Dynamic Data panel, the tag pickers and the preview all
 * agree on one form without the user having to pick it again.
 */
import { useSelect } from '@wordpress/data';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

const cache = new Map();

const fetchSources = (base, postId, formId) => {
    const key = `${base}:${postId}:${formId || ''}`;
    if (!cache.has(key)) {
        const query = formId ? `?form_id=${formId}` : '';
        cache.set(key, apiFetch({ path: `/craftforms/v1/${base}/${postId}/preview-sources${query}` }).catch((error) => {
            cache.delete(key);
            throw error;
        }));
    }
    return cache.get(key);
};

/**
 * @param {'email'|'pdf'} kind
 * @param {string} metaKey Template meta holding an explicitly chosen form.
 * @return {{formId: string, linkedFormId: string, forms: Array, submissions: Array, isLoading: boolean, error: boolean}}
 */
export default function useTemplateForm(kind, metaKey) {
    const { postId, linkedFormId } = useSelect((select) => {
        const editor = select('core/editor');
        const meta = editor.getEditedPostAttribute('meta') || {};
        return { postId: editor.getCurrentPostId(), linkedFormId: String(meta[metaKey] || '') };
    }, [metaKey]);

    const [state, setState] = useState({ forms: [], formId: '', submissions: [], isLoading: true, error: false });
    const base = kind === 'pdf' ? 'pdf-templates' : 'email-templates';

    useEffect(() => {
        if (!postId) {
            return undefined;
        }
        let cancelled = false;
        setState((s) => ({ ...s, isLoading: true, error: false }));
        fetchSources(base, postId, linkedFormId)
            .then((res) => {
                if (cancelled) return;
                setState({
                    forms: res.forms || [],
                    formId: String(res.form_id || ''),
                    submissions: res.submissions || [],
                    isLoading: false,
                    error: false,
                });
            })
            .catch(() => {
                if (!cancelled) setState({ forms: [], formId: linkedFormId, submissions: [], isLoading: false, error: true });
            });
        return () => { cancelled = true; };
    }, [base, postId, linkedFormId]);

    return { ...state, formId: linkedFormId || state.formId, linkedFormId };
}
