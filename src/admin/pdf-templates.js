// First: the extension registry, before any screen renders.
import './extensions';
import { createRoot } from '@wordpress/element';

import PdfTemplatesApp from './components/PdfTemplatesApp';
import './styles/general.css';
import './helpers/responsive-tables';
import './styles/email-templates.css';

const mount = () => {
    const el = document.getElementById('craftforms-pdf-templates-root');
    if (el) {
        createRoot(el).render(<PdfTemplatesApp />);
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
} else {
    mount();
}
