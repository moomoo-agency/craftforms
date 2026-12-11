/**
 * Inbox: submissions as enquiries, by what the host does next.
 *
 *   To answer   new and opened, without an outcome
 *   Replied     answered, waiting for them
 *   Closed      won or lost
 *   All
 *
 * Opening one reads it (as in CraftForms → Submissions). Reply opens the
 * user's own email program and marks it replied, with Undo in the message.
 */
import { useState, useEffect, useCallback, useRef } from '@wordpress/element';
const { __, _x, _n, sprintf } = wp.i18n;
import { Icon, CopyButton, Callout, EmptyNote, PanelHead, Pager, Loading, Segmented, PhoneLinks, Origin, Dialog } from '../shared/ui';
import { ReplyPicker, savedReplies, fits } from './Replies';
import { cfg } from '../shared/lib';
import { api, replySender, EnquiryPill, when, replyHref, replySubject, greeting, initial, span, STATUS } from './lib';
import FieldFilters from '../../components/FieldFilters';
import { AdminExtensionSlot } from '../../extensions';
import { columnableFields, guessColumns, loadColumnChoice, saveColumnChoice } from '../../helpers/submissionColumns';

/**
 * A picked form, read as a table (owner, 2026-11-03): one column per chosen field, so
 * scanning the list is enough. The column choice is the one CraftForms → Submissions
 * remembers for the form; filters by answer and a sort by any column come from the server.
 */
function useFormTable( form ) {
	const [ table, setTable ] = useState( { form: 0, fields: [], ready: false } );
	const [ cols, setCols ] = useState( [] );
	const [ filters, setFilters ] = useState( [] );
	const [ sort, setSort ] = useState( { field: '', dir: 'desc' } );
	useEffect( () => {
		setFilters( [] );
		setSort( { field: '', dir: 'desc' } );
		if ( ! form ) {
			setTable( { form: 0, fields: [], ready: false } );
			return undefined;
		}
		let gone = false;
		api.formFields( form ).then( ( r ) => {
			if ( gone ) {
				return;
			}
			const usable = columnableFields( r.fields || [] );
			const names = usable.map( ( f ) => f.name );
			const saved = loadColumnChoice( form );
			setCols( saved ? saved.filter( ( n ) => names.includes( n ) ) : guessColumns( usable ) );
			setTable( { form, fields: usable, ready: !! r.filters } );
		} ).catch( () => ! gone && setTable( { form, fields: [], ready: false } ) );
		return () => {
			gone = true;
		};
	}, [ form ] );
	const toggle = ( name ) => setCols( ( prev ) => {
		const next = prev.includes( name ) ? prev.filter( ( n ) => n !== name ) : table.fields.map( ( f ) => f.name ).filter( ( n ) => n === name || prev.includes( n ) );
		saveColumnChoice( form, next );
		return next;
	} );
	return { ...table, on: !! form && table.form === form, cols, toggle, filters, setFilters, sort, setSort };
}

const received = ( e ) => new Date( e.date * 1000 ).toISOString().slice( 0, 16 ).replace( 'T', ' ' );
// The CSV speaks the page's language: the column names and the status as the Inbox shows it.
const status = ( e ) => STATUS[ e.status ]?.[ 0 ] || e.status;
const HEAD = () => [ __( 'Received', 'craftforms' ), __( 'Status', 'craftforms' ) ];
const WHO = () => [ __( 'Form', 'craftforms' ), _x( 'Name', 'a person', 'craftforms' ), __( 'Email', 'craftforms' ), __( 'Phone', 'craftforms' ) ];

function csvOf( items, fields ) {
	save( [
		[ ...HEAD(), ...fields.map( ( f ) => f.label ) ],
		...items.map( ( e ) => [ received( e ), status( e ), ...fields.map( ( f ) => e.cells?.[ f.name ] ?? '' ) ] ),
	] );
}

/**
 * Every form at once: who sent it first, then one column per answer across the forms,
 * named by its label (the same field name on two forms is one column).
 */
