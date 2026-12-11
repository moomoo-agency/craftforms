/**
 * Shared helpers for the Bookings page: REST calls, dates as "Y-m-d" strings,
 * and the booking sources.
 *
 * Dates stay strings end to end (the server speaks the site's own calendar
 * days), and arithmetic on them is done in UTC so a daylight-saving change can
 * never shift a night.
 */
const { __, sprintf, _n } = wp.i18n;

export const cfg = window.craftformsWork ?? {};

const unreachable = () =>
	__( 'The server didn’t answer as expected. Check your connection and try again.', 'craftforms' );

/** On plain permalinks a REST URL already holds `?rest_route=`: a query continues it with `&`. */
const joinQuery = ( url ) => {
	const at = url.indexOf( '?' );
	return at < 0 ? url : url.slice( 0, at + 1 ) + url.slice( at + 1 ).replace( '?', '&' );
};

export async function request( url, options = {} ) {
	let response;
	try {
		response = await fetch( joinQuery( url ), {
			credentials: 'same-origin',
			...options,
			headers: {
				'Content-Type': 'application/json',
				'X-WP-Nonce': cfg.nonce,
				...( options.headers ?? {} ),
			},
		} );
	} catch ( e ) {
		throw new Error( unreachable() );
	}
	let body = null;
	try {
		body = await response.json();
	} catch ( e ) {
		body = null;
	}
	if ( ! response.ok ) {
		throw new Error( body?.message || body?.error?.message || unreachable() );
	}
	return body?.data !== undefined && body?.success !== undefined ? body.data : body;
}

export const api = {
	// `since`: the version this tab holds. Nothing changed answers { unchanged: true }.
	state: ( from, days, since = '' ) => request( `${ cfg.stateUrl }?from=${ from }&days=${ days }${ since ? `&since=${ since }` : '' }` ),
	reservations: ( group, page, q, span = null ) => request( `${ cfg.reservationsUrl }?group=${ group }&page=${ page }&q=${ encodeURIComponent( q ) }${ span ? `&from=${ span.from }&to=${ span.to }` : '' }` ),
	exportReservations: ( group, q, span = null ) => request( `${ cfg.reservationsUrl }/export?group=${ group }&q=${ encodeURIComponent( q ) }${ span ? `&from=${ span.from }&to=${ span.to }` : '' }` ),
	noshow: ( id, undo = false ) => request( cfg.noshowUrl, { method: 'POST', body: JSON.stringify( { id, undo } ) } ),
	markPaid: ( id ) => request( `${ cfg.ordersUrl }/${ id }/status`, { method: 'PATCH', body: JSON.stringify( { status: 'paid' } ) } ),
	// Deposits (2.5): the rest of the price was taken in person.
	markBalancePaid: ( id, method = 'other' ) => request( `${ cfg.ordersUrl }/${ id }/balance`, { method: 'POST', body: JSON.stringify( { method } ) } ),
	addRoom: ( name, nightlyRate ) => request( cfg.roomsUrl, { method: 'POST', body: JSON.stringify( nightlyRate === '' || nightlyRate == null ? { name } : { name, nightlyRate: Number( nightlyRate ) } ) } ),
	updateRoom: ( id, patch ) => request( `${ cfg.roomsUrl }/${ id }`, { method: 'POST', body: JSON.stringify( patch ) } ),
	block: ( room, from, nights, note = '', unblock = false ) =>
		request( cfg.blockUrl, { method: 'POST', body: JSON.stringify( { room, from, nights, note, unblock } ) } ),
	settings: ( commissionRate ) => request( cfg.settingsUrl, { method: 'POST', body: JSON.stringify( { commissionRate } ) } ),
	guests: ( { page = 1, q = '', filter = '', account = false } = {} ) => request( `${ cfg.guestsUrl }?page=${ page }&filter=${ filter }&q=${ encodeURIComponent( q ) }${ account ? '&account=1' : '' }` ),
	guest: ( key ) => request( `${ cfg.guestsUrl }?key=${ encodeURIComponent( key ) }` ),
	exportGuests: () => request( `${ cfg.guestsUrl }/export` ),
	linkGuest: ( email, other, unlink = false ) => request( `${ cfg.guestsUrl }/link`, { method: 'POST', body: JSON.stringify( { email, other, unlink } ) } ),
	saveNote: ( email, note ) => request( `${ cfg.guestsUrl }/note`, { method: 'POST', body: JSON.stringify( { email, note } ) } ),
	// The plugin's own order routes.
	saveDetails: ( id, guests, note ) => request( cfg.detailsUrl, { method: 'POST', body: JSON.stringify( { id, guests, note } ) } ),
	// msg (2.5): { subject, body, save } when the owner edited the email (TellMessage).
	tellGuest: ( id, what, msg = null ) => request( cfg.tellUrl, { method: 'POST', body: JSON.stringify( { id, what, ...( msg || {} ) } ) } ),
	moveBooking: ( id, room, from, to, total ) => request( cfg.moveUrl, { method: 'POST', body: JSON.stringify( total == null ? { id, room, from, to } : { id, room, from, to, total } ) } ),
	addBooking: ( payload ) => request( `${ cfg.ordersUrl }/booking`, { method: 'POST', body: JSON.stringify( payload ) } ),
	confirm: ( id ) => request( `${ cfg.ordersUrl }/${ id }/status`, { method: 'PATCH', body: JSON.stringify( { status: 'confirmed' } ) } ),
	cancel: ( id ) => request( `${ cfg.ordersUrl }/${ id }`, { method: 'DELETE' } ),
	refund: ( id ) => request( `${ cfg.ordersUrl }/${ id }/refund`, { method: 'POST' } ),
	// The plugin's own route: fetch this room's calendars now.
	syncNow: ( room, feedId ) =>
		request( `${ cfg.catalogUrl }/${ room }/calendar-sync/run`, {
			method: 'POST',
			body: JSON.stringify( feedId ? { feed_id: feedId } : {} ),
		} ),
};

