import { useState } from '@wordpress/element';
import { cfApiFetch } from './api';

const { __, _n, sprintf } = wp.i18n;

const adminData = window.craftformsAdmin || {};

/** An answer, and the goal the wizard then starts from. */
const USES = {
    messages: { goal: 'leads', title: () => __('Messages and enquiries', 'craftforms'), text: () => __('Contact, quote and application forms', 'craftforms') },
    stays: { goal: 'bookings', industry: 'accommodation', title: () => __('Stays (nights)', 'craftforms'), text: () => __('Rooms and holiday homes', 'craftforms') },
    rentals: { goal: 'bookings', industry: 'rentals', title: () => __('Rentals', 'craftforms'), text: () => __('Bikes, boats and gear', 'craftforms') },
    appointments: { goal: 'bookings', title: () => __('Appointments, tours or classes', 'craftforms'), text: () => __('Time slots with limited places', 'craftforms') },
    orders_form: { goal: 'calculator', title: () => __('Orders taken by the form', 'craftforms'), text: () => __('Products priced and ordered in a form', 'craftforms') },
};

export function Choices({ options, checked, onChange }) {
    const toggle = (key) => onChange(checked.includes(key) ? checked.filter((k) => k !== key) : [...checked, key]);
    return (
        <div className="cf-uses">
            {options.map((o) => (
                <label key={o.key} className="cf-uses__row">
                    <input type="checkbox" checked={checked.includes(o.key)} onChange={() => toggle(o.key)} />
                    <span>
                        <strong>{USES[o.key]?.title() || o.label}</strong>
                        {o.locked && <em className="cf-uses__pro">PRO</em>}
                        <span className="cf-uses__text">{USES[o.key]?.text()}</span>
                    </span>
                </label>
            ))}
        </div>
    );
}

export const saveUses = (uses, currency) => cfApiFetch('/work/pages/uses', { method: 'POST', body: JSON.stringify({ uses, currency }) });

/** Uses that take money: the currency question appears with them. */
export const PAID = ['stays', 'rentals', 'appointments', 'orders_form'];
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'NZD', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'UAH', 'TRY', 'JPY', 'INR', 'BRL', 'MXN', 'ZAR', 'SGD', 'HKD', 'ILS', 'AED'];

/** The wizard's first step. "None of these" is an answer, and changes nothing. */
export default function UsesStep({ question, onDone }) {
    const [checked, setChecked] = useState(question.checked || []);
    const [currency, setCurrency] = useState(question.currency || 'EUR');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const takesMoney = checked.some((k) => PAID.includes(k));
    const send = (uses) => {
        setBusy(true);
        setError('');
        saveUses(uses.length ? uses : ['none'], uses.some((k) => PAID.includes(k)) ? currency : undefined)
            .then((r) => onDone(r.links || [], USES[uses[0]]?.goal, USES[uses[0]]?.industry))
            .catch((e) => {
                setError(e.message);
                setBusy(false);
            });
    };
    return (
        <section className="cf-wizard__panel">
            <h2 className="cf-wizard__title">{__('What will you manage here day to day?', 'craftforms')}</h2>
            <p className="cf-wizard__lead">{__('Tick all that apply. Each one adds a page to your menu.', 'craftforms')}</p>
            <Choices options={question.options} checked={checked} onChange={setChecked} />
            {takesMoney && (
                <p className="cf-uses__currency">
                    <label htmlFor="cf-uses-currency">{__('Your prices are in', 'craftforms')}</label>
                    <select id="cf-uses-currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                        {[...new Set([currency, ...CURRENCIES])].map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                </p>
            )}
            {error && <p className="cf-wizard-notice" role="alert">{error}</p>}
            <div className="cf-wizard__nav">
                <button type="button" className="cf-wizard__skip" disabled={busy} onClick={() => send([])}>
                    {__('None of these: I build forms for others', 'craftforms')}
                </button>
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={busy || !checked.length} onClick={() => send(checked)}>
                    {__('Continue', 'craftforms')}
                </button>
            </div>
        </section>
    );
}

/** For a site in use that hasn't chosen: nothing changes until its admin saves here. */
export function UsesCard({ card }) {
    const [checked, setChecked] = useState(card.checked || []);
    const [state, setState] = useState('open');
    const [pages, setPages] = useState([]);
    const [error, setError] = useState('');
    if ('closed' === state) {
        return null;
    }
    const submit = () => {
        setState('busy');
        setError('');
        saveUses(checked.length ? checked : ['none'])
            .then((r) => {
                setPages(r.pages || []);
                setState((r.pages || []).length ? 'done' : 'closed');
            })
            .catch((e) => {
                setError(e.message);
                setState('open');
            });
    };
    const dismiss = () => {
        setState('closed');
        cfApiFetch('/work/pages/dismiss', { method: 'POST' }).catch(() => {});
    };
    if ('done' === state) {
        return (
            <section className="cf-uses-card" role="status">
                <h2 className="cf-uses-card__title">
                    {sprintf(
                        /* translators: %s: page names, such as "Enquiries" */
                        __('Your menu now has %s', 'craftforms'),
                        pages.join(', ')
                    )}
                </h2>
                <p>{__('Submissions, orders and analytics moved to Records in the CraftForms menu. Forms and settings stay where they are.', 'craftforms')}</p>
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={() => window.location.reload()}>
                    {__('Show the new menu', 'craftforms')}
                </button>
            </section>
        );
    }
    return (
        <section className="cf-uses-card" aria-labelledby="cf-uses-card-title">
            <h2 className="cf-uses-card__title" id="cf-uses-card-title">{__('New: a page for your daily work', 'craftforms')}</h2>
            <p>
                {sprintf(
                    /* translators: %s: number of submissions */
                    _n('You have %s message from your forms. Answer it from one place, with notes on each person.', 'You have %s messages from your forms. Answer them from one place, with notes on each person.', card.submissions, 'craftforms'),
                    card.submissions.toLocaleString(adminData.locale || undefined)
                )}
            </p>
            <Choices options={card.options} checked={checked} onChange={setChecked} />
            {(card.checked || []).length > 0 && (
                <p className="field-hint">{__('Ticked: what your site already has. Change it if you like.', 'craftforms')}</p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="cf-uses-card__actions">
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={'busy' === state || !checked.length} onClick={submit}>
                    {__('Save', 'craftforms')}
                </button>
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" disabled={'busy' === state} onClick={dismiss}>
                    {__('Not now', 'craftforms')}
                </button>
            </div>
        </section>
    );
}