function csvAll( items ) {
	const names = [];
	const labels = {};
	items.forEach( ( e ) => Object.keys( e.cells || {} ).forEach( ( name ) => {
		if ( ! ( name in labels ) ) {
			names.push( name );
			labels[ name ] = e.labels?.[ name ] || name;
		}
	} ) );
	// An answer the Name, Email or Phone column already holds, row for row, isn't repeated.
	const who = ( e ) => [ e.name, e.email, e.phone ].filter( Boolean );
	const answers = names.filter( ( n ) => ! items.every( ( e ) => ! ( n in ( e.cells || {} ) ) || ( e.cells[ n ] !== '' && who( e ).includes( e.cells[ n ] ) ) ) );
	save( [
		[ ...HEAD(), ...WHO(), ...answers.map( ( n ) => labels[ n ] ) ],
		...items.map( ( e ) => [ received( e ), status( e ), e.form, e.name, e.email, e.phone, ...answers.map( ( n ) => e.cells?.[ n ] ?? '' ) ] ),
	] );
}

function save( lines ) {
	const cell = ( v ) => {
		const text = String( v ?? '' );
		// Visitors typed these: a leading = + - @ would run as a formula in a spreadsheet.
		return `"${ ( /^[=+\-@\t\r]/.test( text ) ? `'${ text }` : text ).replace( /"/g, '""' ) }"`;
	};
	const url = URL.createObjectURL( new Blob( [ '\ufeff' + lines.map( ( l ) => l.map( cell ).join( ',' ) ).join( '\r\n' ) ], { type: 'text/csv;charset=utf-8' } ) );
	const a = document.createElement( 'a' );
	a.href = url;
	a.download = 'enquiries.csv';
	a.click();
	setTimeout( () => URL.revokeObjectURL( url ), 1000 );
}

