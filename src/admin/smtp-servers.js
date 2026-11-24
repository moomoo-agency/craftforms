// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';

// Components
import SmtpServersApp from './components/SmtpServersApp';
import './styles/general.css';
import './helpers/responsive-tables';
import './styles/smtp-servers.css';

// Set modal app element
const appElement = document.getElementById('craftforms-smtp-servers-app');
if (appElement) {
    // Initialize when DOM is ready
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        root.render(<SmtpServersApp />);
    });
}
