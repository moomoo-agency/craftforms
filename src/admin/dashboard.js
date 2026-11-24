// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';
import DashboardApp from './components/DashboardApp';
import Overview from './components/DashboardApp/Overview';
import './styles/general.css';
import './styles/dashboard.css';

const appElement = document.getElementById('craftforms-dashboard-app');
if (appElement) {
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        // Once the site has submissions or orders, the landing page is the daily
        // Overview; ?view=setup (the Overview's "Create a form") opens the wizard.
        const wantsSetup = new URLSearchParams(window.location.search).get('view') === 'setup';
        const showOverview = !!window.craftformsAdmin?.overview?.enabled && !wantsSetup;
        root.render(showOverview ? <Overview /> : <DashboardApp />);
    });
}