// ── dates ──────────────────────────────────────────────────────────────────

const toUTC = ( ymd ) => {
	const [ y, m, d ] = ymd.split( '-' ).map( Number );
	return Date.UTC( y, m - 1, d );
};
const fromUTC = ( t ) => new Date( t ).toISOString().slice( 0, 10 );

export const addDays = ( ymd, n ) => fromUTC( toUTC( ymd ) + n * 864e5 );
export const diffDays = ( a, b ) => Math.round( ( toUTC( b ) - toUTC( a ) ) / 864e5 );
export const dateObj = ( ymd ) => new Date( toUTC( ymd ) );

const fmt = ( ymd, opts ) => dateObj( ymd ).toLocaleDateString( cfg.locale || undefined, { timeZone: 'UTC', ...opts } );

/**
 * The owner's date style (Account → Preferences; WordPress's own date_format
 * underneath). Each style gives the page's three shapes: short (no year), a
 * day with its weekday, and long. Names of months and days stay in the site's
 * language. No style set: the language's own defaults.
 */
const STYLES = {
	dmy: { short: 'j M', day: 'D j M', long: 'l j F' },
	mdy: { short: 'M j', day: 'D, M j', long: 'l, F j' },
	'dmy-num': { short: 'd/m', day: 'D d/m', long: 'l d/m/Y' },
	'mdy-num': { short: 'm/d', day: 'D m/d', long: 'l m/d/Y' },
	iso: { short: 'm-d', day: 'D m-d', long: 'l Y-m-d' },
};
const pad = ( n ) => String( n ).padStart( 2, '0' );
function php( ymd, pattern ) {
	const d = dateObj( ymd );
	const tokens = {
		d: () => pad( d.getUTCDate() ), j: () => String( d.getUTCDate() ),
		m: () => pad( d.getUTCMonth() + 1 ), n: () => String( d.getUTCMonth() + 1 ),
		M: () => fmt( ymd, { month: 'short' } ).replace( /\.$/, '' ), F: () => fmt( ymd, { month: 'long' } ),
		D: () => fmt( ymd, { weekday: 'short' } ), l: () => fmt( ymd, { weekday: 'long' } ),
		Y: () => String( d.getUTCFullYear() ),
	};
	return pattern.replace( /[djmnMFDlY]/g, ( t ) => tokens[ t ]() );
}
const style = STYLES[ cfg.dateStyle ] || null;
// A date in another year says which (a guest's 2024 and 2025 stays must not look the same).
let thisYear = '';
const otherYear = ( ymd ) => {
	thisYear = thisYear || siteToday().slice( 0, 4 );
	return !! ymd && ymd.slice( 0, 4 ) !== thisYear;
};
export const fmtShort = ( ymd ) => ( style ? php( ymd, style.short + ( otherYear( ymd ) ? ' Y' : '' ) ) : fmt( ymd, { day: 'numeric', month: 'short', ...( otherYear( ymd ) ? { year: 'numeric' } : {} ) } ) );
export const fmtDay = ( ymd ) => ( style ? php( ymd, style.day + ( otherYear( ymd ) ? ' Y' : '' ) ) : fmt( ymd, { weekday: 'short', day: 'numeric', month: 'short', ...( otherYear( ymd ) ? { year: 'numeric' } : {} ) } ) );
export const fmtLong = ( ymd ) => ( style ? php( ymd, style.long ) : fmt( ymd, { weekday: 'long', day: 'numeric', month: 'long' } ) );
export const fmtMonth = ( ymd ) => fmt( ymd, { month: 'short' } );
export const fmtWeekday = ( ymd ) => fmt( ymd, { weekday: 'narrow' } );
export const isWeekend = ( ymd ) => [ 0, 6 ].includes( dateObj( ymd ).getUTCDay() );

