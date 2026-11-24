/**
 * Setup: the forms that fill the inbox. Where each one is (this site's pages, other
 * websites, its form link), and the way to add one. Building and changing a form is
 * CraftForms' own editor; this page only says where things stand. A site that runs
 * forms on its own pages is offered a page, one that embeds them is sent to its keys.
 */
import { useState, useEffect } from '@wordpress/element';
const { __, sprintf, _n } = wp.i18n;
import { Icon, EmptyNote, Loading, Pager } from '../shared/ui';
import Place from '../shared/Place';
import { cfg } from '../shared/lib';
import { showLockedFeatures } from '../../../shared/locked-features';
import { api } from './lib';
import { SavedRepliesSetup } from './Replies';
import { useAdminExtensions } from '../../extensions';

function Where( { form, data, onPlaced, notify } ) {
	const { pages, websites } = form.placements;
	const drafts = form.placements.drafts || [];
	const embeds = data.delivery === 'embed';
	return (
		<>
			<h4>{ __( 'Where it is', 'craftforms' ) }</h4>
			<div className="cfe-where">
			{ ( pages.length > 0 || websites.length > 0 ) && (
				<p className="cfe-sites">
					{ pages.map( ( p ) => <a key={ p.url } className="cfe-site" href={ p.url } target="_blank" rel="noopener noreferrer"><Icon name="link" />{ p.title || p.url }</a> ) }
					{ websites.map( ( d ) => <span key={ d } className="cfe-site"><Icon name="globe" />{ d }</span> ) }
				</p>
			) }
			{ ! pages.length && ! websites.length && ! drafts.length && <p className="cfb-muted">{ __( 'Not on a page yet.', 'craftforms' ) }</p> }
			{ drafts.length > 0 && (
				<p className="cfe-sites">
					{ /* translators: %s: page title */ }
					{ drafts.map( ( p ) => <a key={ p.id } className="cfe-site" href={ p.url }><Icon name="link" />{ sprintf( __( 'Draft: %s', 'craftforms' ), p.title || '#' + p.id ) }</a> ) }
				</p>
			) }
			{ embeds && data.embedUrl && <p><a href={ data.embedUrl }>{ __( 'Put it on your website', 'craftforms' ) }</a></p> }
			{ ! embeds && data.canPlace && form.published && <Place title={ form.title } place={ ( target ) => api.place( form.id, target ) } onPlaced={ onPlaced } notify={ notify } /> }
			{ ! embeds && ! form.published && <p className="cfb-muted">{ __( 'Publish the form to put it on a page.', 'craftforms' ) }</p> }
			</div>
		</>
	);
}

/**
 * The form's own link. Extensions provide it (slot 'enquiries.formLink', one component:
 * { form, allowed, upgradeUrl, onChange, notify }); without one it is a locked feature.
 */
function FormLink( props ) {
	const [ ext ] = useAdminExtensions( 'enquiries.formLink' );
	if ( ext?.component ) {
		const Component = ext.component;
		return <Component { ...props } />;
	}
	// Where locked features are hidden (WordPress.org): nothing.
	if ( ! showLockedFeatures() ) {
		return null;
	}
	return (
		<p className="cfe-link-locked">
			<Icon name="lock" />
			<span>{ cfg.words?.linksLocked || __( 'A form link, to send in a message or a QR code, is part of CraftForms PRO.', 'craftforms' ) }</span>
			{ props.upgradeUrl && <a href={ props.upgradeUrl } target="_blank" rel="noopener noreferrer">{ __( 'See plans', 'craftforms' ) }</a> }
		</p>
	);
}

/**
 * Sending replies and team settings. Extensions provide the card (slot
 * 'enquiries.sending', one component: { notify }); without one it is a locked feature.
 */
function Sending( { notify } ) {
	const [ ext ] = useAdminExtensions( 'enquiries.sending' );
	if ( ext?.component ) {
		const Component = ext.component;
		return <Component notify={ notify } />;
	}
	// Where locked features are hidden (WordPress.org): no card at all.
	if ( ! showLockedFeatures() ) {
		return null;
	}
	return (
		<section className="cfb-card cfe-send">
			<p className="cfe-link-locked">
				<Icon name="lock" />
				<span>{ __( 'Sending replies from this site and giving enquiries to team members are part of CraftForms PRO.', 'craftforms' ) }</span>
				{ cfg.upgradeUrl && <a href={ cfg.upgradeUrl } target="_blank" rel="noopener noreferrer">{ __( 'See plans', 'craftforms' ) }</a> }
			</p>
		</section>
	);
}

