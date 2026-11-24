/**
 * Saved replies (ENQUIRIES_REPLIES_2.4.md §1): pick one in an enquiry, see it filled in,
 * change anything, then open it in your own email or copy it. Set up in Setup → Saved
 * replies. Quiet until the first one exists: the drawer shows nothing new before that.
 */
import { useState, useEffect, useRef } from '@wordpress/element';
const { __, sprintf } = wp.i18n;
import { Icon, PanelHead, CopyButton, EmptyNote, Loading } from '../shared/ui';
import { cfg } from '../shared/lib';
import { api, replySender, replyHref, replySubject } from './lib';

// One list for the page: the drawer and Setup share it.
let cache = null;
export const savedReplies = {
	load: async ( force = false ) => {
		if ( ! cache || force ) cache = await api.replies();
		return cache;
	},
	forget: () => { cache = null; },
};

/** The replies that fit this enquiry: for every form, or for its form. */
export const fits = ( r, formId ) => ! r.forms?.length || r.forms.includes( formId );

/** A reply's text for a list: tags shown as [first name], not {{first_name|there}}. */
const readable = ( text, n ) => text.replace( /\{\{\s*(?:field\.)?([^}|]+?)\s*(?:\|[^}]*)?\}\}/g, ( m, k ) => `[${ k.replace( /[_-]/g, ' ' ) }]` ).replace( /\s+/g, ' ' ).slice( 0, n );

/** The mailto address is limited in some email programs; longer ones are copied. */
const MAILTO_MAX = 1800;

/**
 * `start`: a reply to write from scratch ({ subject, body }), skipping the list: the
 * drawer's Reply when the site sends replies itself. `onDelivered( result )`: sent from
 * the site (replySender(), when switched on), with the note and the enquiry's row.
 */
