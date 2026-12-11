/**
 * Consent wording: link words to a page (the sidebar's "Link a page", 2.5).
 *
 * - The words are already a link → its address changes.
 * - Else their first appearance outside a link (any case) becomes the link.
 * - Not in the wording → the words are added at the end as a link.
 *
 * Opens in a new tab, so the visitor doesn't lose a half-filled form.
 */
export function linkWords( html, words, url ) {
	const wanted = String( words || '' ).trim();
	if ( ! wanted || ! url ) {
		return html;
	}
	const doc = new window.DOMParser().parseFromString( `<body>${ html || '' }</body>`, 'text/html' );
	const body = doc.body;
	const makeLink = ( text ) => {
		const a = doc.createElement( 'a' );
		a.setAttribute( 'href', url );
		a.setAttribute( 'target', '_blank' );
		a.setAttribute( 'rel', 'noopener' );
		a.textContent = text;
		return a;
	};
	const lower = wanted.toLowerCase();

	const existing = [ ...body.querySelectorAll( 'a' ) ].find( ( a ) => a.textContent.trim().toLowerCase() === lower );
	if ( existing ) {
		existing.setAttribute( 'href', url );
		existing.setAttribute( 'target', '_blank' );
		existing.setAttribute( 'rel', 'noopener' );
		return body.innerHTML;
	}

	const walker = doc.createTreeWalker( body, window.NodeFilter.SHOW_TEXT );
	let node;
	while ( ( node = walker.nextNode() ) ) {
		if ( node.parentElement?.closest( 'a' ) ) {
			continue;
		}
		const at = node.data.toLowerCase().indexOf( lower );
		if ( at === -1 ) {
			continue;
		}
		const match = node.splitText( at );
		match.splitText( wanted.length );
		match.replaceWith( makeLink( match.data ) );
		return body.innerHTML;
	}

	const text = body.innerHTML.replace( /\s+$/, '' );
	body.innerHTML = text;
	if ( text !== '' ) {
		body.append( doc.createTextNode( ' ' ) );
	}
	body.append( makeLink( wanted ) );
	return body.innerHTML;
}