/** Forms per page in Setup: a site with many forms scrolls one short page at a time. */
const PER_PAGE = 8;

export default function Setup( { notify } ) {
	const [ data, setData ] = useState( null );
	const [ q, setQ ] = useState( '' );
	const [ page, setPage ] = useState( 1 );
	const load = () => api.forms().then( setData ).catch( ( e ) => notify( e.message, 'error' ) );
	useEffect( () => { load(); }, [] ); // eslint-disable-line react-hooks/exhaustive-deps

	if ( ! data ) {
		return <Loading />;
	}
	const needle = q.trim().toLowerCase();
	const matching = needle ? data.forms.filter( ( f ) => ( f.title || '' ).toLowerCase().includes( needle ) ) : data.forms;
	const pages = Math.max( 1, Math.ceil( matching.length / PER_PAGE ) );
	const shown = matching.slice( ( Math.min( page, pages ) - 1 ) * PER_PAGE, Math.min( page, pages ) * PER_PAGE );
	const setLink = ( id, link ) => setData( { ...data, forms: data.forms.map( ( f ) => ( f.id === id ? { ...f, link } : f ) ) } );

	return (
		<div className="cfe-setup">
			<div className="cfb-section-head">
				<div>
					<h2>{ __( 'Your forms', 'craftforms' ) }</h2>
					<p className="cfb-muted">{ __( 'Everything someone sends through these forms comes into your Inbox.', 'craftforms' ) }</p>
				</div>
				{ data.newFormUrl && <a className="cfb-btn cfb-secondary" href={ data.newFormUrl }><Icon name="plus" />{ __( 'Add a form', 'craftforms' ) }</a> }
			</div>
			{ data.forms.length > PER_PAGE && (
				<input className="cfb-input cfb-search cfe-forms-search" type="search" value={ q } onChange={ ( e ) => { setQ( e.target.value ); setPage( 1 ); } } placeholder={ __( 'Search your forms', 'craftforms' ) } aria-label={ __( 'Search your forms', 'craftforms' ) } />
			) }
			{ data.forms.length > 0 && ! matching.length && <EmptyNote>{ __( 'Nothing matches that.', 'craftforms' ) }</EmptyNote> }
			{ ! data.forms.length ? (
				<EmptyNote>{ __( 'No forms yet. Add one: a contact form, a quote request or a booking form, ready-made.', 'craftforms' ) }</EmptyNote>
			) : (
				<ul className="cfe-forms">
					{ shown.map( ( f ) => (
						<li key={ f.id } className="cfb-card cfe-form">
							<div className="cfe-form-head">
								<h3>{ f.title || __( '(no title)', 'craftforms' ) }{ ! f.published && <span className="cfb-pill cfb-pill-neutral">{ __( 'Draft', 'craftforms' ) }</span> }</h3>
								{ /* translators: %d: number of enquiries */ }
								<span className="cfb-muted">{ sprintf( _n( '%d enquiry', '%d enquiries', f.count, 'craftforms' ), f.count ) }</span>
								<span className="cfb-spacer" />
								{ data.newFormUrl && <a className="cfb-btn cfb-ghost" href={ f.editUrl }><Icon name="edit" />{ __( 'Edit form', 'craftforms' ) }</a> }
							</div>
							<div className="cfe-form-where">
								<Where form={ f } data={ data } onPlaced={ load } notify={ notify } />
								<h4>{ __( 'Form link', 'craftforms' ) }</h4>
								<FormLink form={ f } allowed={ data.linksAllowed } upgradeUrl={ data.upgradeUrl } onChange={ ( link ) => setLink( f.id, link ) } notify={ notify } />
							</div>
						</li>
					) ) }
				</ul>
			) }
			{ pages > 1 && <Pager page={ page } pages={ pages } onPage={ setPage } prev={ __( 'Previous', 'craftforms' ) } next={ __( 'Next', 'craftforms' ) } /> }
			<SavedRepliesSetup forms={ data.forms.map( ( f ) => ( { id: f.id, title: f.title } ) ) } notify={ notify } />
			<Sending notify={ notify } />
		</div>
	);
}