export function ReplyPicker( { enquiry, start = null, onSent, onDelivered, onClose, notify, control = null } ) {
	const [ list, setList ] = useState( start ? [] : null );
	const [ q, setQ ] = useState( '' );
	const [ picked, setPicked ] = useState( null );
	const [ draft, setDraft ] = useState( start );
	// What the draft was when it appeared: changed text is never thrown away silently.
	const [ initial, setInitial ] = useState( start );
	const [ asking, setAsking ] = useState( null ); // 'close' | 'back': "Discard this reply?"
	const changed = !! draft && !! initial && ( draft.subject !== initial.subject || draft.body !== initial.body );
	const leave = ( how ) => {
		if ( changed ) {
			setAsking( how );
			return;
		}
		if ( how === 'back' ) {
			setDraft( null );
		} else {
			onClose();
		}
	};
	if ( control ) {
		// The dialog's Escape and backdrop click ask here first.
		control.current = { requestClose: () => leave( 'close' ) };
	}
	const [ busy, setBusy ] = useState( false );
	const [ sending, setSending ] = useState( false );
	const search = useRef( null );

	const send = async () => {
		setSending( true );
		try {
			const result = await sender.send( enquiry.id, { subject: draft.subject || replySubject( enquiry ), body: draft.body } );
			onDelivered( result );
		} catch ( e ) {
			notify( e.message, 'error' );
		} finally {
			setSending( false );
		}
	};
	const sender = replySender();
	const sends = !! sender?.sending() && !! onDelivered && cfg.can.work;
	const from = sends ? sender.from() : null;

	useEffect( () => {
		if ( start ) {
			return;
		}
		savedReplies.load().then( ( d ) => setList( d.replies.filter( ( r ) => fits( r, enquiry.formId ) ) ) ).catch( ( e ) => notify( e.message, 'error' ) );
	}, [] ); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect( () => { search.current?.focus(); }, [ list ] );

	const pick = async ( r ) => {
		setBusy( true );
		try {
			const filled = await api.renderReply( enquiry.id, { reply: r.id } );
			setPicked( r );
			setDraft( filled );
			setInitial( filled );
		} catch ( e ) {
			notify( e.message, 'error' );
		} finally {
			setBusy( false );
		}
	};

	// "Save as a new reply": the edited text, filled in for this person, kept under a new name.
	const [ naming, setNaming ] = useState( null );
	const saveAsNew = async () => {
		if ( ! naming?.trim() ) return;
		try {
			await api.createReply( { name: naming.trim(), subject: draft.subject, body: draft.body, forms: picked?.forms || [] } );
			await savedReplies.load( true );
			setNaming( null );
			notify( __( 'Saved as a new reply.', 'craftforms' ) );
		} catch ( e ) {
			notify( e.message, 'error' );
		}
	};

	if ( ! list ) return <Loading />;

	if ( ! draft ) {
		const shown = list.filter( ( r ) => ! q || `${ r.name } ${ r.body }`.toLowerCase().includes( q.toLowerCase() ) );
		return (
			<>
				<PanelHead onClose={ onClose }><h2>{ __( 'Saved replies', 'craftforms' ) }</h2><p>{ __( 'Pick one: it fills in their name and answers, and you can change anything before sending.', 'craftforms' ) }</p></PanelHead>
				<div className="cfb-dlg-body">
					<input ref={ search } className="cfb-input cfb-search" type="search" value={ q } onChange={ ( e ) => setQ( e.target.value ) } placeholder={ __( 'Search saved replies', 'craftforms' ) } aria-label={ __( 'Search saved replies', 'craftforms' ) } />
					{ ! shown.length ? <EmptyNote>{ list.length ? __( 'Nothing matches that.', 'craftforms' ) : __( 'No saved replies for this form yet. Add them under Setup.', 'craftforms' ) }</EmptyNote> : (
						<ul className="cfe-replies">
							{ shown.map( ( r ) => (
								<li key={ r.id }>
									<button type="button" className="cfe-reply-pick" onClick={ () => pick( r ) } disabled={ busy }>
										<strong>{ r.name }</strong>
										<span>{ readable( r.body, 110 ) }</span>
									</button>
								</li>
							) ) }
						</ul>
					) }
				</div>
			</>
		);
	}

	const href = replyHref( enquiry, draft );
	const long = href.length > MAILTO_MAX;
	return (
		<>
			<PanelHead onClose={ () => leave( 'close' ) }><h2>{ picked?.name || __( 'Reply', 'craftforms' ) }</h2><p className="cfe-reply-who">
				{ /* Who it goes to, and (sent from the site) who it comes from: shown before anything leaves. */ }
				{ /* translators: %s: the person and their email address */ }
				<span>{ sprintf( __( 'To %s', 'craftforms' ), enquiry.name && enquiry.email ? `${ enquiry.name } <${ enquiry.email }>` : enquiry.name || enquiry.email ) }</span>
				{ from?.email && (
					/* translators: %s: the site's name and its email address */
					<span>{ sprintf( __( 'From %s', 'craftforms' ), `${ from.name } <${ from.email }>` ) }</span>
				) }
			</p></PanelHead>
			<div className="cfb-dlg-body">
				<label className="cfb-label" htmlFor="cfe-reply-subject">{ __( 'Subject', 'craftforms' ) }</label>
				<input id="cfe-reply-subject" className="cfb-input" value={ draft.subject } onChange={ ( e ) => setDraft( { ...draft, subject: e.target.value } ) } placeholder={ __( 'Leave empty to use the usual one', 'craftforms' ) } />
				<label className="cfb-label cfb-mt" htmlFor="cfe-reply-body">{ __( 'Message', 'craftforms' ) }</label>
				<textarea id="cfe-reply-body" className="cfb-input" rows={ 12 } value={ draft.body } onChange={ ( e ) => setDraft( { ...draft, body: e.target.value } ) } />
				{ draft.missing?.length > 0 && (
					<p className="cfb-muted cfe-missing"><Icon name="alert" />{ sprintf( __( 'They didn’t answer: %s. Check the text around it.', 'craftforms' ), draft.missing.map( ( m ) => m.replace( /^field\./, '' ) ).join( ', ' ) ) }</p>
				) }
				{ naming !== null && (
					<div className="cfb-row cfb-mt cfe-naming">
						<input className="cfb-input" value={ naming } onChange={ ( e ) => setNaming( e.target.value ) } aria-label={ __( 'Name for the new saved reply', 'craftforms' ) } placeholder={ __( 'Name for the new saved reply', 'craftforms' ) } autoFocus />
						<button type="button" className="cfb-btn cfb-secondary" onClick={ saveAsNew } disabled={ ! naming.trim() }>{ __( 'Save', 'craftforms' ) }</button>
						<button type="button" className="cfb-btn cfb-ghost" onClick={ () => setNaming( null ) }>{ __( 'Cancel', 'craftforms' ) }</button>
					</div>
				) }
				{ long && ! sends && <p className="cfb-muted">{ __( 'This reply is long: some email programs cut it off. Copy it and paste it into your email.', 'craftforms' ) }</p> }
			</div>
			{ asking && (
				<div className="cfb-dlg-foot cfb-row cfe-discard" role="alertdialog" aria-labelledby="cfe-discard-q">
					<strong id="cfe-discard-q">{ __( 'Discard this reply?', 'craftforms' ) }</strong>
					<span className="cfb-spacer" />
					<button type="button" className="cfb-btn cfb-secondary" autoFocus onClick={ () => setAsking( null ) }>{ __( 'Keep writing', 'craftforms' ) }</button>
					<button type="button" className="cfb-btn cfb-danger" onClick={ () => {
						const how = asking;
						setAsking( null );
						setInitial( null );
						if ( how === 'back' ) {
							setDraft( null );
						} else {
							onClose();
						}
					} }>{ __( 'Discard', 'craftforms' ) }</button>
				</div>
			) }
			{ ! asking && <div className="cfb-dlg-foot cfb-row">
				{ ! start && <button type="button" className="cfb-btn cfb-ghost" onClick={ () => leave( 'back' ) }><Icon name="left" />{ __( 'Other replies', 'craftforms' ) }</button> }
				{ cfg.can.work && naming === null && ! start && <button type="button" className="cfb-linklike" onClick={ () => setNaming( sprintf( __( '%s (my version)', 'craftforms' ), picked?.name || '' ) ) }>{ __( 'Save as a new reply', 'craftforms' ) }</button> }
				<span className="cfb-spacer" />
				<CopyButton text={ draft.body } label={ __( 'Copy', 'craftforms' ) } onCopied={ () => notify( __( 'Reply copied. Paste it into your email to them.', 'craftforms' ) ) } />
				{ ! long && <a className={ `cfb-btn ${ sends ? 'cfb-secondary' : 'cfb-primary' }` } href={ href } onClick={ () => onSent() }><Icon name="out" />{ __( 'Open in my email', 'craftforms' ) }</a> }
				{ sends && (
					<button type="button" className="cfb-btn cfb-primary" onClick={ send } disabled={ sending || ! draft.body.trim() }>
						<Icon name="out" />{ sending ? __( 'Sending…', 'craftforms' ) : __( 'Send', 'craftforms' ) }
					</button>
				) }
			</div> }
		</>
	);
}

