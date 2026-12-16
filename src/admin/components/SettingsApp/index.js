import { useState } from '@wordpress/element';
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import SettingsNav from './SettingsNav';
import BusinessTab from './BusinessTab';
import WorkPagesTab from './WorkPagesTab';
import TeamAccessTab from './TeamAccessTab';
import TranslationsTab from './TranslationsTab';
import IntegrationsTab from './IntegrationsTab';
import SpamProtectionTab from './SpamProtectionTab';
import FormStylesTab from './FormStylesTab';
import ImportFormsTab from './ImportFormsTab';
import EncryptionTab from './EncryptionTab';
import { useAdminExtensions } from '../../extensions';

const { __ } = wp.i18n;

// NOTE: wp_localize_script() casts all scalar values to strings, so PHP booleans
// arrive here as "1" (true) or "" (false) — never real booleans. Read them with
// truthiness, not strict identity (`=== true` would always be false against "1").

// Settings that change the site (keys, styles, imports) are for settings-capable users;
// their REST routes refuse everyone else regardless.
const canManageOptions = !!window.craftformsAdmin?.canManageOptions;
// Old links to Settings → Embed (bookmarks, docs) land on the Embed page.
const embedPageUrl = window.craftformsAdmin?.embedPageUrl || '';

// Your business is the host's in a managed install, and Team access is for real
// administrators only: its REST routes refuse everyone else regardless.
const showWorkSettings = window.craftformsAdmin?.showWorkSettings === undefined
    ? true
    : !!window.craftformsAdmin.showWorkSettings;
const canEditWpSettings = !!window.craftformsAdmin?.canEditWpSettings;
const smtpUrl = window.craftformsAdmin?.smtpUrl || '';

// Groups in the order an owner needs them. Each tab keeps its id, so every ?tab= link
// still works. The first visible tab opens by default. A group with no tab is left out.
const GROUP_LABELS = {
    general: __('General', 'craftforms'),
    ecommerce: __('Ecommerce/Bookings', 'craftforms'),
    connections: __('Connections', 'craftforms'),
    content: __('Content', 'craftforms'),
    migrate: __('Migrate', 'craftforms'),
    licence: __('Licence', 'craftforms'),
};

/**
 * The tabs of this screen. Extensions add theirs to the slot 'settings.tabs':
 * { id, group (a GROUP_LABELS key), label, order (place in the group), render() }
 * — or { id, group, label, order, href } for a link to another screen.
 */
const FREE_TABS = [
    ...(showWorkSettings && canManageOptions ? [
        { id: 'business', group: 'general', order: 10, label: __('Business Info', 'craftforms'), render: () => <BusinessTab /> },
        { id: 'work-pages', group: 'general', order: 20, label: __('Work Pages', 'craftforms'), render: () => <WorkPagesTab /> },
    ] : []),
    ...(showWorkSettings && canEditWpSettings ? [{ id: 'team-access', group: 'general', order: 30, label: __('Team Access', 'craftforms'), render: () => <TeamAccessTab /> }] : []),
    // Free: the site's colours, fonts and spacing in every form (FORM_STYLES.md).
    ...(canManageOptions ? [{ id: 'form-styles', group: 'general', order: 50, label: __('Form styles', 'craftforms'), render: () => <FormStylesTab /> }] : []),
    ...(canManageOptions && window.craftformsAdmin?.showEncryption !== false ? [{ id: 'encryption', group: 'general', order: 60, label: __('Privacy & encryption', 'craftforms'), render: () => <EncryptionTab /> }] : []),
    // Free: connections hold API keys, so settings-capable users only.
    ...(canManageOptions ? [{ id: 'integrations', group: 'connections', order: 10, label: __('Integrations', 'craftforms'), render: () => <IntegrationsTab /> }] : []),
    // Free: Cloudflare Turnstile keys; settings-capable users only, like Integrations.
    ...(canManageOptions ? [{ id: 'spam', group: 'connections', order: 20, label: __('Spam Protection', 'craftforms'), render: () => <SpamProtectionTab /> }] : []),
    ...(canManageOptions && smtpUrl ? [{ id: 'smtp', group: 'connections', order: 50, label: __('SMTP Servers', 'craftforms'), href: smtpUrl }] : []),
    { id: 'translations', group: 'content', order: 20, label: __('Field Message Translations', 'craftforms'), render: () => <TranslationsTab /> },
    // Free (owner, 2026-11-03: form importers are free).
    ...(canManageOptions ? [{ id: 'import-forms', group: 'migrate', order: 10, label: __('Import Forms', 'craftforms'), render: () => <ImportFormsTab /> }] : []),
];

function buildGroups(extraTabs) {
    const tabs = [...FREE_TABS, ...extraTabs];
    return Object.keys(GROUP_LABELS)
        .map((key) => ({
            label: GROUP_LABELS[key],
            items: tabs.filter((tab) => tab.group === key).sort((a, b) => (a.order || 0) - (b.order || 0)),
        }))
        .filter((group) => group.items.length);
}

// Lets other admin pages (e.g. the Dashboard) deep-link straight to a tab via ?tab=payments.
function getInitialTab(tabs) {
    const requested = new URLSearchParams(window.location.search).get('tab');
    if (requested === 'embed' && embedPageUrl) {
        window.location.replace(embedPageUrl);
    }
    return tabs.some((tab) => tab.id === requested) ? requested : tabs[0]?.id;
}

function SettingsApp() {
    const extraTabs = useAdminExtensions('settings.tabs');
    const groups = buildGroups(extraTabs);
    const tabs = groups.flatMap((group) => group.items).filter((item) => !item.href);
    const [activeTab, setActiveTab] = useState(() => getInitialTab(tabs));
    const active = tabs.find((tab) => tab.id === activeTab);

    return (
        <>
            <TopBar />
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading title={__('Settings', 'craftforms')} />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <div className="craftforms-settings craftforms-settings--split">
                        <SettingsNav groups={groups} activeTab={activeTab} onTabChange={setActiveTab} />
                        <div className="craftforms-settings__tab-content">
                            {active?.render?.()}
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}

export default SettingsApp;