/** "the nights of 7–8 Nov" for [from, to) — how a host counts. */
export function nightsSpan( from, to, withPrefix = true ) {
	const last = addDays( to, -1 );
	const n = diffDays( from, to );
	let text;
	if ( n <= 1 ) {
		text = fmtShort( from );
	} else if ( style ) {
		text = `${ fmtShort( from ) } – ${ fmtShort( last ) }`;
	} else {
		// The locale's own range format: "Nov 16 – 18", "16–18 nov", "16.–18. Nov."
		try {
			text = new Intl.DateTimeFormat( cfg.locale || undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' } )
				.formatRange( dateObj( from ), dateObj( last ) );
		} catch ( e ) {
			text = `${ fmtShort( from ) } – ${ fmtShort( last ) }`;
		}
	}
	if ( ! withPrefix ) {
		return text;
	}
	/* translators: %s: one date or a range of dates */
	return n <= 1 ? sprintf( __( 'the night of %s', 'craftforms' ), text ) : sprintf( __( 'the nights of %s', 'craftforms' ), text );
}

/* translators: %d: number of nights */
export const nightsLabel = ( n ) => sprintf( _n( '%d night', '%d nights', n, 'craftforms' ), n );

export function ago( ts, now = Math.floor( Date.now() / 1000 ) ) {
	const s = Math.max( 0, now - ts );
	if ( s < 90 ) {
		return __( 'just now', 'craftforms' );
	}
	if ( s < 3600 ) {
		const m = Math.round( s / 60 );
		/* translators: %d: minutes */
		return sprintf( _n( '%d minute ago', '%d minutes ago', m, 'craftforms' ), m );
	}
	const h = Math.round( s / 3600 );
	if ( h < 48 ) {
		/* translators: %d: hours */
		return sprintf( _n( '%d hour ago', '%d hours ago', h, 'craftforms' ), h );
	}
	const d = Math.round( h / 24 );
	/* translators: %d: days */
	return sprintf( _n( '%d day ago', '%d days ago', d, 'craftforms' ), d );
}

/**
 * The calendar day a moment falls on, on the workspace's clock, as a day number: two
 * moments are "the same day" when these match (24 hours apart can be today and yesterday).
 */
/** Today on the site's clock, "2026-11-17". */
export function siteToday() {
	try {
		return new Intl.DateTimeFormat( 'en-CA', { timeZone: cfg.timezone?.zone || cfg.siteZone || undefined, year: 'numeric', month: '2-digit', day: '2-digit' } ).format( new Date() );
	} catch ( e ) {
		return new Date().toISOString().slice( 0, 10 );
	}
}

export function siteDay( ts ) {
	const zone = cfg.timezone?.zone || cfg.siteZone || undefined;
	let ymd;
	try {
		ymd = new Intl.DateTimeFormat( 'en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' } ).format( new Date( ts * 1000 ) );
	} catch ( e ) {
		ymd = new Intl.DateTimeFormat( 'en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' } ).format( new Date( ts * 1000 ) );
	}
	const [ y, m, d ] = ymd.split( '-' ).map( Number );
	return Math.round( Date.UTC( y, m - 1, d ) / 86400000 );
}