export function InboxList( { reloadKey, onOpen, notify, emptyState } ) {
	const [ list, setList ] = useState( 'open' );
	const [ q, setQ ] = useState( '' );
	const [ search, setSearch ] = useState( '' );
	const [ form, setForm ] = useState( 0 );
	const [ mine, setMine ] = useState( false ); // PRO: assigned to me
	const [ page, setPage ] = useState( 1 );
	const [ data, setData ] = useState( null );
	const t = useFormTable( form );

	// Search after a pause in typing, not on every key.
	useEffect( () => {
		const t = setTimeout( () => {
			const next = q.trim();
			if ( next.length >= 2 || ! next ) { // One letter matches nearly everything, slowly.
				setSearch( next );
				setPage( 1 );
			}
		}, 300 );
		return () => clearTimeout( t );
	}, [ q ] );

	const [ failed, setFailed ] = useState( false );
	const query = useCallback( ( extra = {} ) => api.list( {
		list, search, form, page, mine: mine ? 1 : '',
		...( t.on ? {
			fields: t.filters.length ? JSON.stringify( t.filters ) : '',
			sort: t.sort.field,
			dir: t.sort.dir === 'asc' ? 'asc' : '',
			cols: t.cols.join( ',' ),
		} : {} ),
		...extra,
	} ), [ list, search, form, page, mine, t.on, t.filters, t.sort, t.cols ] );
	const load = useCallback( () => query().then( ( d ) => { setData( d ); setFailed( false ); } ).catch( ( e ) => { setFailed( true ); notify( e.message, 'error' ); } ), [ query, notify ] );
	// A picked form waits for its fields, so its first page comes with its columns.
	useEffect( () => {
		if ( ! form || t.on ) {
			load();
		}
	}, [ load, reloadKey ] ); // eslint-disable-line react-hooks/exhaustive-deps
	const exportCsv = async () => {
		try {
			const { items } = await query( { every: 1, page: 0 } );
			// A picked form's own columns; when its fields can't be read, every answer instead.
			if ( t.on && t.fields.length ) {
				csvOf( items, t.fields );
			} else {
				csvAll( items );
			}
		} catch ( e ) {
			notify( e.message, 'error' );
		}
	};

	if ( ! data ) {
		return failed ? <EmptyNote>{ __( 'The enquiries didn’t load. This page tries again by itself.', 'craftforms' ) }</EmptyNote> : <Loading />;
	}
	if ( ! data.counts.all && ! search && ! form && ! mine ) {
		return emptyState;
	}
	const LISTS = [
		[ 'open', __( 'To answer', 'craftforms' ), data.counts.open ],
		[ 'replied', __( 'Replied', 'craftforms' ), data.counts.replied ],
		[ 'closed', _x( 'Closed', 'enquiries, won or lost', 'craftforms' ), data.counts.closed ],
		[ 'all', _x( 'All', 'enquiries', 'craftforms' ), data.counts.all ],
	];
	const pick = ( next ) => {
		setList( next );
		setPage( 1 );
	};

	return (
		<>
			<ReplyStats stats={ data.stats } />
			<div className="cfb-listbar">
				<Segmented label={ __( 'Show', 'craftforms' ) } value={ list } onChange={ pick } options={ LISTS } />
				<input className="cfb-input cfb-search" type="search" placeholder={ __( 'Search names, emails and answers', 'craftforms' ) } value={ q } onChange={ ( e ) => setQ( e.target.value ) } aria-label={ __( 'Search enquiries', 'craftforms' ) } />
				{ data.forms.length > 0 && (
					<select className="cfb-input cfe-form-filter" value={ form } onChange={ ( e ) => { setForm( Number( e.target.value ) ); setPage( 1 ); } } aria-label={ __( 'Form', 'craftforms' ) }>
						<option value={ 0 }>{ __( 'Every form', 'craftforms' ) }</option>
						{ data.forms.map( ( f ) => <option key={ f.id } value={ f.id }>{ f.title }</option> ) }
					</select>
				) }
				{ cfg.team?.code && (
					<button type="button" className="cfe-col cfe-mine" aria-pressed={ mine } onClick={ () => { setMine( ! mine ); setPage( 1 ); } }>{ _x( 'Mine', 'enquiries assigned to me', 'craftforms' ) }</button>
				) }
				{ /* Records: Manage on Enquiries (cfg.can.export), in every view, the shown list and search. */ }
				{ ( cfg.can.export ?? cfg.can.manage ) && data.items.length > 0 && (
					<button type="button" className="cfb-btn cfb-secondary cfe-export" onClick={ exportCsv }><Icon name="in" />{ __( 'Export CSV', 'craftforms' ) }</button>
				) }
			</div>
			{ t.on && (
				<>
					<FieldFilters fields={ t.fields } value={ t.filters } ready={ t.ready } onChange={ ( next ) => { t.setFilters( next ); setPage( 1 ); } } />
					{ /* translators: %d: enquiries matching the filters */ }
					{ t.filters.length > 0 && <p className="cfb-muted cfe-matches" role="status">{ sprintf( _n( '%d enquiry matches.', '%d enquiries match.', data.total, 'craftforms' ), data.total ) }</p> }
					<ColumnPicker fields={ t.fields } cols={ t.cols } onToggle={ t.toggle } />
				</>
			) }
			{ ! data.items.length ? (
				<EmptyNote>
						{ mine && ! search && ! form && ! t.filters.length
							? __( 'Nothing assigned to you here.', 'craftforms' )
							: search || form || t.filters.length
							? __( 'Nothing matches that.', 'craftforms' )
							: list === 'open'
								? __( 'All answered. New enquiries appear here the moment someone sends a form.', 'craftforms' )
								: __( 'None here yet.', 'craftforms' ) }
					</EmptyNote>
			) : (
				t.on
					? <EnquiryTable items={ data.items } fields={ t.fields.filter( ( f ) => t.cols.includes( f.name ) ) } sort={ t.sort } canSort={ t.ready } onSort={ ( next ) => { t.setSort( next ); setPage( 1 ); } } onOpen={ onOpen } />
					: <EnquiryRows items={ data.items } onOpen={ onOpen } />
			) }
			{ data.pages > 1 && (
				<Pager page={ page } pages={ data.pages } onPage={ setPage } />
			) }
		</>
	);
}

/**
 * How quickly enquiries get answered, the last 30 days (ENQUIRIES_REPLIES_2.4.md §5).
 * Absent until five have a first reply time: answers from before 2.4 have none.
 */
function ReplyStats( { stats } ) {
	// A median of two replies says nothing yet: it shows from five answered enquiries.
	if ( ! stats || stats.answered < 5 ) {
		return null;
	}
	const now = Math.floor( Date.now() / 1000 );
	return (
		<div className="cfb-muted cfe-stats" title={ __( 'Enquiries received in the last 30 days', 'craftforms' ) }>
			{ /* translators: %s: a duration such as "3 h" */ }
			<span>{ sprintf( __( 'Median first reply: %s', 'craftforms' ), span( stats.median ) ) }</span>
			{ /* translators: %d: a percentage */ }
			<span>{ sprintf( __( 'Answered within a day: %d%%', 'craftforms' ), stats.withinDay ) }</span>
			{ stats.oldestWaiting
				/* translators: %s: a duration such as "2 days" */
				? <span>{ sprintf( __( 'Oldest waiting: %s', 'craftforms' ), span( now - stats.oldestWaiting ) ) }</span>
				: <span>{ __( 'Nobody waiting', 'craftforms' ) }</span> }
			{ /* Per person, once enquiries are assigned (slot 'enquiries.stats'). */ }
			{ stats.people?.length > 0 && <AdminExtensionSlot slot="enquiries.stats" people={ stats.people } /> }
		</div>
	);
}

