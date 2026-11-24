// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';

// Components
import EmailLogsApp from './components/EmailLogsApp';
import './styles/general.css';
import './helpers/responsive-tables';
import './styles/email-logs.css';

// Set modal app element
const appElement = document.getElementById('craftforms-email-logs-app');
if (appElement) {
    // Initialize when DOM is ready
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        root.render(<EmailLogsApp />);
    });
}
