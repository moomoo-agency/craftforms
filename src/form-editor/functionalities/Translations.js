import { PluginDocumentSettingPanel } from '@wordpress/edit-post';
import { Modal, Button, SelectControl, ComboboxControl, TextControl, TextareaControl, Spinner, Notice } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useState, useEffect, useMemo, useCallback, useRef } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

import CfModalFooter, { useDiscardGuard } from '../../shared/modal-footer';
import LanguageTemplates from './LanguageTemplates';
import TranslateOnPage from './TranslateOnPage';
import './translations.css';

/**
 * Translations of the texts typed into this form (labels, placeholders, option
 * labels, messages, infoblock text…) or email template (its texts and subject),
 * per language. Free.
 *
 * Texts are found and keyed server-side (Form_Translations::extract(), a hash of
 * the original wording), from the editor's current content so unsaved edits show.
 * A translation whose original was edited since is "outdated": it stays stored,
 * is offered here (matched by field + attribute), but is never shown to visitors.
 */

const TOKEN_RE = /\{\{\s*[^}]+?\s*\}\}/g;
const tokensOf = (text) => (String(text || '').match(TOKEN_RE) || []).map((t) => t.replace(/\s+/g, ''));
const stripTags = (html) => String(html || '').replace(/<[^>]*>/g, '');

const translationsUrl = (postId, suffix = '') => `/craftforms/v1/forms/${postId}/translations${suffix}`;

/** Status of each segment in one language: done / outdated (with the old entry) / missing. */
const statusFor = (segments, table) => {
    const live = new Set(segments.map((s) => s.hash));
    const orphansByCtx = {};
    Object.entries(table || {}).forEach(([hash, entry]) => {
        if (!live.has(hash) && entry?.ctx && entry?.t) {
            orphansByCtx[entry.ctx] = entry;
        }
    });
    const out = {};
    segments.forEach((s) => {
        if (table?.[s.hash]?.t) {
            out[s.hash] = { status: 'done' };
        } else if (orphansByCtx[s.ctx]) {
            out[s.hash] = { status: 'outdated', previous: orphansByCtx[s.ctx] };
        } else {
            out[s.hash] = { status: 'missing' };
        }
    });
    return out;
};

/** What a text is, in words: "label", "option", "required message"… */
const OPTION_BLOCKS = ['craftforms/radio-option', 'craftforms/checkbox-option', 'craftforms/choice-label'];
const ATTR_KINDS = {
    content: __('label', 'craftforms'),
    label: __('label', 'craftforms'),
    help: __('help text', 'craftforms'),
    placeholder: __('placeholder', 'craftforms'),
    requiredMessage: __('required message', 'craftforms'),
    errorRequired: __('required message', 'craftforms'),
    successMessage: __('success message', 'craftforms'),
    failMessage: __('error message', 'craftforms'),
    annotation: __('option note', 'craftforms'),
    description: __('option description', 'craftforms'),
};
// Multi-step blocks and the full-screen page (texts outside the blocks).
const STEP_KINDS = {
    title: __('step title', 'craftforms'),
    progressLabel: __('progress label', 'craftforms'),
    nextLabel: __('Next button', 'craftforms'),
    backLabel: __('Back button', 'craftforms'),
    countText: __('step count', 'craftforms'),
};
const SHARE_KINDS = {
    title: __('full-screen page title', 'craftforms'),
    description: __('full-screen page description', 'craftforms'),
};
const kindOf = ({ block, attr }) => {
    const last = attr.split('.').pop();
    if (block === 'share' && SHARE_KINDS[attr]) return SHARE_KINDS[attr];
    if (/^craftforms\/(steps|step|step-progress)$/.test(block) && STEP_KINDS[attr]) return STEP_KINDS[attr];
    if (/^(options|presets|dataPoints)\.\d+\.label$/.test(attr)) return __('option', 'craftforms');
    if (/^options\.\d+\./.test(attr)) return ATTR_KINDS[last] || last;
    if (OPTION_BLOCKS.includes(block) && (attr === 'label' || attr === 'content')) return __('option', 'craftforms');
    if (block === 'craftforms/submit-button') return __('submit button', 'craftforms');
    if (block.startsWith('core/')) return block.replace('core/', '');
    if (/Message$/.test(attr)) return __('message', 'craftforms');
    return ATTR_KINDS[attr] || attr;
};

