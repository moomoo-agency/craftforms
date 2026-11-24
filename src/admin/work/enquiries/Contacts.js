/**
 * Contacts: everyone who has sent a form, one row per email, built from the
 * submissions (nothing new is collected). Notes belong to the person, and are the
 * same as in Guests and Customers: one person, one set of notes.
 */
import { useState, useEffect, useCallback } from '@wordpress/element';
const { __, _x, sprintf, _n } = wp.i18n;
import { Icon, EmptyNote, Loading, Segmented, Pager, Also, SiteUser, AccountsOnly, PhoneLinks, Origin } from '../shared/ui';
import { cfg } from '../shared/lib';
import { api, when, initial } from './lib';
import { EnquiryRows } from './Inbox';

function csv( contacts ) {
	const cell = ( v ) => {
		const text = String( v ?? '' );
		// Visitors typed these: a leading = + - @ would run as a formula in a spreadsheet.
		return `"${ ( /^[=+\-@\t\r]/.test( text ) ? `'${ text }` : text ).replace( /"/g, '""' ) }"`;
	};
	const rows = [
		// In the page's language, as every export (owner, 2026-11-06).
		[ _x( 'Name', 'a person', 'craftforms' ), __( 'Email', 'craftforms' ), __( 'Phone', 'craftforms' ), __( 'Enquiries', 'craftforms' ), __( 'To answer', 'craftforms' ),
			__( 'Won', 'craftforms' ), __( 'Last enquiry', 'craftforms' ), __( 'Forms', 'craftforms' ), __( 'Notes', 'craftforms' ) ],
		...contacts.map( ( c ) => [ c.name, c.email, c.phone, c.count, c.open, c.won, new Date( c.last * 1000 ).toISOString().slice( 0, 10 ), c.forms.join( '; ' ), c.note ] ),
	];
	const blob = new Blob( [ '﻿' + rows.map( ( r ) => r.map( cell ).join( ',' ) ).join( '\r\n' ) ], { type: 'text/csv;charset=utf-8' } );
	const a = document.createElement( 'a' );
	a.href = URL.createObjectURL( blob );
	a.download = 'contacts.csv';
	a.click();
	setTimeout( () => URL.revokeObjectURL( a.href ), 1000 );
}

function ContactCard( { contact, onBack, onOpen, onSaved, notify, reloadKey } ) {
	const [ items, setItems ] = useState( null );
	const [ note, setNote ] = useState( contact.note );
	const [ saving, setSaving ] = useState( false );
	useEffect( () => {
		api.list( { list: 'all', email: contact.email } ).then( ( r ) => setItems( r.items.filter( ( e ) => e.email === contact.email ) ) ).catch( ( e ) => notify( e.message, 'error' ) );
	}, [ contact.email, reloadKey ] ); // eslint-disable-line react-hooks/exhaustive-deps
	const save = async () => {
		setSaving( true );
		try {
			await api.saveNote( contact.email, note );
			onSaved();
			notify( __( 'Note saved.', 'craftforms' ) );
		} catch ( e ) {
			notify( e.message, 'error' );
		} finally {
			setSaving( false );
		}
	};
	return (
		<>
			<button type="button" className="cfb-back" onClick={ onBack }><Icon name="left" />{ __( 'Contacts', 'craftforms' ) }</button>
			<div className="cfb-subhead cfb-subhead-row">
				<div>
					<h2>{ contact.name || contact.email }</h2>
					<p className="cfb-contact">
						<a href={ `mailto:${ contact.email }` }>{ contact.email }</a>
						{ contact.phone ? <PhoneLinks phone={ contact.phone } /> : <span>{ __( 'No phone number', 'craftforms' ) }</span> }
					</p>
					<Also items={ contact.elsewhere } />
					<SiteUser account={ contact.account } />
					<Origin origin={ contact.origin } label={ __( 'First came from', 'craftforms' ) } />
				</div>
				<a className="cfb-btn cfb-secondary" href={ `mailto:${ contact.email }` }><Icon name="out" />{ __( 'Write to them', 'craftforms' ) }</a>
			</div>
			<div className="cfb-guest-grid">
				<section className="cfb-card cfb-ed-section">
					<header><h2>{ __( 'Enquiries', 'craftforms' ) }</h2></header>
					{ items === null ? <Loading /> : <EnquiryRows items={ items } onOpen={ onOpen } /> }
				</section>
				<section className="cfb-card cfb-ed-section">
					<header><h2>{ __( 'Notes', 'craftforms' ) }</h2><p>{ __( 'Visitors never see these. What they asked for, what you quoted, when to call back.', 'craftforms' ) }</p></header>
					<textarea className="cfb-input" rows={ 7 } readOnly={ ! cfg.can.work } value={ note } onChange={ ( e ) => setNote( e.target.value ) } maxLength={ 5000 } aria-label={ __( 'Notes', 'craftforms' ) } placeholder={ cfg.can.work ? '' : __( 'No notes yet.', 'craftforms' ) } />
					{ cfg.can.work && <div className="cfb-row cfb-mt"><span className="cfb-spacer" /><button type="button" className="cfb-btn cfb-primary" onClick={ save } disabled={ saving || note === contact.note }>{ saving ? __( 'Saving…', 'craftforms' ) : __( 'Save note', 'craftforms' ) }</button></div> }
				</section>
			</div>
		</>
	);
}

