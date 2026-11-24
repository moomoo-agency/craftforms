// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';

// Components
import FormSubmissionsApp from './components/FormSubmissionsApp';
import './styles/general.css';
import './helpers/responsive-tables';
import './styles/submissions.css';

// Set modal app element
const appElement = document.getElementById('craftforms-submissions-app');
if (appElement) {
    // Initialize when DOM is ready
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        root.render(<FormSubmissionsApp />);
    });
}