/** "bouquet · option", "Delivery · heading" — where a text is used, deduplicated. */
const whereLabel = (where) => {
    const seen = new Set();
    return where
        .map((w) => (w.field ? `${w.field} · ${kindOf(w)}` : kindOf(w)))
        .filter((l) => (seen.has(l) ? false : seen.add(l)))
        .join(', ');
};

const TranslationsModal = ({ isOpen, onClose, postId, kind }) => {
    const isTemplate = kind !== 'form';
    const { content, subject } = useSelect((select) => {
        if (!isOpen) return { content: '', subject: '' };
        const editor = select('core/editor');
        return {
            content: editor.getEditedPostContent(),
            subject: editor.getEditedPostAttribute('meta')?._craftforms_template_subject || '',
        };
    }, [isOpen]);
    const { createNotice } = useDispatch('core/notices');

    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [locale, setLocale] = useState('');
    const [extraLocales, setExtraLocales] = useState([]);
    const [drafts, setDrafts] = useState({});
    const [filter, setFilter] = useState('all');
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);

    const reset = useCallback(() => {
        setDrafts({});
        setExtraLocales([]);
        setSearch('');
        setFilter('all');
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        setData(null);
        setError('');
        reset();
        apiFetch({ path: translationsUrl(postId, '/scan'), method: 'POST', data: { content, subject } })
            .then((res) => {
                setData(res.data);
                setLocale((current) => current || res.data.locales[0] || '');
            })
            .catch((e) => setError(e?.message || __('Could not load the form’s texts.', 'craftforms')));
        // Only on open: the content is read once per session of the modal.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, postId]);

    const segments = data?.segments || [];
    const stored = data?.translations || {};
    const locales = useMemo(
        () => Array.from(new Set([...(data?.locales || []), ...extraLocales])),
        [data, extraLocales]
    );
    const languageName = (code) => data?.languages?.[code] || code;

    const isDirty = Object.keys(drafts).some((loc) =>
        Object.entries(drafts[loc]).some(([hash, text]) => (stored[loc]?.[hash]?.t || '') !== text)
    );
    const close = useCallback(() => {
        reset();
        onClose();
    }, [onClose, reset]);
    const guard = useDiscardGuard({ isDirty, onClose: close });

    // Stored translations with the unsaved drafts on top.
    const tableFor = (loc) => {
        const table = { ...(stored[loc] || {}) };
        Object.entries(drafts[loc] || {}).forEach(([hash, t]) => {
            table[hash] = { ...(table[hash] || {}), t };
        });
        return table;
    };
    // Site-wide glossary wording (Settings → Field Message Translations), which wins
    // over this form's own translation.
    const glossaryFor = (loc, hash) => data?.glossary?.[loc]?.[hash] || '';
    const countDone = (loc) => {
        const table = tableFor(loc);
        return segments.filter((s) => table[s.hash]?.t || glossaryFor(loc, s.hash)).length;
    };

    const table = tableFor(locale);
    const statuses = useMemo(() => statusFor(segments, stored[locale]), [segments, stored, locale]);

    // Filtered on the SAVED state: a row being typed into stays put under "Missing"
    // instead of vanishing after the first letter.
    const savedTable = stored[locale] || {};
    const visible = segments.filter((s) => {
        const st = (savedTable[s.hash]?.t || glossaryFor(locale, s.hash) ? 'done' : statuses[s.hash]?.status) || 'missing';
        if (filter !== 'all' && st !== filter) return false;
        if (search) {
            const q = search.toLowerCase();
            const hay = `${stripTags(s.text)} ${table[s.hash]?.t || ''} ${whereLabel(s.where)}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    const setDraft = (hash, text) => {
        setDrafts((d) => ({ ...d, [locale]: { ...(d[locale] || {}), [hash]: text } }));
    };

    const save = async () => {
        setSaving(true);
        try {
            let res = null;
            for (const loc of Object.keys(drafts)) {
                const texts = drafts[loc];
                if (!Object.keys(texts).length) continue;
                const originals = {};
                Object.keys(texts).forEach((hash) => {
                    const seg = segments.find((s) => s.hash === hash);
                    if (seg) originals[hash] = { o: seg.text, ctx: seg.ctx };
                });
                res = await apiFetch({
                    path: translationsUrl(postId),
                    method: 'POST',
                    data: { locale: loc, texts, originals, content, subject },
                });
            }
            if (res) {
                setData(res.data);
            }
            setDrafts({});
            setExtraLocales([]);
            createNotice('success', __('Translations saved.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        } catch (e) {
            createNotice('error', e?.message || __('Saving the translations failed.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        } finally {
            setSaving(false);
        }
    };

    const prune = async () => {
        try {
            const res = await apiFetch({ path: translationsUrl(postId, '/prune'), method: 'POST', data: { content, subject } });
            setData(res.data);
            createNotice('success', __('Unused translations removed.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        } catch (e) {
            createNotice('error', e?.message || __('Removing unused translations failed.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        }
    };

    // CSV (every language) / XLIFF (the selected one) for a translator, and back.
    const fileInput = useRef(null);
    const [importing, setImporting] = useState(false);
    const download = async (format) => {
        const params = new URLSearchParams({ format });
        if (format === 'xliff') params.set('locale', locale);
        try {
            const response = await apiFetch({ path: `${translationsUrl(postId, '/export')}?${params}`, parse: false });
            const blob = await response.blob();
            const match = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = match ? match[1] : `translations.${format === 'xliff' ? 'xlf' : 'csv'}`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(a.href);
        } catch (e) {
            createNotice('error', __('Export failed. Please try again.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        }
    };
    const importFile = async (file) => {
        if (!file) return;
        setImporting(true);
        try {
            const text = await file.text();
            const res = await apiFetch({
                path: translationsUrl(postId, '/import'),
                method: 'POST',
                data: { file: text, filename: file.name, content, subject },
            });
            setData(res.data);
            createNotice('success', res.message || __('Translations imported.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        } catch (e) {
            createNotice('error', e?.message || __('Import failed.', 'craftforms'), { type: 'snackbar', isDismissible: true });
        } finally {
            setImporting(false);
            if (fileInput.current) fileInput.current.value = '';
        }
    };

    const unusedCount = useMemo(() => {
        const live = new Set(segments.map((s) => s.hash));
        return Object.values(stored).reduce((n, t) => n + Object.keys(t || {}).filter((h) => !live.has(h)).length, 0);
    }, [segments, stored]);

    const addable = useMemo(() => {
        if (!data) return [];
        return Object.entries(data.languages)
            .filter(([code]) => code !== data.source && !locales.includes(code))
            .map(([code, name]) => ({ value: code, label: `${name} (${code})` }));
    }, [data, locales]);

    const openPreview = () => {
        if (!data?.previewUrl || !locale) return;
        const url = new URL(data.previewUrl, window.location.href);
        url.searchParams.set('lang', locale);
        window.open(url.toString(), `craftforms-preview-${postId}`);
    };

    if (!isOpen) return null;

    const done = locale ? countDone(locale) : 0;

    return (
        <Modal
            title={__('Translations', 'craftforms')}
            onRequestClose={guard.requestClose}
            className="craftforms-translations-modal"
            size="large"
        >
            <p className="cf-modal-description">
                {data && (kind === 'email' ? sprintf(
                    /* translators: %s: the site's language, e.g. "English (United States)" */
                    __('The template is written in %s. Translate its texts and subject into other languages; an email sent in that language (the Language setting of the Send Email Template action) uses these wordings. Untranslated texts stay in the original.', 'craftforms'),
                    languageName(data.source)
                ) : kind === 'pdf' ? sprintf(
                    /* translators: %s: the site's language, e.g. "English (United States)" */
                    __('The template is written in %s. Translate its texts into other languages; a document generated in that language (the Language setting of Generate PDF, or the submitter’s language for attached and order documents) uses these wordings. Untranslated texts stay in the original.', 'craftforms'),
                    languageName(data.source)
                ) : sprintf(
                    /* translators: %s: the site's language, e.g. "English (United States)" */
                    __('The form is written in %s. Translate its texts into other languages; visitors who see the form in that language (an embed’s language, the page’s language with WPML or Polylang, or ?lang=) get these wordings. Untranslated texts stay in the original. Option values are never translated, so prices, conditions and formulas keep working.', 'craftforms'),
                    languageName(data.source)
                ))}
            </p>

            {error && <Notice status="error" isDismissible={false}>{error}</Notice>}
            {!data && !error && <div className="cf-panel-spinner"><Spinner /></div>}

            {data && (
                <>
                    <div className="cf-translations__toolbar">
                        {locales.length > 0 && (
                            <SelectControl
                                label={__('Language', 'craftforms')}
                                value={locale}
                                options={locales.map((code) => ({
                                    value: code,
                                    label: sprintf(
                                        /* translators: 1: language name, 2: translated count, 3: total count */
                                        __('%1$s — %2$d / %3$d', 'craftforms'),
                                        languageName(code),
                                        countDone(code),
                                        segments.length
                                    ),
                                }))}
                                onChange={setLocale}
                                __nextHasNoMarginBottom
                                __next40pxDefaultSize
                            />
                        )}
                        <ComboboxControl
                            label={__('Add a language', 'craftforms')}
                            value=""
                            options={addable}
                            onChange={(code) => {
                                if (!code) return;
                                setExtraLocales((l) => [...l, code]);
                                setLocale(code);
                            }}
                            __nextHasNoMarginBottom
                            __next40pxDefaultSize
                        />
                    </div>

                    {segments.length > 0 && (
                        <div className="cf-translations__files">
                            <Button variant="tertiary" size="compact" onClick={() => download('csv')}>
                                {__('Export CSV (all languages)', 'craftforms')}
                            </Button>
                            {locale && (
                                <Button variant="tertiary" size="compact" onClick={() => download('xliff')}>
                                    {/* translators: %s: language name */}
                                    {sprintf(__('Export XLIFF (%s)', 'craftforms'), languageName(locale))}
                                </Button>
                            )}
                            <Button
                                variant="tertiary"
                                size="compact"
                                onClick={() => fileInput.current?.click()}
                                disabled={isDirty || importing}
                                title={isDirty ? __('Save the translations first.', 'craftforms') : undefined}
                                isBusy={importing}
                            >
                                {__('Import CSV or XLIFF…', 'craftforms')}
                            </Button>
                            <input
                                ref={fileInput}
                                type="file"
                                accept=".csv,.xlf,.xliff,text/csv,application/xml"
                                hidden
                                onChange={(e) => importFile(e.target.files?.[0])}
                            />
                        </div>
                    )}

                    {!segments.length && (
                        <p className="cf-panel-empty-state">{isTemplate ? __('This template has no texts to translate yet.', 'craftforms') : __('This form has no texts to translate yet.', 'craftforms')}</p>
                    )}

                    {!locale && segments.length > 0 && (
                        <p className="cf-panel-empty-state">{__('Add a language to start translating.', 'craftforms')}</p>
                    )}

                    {locale && segments.length > 0 && (
                        <>
                            <div className="cf-translations__filters">
                                <SelectControl
                                    label={__('Show', 'craftforms')}
                                    value={filter}
                                    options={[
                                        { value: 'all', label: __('All texts', 'craftforms') },
                                        { value: 'missing', label: __('Missing', 'craftforms') },
                                        { value: 'outdated', label: __('Outdated', 'craftforms') },
                                        { value: 'done', label: __('Translated', 'craftforms') },
                                    ]}
                                    onChange={setFilter}
                                    __nextHasNoMarginBottom
                                    __next40pxDefaultSize
                                />
                                <TextControl
                                    label={__('Search', 'craftforms')}
                                    value={search}
                                    onChange={setSearch}
                                    type="search"
                                    __nextHasNoMarginBottom
                                    __next40pxDefaultSize
                                />
                            </div>

                            <table className="cf-translations__table">
                                <thead>
                                    <tr>
                                        <th scope="col">{languageName(data.source)}</th>
                                        <th scope="col">{languageName(locale)}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map((seg) => {
                                        const value = table[seg.hash]?.t || '';
                                        const siteWide = glossaryFor(locale, seg.hash);
                                        const siteWording = glossaryFor(data.source, seg.hash);
                                        const st = value || siteWide ? 'done' : statuses[seg.hash]?.status || 'missing';
                                        const previous = statuses[seg.hash]?.previous;
                                        const missingTokens = value
                                            ? tokensOf(seg.text).filter((t) => !tokensOf(value).includes(t))
                                            : [];
                                        return (
                                            <tr key={seg.hash} className={`is-${st}`}>
                                                <td>
                                                    <div className="cf-translations__original">
                                                        {seg.html ? stripTags(seg.text) : seg.text}
                                                    </div>
                                                    <div className="cf-translations__where">{whereLabel(seg.where)}</div>
                                                    {siteWording && (
                                                        <div className="cf-translations__site-wide">
                                                            {sprintf(
                                                                /* translators: %s: the site-wide wording */
                                                                __('Shown as “%s” (site-wide glossary)', 'craftforms'),
                                                                stripTags(siteWording)
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                                <td>
                                                    <TextareaControl
                                                        label={sprintf(
                                                            /* translators: %s: the original text */
                                                            __('Translation of “%s”', 'craftforms'),
                                                            stripTags(seg.text).slice(0, 60)
                                                        )}
                                                        hideLabelFromVision
                                                        value={value}
                                                        rows={seg.text.length > 80 ? 3 : 1}
                                                        onChange={(t) => setDraft(seg.hash, t)}
                                                        __nextHasNoMarginBottom
                                                    />
                                                    <div className="cf-translations__meta">
                                                        <span className={`cf-translations__chip is-${st}`}>
                                                            {st === 'done' && __('Translated', 'craftforms')}
                                                            {st === 'missing' && __('Missing', 'craftforms')}
                                                            {st === 'outdated' && __('Outdated', 'craftforms')}
                                                        </span>
                                                        {seg.html && /<[a-z]/i.test(seg.text) && (
                                                            <span className="cf-translations__hint">{__('Formatting (bold, links) can be kept as HTML.', 'craftforms')}</span>
                                                        )}
                                                    </div>
                                                    {siteWide && (
                                                        <div className="cf-translations__site-wide">
                                                            {sprintf(
                                                                /* translators: %s: the site-wide translation */
                                                                __('Set site-wide: “%s”. Visitors see this instead of the translation here.', 'craftforms'),
                                                                stripTags(siteWide)
                                                            )}{' '}
                                                            {data.settingsUrl && (
                                                                <a href={data.settingsUrl} target="_blank" rel="noreferrer">
                                                                    {__('Edit the glossary', 'craftforms')}
                                                                </a>
                                                            )}
                                                        </div>
                                                    )}
                                                    {st === 'outdated' && previous && (
                                                        <div className="cf-translations__previous">
                                                            {sprintf(
                                                                /* translators: 1: the old original text, 2: its translation */
                                                                __('The original changed. It was “%1$s”, translated as “%2$s”.', 'craftforms'),
                                                                stripTags(previous.o || ''),
                                                                stripTags(previous.t)
                                                            )}{' '}
                                                            <Button variant="link" onClick={() => setDraft(seg.hash, previous.t)}>
                                                                {__('Use as a starting point', 'craftforms')}
                                                            </Button>
                                                        </div>
                                                    )}
                                                    {missingTokens.length > 0 && (
                                                        <div className="cf-translations__warning" role="alert">
                                                            {sprintf(
                                                                /* translators: %s: list of {{tokens}} */
                                                                __('Missing from the translation: %s', 'craftforms'),
                                                                missingTokens.join(', ')
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                            {!visible.length && (
                                <p className="cf-panel-empty-state">{__('No texts match.', 'craftforms')}</p>
                            )}
                        </>
                    )}
                </>
            )}

            <CfModalFooter
                guard={guard}
                onCancel={guard.requestClose}
                cancelLabel={isDirty ? __('Cancel', 'craftforms') : __('Close', 'craftforms')}
                onConfirm={save}
                confirmLabel={__('Save translations', 'craftforms')}
                confirmDisabled={!isDirty}
                isBusy={saving}
                message={locale && segments.length ? sprintf(
                    /* translators: 1: translated count, 2: total count */
                    __('%1$d / %2$d translated', 'craftforms'),
                    done,
                    segments.length
                ) : null}
                start={
                    <>
                        {locale && data?.previewUrl && (
                            <Button
                                variant="tertiary"
                                onClick={openPreview}
                                disabled={isDirty}
                                title={isDirty ? __('Save the translations to preview them.', 'craftforms') : undefined}
                            >
                                {sprintf(
                                    /* translators: %s: language name */
                                    __('Preview in %s', 'craftforms'),
                                    languageName(locale)
                                )}
                            </Button>
                        )}
                        {unusedCount > 0 && (
                            <Button variant="tertiary" onClick={prune} disabled={isDirty}>
                                {sprintf(
                                    /* translators: %d: number of stored translations no longer used */
                                    _n('Remove %d unused translation', 'Remove %d unused translations', unusedCount, 'craftforms'),
                                    unusedCount
                                )}
                            </Button>
                        )}
                    </>
                }
            />
        </Modal>
    );
};

/** Document sidebar entry for a form's or template's Translations. */
const Translations = ({ kind = 'form' }) => {
    const isTemplate = kind !== 'form';
    const [isOpen, setIsOpen] = useState(false);
    const [onPage, setOnPage] = useState(false);
    const postId = useSelect((select) => select('core/editor').getCurrentPostId(), []);

    return (
        <>
            <PluginDocumentSettingPanel
                name="craftforms-form-translations"
                title={__('Translations', 'craftforms')}
                className="craftforms-form-translations-panel"
                initialOpen={false}
            >
                <p className="cf-panel-description">
                    {kind === 'email' && __('Send this template’s texts and subject in other languages.', 'craftforms')}
                    {kind === 'pdf' && __('Generate this document in other languages.', 'craftforms')}
                    {kind === 'form' && __('Show this form’s labels, options and messages in other languages.', 'craftforms')}
                </p>
                <Button variant="secondary" onClick={() => setIsOpen(true)} className="cf-panel-btn-full">
                    {isTemplate ? __('Translate template texts', 'craftforms') : __('Translate form texts', 'craftforms')}
                </Button>
                {!isTemplate && (
                    <Button variant="tertiary" onClick={() => setOnPage(true)} className="cf-panel-btn-full cf-translations__on-page">
                        {__('Translate on the page', 'craftforms')}
                    </Button>
                )}
                {isTemplate && <LanguageTemplates kind={kind} />}
            </PluginDocumentSettingPanel>
            {!isTemplate && <TranslateOnPage isOpen={onPage} onClose={() => setOnPage(false)} postId={postId} />}
            <TranslationsModal isOpen={isOpen} onClose={() => setIsOpen(false)} postId={postId} kind={kind} />
        </>
    );
};

export default Translations;