/** "29 Oct, 14:05" on the workspace's clock, wherever this device is: one workspace, one clock. */
export function fmtMoment( ts ) {
	const options = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
	const date = new Date( ts * 1000 );
	try {
		return date.toLocaleString( cfg.locale || undefined, { ...options, timeZone: cfg.timezone?.zone || cfg.siteZone || undefined } );
	} catch ( e ) {
		return date.toLocaleString( cfg.locale || undefined, options ); // A zone like "+02:00" isn't one the browser knows.
	}
}

/** The site's currency (Settings → Currency): the fallback wherever an amount has none of its own. */
export const siteCurrency = () => cfg.currency || 'USD';

const SEPARATORS = {
	dot_comma: { decimal: '.', thousands: ',' },
	comma_dot: { decimal: ',', thousands: '.' },
	comma_space: { decimal: ',', thousands: ' ' },
	dot_space: { decimal: '.', thousands: ' ' },
};

/** The decimals a currency is written with (2, or 0 for JPY, KRW…). */
const decimalsOf = ( currency ) => {
	try {
		return new Intl.NumberFormat( 'en', { style: 'currency', currency } ).resolvedOptions().maximumFractionDigits;
	} catch ( e ) {
		return 2;
	}
};

/**
 * An amount in the site's number format (Settings → Currency), the symbol in front, as
 * Overview and every CraftForms screen print it (helpers/format.js formatMoney()).
 */
export const money = ( value, currency = siteCurrency() ) => {
	const n = Number( value );
	if ( ! Number.isFinite( n ) ) {
		return '—';
	}
	const { decimal, thousands } = SEPARATORS[ cfg.numberFormat ] || SEPARATORS.dot_comma;
	const [ whole, fraction ] = Math.abs( n ).toFixed( decimalsOf( currency ) ).split( '.' );
	const number = `${ whole.replace( /\B(?=(\d{3})+(?!\d))/g, thousands ) }${ fraction ? decimal + fraction : '' }`;
	let symbol = currency;
	try {
		symbol = new Intl.NumberFormat( 'en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' } ).formatToParts( 0 ).find( ( p ) => p.type === 'currency' )?.value || currency;
	} catch ( e ) {}
	const sep = /^[A-Za-z]/.test( symbol ) ? ' ' : ''; // "CHF 12", "€12"
	return `${ n < 0 ? '-' : '' }${ symbol }${ sep }${ number }`;
};

// ── sources ────────────────────────────────────────────────────────────────

