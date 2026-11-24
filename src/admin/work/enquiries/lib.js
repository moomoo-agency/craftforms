/**
 * REST calls and labels for the Enquiries page. The page localizes its URLs under
 * window.craftformsWork, like every work page.
 */
const { __, _n, sprintf } = wp.i18n;
import { cfg, request, fmtMoment } from '../shared/lib';
import { getAdminExtensions } from '../../extensions';

const qs = ( params ) => Object.entries( params ).filter( ( [ , v ] ) => v !== '' && v != null && v !== 0 ).map( ( [ k, v ] ) => `${ k }=${ encodeURIComponent( v ) }` ).join( '&' );

export const api = {
	list: ( params ) => request( `${ cfg.enquiriesUrl }?${ qs( params ) }` ),
	one: ( id ) => request( `${ cfg.enquiriesUrl }/${ id }` ),
	status: ( id, status ) => request( `${ cfg.enquiriesUrl }/${ id }/status`, { method: 'POST', body: JSON.stringify( { status } ) } ),
	formFields: ( form ) => request( `${ cfg.enquiriesUrl }/form-fields?form=${ form }` ),
	contacts: ( params = {} ) => request( `${ cfg.enquiriesUrl }/contacts?${ qs( params ) }` ),
	forms: () => request( `${ cfg.enquiriesUrl }/forms` ),
	formLink: ( id, on ) => request( `${ cfg.enquiriesUrl }/forms/${ id }/link`, { method: 'POST', body: JSON.stringify( { on } ) } ),
	place: ( id, target ) => request( `${ cfg.enquiriesUrl }/forms/${ id }/place`, { method: 'POST', body: JSON.stringify( target ) } ),
	addEnquiryNote: ( id, body ) => request( `${ cfg.enquiriesUrl }/${ id }/notes`, { method: 'POST', body: JSON.stringify( { body } ) } ),
	deleteEnquiryNote: ( id, note ) => request( `${ cfg.enquiriesUrl }/${ id }/notes/${ note }`, { method: 'DELETE' } ),
	saveNote: ( email, note ) => request( `${ cfg.enquiriesUrl }/note`, { method: 'POST', body: JSON.stringify( { email, note } ) } ),
	// Saved replies (Replies.js).
	replies: ( forms = [] ) => request( `${ cfg.enquiriesUrl }/replies?${ qs( { forms: forms.join( ',' ) } ) }` ),
	createReply: ( r ) => request( `${ cfg.enquiriesUrl }/replies`, { method: 'POST', body: JSON.stringify( r ) } ),
	updateReply: ( id, r ) => request( `${ cfg.enquiriesUrl }/replies/${ id }`, { method: 'PUT', body: JSON.stringify( r ) } ),
	deleteReply: ( id ) => request( `${ cfg.enquiriesUrl }/replies/${ id }`, { method: 'DELETE' } ),
	addStarterReplies: () => request( `${ cfg.enquiriesUrl }/replies/starters`, { method: 'POST' } ),
	renderReply: ( id, what ) => request( `${ cfg.enquiriesUrl }/${ id }/reply`, { method: 'POST', body: JSON.stringify( what ) } ),
	// The plugin's own routes: the trash, with its undo.
	remove: ( id ) => request( `${ cfg.submissionsUrl }/${ id }`, { method: 'DELETE' } ),
	restore: ( id ) => request( `${ cfg.submissionsUrl }/${ id }/restore`, { method: 'POST' } ),
};

/**
 * What sends a reply from the site instead of the user's own email program, when an
 * extension provides it (slot 'enquiries.sender'): { sending(), from(), send( id, draft ) }.
 * `sending()` says whether it is switched on; `send()` resolves to { row, note }.
 */
export const replySender = () => getAdminExtensions( 'enquiries.sender' )[ 0 ] || null;

/** status => [ label, pill kind ] */
export const STATUS = {
	new: [ __( 'New', 'craftforms' ), 'info' ],
	open: [ __( 'To answer', 'craftforms' ), 'warning' ],
	replied: [ __( 'Replied', 'craftforms' ), 'neutral' ],
	won: [ __( 'Won', 'craftforms' ), 'success' ],
	lost: [ __( 'Lost', 'craftforms' ), 'neutral' ],
};

/** No badge for one that was read and not answered (owner, 2026-11-03): reading it took the New away, and that is all. */
export function EnquiryPill( { status } ) {
	if ( ! STATUS[ status ] || status === 'open' ) {
		return null;
	}
	const [ label, kind ] = STATUS[ status ];
	return <span className={ `cfb-pill cfb-pill-${ kind }` }>{ label }</span>;
}

export const when = fmtMoment;

/**
 * A reply in the host's own email program, quoting what they were asked. `draft`: a
 * saved reply filled in ({ subject, body }), used instead of the empty greeting.
 */
/**
 * The subject a reply gets when none is written: their own subject when the form asked
 * for one, else what they wrote to; never the form's internal name (new-user test,
 * 2026-11-04: "Re: Contact Form").
 */
export function replySubject( e ) {
	const theirs = ( e.fields || [] ).find( ( f ) => /subject|topic|oggetto|betreff|objet|asunto/i.test( f.label ) && f.value );
	return theirs
		? `Re: ${ theirs.value }`
		/* translators: %s: the site's name */
		: sprintf( __( 'Your message to %s', 'craftforms' ), cfg.siteName || '' ).trim();
}

/** The empty reply: their first name, then room to write. */
export const greeting = ( e ) => ( e.name ? `${ e.name.split( ' ' )[ 0 ] },\n\n` : '' );

export function replyHref( e, draft = null ) {
	const subject = draft?.subject ? draft.subject : replySubject( e );
	const quoted = ( e.fields || [] ).map( ( f ) => `> ${ f.label }: ${ f.value }` ).join( '\n' );
	const hello = e.name ? `${ e.name.split( ' ' )[ 0 ] },` : '';
	const text = draft ? `${ draft.body }\n\n${ quoted }` : `${ hello }\n\n\n\n${ quoted }`;
	return `mailto:${ e.email }?subject=${ encodeURIComponent( subject ) }&body=${ encodeURIComponent( text ) }`;
}

/** "40 min", "3 h", "2 days": how long something took or has waited. */
export function span( seconds ) {
	const m = Math.max( 1, Math.round( seconds / 60 ) );
	if ( m < 60 ) {
		/* translators: %d: minutes */
		return sprintf( _n( '%d min', '%d min', m, 'craftforms' ), m );
	}
	const h = Math.round( m / 60 );
	if ( h < 48 ) {
		/* translators: %d: hours */
		return sprintf( _n( '%d h', '%d h', h, 'craftforms' ), h );
	}
	const d = Math.round( h / 24 );
	/* translators: %d: days */
	return sprintf( _n( '%d day', '%d days', d, 'craftforms' ), d );
}

export const initial = ( name ) => ( name || '?' ).trim().charAt( 0 ).toUpperCase();
