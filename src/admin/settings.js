// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';
import SettingsApp from './components/SettingsApp';
import './styles/general.css';
import './helpers/responsive-tables';
import './styles/settings.css';

const appElement = document.getElementById('craftforms-settings-app');
if (appElement) {
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        root.render(<SettingsApp />);
    });
}
