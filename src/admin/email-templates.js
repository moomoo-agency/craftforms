// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';

// Components
import EmailTemplatesApp from './components/EmailTemplatesApp';
import './styles/general.css';
import './helpers/responsive-tables';
import './styles/email-templates.css';

// Set modal app element
const appElement = document.getElementById('craftforms-email-templates-root');
if (appElement) {
    // Initialize when DOM is ready
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        root.render(<EmailTemplatesApp />);
    });
}
