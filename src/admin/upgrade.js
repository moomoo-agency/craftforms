// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';
import UpgradeApp from './components/UpgradeApp';
import './styles/general.css';
import './styles/upgrade.css';

const appElement = document.getElementById('craftforms-upgrade-app');
if (appElement) {
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        root.render(<UpgradeApp />);
    });
}
