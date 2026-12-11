import { useState, useEffect, useCallback, useMemo } from '@wordpress/element';
import { restUrl } from '../../helpers/rest-url';

const { __, _n, sprintf } = wp.i18n;

const RULE_LABELS = {
    required:  __('Required', 'craftforms'),
    email:     __('Invalid email', 'craftforms'),
    url:       __('Invalid URL', 'craftforms'),
    phone:     __('Invalid phone number', 'craftforms'),
    minlength: __('Too short (min length)', 'craftforms'),
    maxlength: __('Too long (max length)', 'craftforms'),
    pattern:   __('Doesn’t match pattern', 'craftforms'),
    match:     __('Doesn’t match the other field (Confirm email)', 'craftforms'),
    min:       __('Below minimum value', 'craftforms'),
    max:       __('Above maximum value', 'craftforms'),
    required_choice: __('Required (radio, checkboxes, file upload)', 'craftforms'),
    minselected:     __('Too few options selected', 'craftforms'),
    maxselected:     __('Too many options selected', 'craftforms'),
    filetypes:       __('File type not allowed', 'craftforms'),
    maxsize:         __('File too large', 'craftforms'),
    maxfiles:        __('Too many files', 'craftforms'),
};

// Order the rules render in, regardless of what order the API returns them in.
const RULE_ORDER = [
    'required', 'email', 'url', 'phone', 'minlength', 'maxlength', 'pattern', 'match', 'min', 'max',
    'required_choice', 'minselected', 'maxselected', 'filetypes', 'maxsize', 'maxfiles',
];

/** Does a row match the search box? Label, current text or the owner's wording. */
function matches(query, ...texts) {
    if (!query) return true;
    const q = query.toLocaleLowerCase();
    return texts.some(t => String(t ?? '').toLocaleLowerCase().includes(q));
}

/** The validation-message rows matching the search, in display order. */
function messageRows(messages, drafts, query) {
    return RULE_ORDER.filter(r => r in messages)
        .filter(r => matches(query, RULE_LABELS[r] ?? r, messages[r]?.default, drafts[r]))
        .map(rule => ({
            id: rule,
            label: RULE_LABELS[rule] ?? rule,
            def: messages[rule]?.default,
            translated: !!messages[rule]?.translated,
        }));
}

/**
 * The plural forms a language uses for whole numbers ("1 night", "2 nights"…), each
 * with an example count — from the browser's CLDR rules, the same rules the search
 * uses on the site. Polish: one / few / many; English: one / other.
 */
function pluralCategories(locale) {
    try {
        const rules = new Intl.PluralRules(String(locale).replace('_', '-'));
        const found = [];
        // Counts from 1 first ("for 5", not "for 0"), then 0.
        for (const n of [...Array(200).keys()].map(i => i + 1).concat(0)) {
            const category = rules.select(n);
            if (!found.some(f => f.category === category)) {
                found.push({ category, example: n });
            }
        }
        const order = ['one', 'two', 'few', 'many', 'other', 'zero'];
        return found
            .filter(f => ['one', 'few', 'many', 'other'].includes(f.category))
            .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
    } catch (e) {
        return [{ category: 'one', example: 1 }, { category: 'other', example: 2 }];
    }
}

/** One group's rows (catalog search, order summary…), plurals one row per form. */
function groupRows(group, categories) {
    const rows = [];
    group.strings.forEach(string => {
        if (!string.plural) {
            rows.push({ id: string.key, label: string.label, def: string.default, translated: !!string.translated });
            return;
        }
        categories.forEach(({ category, example }) => {
            rows.push({
                id: `${string.key}__${category}`,
                /* translators: 1: text name, e.g. "Nights in a result", 2: an example count */
                label: sprintf(__('%1$s (for %2$d)', 'craftforms'), string.label, example),
                def: string.default?.[category] ?? string.default?.other ?? '',
                translated: !!string.translated,
            });
        });
    });
    return rows;
}

