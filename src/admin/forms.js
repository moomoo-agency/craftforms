// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';

// Components
import FormsApp from './components/FormsApp';
import './styles/general.css';
import './helpers/responsive-tables';
import './styles/forms.css';

// Set modal app element
const appElement = document.getElementById('craftforms-forms-app');
if (appElement) {
    // Initialize when DOM is ready
    document.addEventListener('DOMContentLoaded', () => {
        const root = createRoot(appElement);
        root.render(<FormsApp />);
    });
}