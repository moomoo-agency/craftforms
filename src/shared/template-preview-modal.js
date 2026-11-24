/**
 * Email / PDF template preview with real data.
 *
 * "Preview with" picks what fills the {{tags}}: sample values made from the
 * sending form's fields, one of that form's latest submissions (read-only),
 * or nothing (the raw tags). The server renders it — the same resolver that
 * sends emails and generates PDFs — so what you see is what gets sent.
 *
 * "Language" shows it as sent in that language (the template's translations, field
 * labels, dates); by default a submission's own language, else the site's.
 */
import { Modal, SelectControl, Spinner, Notice, Button } from '@wordpress/components';
import { useState, useEffect } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import useTemplateForm from './use-template-form';
import './template-preview-modal.css';

const RAW = 'raw';
const SAMPLE = 'sample';

/**
 * @param {Object} props
 * @param {'email'|'pdf'} props.kind
 * @param {number} props.postId
 * @param {string} props.metaKey Template meta holding an explicitly chosen form.
 * @param {string} props.title
 * @param {Function} props.onClose
 */
const TemplatePreviewModal = ({ kind, postId, metaKey, title, onClose }) => {
    const { formId, forms, submissions, isLoading: isLoadingSources } = useTemplateForm(kind, metaKey);
    const [source, setSource] = useState(null);
    const [html, setHtml] = useState('');
    const [state, setState] = useState('loading'); // loading | ready | empty | error
    const [error, setError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [lang, setLang] = useState(''); // '' = the submission's own / the site's
    const [languages, setLanguages] = useState([]);
    const [shownLocale, setShownLocale] = useState('');
    const [subject, setSubject] = useState('');

    // Default: sample data once we know the form, raw tags when there's none.
    useEffect(() => {
        if (!isLoadingSources && source === null) {
            setSource(formId ? SAMPLE : RAW);
        }
    }, [isLoadingSources, formId, source]);

    useEffect(() => {
        if (source === null) {
            return undefined;
        }
        let cancelled = false;
        const base = kind === 'pdf' ? 'pdf-templates' : 'email-templates';
        const params = new URLSearchParams();
        if (formId && source !== RAW) {
            params.set('form_id', formId);
            if (source === SAMPLE) {
                params.set('sample', '1');
            } else {
                params.set('submission_id', source);
            }
        }
        if (lang) {
            params.set('lang', lang);
        }
        const query = params.toString();
        setState('loading');
        apiFetch({ path: `/craftforms/v1/${base}/${postId}/compiled-html${query ? `?${query}` : ''}` })
            .then((res) => {
                if (cancelled) return;
                const out = kind === 'pdf'
                    ? res.preview_html || res.compiled_html || ''
                    : res.rendered_html || res.compiled_html || '';
                setHtml(out);
                setLanguages(res.languages || []);
                setShownLocale(res.locale || '');
                setSubject(kind === 'email' ? res.subject || '' : '');
                setState(out ? 'ready' : 'empty');
            })
            .catch((e) => {
                if (cancelled) return;
                setError(e?.message || __('Failed to load preview. Please try again.', 'craftforms'));
                setState('error');
            });
        return () => { cancelled = true; };
    }, [kind, postId, formId, source, attempt, lang]);

    const formTitle = forms.find((f) => String(f.id) === String(formId))?.title;

    const options = [
        ...(formId ? [{ value: SAMPLE, label: __('Sample data', 'craftforms') }] : []),
        ...submissions.map((s) => ({ value: String(s.id), label: s.label })),
        { value: RAW, label: __('Tags only (no data)', 'craftforms') },
    ];

    let help;
    if (!formId) {
        help = __('This template isn’t used by a form yet, so there is no data to preview. Add it to a form’s submit actions, or choose a form in Dynamic Data.', 'craftforms');
    } else if (source === SAMPLE) {
        /* translators: %s: form title */
        help = sprintf(__('Made-up values from the fields of “%s”.', 'craftforms'), formTitle || formId);
    } else if (source && source !== RAW) {
        help = __('A real submission, shown read-only. Nothing is sent.', 'craftforms');
    } else if (formId && !submissions.length) {
        help = __('No saved submissions of this form yet.', 'craftforms');
    }

    return (
        <Modal title={title} onRequestClose={onClose} className={`craftforms-${kind}-preview-modal cf-template-preview`} size="large">
            <div className="cf-template-preview__bar">
                {isLoadingSources ? (
                    <Spinner />
                ) : (
                    <SelectControl
                        __nextHasNoMarginBottom
                        __next40pxDefaultSize
                        label={__('Preview with', 'craftforms')}
                        value={source ?? RAW}
                        options={options}
                        // A submission previews in its own language unless one is picked.
                        onChange={(value) => { setSource(value); setLang(''); }}
                        help={help}
                    />
                )}
                {languages.length > 1 && (
                    <SelectControl
                        __nextHasNoMarginBottom
                        __next40pxDefaultSize
                        label={__('Language', 'craftforms')}
                        value={lang || shownLocale}
                        options={languages.map((l) => ({ value: l.code, label: l.label }))}
                        onChange={setLang}
                    />
                )}
            </div>
            {state === 'ready' && subject && (
                <p className="cf-template-preview__subject">
                    <strong>{__('Subject:', 'craftforms')}</strong> {subject}
                </p>
            )}

            {state === 'loading' && (
                <div className="cf-template-preview__status" role="status">
                    <Spinner />
                    <span>{__('Rendering preview…', 'craftforms')}</span>
                </div>
            )}
            {state === 'error' && (
                <Notice status="error" isDismissible={false}>
                    {error}{' '}
                    <Button variant="link" onClick={() => setAttempt((n) => n + 1)}>
                        {__('Try again', 'craftforms')}
                    </Button>
                </Notice>
            )}
            {state === 'empty' && (
                <Notice status="warning" isDismissible={false}>
                    {kind === 'pdf'
                        ? __('No compiled PDF found. Please save the post first.', 'craftforms')
                        : __('No compiled email template found. Please save the post first.', 'craftforms')}
                </Notice>
            )}
            {state === 'ready' && (
                <iframe
                    className="cf-template-preview__frame"
                    srcDoc={html}
                    // No scripts: the preview may contain submitted text.
                    sandbox=""
                    title={kind === 'pdf' ? __('PDF Preview', 'craftforms') : __('Email Preview', 'craftforms')}
                />
            )}
        </Modal>
    );
};

export default TemplatePreviewModal;
