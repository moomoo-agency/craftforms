/**
 * Enquiries: what came in through the forms, who still needs an answer, and the
 * people behind it. Mounts into the shell Work\Page prints.
 */
// First: the extension registry, before any screen renders.
import '../../extensions';
import { createRoot } from '@wordpress/element';

import App from './App';
import '../shared/work.css';
import './enquiries.css';

const container = document.getElementById( 'craftforms-work-enquiries-app' );

// Mounted once the page is parsed, so scripts that extend this screen (printed after
// this one) have registered (src/admin/extensions.js).
const mount = () => {
	if ( container ) {
		container.textContent = '';
		createRoot( container ).render( <App /> );
	}
};
if ( document.readyState === 'loading' ) {
	document.addEventListener( 'DOMContentLoaded', mount );
} else {
	mount();
}
