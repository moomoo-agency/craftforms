/**
 * The Enquiries page. Routes in the URL hash, like every work page, so back and
 * reload keep the user where they were:
 *
 *   #/                 Inbox: what came in, what still needs an answer
 *   #/contacts         the people behind it (#/contacts/<email> for one)
 *   #/setup            the forms that fill the inbox
 */
import { useState, useEffect, useCallback } from '@wordpress/element';
const { __ } = wp.i18n;
import { Icon, Toast, Drawer, WrongBusiness, TimezoneCheck, Tabs, PageHead } from '../shared/ui';
import { cfg } from '../shared/lib';
import { InboxList, EnquiryDrawer } from './Inbox';
import Contacts from './Contacts';
import Setup from './Setup';

const VIEWS = [ 'contacts', 'setup' ];
const parseHash = () => {
	const parts = window.location.hash.replace( /^#\/?/, '' ).split( '/' );
	// A link to one enquiry (the email to someone it was assigned to): the Inbox, with it open.
	if ( parts[ 0 ] === 'enquiry' && Number( parts[ 1 ] ) > 0 ) {
		return { view: 'inbox', enquiry: Number( parts[ 1 ] ) };
	}
	if ( parts[ 0 ] === 'contacts' && parts[ 1 ] ) {
		return { view: 'contacts', contact: decodeURIComponent( parts.slice( 1 ).join( '/' ) ) };
	}
	return { view: VIEWS.includes( parts[ 0 ] ) && ( parts[ 0 ] !== 'setup' || cfg.can.manage ) ? parts[ 0 ] : 'inbox' };
};
const go = ( path ) => {
	window.location.hash = path;
};

function EmptyInbox() {
	return (
		<div className="cfb-card cfb-empty cfe-empty">
			<div>
				<h2>{ __( 'Your enquiries come in here', 'craftforms' ) }</h2>
				<p>{ __( 'Everything someone sends through your forms: who it is, what they asked, and whether you’ve answered.', 'craftforms' ) }</p>
				<ol>
					<li>{ __( 'Add a form: a contact form, a quote request, or one of your own.', 'craftforms' ) }</li>
					<li>{ __( 'Put it on your website, or send its link.', 'craftforms' ) }</li>
					<li>{ __( 'Answer from here. Your notes on each person stay with them.', 'craftforms' ) }</li>
				</ol>
				{ cfg.can.manage && (
					<div className="cfb-row">
						{ cfg.newFormUrl && <a className="cfb-btn cfb-primary" href={ cfg.newFormUrl }><Icon name="plus" />{ __( 'Add a form', 'craftforms' ) }</a> }
						<a className="cfb-btn cfb-ghost" href="#/setup">{ __( 'Your forms', 'craftforms' ) }</a>
					</div>
				) }
			</div>
			<div className="cfb-empty-art cfe-empty-art" aria-hidden="true">
				<div className="r"><b>A</b><span><i /><i /></span><em className="cfb-pill cfb-pill-info">{ __( 'New', 'craftforms' ) }</em></div>
				<div className="r"><b>M</b><span><i /><i /></span><em className="cfb-pill cfb-pill-info">{ __( 'New', 'craftforms' ) }</em></div>
				<div className="r"><b>L</b><span><i /><i /></span><em className="cfb-pill cfb-pill-success">{ __( 'Won', 'craftforms' ) }</em></div>
			</div>
		</div>
	);
}

export default function App() {
	const [ route, setRoute ] = useState( parseHash );
	const [ open, setOpen ] = useState( () => parseHash().enquiry || null ); // an enquiry id, in the drawer
	const [ reloadKey, setReloadKey ] = useState( 0 );
	const [ toast, setToast ] = useState( null );
	const notify = useCallback( ( text, kind = 'success', action = null ) => setToast( { text, kind, action } ), [] );
	const reload = useCallback( () => setReloadKey( ( k ) => k + 1 ), [] );

	useEffect( () => {
		const onHash = () => {
			const next = parseHash();
			setRoute( next );
			setOpen( next.enquiry || null );
		};
		window.addEventListener( 'hashchange', onHash );
		// New enquiries while the page is open: refresh when the host comes back to it, and every two minutes.
		const refresh = () => document.visibilityState === 'visible' && reload();
		const t = setInterval( refresh, 120000 );
		document.addEventListener( 'visibilitychange', refresh );
		return () => {
			window.removeEventListener( 'hashchange', onHash );
			clearInterval( t );
			document.removeEventListener( 'visibilitychange', refresh );
		};
	}, [ reload ] );


	// Closing an enquiry opened from a link (#/enquiry/ID) takes the link away too: a
	// reload or Back must not open it again. replaceState: no hashchange, no new history.
	const closeDrawer = () => {
		setOpen( null );
		if ( /^#\/?enquiry\//.test( window.location.hash ) ) {
			window.history.replaceState( null, '', `${ window.location.pathname }${ window.location.search }#/` );
		}
	};
	const openContact = ( email ) => go( email ? `/contacts/${ encodeURIComponent( email ) }` : '/contacts' );
	const TABS = [
		[ 'inbox', '/', __( 'Inbox', 'craftforms' ) ],
		[ 'contacts', '/contacts', __( 'Contacts', 'craftforms' ) ],
		cfg.can.manage && [ 'setup', '/setup', __( 'Setup', 'craftforms' ) ],
	].filter( Boolean );

	return (
		<>
			<div className="cfb-main">
				<PageHead title={ cfg.label } links={ cfg.links } />
				<Tabs label={ cfg.label } items={ TABS } current={ route.view } />
				{ route.view === 'inbox' && (
					<>
						<TimezoneCheck />
						<InboxList reloadKey={ reloadKey } onOpen={ setOpen } notify={ notify } emptyState={ <EmptyInbox /> } />
					</>
				) }
				{ route.view === 'contacts' && <Contacts open={ route.contact || null } onOpenContact={ openContact } onOpen={ setOpen } notify={ notify } reloadKey={ reloadKey } /> }
				{ route.view === 'setup' && <Setup notify={ notify } /> }
				<WrongBusiness text={ __( 'Do you take bookings for rooms or rentals?', 'craftforms' ) } />
			</div>
			<Drawer open={ !! open } onClose={ closeDrawer } label={ __( 'Enquiry', 'craftforms' ) }>
				{ open && (
					<EnquiryDrawer
						id={ open }
						onClose={ closeDrawer }
						onChanged={ reload }
						onContact={ ( email ) => { setOpen( null ); openContact( email ); } }
						notify={ notify }
					/>
				) }
			</Drawer>
			<Toast toast={ toast } onClose={ () => setToast( null ) } />
		</>
	);
}