/** Setup → Saved replies: the list, one being edited, and the ready ones to start from. */
export function SavedRepliesSetup( { forms, notify } ) {
	const [ data, setData ] = useState( null );
	const [ edit, setEdit ] = useState( null ); // a reply being edited, or {} for a new one
	// Delete asks once more on the same button (no browser dialog).
	const [ confirming, setConfirming ] = useState( null );
	const load = ( force ) => savedReplies.load( force ).then( setData ).catch( ( e ) => notify( e.message, 'error' ) );
	useEffect( () => { load(); }, [] ); // eslint-disable-line react-hooks/exhaustive-deps

	if ( ! data ) return <Loading />;
	const formTitle = ( id ) => forms.find( ( f ) => f.id === id )?.title || `#${ id }`;

	const remove = async ( r ) => {
		if ( confirming !== r.id ) {
			setConfirming( r.id );
			setTimeout( () => setConfirming( ( c ) => ( c === r.id ? null : c ) ), 3000 );
			return;
		}
		setConfirming( null );
		try {
			await api.deleteReply( r.id );
			await load( true );
			notify( __( 'Saved reply deleted.', 'craftforms' ) );
		} catch ( e ) {
			notify( e.message, 'error' );
		}
	};
	const starters = async () => {
		try {
			await api.addStarterReplies();
			await load( true );
			notify( __( 'Three ready replies added. Change them to sound like you.', 'craftforms' ) );
		} catch ( e ) {
			notify( e.message, 'error' );
		}
	};

	return (
		<section className="cfe-saved">
			<div className="cfb-section-head">
				<div>
					<h2>{ __( 'Saved replies', 'craftforms' ) }</h2>
					<p className="cfb-muted">{ __( 'Answers you send often. In an enquiry, pick one: their name and answers are filled in, and you change anything before sending.', 'craftforms' ) }</p>
				</div>
				{ cfg.can.work && ! edit && <button type="button" className="cfb-btn cfb-secondary" onClick={ () => setEdit( {} ) }><Icon name="plus" />{ __( 'New saved reply', 'craftforms' ) }</button> }
			</div>
			{ edit && <ReplyEditor reply={ edit } forms={ forms } notify={ notify } onDone={ async ( changed ) => { setEdit( null ); if ( changed ) await load( true ); } } /> }
			{ ! edit && ! data.replies.length && (
				<div className="cfb-card cfe-saved-empty">
					<p>{ __( 'No saved replies yet. Start with three ready ones and make them yours, or write your own.', 'craftforms' ) }</p>
					<p className="cfb-muted">{ data.starters.join( ' · ' ) }</p>
					{ cfg.can.work && <button type="button" className="cfb-btn cfb-primary" onClick={ starters }>{ __( 'Add the three ready replies', 'craftforms' ) }</button> }
				</div>
			) }
			{ ! edit && data.replies.length > 0 && (
				<ul className="cfb-card cfe-saved-list">
					{ data.replies.map( ( r ) => (
						<li key={ r.id }>
							<div className="cfe-saved-text">
								<p className="cfe-saved-name">
									<strong>{ r.name }</strong>
									<span className="cfb-muted">{ r.forms?.length ? r.forms.map( formTitle ).join( ', ' ) : __( 'Every form', 'craftforms' ) }</span>
								</p>
								<p className="cfe-saved-body">{ readable( r.body, 220 ) }</p>
							</div>
							{ cfg.can.work && (
								<div className="cfb-row">
									<button type="button" className="cfb-btn cfb-ghost" onClick={ () => setEdit( r ) }><Icon name="edit" />{ __( 'Edit', 'craftforms' ) }</button>
									<button type="button" className="cfb-btn cfb-ghost" onClick={ () => remove( r ) } aria-label={ sprintf( __( 'Delete %s', 'craftforms' ), r.name ) }><Icon name="trash" />{ confirming === r.id ? __( 'Delete?', 'craftforms' ) : '' }</button>
								</div>
							) }
						</li>
					) ) }
				</ul>
			) }
		</section>
	);
}

