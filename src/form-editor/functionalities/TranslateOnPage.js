import { Modal, Button, SelectControl, TextareaControl, Spinner, Notice } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useState, useEffect, useMemo, useRef } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

/**
 * "Translate on the page": the form as visitors see it in a language (the real
 * front-end preview, Form_Preview ?translate=1), with every text editable in place.
 * Edits save to the form's translations straight away; the form's blocks are never
 * touched. Texts that aren't on the page (messages, placeholders, the success
 * message…) are listed beside it.
 */
const TranslateOnPage = ({ isOpen, onClose, postId }) => {
    const { content, isDirty } = useSelect((select) => ({
        content: isOpen ? select('core/editor').getEditedPostContent() : '',
        isDirty: select('core/editor').isEditedPostDirty(),
    }), [isOpen]);
    const { autosave } = useDispatch('core/editor');
    const { createNotice } = useDispatch('core/notices');

    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [locale, setLocale] = useState('');
    const [src, setSrc] = useState('');
    const [visible, setVisible] = useState(null);
    const [drafts, setDrafts] = useState({});
    const [reloadKey, setReloadKey] = useState(0);
    const frame = useRef(null);

    // Texts and languages; the editor's unsaved changes are autosaved first, so the
    // page shows them too (like "Preview form in new tab").
    useEffect(() => {
        if (!isOpen) return;
        setData(null);
        setError('');
        setVisible(null);
        (async () => {
            try {
                if (isDirty) {
                    try { await autosave(); } catch (e) { /* preview the saved version */ }
                }
                const res = await apiFetch({ path: `/craftforms/v1/forms/${postId}/translations/scan`, method: 'POST', data: { content } });
                setData(res.data);
                setLocale((current) => current || res.data.locales[0] || '');
            } catch (e) {
                setError(e?.message || __('Could not load the form’s texts.', 'craftforms'));
            }
        })();
        // Once per opening.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, postId]);

    // Only a new language or "Reload page" reloads the page — not every save.
    const previewUrl = data?.previewUrl || '';
    useEffect(() => {
        if (!previewUrl || !locale) return;
        const url = new URL(previewUrl, window.location.href);
        url.searchParams.set('lang', locale);
        url.searchParams.set('translate', '1');
        url.searchParams.set('r', String(reloadKey));
        setSrc(url.toString());
        setVisible(null);
    }, [previewUrl, locale, reloadKey]);

    // Messages from the page: which texts it shows, and what was saved there.
    useEffect(() => {
        if (!isOpen) return undefined;
        const onMessage = (e) => {
            if (e.origin !== window.location.origin || e.data?.source !== 'craftforms-translate') return;
            if (frame.current && e.source !== frame.current.contentWindow) return;
            if (e.data.type === 'ready') {
                setVisible(new Set(e.data.visible || []));
            } else if (e.data.type === 'saved') {
                setData((d) => {
                    if (!d) return d;
                    const table = { ...(d.translations?.[locale] || {}) };
                    if (e.data.text) table[e.data.hash] = { ...(table[e.data.hash] || {}), t: e.data.text };
                    else delete table[e.data.hash];
                    return { ...d, translations: { ...d.translations, [locale]: table } };
                });
            }
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [isOpen, locale]);

    const languageName = (code) => data?.languages?.[code] || code;
    const table = data?.translations?.[locale] || {};
    const glossary = data?.glossary?.[locale] || {};
    const hidden = useMemo(
        () => (visible ? (data?.segments || []).filter((s) => !visible.has(s.hash)) : []),
        [data, visible]
    );
    const done = (data?.segments || []).filter((s) => table[s.hash]?.t || glossary[s.hash]).length;

    const saveHidden = async (seg) => {
        const text = drafts[seg.hash];
        if (text === undefined || text === (table[seg.hash]?.t || '')) return;
        try {
            const res = await apiFetch({
                path: `/craftforms/v1/forms/${postId}/translations`,
                method: 'POST',
                data: { locale, texts: { [seg.hash]: text }, originals: { [seg.hash]: { o: seg.text, ctx: seg.ctx } }, content },
            });
            setData(res.data);
            setDrafts((d) => {
                const next = { ...d };
                delete next[seg.hash];
                return next;
            });
        } catch (e) {
            createNotice('error', e?.message || __('Saving the translation failed.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        }
    };

    if (!isOpen) return null;

    return (
        <Modal
            title={__('Translate on the page', 'craftforms')}
            onRequestClose={onClose}
            isFullScreen
            className="craftforms-translate-on-page"
        >
            {error && <Notice status="error" isDismissible={false}>{error}</Notice>}
            {!data && !error && <div className="cf-panel-spinner"><Spinner /></div>}
            {data && !data.locales.length && (
                <Notice status="info" isDismissible={false}>
                    {__('Add a language in the Translations list first (Translate form texts → Add a language).', 'craftforms')}
                </Notice>
            )}
            {data && locale && (
                <div className="cf-top">
                    <div className="cf-top__page">
                        <div className="cf-top__bar">
                            <SelectControl
                                label={__('Language', 'craftforms')}
                                hideLabelFromVision
                                value={locale}
                                options={data.locales.map((code) => ({ value: code, label: languageName(code) }))}
                                onChange={(code) => { setLocale(code); setDrafts({}); }}
                                __nextHasNoMarginBottom
                                __next40pxDefaultSize
                            />
                            <span className="cf-top__count">
                                {/* translators: 1: translated texts, 2: all texts */}
                                {sprintf(__('%1$d / %2$d translated', 'craftforms'), done, data.segments.length)}
                            </span>
                            <Button variant="tertiary" onClick={() => setReloadKey((k) => k + 1)}>
                                {__('Reload page', 'craftforms')}
                            </Button>
                        </div>
                        {src && (
                            <iframe
                                ref={frame}
                                className="cf-top__frame"
                                src={src}
                                title={sprintf(
                                    /* translators: %s: language name */
                                    __('The form in %s, editable', 'craftforms'),
                                    languageName(locale)
                                )}
                            />
                        )}
                    </div>
                    <aside className="cf-top__side" aria-label={__('Texts not on the page', 'craftforms')}>
                        <h2 className="cf-top__side-title">{__('Not on the page', 'craftforms')}</h2>
                        <p className="cf-panel-description">
                            {__('Messages, placeholders and other texts visitors only see sometimes. Saved when you leave a field.', 'craftforms')}
                        </p>
                        {visible === null && <Spinner />}
                        {visible !== null && !hidden.length && (
                            <p className="cf-panel-empty-state">{__('Every text is on the page.', 'craftforms')}</p>
                        )}
                        {hidden.map((seg) => (
                            <div key={seg.hash} className="cf-top__item">
                                <TextareaControl
                                    label={seg.text.replace(/<[^>]*>/g, '')}
                                    help={glossary[seg.hash]
                                        ? sprintf(
                                            /* translators: %s: the site-wide wording */
                                            __('Set site-wide: “%s”.', 'craftforms'),
                                            glossary[seg.hash].replace(/<[^>]*>/g, '')
                                        )
                                        : undefined}
                                    value={drafts[seg.hash] ?? (table[seg.hash]?.t || '')}
                                    rows={1}
                                    onChange={(t) => setDrafts((d) => ({ ...d, [seg.hash]: t }))}
                                    onBlur={() => saveHidden(seg)}
                                    __nextHasNoMarginBottom
                                />
                            </div>
                        ))}
                    </aside>
                </div>
            )}
        </Modal>
    );
};

export default TranslateOnPage;
