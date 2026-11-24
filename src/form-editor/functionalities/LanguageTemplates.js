import { Button, SelectControl } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useState, useEffect } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

const META_KEY = '_craftforms_language_templates';

/**
 * "Template per language" on an email/PDF template: for a language, send or
 * generate another template instead (different layout or legal text). Stored as
 * template meta { locale: template id }, saved with the template; resolved by
 * Form_Translations::template_for_locale(). An email's recipient still comes from
 * the template chosen on the action.
 */
const LanguageTemplates = ({ kind }) => {
    const postType = kind === 'pdf' ? 'craftforms_pdf' : 'craftforms_email';
    const { postId, map, templates } = useSelect((select) => {
        const editor = select('core/editor');
        return {
            postId: editor.getCurrentPostId(),
            map: editor.getEditedPostAttribute('meta')?.[META_KEY] || {},
            templates: select('core').getEntityRecords('postType', postType, {
                per_page: 100,
                status: 'publish,draft,private',
                _fields: 'id,title',
            }),
        };
    }, [postType]);
    const { editPost } = useDispatch('core/editor');
    const [languages, setLanguages] = useState(null);

    useEffect(() => {
        apiFetch({ path: '/craftforms/v1/translation-languages' })
            .then((res) => setLanguages(res.data))
            .catch(() => setLanguages({ source: '', inUse: [], languages: {} }));
    }, []);

    const rows = Object.entries(map || {});
    const setMap = (next) => editPost({ meta: { [META_KEY]: next } });
    const name = (code) => languages?.languages?.[code] || code;

    if (!languages) {
        return null;
    }

    const others = (templates || []).filter((t) => t.id !== postId);
    const used = new Set(rows.map(([code]) => code));
    const languageOptions = (current) => {
        const codes = Array.from(new Set([...(languages.inUse || []), ...Object.keys(languages.languages || {})]))
            .filter((code) => code !== languages.source && (code === current || !used.has(code)));
        const inUse = new Set(languages.inUse || []);
        codes.sort((a, b) => (inUse.has(b) - inUse.has(a)) || name(a).localeCompare(name(b)));
        return codes.map((code) => ({ value: code, label: name(code) }));
    };

    return (
        <div className="cf-language-templates">
            <p className="cf-panel-description">
                {kind === 'pdf'
                    ? __('Generate another template for a language instead of translating this one, e.g. for its own layout or legal text.', 'craftforms')
                    : __('Send another template for a language instead of translating this one, e.g. for its own layout or legal text. The recipient still comes from the template chosen on the action.', 'craftforms')}
            </p>
            {rows.map(([code, templateId]) => (
                <div key={code} className="cf-language-templates__row">
                    <SelectControl
                        label={__('Language', 'craftforms')}
                        value={code}
                        options={languageOptions(code)}
                        onChange={(next) => {
                            const copy = { ...map };
                            delete copy[code];
                            setMap({ ...copy, [next]: templateId });
                        }}
                        __nextHasNoMarginBottom
                        __next40pxDefaultSize
                    />
                    <SelectControl
                        label={__('Template', 'craftforms')}
                        value={String(templateId)}
                        options={[
                            { value: '', label: __('Choose…', 'craftforms') },
                            ...others.map((t) => ({ value: String(t.id), label: t.title?.raw || t.title?.rendered || `#${t.id}` })),
                        ]}
                        onChange={(next) => setMap({ ...map, [code]: Number(next) || 0 })}
                        __nextHasNoMarginBottom
                        __next40pxDefaultSize
                    />
                    <Button
                        variant="link"
                        isDestructive
                        onClick={() => {
                            const copy = { ...map };
                            delete copy[code];
                            setMap(copy);
                        }}
                    >
                        {/* translators: %s: language name */}
                        {sprintf(__('Remove %s', 'craftforms'), name(code))}
                    </Button>
                </div>
            ))}
            {languageOptions('').length > 0 && (
                <Button
                    variant="secondary"
                    className="cf-panel-btn-full"
                    onClick={() => {
                        const first = languageOptions('')[0]?.value;
                        if (first) setMap({ ...map, [first]: 0 });
                    }}
                >
                    {__('Use another template for a language', 'craftforms')}
                </Button>
            )}
        </div>
    );
};

export default LanguageTemplates;