function ReplyEditor( { reply, forms, notify, onDone } ) {
	const [ r, setR ] = useState( { name: '', subject: '', body: '', forms: [], ...reply } );
	const [ tags, setTags ] = useState( [] );
	const [ busy, setBusy ] = useState( false );
	const body = useRef( null );

	useEffect( () => {
		api.replies( r.forms ).then( ( d ) => setTags( d.tags ) ).catch( () => setTags( [] ) );
	}, [ r.forms.join( ',' ) ] ); // eslint-disable-line react-hooks/exhaustive-deps

	const insert = ( tag ) => {
		const el = body.current;
		const at = el ? el.selectionStart : r.body.length;
		const next = r.body.slice( 0, at ) + tag + r.body.slice( el ? el.selectionEnd : at );
		setR( { ...r, body: next } );
		requestAnimationFrame( () => { if ( el ) { el.focus(); el.selectionStart = el.selectionEnd = at + tag.length; } } );
	};
	const toggleForm = ( id ) => setR( { ...r, forms: r.forms.includes( id ) ? r.forms.filter( ( x ) => x !== id ) : [ ...r.forms, id ] } );
	const save = async () => {
		setBusy( true );
		try {
			if ( r.id ) await api.updateReply( r.id, r ); else await api.createReply( r );
			notify( __( 'Saved reply saved.', 'craftforms' ) );
			onDone( true );
		} catch ( e ) {
			notify( e.message, 'error' );
			setBusy( false );
		}
	};

	return (
		<div className="cfb-card cfe-reply-edit">
			<label className="cfb-label" htmlFor="cfe-sr-name">{ __( 'Name', 'craftforms' ) }</label>
			<input id="cfe-sr-name" className="cfb-input" value={ r.name } maxLength={ 80 } onChange={ ( e ) => setR( { ...r, name: e.target.value } ) } placeholder={ __( 'e.g. Quote request received', 'craftforms' ) } />
			<label className="cfb-label cfb-mt" htmlFor="cfe-sr-subject">{ __( 'Subject (optional)', 'craftforms' ) }</label>
			<input id="cfe-sr-subject" className="cfb-input" value={ r.subject } maxLength={ 200 } onChange={ ( e ) => setR( { ...r, subject: e.target.value } ) } />
			<label className="cfb-label cfb-mt" htmlFor="cfe-sr-body">{ __( 'Message', 'craftforms' ) }</label>
			<textarea id="cfe-sr-body" ref={ body } className="cfb-input" rows={ 10 } value={ r.body } onChange={ ( e ) => setR( { ...r, body: e.target.value } ) } />
			<div className="cfe-tags" role="group" aria-label={ __( 'Insert', 'craftforms' ) }>
				<span className="cfb-muted">{ __( 'Insert:', 'craftforms' ) }</span>
				{ tags.map( ( t ) => <button key={ t.tag } type="button" className="cfe-tag" onClick={ () => insert( t.tag ) } title={ t.tag }>{ t.label }</button> ) }
			</div>
			<p className="cfb-muted cfe-tag-hint">{ __( 'Choose the forms below to insert their answers too. When they left an answer empty, a tag can say what to use instead: {{field.postcode|your area}}.', 'craftforms' ) }</p>
			<fieldset className="cfb-mt">
				<legend className="cfb-label">{ __( 'For', 'craftforms' ) }</legend>
				<label className="cfe-check"><input type="checkbox" checked={ ! r.forms.length } onChange={ () => setR( { ...r, forms: [] } ) } /> { __( 'Every form', 'craftforms' ) }</label>
				{ forms.map( ( f ) => (
					<label key={ f.id } className="cfe-check"><input type="checkbox" checked={ r.forms.includes( f.id ) } onChange={ () => toggleForm( f.id ) } /> { f.title || `#${ f.id }` }</label>
				) ) }
			</fieldset>
			<div className="cfb-row cfb-mt">
				<span className="cfb-spacer" />
				<button type="button" className="cfb-btn cfb-ghost" onClick={ () => onDone( false ) } disabled={ busy }>{ __( 'Cancel', 'craftforms' ) }</button>
				<button type="button" className="cfb-btn cfb-primary" onClick={ save } disabled={ busy }>{ busy ? __( 'Saving…', 'craftforms' ) : __( 'Save reply', 'craftforms' ) }</button>
			</div>
		</div>
	);
}