export const SOURCES = {
	direct: { name: __( 'Your website', 'craftforms' ), short: __( 'Website', 'craftforms' ) },
	airbnb: { name: 'Airbnb', short: 'Airbnb' },
	booking: { name: 'Booking.com', short: 'Booking' },
	vrbo: { name: 'Vrbo', short: 'Vrbo' },
	google: { name: 'Google Calendar', short: 'Google' },
	other: { name: __( 'Another calendar', 'craftforms' ), short: __( 'Other', 'craftforms' ) },
	blocked: { name: __( 'Blocked by you', 'craftforms' ), short: __( 'Blocked', 'craftforms' ) },
	busy: { name: __( 'Busy on your calendar', 'craftforms' ), short: __( 'Busy', 'craftforms' ) },
	manual: { name: __( 'Booked by you', 'craftforms' ), short: __( 'By you', 'craftforms' ) },
};

/**
 * What a timeline item is, for its colour and wording: our own booking,
 * nights the owner blocked, time a "busy" calendar holds (Google Calendar, an
 * unnamed link: never a guest), or a booking on a platform.
 */
export const kindOf = ( it ) => {
	if ( it.src === 'direct' ) {
		// Added by hand (a phone call, a walk-in) vs booked on the website.
		return it.gateway === 'manual' ? 'manual' : 'direct';
	}
	return it.src === 'blocked' ? 'blocked' : it.busy ? 'busy' : srcKey( it.src );
};

/**
 * One answer to "is this calendar keeping up?", used everywhere it shows:
 * error (not answering), late (no check for three rounds), ok, or waiting.
 */
/**
 * Whether a room's booking form is on a website: 'none' (no form yet),
 * 'off' (a form, not on any website), 'test' (only on localhost or a
 * preview), 'live'. With the domain to name.
 */
export function websiteState( room ) {
	if ( ! room.formId ) {
		return { state: 'none', domain: '' };
	}
	const sites = room.websites || [];
	const real = sites.find( ( w ) => ! w.test );
	if ( real ) {
		return { state: 'live', domain: real.domain };
	}
	return sites.length ? { state: 'test', domain: sites[ 0 ].domain } : { state: 'off', domain: '' };
}

/** The words and dot for websiteState(), the same on every screen. */
export function websiteLabel( room ) {
	const w = websiteState( room );
	return {
		live: { text: w.domain, dot: '', title: __( 'Bookings made there appear here the moment they’re made.', 'craftforms' ) },
		/* translators: %s: test address, e.g. localhost */
		test: { text: sprintf( __( 'Testing on %s', 'craftforms' ), w.domain ), dot: 'idle', title: __( 'Only on a test address so far: guests can’t book yet.', 'craftforms' ) },
		off: { text: __( 'Not on your website yet', 'craftforms' ), dot: 'warn', title: __( 'Put the booking form on your website: Setup → Put it on your website.', 'craftforms' ) },
		none: { text: __( 'No booking form yet', 'craftforms' ), dot: 'warn', title: __( 'Add the booking form under Setup.', 'craftforms' ) },
	}[ w.state ];
}

export function feedState( feed, syncMinutes ) {
	const st = feed?.status;
	if ( st?.error ) {
		return 'error';
	}
	if ( ! st?.attempted ) {
		return 'waiting';
	}
	return Math.floor( Date.now() / 1000 ) - st.attempted > staleAfter( syncMinutes ) ? 'late' : 'ok';
}

/** Minutes after which "last check" means the runner is behind: 3 rounds, at least 45 min. */
export const staleAfter = ( syncMinutes ) => Math.max( 45, 3 * ( syncMinutes || 15 ) ) * 60;

export const srcKey = ( src ) => ( SOURCES[ src ] ? src : 'other' );

/**
 * A room's price per night for an arrival date, as its formula works it out:
 * the base price, or the price of the last period (in list order) that
 * contains the date. Null when the price is a template's formula (unknown here).
 */
export function nightlyFor( details, ymd ) {
	if ( ! details || details.rateFormula || details.nightlyRate == null ) {
		return null;
	}
	let rate = details.nightlyRate;
	const md = ymd.slice( 5 );
	( details.stayRules || [] ).forEach( ( r ) => {
		const p = details.seasonPrices?.[ r.id ];
		if ( r.closed || p == null || p === '' ) {
			return;
		}
		const inside = r.scope === 'dates'
			? ymd >= r.from && ymd <= r.to
			: ( r.from.slice( -5 ) <= r.to.slice( -5 ) ? md >= r.from.slice( -5 ) && md <= r.to.slice( -5 ) : md >= r.from.slice( -5 ) || md <= r.to.slice( -5 ) );
		if ( inside ) {
			rate = Number( p );
		}
	} );
	return rate;
}