/** Which fields are columns: one toggle each, in form order. */
function ColumnPicker( { fields, cols, onToggle } ) {
	if ( ! fields.length ) {
		return null;
	}
	return (
		<div className="cfe-cols" role="group" aria-label={ __( 'Columns', 'craftforms' ) }>
			<span className="cfb-muted">{ __( 'Columns:', 'craftforms' ) }</span>
			{ fields.map( ( f ) => (
				<button key={ f.name } type="button" className="cfe-col" aria-pressed={ cols.includes( f.name ) } onClick={ () => onToggle( f.name ) }>{ f.label }</button>
			) ) }
		</div>
	);
}

/** A header that sorts: the date newest first, a field A to Z first; again turns it round. */
function SortHead( { label, field, sort, canSort, onSort } ) {
	const on = sort.field === field;
	if ( ! canSort && field ) {
		return <th scope="col">{ label }</th>;
	}
	const turn = () => onSort( on ? { field, dir: sort.dir === 'asc' ? 'desc' : 'asc' } : { field, dir: field ? 'asc' : 'desc' } );
	return (
		<th scope="col" aria-sort={ on ? ( sort.dir === 'asc' ? 'ascending' : 'descending' ) : undefined }>
			<button type="button" className={ `cfe-sort${ on ? ' is-on' : '' }` } onClick={ turn }>
				{ label }
				<svg className={ `cfe-sort-icon${ on && sort.dir === 'asc' ? ' is-asc' : '' }` } width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
			</button>
		</th>
	);
}

export function EnquiryTable( { items, fields, sort, canSort, onSort, onOpen } ) {
	return (
		<div className="cfb-card cfe-table-wrap">
			<table className="cfe-table">
				<thead>
					<tr>
						<SortHead label={ __( 'Received', 'craftforms' ) } field="" sort={ sort } canSort onSort={ onSort } />
						{ fields.map( ( f ) => <SortHead key={ f.name } label={ f.label } field={ f.name } sort={ sort } canSort={ canSort } onSort={ onSort } /> ) }
						<th scope="col"><span className="screen-reader-text">{ __( 'Status', 'craftforms' ) }</span></th>
					</tr>
				</thead>
				<tbody>
					{ items.map( ( e ) => (
						<tr key={ e.id } className={ e.status === 'new' ? 'is-new' : '' } onClick={ () => onOpen( e.id ) }>
							<td className="cfe-when">
								{ /* The row's own button: a keyboard opens it from here. */ }
								<button type="button" className="cfb-linklike" onClick={ ( ev ) => { ev.stopPropagation(); onOpen( e.id ); } }>{ when( e.date ) }</button>
							</td>
							{ fields.map( ( f ) => {
								const v = e.cells?.[ f.name ] ?? '';
								return <td key={ f.name } title={ v.length > 60 ? v : undefined }>{ v || <span className="cfb-muted">—</span> }</td>;
							} ) }
							<td className="cfe-state">
								<span className="cfe-state-in">
									{ e.assignee && <span className="cfb-avatar cfe-assignee" title={ sprintf( /* translators: %s: a person's name */ __( 'Assigned to %s', 'craftforms' ), e.assignee.name ) }>{ initial( e.assignee.name ) }</span> }
									<EnquiryPill status={ e.status } />
								</span>
							</td>
						</tr>
					) ) }
				</tbody>
			</table>
		</div>
	);
}

export function EnquiryRows( { items, onOpen } ) {
	return (
		<ul className="cfb-card cfb-list">
			{ items.map( ( e ) => (
				<li key={ e.id }>
					<button type="button" className={ `cfb-list-row cfe-row${ e.status === 'new' ? ' is-new' : '' }` } onClick={ () => onOpen( e.id ) }>
						<span className="who">
							<b>{ e.name || e.email || __( 'Someone', 'craftforms' ) }{ e.hasNote && <span className="cfb-note-mark" title={ __( 'You have notes on this person', 'craftforms' ) }><Icon name="edit" /></span> }</b>
							<span>{ e.preview || e.email }</span>
						</span>
						<span className="when">
							<b>{ when( e.date ) }</b>
							<span>{ e.form }</span>
						</span>
						{ e.assignee && <span className="cfb-avatar cfe-assignee" title={ sprintf( /* translators: %s: a person's name */ __( 'Assigned to %s', 'craftforms' ), e.assignee.name ) }>{ initial( e.assignee.name ) }</span> }
						<EnquiryPill status={ e.status } />
					</button>
				</li>
			) ) }
		</ul>
	);
}

