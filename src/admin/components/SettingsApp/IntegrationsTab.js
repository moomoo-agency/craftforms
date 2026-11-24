import { useState, useEffect, useCallback } from '@wordpress/element';
import { integrationsAPI } from '../../services/api';
import IntegrationConnectionModal from './IntegrationConnectionModal';
import StatusBadge from '../StatusBadge';
import { formatDateTime } from '../../helpers/format';
import { hideLocked } from '../../../shared/locked-features';

const { __, _n, sprintf } = wp.i18n;

const STATUS_LABELS = {
    success: __('Sent', 'craftforms'),
    failed: __('Failed', 'craftforms'),
    retrying: __('Retrying', 'craftforms'),
    skipped: __('Skipped', 'craftforms'),
};

const STATUS_TONES = { success: 'success', failed: 'danger', retrying: 'warning', skipped: 'neutral' };

function TestStatus({ lastTest }) {
    if (!lastTest) return <StatusBadge tone="neutral">{__('Not tested', 'craftforms')}</StatusBadge>;
    return lastTest.ok
        ? <StatusBadge tone="success" title={lastTest.message}>{__('Verified', 'craftforms')}</StatusBadge>
        : <StatusBadge tone="danger" title={lastTest.message}>{__('Failing', 'craftforms')}</StatusBadge>;
}

