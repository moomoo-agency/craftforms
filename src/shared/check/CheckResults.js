import { PanelBody, Button, Spinner } from '@wordpress/components';
import { Icon, caution, info, tip, published } from '@wordpress/icons';
import { __, _n, sprintf } from '@wordpress/i18n';
import './check.css';

/**
 * Check form (2.6.1): the list of results, shared by the Gutenberg sidebar
 * (CheckSidebar.js) and the Flow editor's Check dialog. Grouped by area in
 * PanelBody sections, problems first; empty areas are hidden.
 */

export const AREAS = [
    { id: 'form', label: () => __('Form', 'craftforms') },
    { id: 'payment', label: () => __('Payment', 'craftforms') },
    { id: 'emails', label: () => __('Emails & PDFs', 'craftforms') },
    { id: 'flows', label: () => __('Flows', 'craftforms') },
    { id: 'bookings', label: () => __('Bookings', 'craftforms') },
];

const LEVEL = {
    problem: { icon: caution, label: () => __('Problem', 'craftforms') },
    check: { icon: info, label: () => __('Check', 'craftforms') },
    tip: { icon: tip, label: () => __('Tip', 'craftforms') },
};

export const countLevels = (results = []) => results.reduce((acc, r) => {
    acc[r.level] = (acc[r.level] || 0) + 1;
    return acc;
}, { problem: 0, check: 0, tip: 0 });

function summary(counts) {
    const parts = [];
    if (counts.problem) {
        /* translators: %d: number of problems */
        parts.push(sprintf(_n('%d problem', '%d problems', counts.problem, 'craftforms'), counts.problem));
    }
    if (counts.check) {
        /* translators: %d: number of things to check */
        parts.push(sprintf(_n('%d thing to check', '%d things to check', counts.check, 'craftforms'), counts.check));
    }
    if (counts.tip) {
        /* translators: %d: number of tips */
        parts.push(sprintf(_n('%d tip', '%d tips', counts.tip, 'craftforms'), counts.tip));
    }
    return parts.join(', ');
}

function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function ResultItem({ result, onAction, busy }) {
    const level = LEVEL[result.level] || LEVEL.tip;
    const action = result.action;
    return (
        <li className={`cf-check__item cf-check__item--${result.level}`}>
            <Icon icon={level.icon} size={20} className="cf-check__icon" />
            <div className="cf-check__body">
                <span className="screen-reader-text">{level.label()}: </span>
                <p className="cf-check__message">{result.message}</p>
                {action && action.label && (
                    <Button
                        variant={action.type === 'fix' ? 'secondary' : 'link'}
                        size="small"
                        className="cf-check__action"
                        isBusy={busy === result.id}
                        disabled={!!busy}
                        onClick={() => onAction(result)}
                    >
                        {action.label}
                    </Button>
                )}
            </div>
        </li>
    );
}

/**
 * @param {Object}   props
 * @param {Object[]} props.results   From the server and the editor's own checks.
 * @param {string}   props.checkedAt ISO time of the last check ('' = not yet).
 * @param {boolean}  props.running
 * @param {string}   props.error
 * @param {Function} props.onRecheck
 * @param {Function} props.onAction  (result) => void|Promise
 * @param {string}   props.intro     One line under the header before the first check.
 */
export default function CheckResults({ results = [], checkedAt = '', running = false, error = '', onRecheck, onAction, busy = '', intro = '' }) {
    const counts = countLevels(results);
    const checked = !!checkedAt;
    /* translators: %s: a time such as 10:42 */
    const checkedLabel = sprintf(__('Checked at %s', 'craftforms'), formatTime(checkedAt));

    return (
        <div className="cf-check">
            <div className="cf-check__header">
                {running && (
                    <p className="cf-check__status"><Spinner /> {__('Checking…', 'craftforms')}</p>
                )}
                {!running && checked && !results.length && !error && (
                    <p className="cf-check__status cf-check__status--ok">
                        <Icon icon={published} size={20} /> {__('Everything looks right.', 'craftforms')}
                    </p>
                )}
                {!running && checked && results.length > 0 && (
                    <p className={`cf-check__status${counts.problem ? ' cf-check__status--problem' : ''}`}>{summary(counts)}</p>
                )}
                {!running && !checked && !error && intro && <p className="cf-check__status">{intro}</p>}
                {error && <p className="cf-check__status cf-check__status--problem">{error}</p>}
                <div className="cf-check__meta">
                    {checked && !running && (
                        <span>{checkedLabel}</span>
                    )}
                    <Button variant="link" onClick={onRecheck} disabled={running}>
                        {checked ? __('Check again', 'craftforms') : __('Check now', 'craftforms')}
                    </Button>
                </div>
            </div>

            {!running && AREAS.map((area) => {
                const items = results.filter((r) => (r.area || 'form') === area.id);
                if (!items.length) return null;
                const problems = items.filter((r) => r.level === 'problem').length;
                const onlyTips = items.every((r) => r.level === 'tip');
                return (
                    <PanelBody
                        key={area.id}
                        title={`${area.label()} (${items.length})`}
                        initialOpen={!onlyTips}
                        className={`cf-check__area${problems ? ' cf-check__area--problem' : ''}`}
                    >
                        <ul className="cf-check__list">
                            {items.map((r) => <ResultItem key={r.id} result={r} onAction={onAction} busy={busy} />)}
                        </ul>
                    </PanelBody>
                );
            })}
        </div>
    );
}