/**
 * This enquiry's own story, newest first: notes the team left on it and when it was first
 * answered, down to when it came in. Notes on the person (below) follow them everywhere;
 * these stay with this enquiry. Quiet for View users with nothing to read.
 */
function EnquiryTimeline( { e, draft, setDraft, adding, onAdd, onDelete, onUseDraft, composer = true } ) {
	const notes = e.notes || [];
	if ( ! cfg.can.work && ! notes.length ) {
		return null;
	}
	const events = [
		...notes.map( ( n ) => ( { at: n.at, key: `n${ n.id }`, note: n } ) ),
		...( e.repliedAt ? [ { at: e.repliedAt, key: 'replied', text: __( 'First answered', 'craftforms' ) } ] : [] ),
		{ at: e.date, key: 'in', text: __( 'Received', 'craftforms' ) },
	].sort( ( a, b ) => b.at - a.at || ( a.note ? -1 : 1 ) );
	return (
		<section className="cfe-timeline" aria-label={ __( 'This enquiry', 'craftforms' ) }>
			{ cfg.can.work && composer && (
				<>
					<label className="screen-reader-text" htmlFor="cfe-enquiry-note">{ __( 'Note on this enquiry', 'craftforms' ) }</label>
					<textarea id="cfe-enquiry-note" className="cfb-input" rows={ 2 } value={ draft } maxLength={ 10000 } onChange={ ( ev ) => setDraft( ev.target.value ) } placeholder={ __( 'For your team only. What you quoted, who is calling back.', 'craftforms' ) } />
					<div className="cfb-row cfb-mt">
						<span className="cfb-spacer" />
						<button type="button" className="cfb-btn cfb-secondary" onClick={ onAdd } disabled={ adding || ! draft.trim() }>{ adding ? __( 'Saving…', 'craftforms' ) : __( 'Add note', 'craftforms' ) }</button>
					</div>
				</>
			) }
			<ol className="cfe-events">
				{ events.map( ( ev ) => (
					<li key={ ev.key } className={ ev.note ? ( ev.note.sent ? 'is-note is-sent' : 'is-note' ) : '' }>
						<span className="cfe-event-when">{ when( ev.at ) }</span>
						{ ev.note ? (
							<div className="cfe-event-note">
								{ ev.note.sent && <span className="cfb-pill cfb-pill-neutral cfe-sent-pill">{ __( 'Reply sent', 'craftforms' ) }</span> }
								{ ev.note.draft && <span className="cfb-pill cfb-pill-info cfe-sent-pill">{ __( 'Draft reply', 'craftforms' ) }</span> }
								<p>{ ev.note.body }</p>
								<span className="cfb-muted">
									{ ev.note.author }
									{ ev.note.draft && cfg.can.work && e.email && onUseDraft && (
										<button type="button" className="cfb-linklike cfe-event-del" onClick={ () => onUseDraft( ev.note ) }>{ __( 'Use this draft', 'craftforms' ) }</button>
									) }
									{ ! ev.note.sent && ( ev.note.mine || cfg.can.manage ) && cfg.can.work && (
										<button type="button" className="cfb-linklike cfe-event-del" onClick={ () => onDelete( ev.note ) }>{ __( 'Delete', 'craftforms' ) }</button>
									) }
								</span>
							</div>
						) : <span className="cfb-muted">{ ev.text }</span> }
					</li>
				) ) }
			</ol>
		</section>
	);
}