export default function Contacts( { open, onOpenContact, onOpen, notify, reloadKey } ) {
	const [ data, setData ] = useState( null );
	const [ q, setQ ] = useState( '' );
	const [ search, setSearch ] = useState( '' );
	const [ only, setOnly ] = useState( 'all' );
	const [ page, setPage ] = useState( 1 );
	const [ current, setCurrent ] = useState( null );

	useEffect( () => {
		const t = setTimeout( () => {
			const next = q.trim();
			if ( next.length >= 2 || ! next ) {
				setSearch( next );
				setPage( 1 );
			}
		}, 300 );
		return () => clearTimeout( t );
	}, [ q ] );
	const [ account, setAccount ] = useState( false );
	const load = useCallback( () => api.contacts( { page, q: search, only, account: account ? 1 : '' } ).then( setData ).catch( ( e ) => notify( e.message, 'error' ) ), [ page, search, only, account, notify ] );
	useEffect( () => { load(); }, [ load, reloadKey ] );
	// One person opens from the server: they may be on another page of the list.
	const loadOne = useCallback( () => ( open ? api.contacts( { email: open } ).then( ( r ) => setCurrent( r.contact ) ).catch( ( e ) => notify( e.message, 'error' ) ) : setCurrent( null ) ), [ open, notify ] );
	useEffect( () => { loadOne(); }, [ loadOne, reloadKey ] );

	if ( open && current && current.email === open ) {
		return <ContactCard key={ current.email } contact={ current } onBack={ () => onOpenContact( null ) } onOpen={ onOpen } onSaved={ () => { loadOne(); load(); } } notify={ notify } reloadKey={ reloadKey } />;
	}
	if ( data === null || ( open && current === null ) ) {
		return <Loading />;
	}
	const exportAll = async () => {
		try {
			csv( ( await api.contacts( { q: search, only, every: 1, account: account ? 1 : '' } ) ).contacts );
		} catch ( e ) {
			notify( e.message, 'error' );
		}
	};
	const pick = ( next ) => {
		setOnly( next );
		setPage( 1 );
	};
	const list = data.contacts;

	return (
		<>
			{ /* translators: %s: a number of messages, e.g. 3,000 */ }
			{ data.capped && <p className="cfb-muted cfe-capped">{ sprintf( __( 'Built from your latest %s messages. Older senders are in the Inbox, under All.', 'craftforms' ), Number( data.scan ).toLocaleString( cfg.locale || undefined ) ) }</p> }
			<div className="cfb-listbar">
				<Segmented label={ __( 'Show', 'craftforms' ) } value={ only } onChange={ pick } options={ [ [ 'all', __( 'All', 'craftforms' ), data.counts.all ], [ 'open', __( 'Waiting for you', 'craftforms' ), data.counts.open ], [ 'won', __( 'Customers', 'craftforms' ), data.counts.won ] ] } />
				<input className="cfb-input cfb-search" type="search" placeholder={ __( 'Search name, email or phone', 'craftforms' ) } value={ q } onChange={ ( e ) => setQ( e.target.value ) } aria-label={ __( 'Search contacts', 'craftforms' ) } />
				<AccountsOnly accounts={ data.accounts } checked={ account } onChange={ ( v ) => { setAccount( v ); setPage( 1 ); } } />
				{ cfg.can?.manage && <button type="button" className="cfb-btn cfb-secondary" onClick={ exportAll } disabled={ ! data.total }><Icon name="in" />{ __( 'Export CSV', 'craftforms' ) }</button> }
			</div>
			{ ! list.length ? (
				<EmptyNote>{ data.counts.all ? __( 'Nobody matches that.', 'craftforms' ) : __( 'People appear here as soon as someone sends a form with their email address.', 'craftforms' ) }</EmptyNote>
			) : (
				<ul className="cfb-card cfb-list">
					{ list.map( ( c ) => (
						<li key={ c.email }>
							<button type="button" className="cfb-list-row cfb-guest-row" onClick={ () => onOpenContact( c.email ) }>
								<span className="who">
									<b>{ c.name || c.email }{ c.won > 0 && <span className="cfb-pill cfb-pill-success">{ __( 'Customer', 'craftforms' ) }</span> }</b>
									<span>{ [ c.email, c.phone ].filter( Boolean ).join( ' · ' ) }</span>
								</span>
								<span className="when">
									{ /* translators: %d: number of enquiries */ }
									<b>{ sprintf( _n( '%d enquiry', '%d enquiries', c.count, 'craftforms' ), c.count ) }</b>
									{ /* translators: %s: date and time */ }
									<span>{ c.open > 0 ? __( 'Waiting for your answer', 'craftforms' ) : sprintf( __( 'Last: %s', 'craftforms' ), when( c.last ) ) }</span>
								</span>
								<span />
								{ c.note ? <span className="cfb-note-mark" title={ c.note }><Icon name="edit" /></span> : <span /> }
							</button>
						</li>
					) ) }
				</ul>
			) }
			{ data.pages > 1 && <Pager page={ page } pages={ data.pages } onPage={ setPage } /> }
			<p className="cfb-aside">{ __( 'Contacts are told apart by email: someone who sent a form without one is in the Inbox only.', 'craftforms' ) }</p>
		</>
	);
}