/** Text / what visitors see / your wording — the table every string group uses. */
function StringsTable({ firstColumn, referenceLabel, rows, drafts, onChangeDraft }) {
    return (
        <table className="craftforms-admin-table craftforms-admin-table--validation-translations">
            <thead>
                <tr>
                    <th>{firstColumn}</th>
                    <th>{referenceLabel}</th>
                    <th>{__('Your wording (optional)', 'craftforms')}</th>
                </tr>
            </thead>
            <tbody>
                {rows.map(row => (
                    <tr key={row.id}>
                        <td>{row.label}</td>
                        <td className="craftforms-settings__validation-default">{row.def}</td>
                        <td>
                            <input
                                type="text"
                                className="large-text"
                                value={drafts[row.id] ?? ''}
                                placeholder={row.def}
                                /* translators: %s: the text's name, e.g. "Required" */
                                aria-label={sprintf(__('Your translation: %s', 'craftforms'), row.label)}
                                onChange={e => onChangeDraft(row.id, e.target.value)}
                            />
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/**
 * A collapsible group with an "x / y" count. A search opens every group with a hit
 * (`forceOpen`) and hides the rest (the caller leaves them out).
 */
function Accordion({ id, title, done, total, countTitle, forceOpen, children }) {
    const [open, setOpen] = useState(false);
    const isOpen = forceOpen || open;
    const panelId = `${id}-panel`;
    return (
        <div className={`craftforms-settings__accordion${isOpen ? ' is-open' : ''}`}>
            <h3 className="craftforms-settings__accordion-heading">
                <button
                    type="button"
                    className="craftforms-settings__accordion-toggle"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpen(!isOpen)}
                >
                    <span className="craftforms-settings__accordion-chevron" aria-hidden="true" />
                    <span className="craftforms-settings__accordion-title">{title}</span>
                    {total > 0 && (
                        <span className={`craftforms-settings__accordion-count${done === total ? ' is-complete' : ''}`} title={countTitle}>
                            {/* translators: 1: texts done, 2: all texts in the group */}
                            {sprintf(__('%1$d / %2$d', 'craftforms'), done, total)}
                        </span>
                    )}
                </button>
            </h3>
            {isOpen && <div id={panelId} className="craftforms-settings__accordion-panel">{children}</div>}
        </div>
    );
}

let newRowSeq = 0;

/**
 * "Find texts in your forms": scans every form on request (never by itself) and
 * lists texts not in the glossary yet, most-shared first, to tick and add as rows.
 */
function GlossarySuggestions({ existing, onAdd }) {
    const apiUrl = window.craftformsAdmin?.apiUrl ?? '';
    const nonce  = window.craftformsAdmin?.nonce ?? '';
    const [items, setItems]       = useState(null);
    const [loading, setLoading]   = useState(false);
    const [error, setError]       = useState('');
    const [selected, setSelected] = useState({});
    const [query, setQuery]       = useState('');
    const [showSingle, setShowSingle] = useState(false);

    const scan = () => {
        setLoading(true);
        setError('');
        fetch(restUrl(apiUrl, 'settings/glossary/suggestions'), { headers: { 'X-WP-Nonce': nonce } })
            .then(r => r.json())
            .then(res => {
                if (!res?.success) throw new Error(res?.error?.message ?? __('Scanning your forms failed.', 'craftforms'));
                setItems(res.data ?? []);
                setSelected({});
            })
            .catch(err => setError(err.message))
            .finally(() => setLoading(false));
    };

    if (items === null) {
        return (
            <div className="craftforms-settings__glossary-find">
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary craftforms-admin-btn--sm" onClick={scan} disabled={loading}>
                    {loading ? __('Scanning your forms…', 'craftforms') : __('Find texts in your forms', 'craftforms')}
                </button>
                {error && <span className="craftforms-settings__error">{error}</span>}
            </div>
        );
    }

    const taken = new Set(existing.map(src => src.trim()));
    const shown = items
        .filter(item => !taken.has(item.src))
        .filter(item => showSingle || item.forms > 1)
        .filter(item => matches(query.trim(), item.src));
    const picked = Object.keys(selected).filter(src => selected[src]);

    return (
        <div className="craftforms-settings__glossary-suggestions">
            <div className="craftforms-settings__glossary-suggestions-bar">
                <input
                    type="search"
                    value={query}
                    placeholder={__('Filter texts', 'craftforms')}
                    aria-label={__('Filter texts found in your forms', 'craftforms')}
                    onChange={e => setQuery(e.target.value)}
                />
                <label>
                    <input type="checkbox" checked={showSingle} onChange={e => setShowSingle(e.target.checked)} />
                    {__('Include texts used in only one form', 'craftforms')}
                </label>
            </div>
            {shown.length ? (
                <ul className="craftforms-settings__glossary-suggestion-list">
                    {shown.map(item => (
                        <li key={item.src}>
                            <label title={item.titles.join(', ')}>
                                <input
                                    type="checkbox"
                                    checked={!!selected[item.src]}
                                    onChange={e => setSelected(prev => ({ ...prev, [item.src]: e.target.checked }))}
                                />
                                <span className="craftforms-settings__glossary-suggestion-text">{item.src}</span>
                                <span className="craftforms-settings__glossary-suggestion-count">
                                    {/* translators: %d: number of forms */}
                                    {sprintf(_n('%d form', '%d forms', item.forms, 'craftforms'), item.forms)}
                                </span>
                            </label>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="field-hint">
                    {showSingle
                        ? __('No other texts found.', 'craftforms')
                        : __('No texts are shared by several forms. Include texts used in only one form to see the rest.', 'craftforms')}
                </p>
            )}
            <div className="craftforms-settings__glossary-suggestions-actions">
                <button
                    type="button"
                    className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm"
                    disabled={!picked.length}
                    onClick={() => { onAdd(picked); setSelected({}); }}
                >
                    {/* translators: %d: number of selected texts */}
                    {sprintf(_n('Add %d text', 'Add %d texts', picked.length, 'craftforms'), picked.length)}
                </button>
                <button type="button" className="button-link" onClick={() => setItems(null)}>
                    {__('Done', 'craftforms')}
                </button>
            </div>
        </div>
    );
}

/**
 * Glossary rows. In the site's language: add / edit / delete originals, with an
 * optional rewording. In another language: the same rows, translated.
 */
function GlossaryTable({ isSource, rows, onChangeRows, onChangeText, onKeep, languageLabel: langLabel }) {
    if (isSource) {
        return (
            <>
                <p className="field-hint">
                    {__('Texts used in many forms, worded once. The original must match a whole text in a form exactly (spaces aside), e.g. a button that says “Submit” or a label “Email”, never a word inside a longer text. Your wording replaces it in every form; leave it empty to only translate it in the other languages below. Wordings here win over a form’s own translations.', 'craftforms')}
                </p>
                {rows.length > 0 && (
                    <table className="craftforms-admin-table craftforms-admin-table--validation-translations craftforms-admin-table--glossary">
                        <thead>
                            <tr>
                                <th>{__('Original text', 'craftforms')}</th>
                                <th>{__('Your wording (optional)', 'craftforms')}</th>
                                <th><span className="screen-reader-text">{__('Actions', 'craftforms')}</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, i) => (
                                <tr key={row.id || row.tmp}>
                                    <td>
                                        <input
                                            type="text"
                                            className="large-text"
                                            value={row.src}
                                            aria-label={__('Original text', 'craftforms')}
                                            placeholder={__('e.g. Submit', 'craftforms')}
                                            onChange={e => onChangeRows(rows.map((r, j) => (j === i ? { ...r, src: e.target.value } : r)))}
                                        />
                                    </td>
                                    <td>
                                        <input
                                            type="text"
                                            className="large-text"
                                            value={row.t}
                                            /* translators: %s: the original text */
                                            aria-label={sprintf(__('Your wording for “%s”', 'craftforms'), row.src)}
                                            placeholder={row.src}
                                            onChange={e => onChangeRows(rows.map((r, j) => (j === i ? { ...r, t: e.target.value } : r)))}
                                        />
                                    </td>
                                    <td className="craftforms-settings__glossary-actions">
                                        <button
                                            type="button"
                                            className="button-link button-link-delete"
                                            /* translators: %s: the original text */
                                            aria-label={sprintf(__('Delete “%s” from the glossary', 'craftforms'), row.src || __('new row', 'craftforms'))}
                                            onClick={() => onChangeRows(rows.filter((_, j) => j !== i))}
                                        >
                                            {__('Delete', 'craftforms')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                <div className="craftforms-settings__glossary-add">
                    <button
                        type="button"
                        className="craftforms-admin-btn craftforms-admin-btn--secondary craftforms-admin-btn--sm"
                        onClick={() => onChangeRows([...rows, { id: '', tmp: `new-${++newRowSeq}`, src: '', t: '' }])}
                    >
                        {__('Add new', 'craftforms')}
                    </button>
                </div>
                <GlossarySuggestions
                    existing={rows.map(row => row.src)}
                    onAdd={srcs => onChangeRows([
                        ...rows,
                        ...srcs.map(src => ({ id: '', tmp: `new-${++newRowSeq}`, src, t: '' })),
                    ])}
                />
                {rows.some(row => !row.id) && (
                    <p className="field-hint">{__('New rows are kept once you save.', 'craftforms')}</p>
                )}
            </>
        );
    }

    if (!rows.length) {
        return (
            <p className="field-hint">
                {__('No glossary texts yet. Add them in your site’s language section above; they appear here to translate.', 'craftforms')}
            </p>
        );
    }

    return (
        <table className="craftforms-admin-table craftforms-admin-table--validation-translations craftforms-admin-table--glossary">
            <thead>
                <tr>
                    <th>{__('Original text', 'craftforms')}</th>
                    <th>{langLabel}</th>
                </tr>
            </thead>
            <tbody>
                {rows.map(row => (
                    <tr key={row.id} className={row.outdated ? 'is-outdated' : ''}>
                        <td>{row.src}</td>
                        <td>
                            <input
                                type="text"
                                className="large-text"
                                value={row.t}
                                /* translators: %s: the original text */
                                aria-label={sprintf(__('Translation of “%s”', 'craftforms'), row.src)}
                                onChange={e => onChangeText(row.id, e.target.value)}
                            />
                            {row.outdated && (
                                <p className="craftforms-settings__glossary-outdated">
                                    {sprintf(
                                        /* translators: %s: the original text the translation was written for */
                                        __('Outdated: written for “%s”. Visitors see the original until you update or keep it.', 'craftforms'),
                                        row.previous_src
                                    )}{' '}
                                    <button type="button" className="button-link" onClick={() => onKeep(row.id)}>
                                        {__('Keep this translation', 'craftforms')}
                                    </button>
                                </p>
                            )}
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

/** Every group of one language as accordions: field messages, the other groups, the glossary. */
function AllTables({ locale, isSource, referenceLabel, languageName, messages, groups, drafts, onChangeDraft, glossary, idPrefix }) {
    const [query, setQuery] = useState('');
    const q = query.trim();
    const categories = useMemo(() => pluralCategories(locale), [locale]);

    // Site language: what the owner customised. Other languages: what has a text in
    // that language, shipped or the owner's.
    const isDone = (row) => (drafts[row.id] ?? '') !== '' || (!isSource && row.translated);
    const countTitle = isSource
        ? __('Texts you reworded / all texts', 'craftforms')
        : __('Texts with a translation in this language / all texts', 'craftforms');

    const sections = [];
    const allMessages = messageRows(messages, drafts, '');
    const shownMessages = messageRows(messages, drafts, q);
    if (shownMessages.length) {
        sections.push(
            <Accordion
                key="messages"
                id={`${idPrefix}-messages`}
                title={__('Field messages', 'craftforms')}
                done={allMessages.filter(isDone).length}
                total={allMessages.length}
                countTitle={countTitle}
                forceOpen={!!q}
            >
                <StringsTable
                    firstColumn={__('Rule', 'craftforms')}
                    referenceLabel={referenceLabel}
                    rows={shownMessages}
                    drafts={drafts}
                    onChangeDraft={onChangeDraft}
                />
            </Accordion>
        );
    }
    groups.forEach(group => {
        const all = groupRows(group, categories);
        const shown = all.filter(row => matches(q, row.label, row.def, drafts[row.id], group.label));
        if (!shown.length) return;
        sections.push(
            <Accordion
                key={group.id}
                id={`${idPrefix}-${group.id}`}
                title={group.label}
                done={all.filter(isDone).length}
                total={all.length}
                countTitle={countTitle}
                forceOpen={!!q}
            >
                <StringsTable
                    firstColumn={__('Text', 'craftforms')}
                    referenceLabel={referenceLabel}
                    rows={shown}
                    drafts={drafts}
                    onChangeDraft={onChangeDraft}
                />
            </Accordion>
        );
    });
    const glossaryHit = !q || glossary.rows.some(row => matches(q, row.src, row.t, __('Glossary', 'craftforms')));
    if (glossaryHit) {
        sections.push(
            <Accordion
                key="glossary"
                id={`${idPrefix}-glossary`}
                title={__('Glossary — texts in your forms', 'craftforms')}
                done={glossary.rows.filter(row => row.t && !row.outdated).length}
                total={glossary.rows.length}
                countTitle={isSource ? __('Texts with your wording / all glossary texts', 'craftforms') : countTitle}
                forceOpen={!!q || glossary.forceOpen}
            >
                <GlossaryTable
                    isSource={isSource}
                    rows={q ? glossary.rows.filter(row => !row.src || matches(q, row.src, row.t)) : glossary.rows}
                    onChangeRows={glossary.setRows}
                    onChangeText={glossary.setText}
                    onKeep={glossary.keep}
                    languageLabel={languageName}
                />
            </Accordion>
        );
    }
    const searchId = `${idPrefix}-search`;

    return (
        <>
            <div className="craftforms-settings__translations-search">
                <label htmlFor={searchId}>{__('Find a text', 'craftforms')}</label>
                <input
                    id={searchId}
                    type="search"
                    value={query}
                    placeholder={__('e.g. required, nights, unavailable', 'craftforms')}
                    onChange={e => setQuery(e.target.value)}
                />
            </div>
            <div className="craftforms-settings__accordions">{sections}</div>
            {!sections.length && (
                <p className="craftforms-settings__empty">
                    {/* translators: %s: what the user typed in the search box */}
                    {sprintf(__('No texts match “%s”.', 'craftforms'), q)}
                </p>
            )}
        </>
    );
}

function useMessagesForLocale(apiUrl, nonce, locale, reloadKey = 0) {
    const [messages, setMessages] = useState({});
    const [groups, setGroups]     = useState([]);
    const [drafts, setDrafts]     = useState({});
    const [locales, setLocales]   = useState([]);
    const [inUse, setInUse]       = useState([]);
    const [isSource, setIsSource] = useState(false);
    const [glossaryRows, setGlossaryRows] = useState([]);
    // Other languages: ids of glossary translations to send (edited or "kept").
    const [glossaryDirty, setGlossaryDirty] = useState({});
    const [loading, setLoading]   = useState(true);

    const applyPayload = (data) => {
        setMessages(data.messages ?? {});
        setGroups(data.groups ?? []);
        setLocales(data.locales ?? []);
        setInUse(data.inUse ?? []);
        setIsSource(!!data.glossary?.isSource);
        setGlossaryRows(data.glossary?.rows ?? []);
        setGlossaryDirty({});
        const nextDrafts = {};
        Object.entries(data.messages ?? {}).forEach(([rule, m]) => {
            nextDrafts[rule] = m.override ?? '';
        });
        (data.groups ?? []).forEach(group => group.strings.forEach(string => {
            if (string.plural) {
                Object.entries(string.override ?? {}).forEach(([category, text]) => {
                    nextDrafts[`${string.key}__${category}`] = text ?? '';
                });
            } else {
                nextDrafts[string.key] = string.override ?? '';
            }
        }));
        setDrafts(nextDrafts);
    };

    const load = useCallback(() => {
        if (!locale) {
            setLoading(false);
            return Promise.resolve();
        }
        setLoading(true);
        const url = restUrl(apiUrl, 'settings/validation-translations', { locale });
        return fetch(url, { headers: { 'X-WP-Nonce': nonce } })
            .then(r => r.json())
            .then(res => { if (res?.data) applyPayload(res.data); })
            .finally(() => setLoading(false));
    }, [apiUrl, nonce, locale, reloadKey]);

    useEffect(() => { load(); }, [load]);

    const setDraft = (rule, value) => setDrafts(prev => ({ ...prev, [rule]: value }));

    const glossary = {
        rows: glossaryRows,
        // Rows added but not yet typed in are visible straight away.
        forceOpen: glossaryRows.some(row => !row.id && !row.src),
        setRows: setGlossaryRows,
        setText: (id, t) => {
            setGlossaryRows(rows => rows.map(row => (row.id === id ? { ...row, t, outdated: false } : row)));
            setGlossaryDirty(d => ({ ...d, [id]: true }));
        },
        keep: (id) => {
            setGlossaryRows(rows => rows.map(row => (row.id === id ? { ...row, outdated: false } : row)));
            setGlossaryDirty(d => ({ ...d, [id]: true }));
        },
    };

    const post = async (path, body) => {
        const res = await fetch(`${apiUrl}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
            body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message ?? data?.message ?? __('Save failed.', 'craftforms'));
        return data.data;
    };

    const save = async () => {
        let data = await post('settings/validation-translations', { locale, overrides: drafts });
        if (isSource) {
            data = await post('settings/glossary', {
                locale,
                rows: glossaryRows.map(({ id, src, t }) => ({ id, src, t })),
            });
        } else if (Object.keys(glossaryDirty).length) {
            const texts = {};
            glossaryRows.forEach(row => { if (glossaryDirty[row.id]) texts[row.id] = row.t; });
            data = await post('settings/glossary', { locale, texts });
        }
        applyPayload(data);
        return data;
    };

    return { messages, groups, drafts, locales, inUse, isSource, glossary, loading, setDraft, save };
}

function SaveButton({ onSave }) {
    const [saving, setSaving] = useState(false);
    const [saved, setSaved]   = useState(false);
    const [error, setError]   = useState('');

    const handleClick = async () => {
        setSaving(true);
        setSaved(false);
        setError('');
        try {
            await onSave();
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {error && <p className="craftforms-settings__error">{error}</p>}
            <div className="craftforms-settings__embed-actions">
                <button
                    type="button"
                    onClick={handleClick}
                    disabled={saving}
                    className="craftforms-admin-btn craftforms-admin-btn--primary"
                >
                    {saving ? __('Saving…', 'craftforms') : __('Save Translations', 'craftforms')}
                </button>
                {saved && <span className="craftforms-settings__headless-status craftforms-settings__headless-status--ok">{__('Saved', 'craftforms')}</span>}
            </div>
        </>
    );
}

function languageLabel(languages, code) {
    return languages?.[code]?.english_name ?? code;
}

function ModifiedBadge() {
    return (
        <span className="craftforms-settings__modified-badge" title={__('This language has custom translations saved.', 'craftforms')}>
            {__('Customized', 'craftforms')}
        </span>
    );
}

function CurrentLanguageSection({ apiUrl, nonce, siteLocale, languages, onSaved }) {
    const { messages, groups, drafts, locales, isSource, glossary, loading, setDraft, save } = useMessagesForLocale(apiUrl, nonce, siteLocale);
    const label = languageLabel(languages, siteLocale);
    const isModified = locales.includes(siteLocale);

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">
                {/* translators: %s: language name, e.g. "Polish" */}
                {sprintf(__('Your site’s language: %s', 'craftforms'), label)}
                {isModified && <ModifiedBadge />}
            </h2>
            <div className="craftforms-settings-section__body">
                <p className="field-hint">
                    {__('Visitors on your site see the middle column. To change a text, type your own wording on the right; leave it empty to keep the text in the middle. Texts typed into your forms are reworded or translated in the Glossary. Other languages are below.', 'craftforms')}
                </p>
                {loading ? (
                    <div className="craftforms-settings__loading">{__('Loading…', 'craftforms')}</div>
                ) : (
                    <AllTables
                        idPrefix="cf-translations-site"
                        locale={siteLocale}
                        isSource={isSource}
                        referenceLabel={__('What visitors see now', 'craftforms')}
                        languageName={label}
                        messages={messages}
                        groups={groups}
                        drafts={drafts}
                        onChangeDraft={setDraft}
                        glossary={glossary}
                    />
                )}
                <SaveButton onSave={async () => { await save(); onSaved?.(); }} />
            </div>
        </div>
    );
}

function AddLanguageSection({ apiUrl, nonce, siteLocale, languages, initialInUse, reloadKey }) {
    const [locale, setLocale] = useState(() => initialInUse.find(code => code !== siteLocale) ?? '');
    const { messages, groups, drafts, locales, inUse, isSource, glossary, loading, setDraft, save } = useMessagesForLocale(apiUrl, nonce, locale, reloadKey);

    // Languages with texts written for them first, then every other one.
    const [usedOptions, otherOptions] = useMemo(() => {
        const used = new Set((inUse.length ? inUse : initialInUse).filter(code => code !== siteLocale));
        // A language in use that WordPress doesn't list (e.g. added on another site) still shows.
        const known = { ...(languages ?? {}) };
        used.forEach(code => { if (!known[code]) known[code] = { native_name: code, english_name: code }; });
        const all = Object.entries(known)
            .filter(([code]) => code !== siteLocale)
            .sort((a, b) => a[1].english_name.localeCompare(b[1].english_name));
        return [all.filter(([code]) => used.has(code)), all.filter(([code]) => !used.has(code))];
    }, [languages, inUse, initialInUse, siteLocale]);
    const isModified = locales.includes(locale);
    const selectedLabel = languageLabel(languages, locale);
    const option = ([code, info]) => (
        <option key={code} value={code}>
            {info.native_name}{info.native_name !== info.english_name ? ` — ${info.english_name}` : ''}
        </option>
    );

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">{__('Other languages', 'craftforms')}</h2>
            <div className="craftforms-settings-section__body">
                <p className="field-hint">
                    {__('For multilingual sites and embeds in another language. Choose a language, then change any text the same way as above. The same list of languages is used for translating forms.', 'craftforms')}
                </p>

                <div className="craftforms-form-field">
                    <label htmlFor="cf-validation-add-locale">
                        {__('Language to edit', 'craftforms')}
                        {isModified && <ModifiedBadge />}
                    </label>
                    <select
                        id="cf-validation-add-locale"
                        value={locale}
                        onChange={e => setLocale(e.target.value)}
                        className="craftforms-settings__select"
                    >
                        {!locale && <option value="">{__('Choose a language…', 'craftforms')}</option>}
                        {usedOptions.length > 0 && (
                            <optgroup label={__('In use on this site', 'craftforms')}>{usedOptions.map(option)}</optgroup>
                        )}
                        <optgroup label={usedOptions.length ? __('Add a language', 'craftforms') : __('Languages', 'craftforms')}>
                            {otherOptions.map(option)}
                        </optgroup>
                    </select>
                </div>

                {!locale ? null : loading ? (
                    <div className="craftforms-settings__loading">{__('Loading…', 'craftforms')}</div>
                ) : (
                    <AllTables
                        key={locale}
                        idPrefix="cf-translations-other"
                        locale={locale}
                        isSource={isSource}
                        referenceLabel={sprintf(__('Current text (%s)', 'craftforms'), selectedLabel)}
                        languageName={selectedLabel}
                        messages={messages}
                        groups={groups}
                        drafts={drafts}
                        onChangeDraft={setDraft}
                        glossary={glossary}
                    />
                )}
                {locale && <SaveButton onSave={save} />}
            </div>
        </div>
    );
}

function TranslationsTab() {
    const apiUrl     = window.craftformsAdmin?.apiUrl     ?? '';
    const nonce      = window.craftformsAdmin?.nonce      ?? '';
    const siteLocale = window.craftformsAdmin?.siteLocale ?? 'en_US';

    const [languages, setLanguages] = useState(null);
    const [inUse, setInUse]         = useState([]);
    // Saving the site language's glossary rows changes the rows every other language shows.
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        fetch(`${apiUrl}settings/validation-translations/languages`, { headers: { 'X-WP-Nonce': nonce } })
            .then(r => r.json())
            .then(res => {
                setInUse(res?.data?.inUse ?? []);
                setLanguages(res?.data?.languages ?? {});
            })
            .catch(() => setLanguages({}));
    }, [apiUrl, nonce]);

    if (languages === null) {
        return <div className="craftforms-settings__loading">{__('Loading…', 'craftforms')}</div>;
    }

    return (
        <div className="craftforms-settings-section-list">
            <CurrentLanguageSection
                apiUrl={apiUrl}
                nonce={nonce}
                siteLocale={siteLocale}
                languages={languages}
                onSaved={() => setReloadKey(k => k + 1)}
            />
            <AddLanguageSection
                apiUrl={apiUrl}
                nonce={nonce}
                siteLocale={siteLocale}
                languages={languages}
                initialInUse={inUse}
                reloadKey={reloadKey}
            />
        </div>
    );
}

export default TranslationsTab;