/** One enquiry, in the drawer: every answer, the way to reply, and what came of it. */
export function EnquiryDrawer( { id, onClose, onChanged, onContact, notify } ) {
	const [ e, setE ] = useState( null );
	const [ note, setNote ] = useState( '' );
	const [ saving, setSaving ] = useState( false );
	const [ asked, setAsked ] = useState( false ); // Reply was pressed: only the user knows whether it went.
	const [ picking, setPicking ] = useState( false ); // the saved replies dialog
	const [ hasReplies, setHasReplies ] = useState( false ); // quiet until one fits this form
	const [ draft, setDraft ] = useState( '' ); // a note on this enquiry
	const [ adding, setAdding ] = useState( false );
	const [ composing, setComposing ] = useState( null ); // { subject, body }: a reply being written (sent from the site, replySender())
	const replyControl = useRef( null ); // the open reply's "discard?" check
	const [ notesOn, setNotesOn ] = useState( 'enquiry' ); // the notes switch: this enquiry or this person

	useEffect( () => {
		setE( null );
		setAsked( false );
		setDraft( '' );
		api.one( id ).then( ( next ) => {
			setE( next );
			setNote( next.note || '' );
			onChanged();
			savedReplies.load().then( ( d ) => setHasReplies( d.replies.some( ( r ) => fits( r, next.formId ) ) ) ).catch( () => setHasReplies( false ) );
		} ).catch( ( err ) => {
			notify( err.message, 'error' );
			onClose();
		} );
	}, [ id ] ); // eslint-disable-line react-hooks/exhaustive-deps

	if ( ! e ) {
		return <Loading />;
	}
	const who = e.name || e.email || __( 'Someone', 'craftforms' );

	const setStatus = async ( status, message ) => {
		const before = e.status;
		try {
			const next = await api.status( e.id, status );
			setE( { ...e, ...next } );
			onChanged();
			notify( message, 'success', { label: __( 'Undo', 'craftforms' ), onClick: async () => {
				const back = await api.status( e.id, before === 'new' ? 'open' : before );
				setE( ( cur ) => ( cur && cur.id === e.id ? { ...cur, ...back } : cur ) );
				onChanged();
			} } );
		} catch ( err ) {
			notify( err.message, 'error' );
		}
	};
	const remove = async () => {
		try {
			await api.remove( e.id );
			onClose();
			onChanged();
			notify( __( 'Enquiry deleted.', 'craftforms' ), 'success', { label: __( 'Undo', 'craftforms' ), onClick: async () => {
				await api.restore( e.id );
				onChanged();
			} } );
		} catch ( err ) {
			notify( err.message, 'error' );
		}
	};
	const saveNote = async () => {
		setSaving( true );
		try {
			await api.saveNote( e.email, note );
			setE( { ...e, note } );
			onChanged();
			notify( __( 'Note saved.', 'craftforms' ) );
		} catch ( err ) {
			notify( err.message, 'error' );
		} finally {
			setSaving( false );
		}
	};
	const addNote = async () => {
		setAdding( true );
		try {
			const added = await api.addEnquiryNote( e.id, draft );
			setE( ( cur ) => ( { ...cur, notes: [ added, ...( cur.notes || [] ) ] } ) );
			setDraft( '' );
		} catch ( err ) {
			notify( err.message, 'error' );
		} finally {
			setAdding( false );
		}
	};
	// Gone at once, deleted when the Undo in the message has had its time (8 s).
	const dropNote = ( n ) => {
		setE( ( cur ) => ( { ...cur, notes: cur.notes.filter( ( x ) => x.id !== n.id ) } ) );
		const timer = setTimeout( () => {
			api.deleteEnquiryNote( e.id, n.id ).catch( ( err ) => notify( err.message, 'error' ) );
		}, 8000 );
		notify( __( 'Note deleted.', 'craftforms' ), 'success', { label: __( 'Undo', 'craftforms' ), onClick: () => {
			clearTimeout( timer );
			setE( ( cur ) => ( cur && cur.id === e.id ? { ...cur, notes: [ ...cur.notes, n ].sort( ( a, b ) => b.id - a.id ) } : cur ) );
		} } );
	};
	// Sent from the site: the note joins the timeline, and it's Replied.
	const delivered = ( r ) => {
		setPicking( false );
		setComposing( null );
		// Drafts are done with once a reply is out (the server drops them too).
		setE( ( cur ) => ( { ...cur, ...r.row, notes: [ ...( r.note ? [ r.note ] : [] ), ...( cur.notes || [] ).filter( ( n ) => ! n.draft ) ] } ) );
		onChanged();
		/* translators: %s: email address */
		notify( sprintf( __( 'Reply sent to %s.', 'craftforms' ), e.email ) );
	};
	const closed = [ 'won', 'lost' ].includes( e.status );
	// A draft written for this enquiry (an AI assistant's, through the data API): its first
	// line is the subject, the rest the reply. Opens in the reply window, to check and send.
	const takeDraft = ( n ) => {
		const [ subject, ...rest ] = n.body.split( '\n' );
		setComposing( { subject: subject.trim() || replySubject( e ), body: rest.join( '\n' ).replace( /^\n+/, '' ) } );
	};

	return (
		<>
			<PanelHead onClose={ onClose } ><h2>{ who }</h2><p>{ e.form } · { when( e.date ) }</p></PanelHead>
			<div className="cfb-drawer-body">
				<p className="cfe-status"><EnquiryPill status={ e.status } /></p>
				<dl className="cfb-dl cfe-answers">
					{ e.fields.map( ( f, i ) => (
						<div key={ i } className="cfe-answer">
							<dt>{ f.label }</dt>
							<dd>{ f.rows ? <AnswerRows rows={ f.rows } />
								: f.files ? <AnswerFiles files={ f.files } />
									: f.value === e.email && e.email ? <a href={ `mailto:${ e.email }` }>{ f.value }</a>
										: f.value === e.phone && e.phone ? <PhoneLinks phone={ e.phone } />
											: f.value || '—' }</dd>
						</div>
					) ) }
				</dl>
				<Origin origin={ e.origin } />
				{ e.page && <p className="cfb-muted cfe-from">{ __( 'Sent from', 'craftforms' ) } <a href={ e.page } target="_blank" rel="noopener noreferrer">{ e.page.replace( /^https?:\/\//, '' ) }</a></p> }
				{ /* Read first, then decide who handles it. */ }
				{ /* Who has it, where enquiries are assigned (slot 'enquiries.drawer'). */ }
				<AdminExtensionSlot slot="enquiries.drawer" e={ e } onChange={ ( assignee ) => { setE( ( cur ) => ( { ...cur, assignee } ) ); onChanged(); } } notify={ notify } />
				{ /* One place for notes: on this enquiry (its history) or on the person (follows them). */ }
				<section className="cfe-notes-head">
					<h3 className="cfb-label">{ __( 'Notes', 'craftforms' ) }</h3>
					{ e.email && cfg.can.work && (
						<Segmented
							label={ __( 'Notes on', 'craftforms' ) }
							value={ notesOn }
							onChange={ setNotesOn }
							options={ [
								[ 'enquiry', __( 'This enquiry', 'craftforms' ) ],
								[ 'person', __( 'This person', 'craftforms' ) ],
							] }
						/>
					) }
				</section>
				{ e.email && ( notesOn === 'person' || ! cfg.can.work ) && (
					<section className="cfe-notes">
						<label className="cfb-label" htmlFor="cfe-note">{ __( 'Your notes on this person', 'craftforms' ) }</label>
						<textarea id="cfe-note" className="cfb-input" rows={ 4 } value={ note } maxLength={ 5000 } readOnly={ ! cfg.can.work } onChange={ ( ev ) => setNote( ev.target.value ) } placeholder={ cfg.can.work ? __( 'Visitors never see these. What they asked for, what you quoted, when to call back.', 'craftforms' ) : __( 'No notes yet.', 'craftforms' ) } />
						<div className="cfb-row cfb-mt">
							<button type="button" className="cfb-linklike" onClick={ () => onContact( e.email ) }>{ __( 'Contact page: every enquiry from them', 'craftforms' ) }</button>
							<span className="cfb-spacer" />
							{ cfg.can.work && <button type="button" className="cfb-btn cfb-secondary" onClick={ saveNote } disabled={ saving || note === ( e.note || '' ) }>{ saving ? __( 'Saving…', 'craftforms' ) : __( 'Save note', 'craftforms' ) }</button> }
						</div>
					</section>
				) }
				<EnquiryTimeline e={ e } draft={ draft } setDraft={ setDraft } adding={ adding } onAdd={ addNote } onDelete={ dropNote } onUseDraft={ takeDraft } composer={ notesOn === 'enquiry' || ! e.email } />
				{ cfg.can.manage && <button type="button" className="cfb-btn cfb-ghost cfb-danger-text cfe-delete" onClick={ remove }><Icon name="trash" />{ __( 'Delete', 'craftforms' ) }</button> }
			</div>
			{ asked && [ 'new', 'open' ].includes( e.status ) && (
				<div className="cfe-asked">
					<Callout
						tone="info"
						icon="out"
						role="status"
						action={
							<div className="cfb-callout-acts">
								<button type="button" className="cfb-btn cfb-primary" onClick={ () => { setAsked( false ); setStatus( 'replied', __( 'Marked as replied.', 'craftforms' ) ); } }>{ __( 'Yes, mark as replied', 'craftforms' ) }</button>
								<CopyButton text={ e.email } label={ __( 'Copy address', 'craftforms' ) } onCopied={ () => notify( __( 'Address copied.', 'craftforms' ) ) } />
								<button type="button" className="cfb-btn cfb-ghost" onClick={ () => setAsked( false ) }>{ __( 'Not yet', 'craftforms' ) }</button>
							</div>
						}
					>
						<strong>{ __( 'Did you send your reply?', 'craftforms' ) }</strong>{ ' ' }
						{ __( 'If no email window opened, copy their address and write from your usual email.', 'craftforms' ) }
					</Callout>
				</div>
			) }
			{ cfg.can.work && <div className="cfb-drawer-foot cfe-foot">
				{ e.email && (
					<div className="cfe-foot-main">
						{ hasReplies && <button type="button" className="cfb-btn cfb-secondary" onClick={ () => setPicking( true ) }>{ __( 'Saved reply', 'craftforms' ) }</button> }
						{ replySender()?.sending()
							? <button type="button" className="cfb-btn cfb-primary" onClick={ () => setComposing( { subject: replySubject( e ), body: greeting( e ) } ) }><Icon name="reply" />{ __( 'Reply', 'craftforms' ) }</button>
							: <a className="cfb-btn cfb-primary" href={ replyHref( e ) } onClick={ () => setAsked( true ) }><Icon name="reply" />{ __( 'Reply', 'craftforms' ) }</a> }
					</div>
				) }
				{ /* Where it stands, quietly: the reply is the main act here. */ }
				<div className="cfe-foot-status" role="group" aria-label={ __( 'What came of it', 'craftforms' ) }>
					{ closed || e.status === 'replied'
						? <button type="button" className="cfb-linklike" onClick={ () => setStatus( 'open', __( 'Back in To answer.', 'craftforms' ) ) }>{ __( 'Back to To answer', 'craftforms' ) }</button>
						: ! asked && <button type="button" className="cfb-linklike" onClick={ () => setStatus( 'replied', __( 'Marked as replied.', 'craftforms' ) ) }>{ __( 'Mark as replied', 'craftforms' ) }</button> }
					{ e.status === 'replied' && (
						<>
							<button type="button" className="cfb-linklike" onClick={ () => setStatus( 'won', __( 'Closed as won.', 'craftforms' ) ) }>{ __( 'Won', 'craftforms' ) }</button>
							<button type="button" className="cfb-linklike" onClick={ () => setStatus( 'lost', __( 'Closed as lost.', 'craftforms' ) ) }>{ __( 'Lost', 'craftforms' ) }</button>
						</>
					) }
				</div>
			</div> }
			<Dialog open={ picking } onClose={ () => ( replyControl.current ? replyControl.current.requestClose() : setPicking( false ) ) } label={ __( 'Saved replies', 'craftforms' ) }>
				{ picking && <ReplyPicker control={ replyControl } enquiry={ e } notify={ notify } onClose={ () => setPicking( false ) } onSent={ () => { setPicking( false ); setAsked( true ); } } onDelivered={ delivered } /> }
			</Dialog>
			<Dialog open={ !! composing } onClose={ () => ( replyControl.current ? replyControl.current.requestClose() : setComposing( null ) ) } label={ __( 'Reply', 'craftforms' ) }>
				{ composing && <ReplyPicker control={ replyControl } enquiry={ e } start={ composing } notify={ notify } onClose={ () => setComposing( null ) } onSent={ () => { setComposing( null ); setAsked( true ); } } onDelivered={ delivered } /> }
			</Dialog>
		</>
	);
}

/** Uploaded files as download links, one per line. */
function AnswerFiles( { files } ) {
	return files.map( ( file, i ) => (
		<span key={ i } className="cfe-file">{ file.url ? <a href={ file.url } target="_blank" rel="noopener noreferrer">{ file.name }</a> : file.name }</span>
	) );
}

/** A Repeater's answers: each row's title, then its answers. */
function AnswerRows( { rows } ) {
	return (
		<div className="cfe-rep-rows">
			{ rows.map( ( row, i ) => (
				<div key={ i } className="cfe-rep-row">
					<strong className="cfe-rep-title">{ row.title }</strong>
					{ row.fields.length ? row.fields.map( ( f, j ) => (
						<div key={ j } className="cfe-rep-field">
							<span className="cfe-rep-label">{ f.label }</span>
							<span>{ f.files ? <AnswerFiles files={ f.files } /> : f.value }</span>
						</div>
					) ) : <span>—</span> }
				</div>
			) ) }
		</div>
	);
}