/** A calendar's display name: its own label (e.g. "Amenitiz"), else the platform's. */
export const feedName = ( feed ) => feed?.label || SOURCES[ srcKey( feed?.platform ) ].name;

/** Booking software that holds a real channel connection (BOOKINGS.md §2). */
export const SOFTWARE = [ 'Amenitiz', 'Smoobu', 'Octorate', 'Krossbooking', 'Beds24', 'Lodgify' ];

/** A stable key for a timeline item (bars are copied into lanes, so not identity). */
export const itemKey = ( it ) => `${ it.room }|${ it.src }|${ it.id || it.feedId || '' }|${ it.from }`;

export const symbolFor = ( currency ) => {
	try {
		return new Intl.NumberFormat( cfg.locale || undefined, { style: 'currency', currency } )
			.formatToParts( 0 ).find( ( p ) => p.type === 'currency' )?.value || currency;
	} catch ( e ) {
		return currency;
	}
};

// ── Lists: a day range and a spreadsheet, shared by every bookings page ──────────

/** The "Dates" choices of a bookings list. */
export const RANGES = [
	[ 'any', __( 'Any date', 'craftforms' ) ],
	[ 'week', __( 'This week', 'craftforms' ) ],
	[ 'next-week', __( 'Next week', 'craftforms' ) ],
	[ 'month', __( 'This month', 'craftforms' ) ],
	[ 'last-month', __( 'Last month', 'craftforms' ) ],
	[ 'custom', __( 'Choose dates…', 'craftforms' ) ],
];

/** The day range a "Dates" choice stands for, from the site's today. Weeks start on Monday. */
export function spanOf( range, custom, today ) {
	const monday = addDays( today, -( ( new Date( `${ today }T12:00:00Z` ).getUTCDay() + 6 ) % 7 ) );
	const first = `${ today.slice( 0, 7 ) }-01`;
	const lastOf = ( ym ) => {
		const [ y, m ] = ym.split( '-' ).map( Number );
		return new Date( Date.UTC( y, m, 0 ) ).toISOString().slice( 0, 10 );
	};
	const prevMonth = addDays( first, -1 ).slice( 0, 7 );
	switch ( range ) {
		case 'week': return { from: monday, to: addDays( monday, 6 ) };
		case 'next-week': return { from: addDays( monday, 7 ), to: addDays( monday, 13 ) };
		case 'month': return { from: first, to: lastOf( today.slice( 0, 7 ) ) };
		case 'last-month': return { from: `${ prevMonth }-01`, to: lastOf( prevMonth ) };
		case 'custom': return custom.from || custom.to ? { from: custom.from || '0000-01-01', to: custom.to || '9999-12-31' } : null;
		default: return null;
	}
}

/**
 * Rows as a CSV download (UTF-8 with BOM, so Excel reads accents). Customers typed these
 * values: a leading = + - @ would run as a formula in a spreadsheet, so it is kept as text.
 */
export function downloadCsv( filename, rows ) {
	const cell = ( v ) => {
		const text = String( v ?? '' );
		return `"${ ( /^[=+\-@\t\r]/.test( text ) ? `'${ text }` : text ).replace( /"/g, '""' ) }"`;
	};
	const url = URL.createObjectURL( new Blob( [ '\ufeff' + rows.map( ( l ) => l.map( cell ).join( ',' ) ).join( '\r\n' ) ], { type: 'text/csv;charset=utf-8' } ) );
	const a = document.createElement( 'a' );
	a.href = url;
	a.download = filename;
	a.click();
	setTimeout( () => URL.revokeObjectURL( url ), 1000 );
}