function ConnectionsSection({ providers }) {
    const [connections, setConnections] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [modal, setModal] = useState(null); // { provider, connection }
    const [busyId, setBusyId] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const [notice, setNotice] = useState('');

    // A host's plan ceiling (0 = unlimited, the standalone default). Counted
    // against the live list so adding/deleting here updates it; the REST 403
    // on create remains the real gate.
    const connectionLimit = Number(window.craftformsAdmin?.limits?.integration_connection?.limit) || 0;
    const atLimit = !loading && connectionLimit > 0 && connections.length >= connectionLimit;

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setConnections(await integrationsAPI.getConnections());
            setError('');
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const providerFor = (slug) => providers.find(p => p.slug === slug);
    // Locked (PRO) providers are left out where locked features are hidden (WordPress.org).
    const remote = providers.filter(p => p.requiresConnection && !hideLocked(p.locked));
    const local = providers.filter(p => !p.requiresConnection);

    const test = async (connection) => {
        setBusyId(connection.id);
        setNotice('');
        try {
            const { result } = await integrationsAPI.testConnection(connection.id);
            setNotice(`${connection.name}: ${result.message}`);
            load();
        } catch (err) {
            setNotice(err.message);
        } finally {
            setBusyId(null);
        }
    };

    const remove = async (connection) => {
        if (confirmDelete !== connection.id) {
            setConfirmDelete(connection.id);
            setTimeout(() => setConfirmDelete(c => (c === connection.id ? null : c)), 3000);
            return;
        }
        try {
            await integrationsAPI.deleteConnection(connection.id);
            setConfirmDelete(null);
            load();
        } catch (err) {
            setNotice(err.message);
        }
    };

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">{__('Services', 'craftforms')}</h2>
            <div className="craftforms-settings-section__body">
                <p style={{ fontSize: '12px', color: '#757575', margin: 0 }}>
                    {__('Connect an account once here, then add its submit action to any form: a contact goes to Mailchimp, Brevo, ActiveCampaign, MailerLite, Kit or Klaviyo, a message to Telegram, Discord, SMS or WhatsApp, a row to a Notion database. One account can serve many forms; add several accounts if you need to.', 'craftforms')}
                </p>

                {connectionLimit > 0 && (
                    <p className={atLimit ? 'craftforms-quota-notice' : 'craftforms-quota-counter'} role="status">
                        {sprintf(
                            /* translators: 1: connections used, 2: plan limit */
                            __('%1$d of %2$d connections used', 'craftforms'),
                            connections.length,
                            connectionLimit
                        )}
                        {atLimit && <>
                            {' '}{__('Your plan’s limit on integration connections has been reached. Edit or delete a connection, or upgrade for more.', 'craftforms')}
                            {window.craftformsAdmin?.upgradeUrl && <>
                                {' '}<a href={window.craftformsAdmin.upgradeUrl} target="_blank" rel="noopener noreferrer">{__('Upgrade', 'craftforms')}</a>
                            </>}
                        </>}
                    </p>
                )}

                <div className="craftforms-integrations__providers">
                    {remote.map(p => {
                        const count = connections.filter(c => c.provider === p.slug).length;
                        return (
                            <div key={p.slug} className="craftforms-integrations__provider">
                                <div className="craftforms-integrations__provider-head">
                                    <span className={`dashicons ${p.icon}`} />
                                    {p.title}
                                </div>
                                <p>{p.description}</p>
                                <div className="craftforms-integrations__provider-foot">
                                    <button
                                        className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm"
                                        onClick={() => setModal({ provider: p, connection: null })}
                                        disabled={p.locked || atLimit}
                                    >
                                        {count ? __('Add another', 'craftforms') : __('Connect', 'craftforms')}
                                    </button>
                                    {count > 0 && sprintf(
                                        /* translators: %d: number of connections */
                                        __('%d connected', 'craftforms'),
                                        count
                                    )}
                                    {p.locked && __('PRO', 'craftforms')}
                                </div>
                            </div>
                        );
                    })}
                    {local.map(p => (
                        <div key={p.slug} className="craftforms-integrations__provider">
                            <div className="craftforms-integrations__provider-head">
                                <span className={`dashicons ${p.icon}`} />
                                {p.title}
                            </div>
                            <p>{p.description}</p>
                            <div className="craftforms-integrations__provider-foot">
                                {p.available
                                    ? <StatusBadge tone="success">{__('Active — no setup needed', 'craftforms')}</StatusBadge>
                                    : <StatusBadge tone="neutral">{sprintf(__('Install %s to use it', 'craftforms'), p.title)}</StatusBadge>}
                            </div>
                        </div>
                    ))}
                </div>

                {loading && <div className="craftforms-settings__loading">{__('Loading…', 'craftforms')}</div>}
                {error && <p className="craftforms-settings__error">{error}</p>}
                {notice && <p className="field-hint">{notice}</p>}

                {!loading && connections.length > 0 && (
                    <table className="craftforms-admin-table">
                        <thead>
                            <tr>
                                <th>{__('Name', 'craftforms')}</th>
                                <th>{__('Service', 'craftforms')}</th>
                                <th>{__('Account', 'craftforms')}</th>
                                <th>{__('Status', 'craftforms')}</th>
                                <th>{__('Actions', 'craftforms')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {connections.map(c => (
                                <tr key={c.id}>
                                    <td>{c.name}</td>
                                    <td>{providerFor(c.provider)?.title || c.provider}</td>
                                    {/* Mailchimp, Brevo… store `account`; connections tested before 2.3 have only the bot or workspace. */}
                                    <td>{c.meta?.account || (c.meta?.bot ? `@${c.meta.bot}` : '') || c.meta?.workspace || '—'}</td>
                                    <td><TestStatus lastTest={c.lastTest} /></td>
                                    <td>
                                        <button
                                            className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm"
                                            onClick={() => test(c)}
                                            disabled={busyId === c.id}
                                        >
                                            {busyId === c.id ? __('Testing…', 'craftforms') : __('Test', 'craftforms')}
                                        </button>{' '}
                                        <button
                                            className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm"
                                            onClick={() => setModal({ provider: providerFor(c.provider), connection: c })}
                                            disabled={!providerFor(c.provider)}
                                        >
                                            {__('Edit', 'craftforms')}
                                        </button>{' '}
                                        <button
                                            className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm"
                                            onClick={() => remove(c)}
                                        >
                                            {confirmDelete === c.id ? __('Confirm delete?', 'craftforms') : __('Delete', 'craftforms')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>

            <IntegrationConnectionModal
                isOpen={!!modal}
                onClose={() => setModal(null)}
                provider={modal?.provider}
                connection={modal?.connection}
                onSaved={load}
            />
        </div>
    );
}

function ActivitySection({ providers }) {
    const [items, setItems] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [status, setStatus] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [retrying, setRetrying] = useState(null);
    const perPage = 20;

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const { data, total: t } = await integrationsAPI.getLogs({ page, per_page: perPage, status: status || undefined });
            setItems(data);
            setTotal(t);
            setError('');
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [page, status]);

    useEffect(() => { load(); }, [load]);

    const retry = async (item) => {
        setRetrying(item.id);
        try {
            const res = await integrationsAPI.retryLog(item.id);
            setItems(prev => prev.map(i => (i.id === item.id && res.entry
                ? { ...i, ...res.entry, form_title: i.form_title, provider_title: i.provider_title }
                : i)));
        } catch (err) {
            setError(err.message);
        } finally {
            setRetrying(null);
        }
    };

    const pages = Math.max(1, Math.ceil(total / perPage));
    const providerTitle = (item) => item.provider_title || providers.find(p => p.slug === item.provider)?.title || item.provider;

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">{__('Activity', 'craftforms')}</h2>
            <div className="craftforms-settings-section__body">
                <p style={{ fontSize: '12px', color: '#757575', margin: 0 }}>
                    {__('Everything sent to a service (a contact, a message, a row) and why any was skipped or failed. Kept for 30 days. Submitted values are not stored here, only which fields were sent.', 'craftforms')}
                </p>

                <div className="craftforms-integrations__filters">
                    <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
                        <option value="">{__('All statuses', 'craftforms')}</option>
                        {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <button className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm" onClick={load} disabled={loading}>
                        {__('Refresh', 'craftforms')}
                    </button>
                </div>

                {error && <p className="craftforms-settings__error">{error}</p>}
                {loading && <div className="craftforms-settings__loading">{__('Loading…', 'craftforms')}</div>}

                {!loading && items.length === 0 && (
                    <p className="craftforms-settings__empty">{__('Nothing yet. Entries appear here once a form with an integration action is submitted.', 'craftforms')}</p>
                )}

                {!loading && items.length > 0 && (
                    <table className="craftforms-admin-table">
                        <thead>
                            <tr>
                                <th>{__('When', 'craftforms')}</th>
                                <th>{__('Service', 'craftforms')}</th>
                                <th>{__('Form', 'craftforms')}</th>
                                <th>{__('Contact', 'craftforms')}</th>
                                <th>{__('Status', 'craftforms')}</th>
                                <th>{__('Details', 'craftforms')}</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody>
                            {items.map(item => (
                                <tr key={item.id}>
                                    <td>{formatDateTime(item.date)}</td>
                                    <td>{providerTitle(item)}</td>
                                    <td>{item.form_title || (item.form_id ? `#${item.form_id}` : '—')}</td>
                                    <td>{item.contact || '—'}</td>
                                    <td>
                                        <StatusBadge tone={STATUS_TONES[item.status]}>
                                            {STATUS_LABELS[item.status] || item.status}
                                        </StatusBadge>
                                        {item.attempts > 1 && (
                                            <div className="field-hint">{sprintf(_n('%d attempt', '%d attempts', item.attempts, 'craftforms'), item.attempts)}</div>
                                        )}
                                    </td>
                                    <td>
                                        <div className="craftforms-integrations__message">
                                            {item.message || (item.targets?.length ? sprintf(__('Sent: %s', 'craftforms'), item.targets.join(', ')) : '')}
                                        </div>
                                    </td>
                                    <td>
                                        {item.can_retry && (
                                            <button
                                                className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm"
                                                onClick={() => retry(item)}
                                                disabled={retrying === item.id}
                                            >
                                                {retrying === item.id ? __('Retrying…', 'craftforms') : __('Retry now', 'craftforms')}
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}

                {pages > 1 && (
                    <div className="craftforms-integrations__filters">
                        <button className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                            {__('← Newer', 'craftforms')}
                        </button>
                        <span className="field-hint">{sprintf(__('Page %1$d of %2$d', 'craftforms'), page, pages)}</span>
                        <button className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>
                            {__('Older →', 'craftforms')}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function IntegrationsTab() {
    const [providers, setProviders] = useState([]);
    const [error, setError] = useState('');

    useEffect(() => {
        integrationsAPI.getProviders()
            .then(list => setProviders(Array.isArray(list) ? list : []))
            .catch(err => setError(err.message));
    }, []);

    return (
        <div className="craftforms-settings-section-list">
            {error && <p className="craftforms-settings__error">{error}</p>}
            <ConnectionsSection providers={providers} />
            <ActivitySection providers={providers} />
        </div>
    );
}

export default IntegrationsTab;
