import { useState, useEffect } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import { extractFieldsFromRawContent } from './field-discovery';
import { buildEmailFieldGroup } from './dynamic-data-tokens';

/**
 * Fetches the form connected via `_craftforms_linked_form_id` (email/PDF
 * templates) and turns its fields + exposed Smart Variables into
 * DynamicDataPicker groups, under the canonical `{{field.*}}` namespace (the
 * server maps it onto the email.* submission context — see Mail::token_alias();
 * PDF templates resolve the same submission context).
 *
 * @param {string|number} formId
 * @returns {{groups: Array, isLoading: boolean}}
 */
export default function useConnectedFormTokens(formId) {
    const [fields, setFields] = useState({});
    const [exposedVars, setExposedVars] = useState([]);
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
        if (!formId) {
            setFields({});
            setExposedVars([]);
            return;
        }

        let cancelled = false;
        setIsLoading(true);

        apiFetch({ path: `/wp/v2/craftforms_form/${formId}?context=edit` })
            .then((form) => {
                if (cancelled) return;

                setFields(extractFieldsFromRawContent(form.content?.raw || ''));

                let formMetaData = form.meta?._craftforms_form_meta || {};
                if (typeof formMetaData === 'string') {
                    try { formMetaData = JSON.parse(formMetaData); } catch (e) { formMetaData = {}; }
                }
                setExposedVars((formMetaData.transformations || []).filter((t) => t.expose));
            })
            .catch(() => {
                if (cancelled) return;
                setFields({});
                setExposedVars([]);
            })
            .finally(() => {
                if (!cancelled) setIsLoading(false);
            });

        return () => { cancelled = true; };
    }, [formId]);

    const fieldsGroup = buildEmailFieldGroup(
        Object.entries(fields).map(([name, meta]) => ({ name, label: meta.label }))
    );

    const smartVarsGroup = {
        key: 'smartvars',
        label: __('Smart Variables', 'craftforms'),
        tokens: exposedVars.map((t) => ({ label: t.name, value: `{{field.${t.name}}}` })),
    };

    return {
        groups: [fieldsGroup, smartVarsGroup].filter((g) => g.tokens.length > 0),
        isLoading,
    };
}
