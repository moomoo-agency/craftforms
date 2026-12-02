/**
 * Element ids that stay unique when several forms share a page.
 *
 * Fields take their ids from their names (`email`, `email-error`, `consent-label`),
 * so two forms with an Email field on one page (a newsletter popup and a contact
 * form) repeated them: a label's `for`, a field's `aria-describedby` and a help
 * button's `popovertarget` could point into the other form. The first form on the
 * page keeps its ids (themes and scripts that use them keep working); a later form
 * renames only the ids an element before it already has, `email` → `email-2`, and
 * every reference to them inside it.
 *
 * In the browser, not on the server: the page as a whole is only known here (a
 * server render can't tell a real second form from an SEO plugin rendering the
 * content for a description), and embeds and cached pages are covered too.
 */

/** Attributes that hold one id or a space-separated list of ids. */
const REFERENCES = [
	'for', 'form', 'list', 'headers', 'popovertarget', 'commandfor', 'interestfor', 'anchor',
	'aria-activedescendant', 'aria-controls', 'aria-describedby', 'aria-details',
	'aria-errormessage', 'aria-flowto', 'aria-labelledby', 'aria-owns',
];

/**
 * Rename the ids inside `root` that an element outside it (earlier in the
 * document) already uses, and the references to them inside `root`.
 *
 * @param {Element}  root The form.
 * @param {Document} doc  Its document.
 * @return {Object<string,string>} Old id → new id.
 */
export function uniqueIds( root, doc = root.ownerDocument || document ) {
	const map = {};
	root.querySelectorAll( '[id]' ).forEach( ( el ) => {
		const id = el.id;
		if ( ! id || map[ id ] ) {
			return;
		}
		const first = doc.getElementById( id );
		if ( ! first || root.contains( first ) ) {
			return;
		}
		let n = 2;
		while ( doc.getElementById( `${ id }-${ n }` ) ) {
			n++;
		}
		map[ id ] = `${ id }-${ n }`;
		root.querySelectorAll( '[id]' ).forEach( ( same ) => {
			if ( same.id === id ) {
				same.id = map[ id ];
			}
		} );
	} );

	if ( ! Object.keys( map ).length ) {
		return map;
	}

	const selector = REFERENCES.map( ( attr ) => `[${ attr }]` ).join( ',' );
	root.querySelectorAll( selector ).forEach( ( el ) => {
		REFERENCES.forEach( ( attr ) => {
			const value = el.getAttribute( attr );
			if ( ! value ) {
				return;
			}
			const renamed = value.trim().split( /\s+/ ).map( ( ref ) => map[ ref ] || ref ).join( ' ' );
			if ( renamed !== value.trim() ) {
				el.setAttribute( attr, renamed );
			}
		} );
	} );
	root.querySelectorAll( 'a[href^="#"]' ).forEach( ( a ) => {
		const target = a.getAttribute( 'href' ).slice( 1 );
		if ( map[ target ] ) {
			a.setAttribute( 'href', `#${ map[ target ] }` );
		}
	} );
	// Help popovers pair with their button through CSS anchor names made from the id.
	root.querySelectorAll( '[style*="--"]' ).forEach( ( el ) => {
		const style = el.getAttribute( 'style' );
		const restyled = style.replace( /--([A-Za-z0-9_-]+)/g, ( whole, name ) => ( map[ name ] ? `--${ map[ name ] }` : whole ) );
		if ( restyled !== style ) {
			el.setAttribute( 'style', restyled );
		}
	} );
	return map;
}
