/**
 * The industry pages' components (B&B Bookings, Rentals, Enquiries): one place
 * for each thing the pages have in common, drawn by shared/style.css. Add a
 * piece here when a third screen needs it; a trade's own pieces stay in its folder.
 */
import { useEffect, useLayoutEffect, useRef, useState } from '@wordpress/element';
const { __, _n, sprintf } = wp.i18n;
import { srcKey, SOURCES } from './lib';

const PATHS = {
	left: 'M15 6l-6 6 6 6',
	right: 'M9 6l6 6-6 6',
	refresh: 'M20 11a8 8 0 0 0-14.6-4.5M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5M20 20v-4h-4',
	copy: 'M8 8h12v12H8zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2',
	plus: 'M12 5v14M5 12h14',
	x: 'M6 6l12 12M18 6L6 18',
	check: 'M5 12.5l4.5 4.5L19 7',
	alert: 'M12 3l9.5 17h-19zM12 10v4M12 17.5v.01',
	ext: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
	in: 'M12 4v11M7 10l5 5 5-5M5 20h14',
	out: 'M12 15V4M7 9l5-5 5 5M5 20h14',
	reply: 'M10 8L5 13l5 5M5 13h9a5 5 0 0 0 5-5V5',
	info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8v.01',
	trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
	lock: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3',
	globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18',
	link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
	edit: 'M4 20h4L19 9l-4-4L4 16z',
	box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
	phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z',
	clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
};

/**
 * A phone's digits in international form, or '' when it has none: WhatsApp and Telegram
 * links need the country code. The phone field stores E.164 (+…); 00… counts too.
 */
export function intlDigits( phone ) {
	const raw = String( phone || '' ).trim();
	const digits = raw.replace( /\D/g, '' );
	if ( raw.startsWith( '+' ) ) {
		return digits.length >= 8 ? digits : '';
	}
	if ( raw.startsWith( '00' ) ) {
		return digits.length >= 10 ? digits.slice( 2 ) : '';
	}
	return '';
}

/**
 * A phone number on a person's card: call it, or answer by WhatsApp or Telegram, the
 * way most small businesses reply (CRM_COMPARISON.md §4.1). Chat links only for a
 * number with its country code.
 */
export function PhoneLinks( { phone } ) {
	const text = String( phone );
	const intl = intlDigits( text );
	return (
		<span className="cfb-phone">
			<a href={ `tel:${ text.replace( /[^\d+]/g, '' ) }` }>{ text }</a>
			{ intl && (
				<>
					<a className="cfb-chat" href={ `https://wa.me/${ intl }` } target="_blank" rel="noopener noreferrer"
						/* translators: %s: phone number */
						aria-label={ sprintf( __( 'WhatsApp %s', 'craftforms' ), text ) }>WhatsApp</a>
					<a className="cfb-chat" href={ `https://t.me/+${ intl }` } target="_blank" rel="noopener noreferrer"
						/* translators: %s: phone number */
						aria-label={ sprintf( __( 'Telegram %s', 'craftforms' ), text ) }>Telegram</a>
				</>
			) }
		</span>
	);
}

const CHANNEL_NAMES = {
	google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo', yahoo: 'Yahoo', yandex: 'Yandex', ecosia: 'Ecosia',
	facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', x: 'X', pinterest: 'Pinterest',
	youtube: 'YouTube', reddit: 'Reddit', tiktok: 'TikTok', chatgpt: 'ChatGPT', perplexity: 'Perplexity',
	newsletter: __( 'Newsletter', 'craftforms' ), email: __( 'Email', 'craftforms' ),
};

/** A channel's name for people: "Google", "This website", or the referring site as it came. */
export function channelName( origin ) {
	const c = origin?.channel || '';
	if ( c === 'direct' ) return __( 'Direct (a link, bookmark or typed address)', 'craftforms' );
	if ( c === 'site' ) return __( 'Another page of this website', 'craftforms' );
	if ( c === 'api' ) {
		/* translators: %s: who sent it through the API, e.g. Zapier */
		return origin.partner ? sprintf( __( 'API: %s', 'craftforms' ), origin.partner ) : __( 'API', 'craftforms' );
	}
	return CHANNEL_NAMES[ c ] || c;
}

const MEDIUM_NAMES = {
	cpc: __( 'paid ad', 'craftforms' ), ppc: __( 'paid ad', 'craftforms' ), paid: __( 'paid ad', 'craftforms' ),
	organic: __( 'search', 'craftforms' ), referral: __( 'link', 'craftforms' ), email: __( 'email', 'craftforms' ), social: __( 'social', 'craftforms' ),
};

/**
 * Where someone came from (Submission_Origin): channel, then how (paid ad, search,
 * link) and the campaign. `label` names it on a card ("First came from").
 */
export function Origin( { origin, label } ) {
	if ( ! origin?.channel ) return null;
	const how = MEDIUM_NAMES[ origin.medium ] || origin.medium || '';
	const parts = [ how, origin.campaign ].filter( Boolean );
	return (
		<p className="cfb-muted cfb-origin">
			{ label || __( 'Came from', 'craftforms' ) }{ ' ' }
			<strong>{ channelName( origin ) }</strong>
			{ parts.length > 0 && <> · { parts.join( ' · ' ) }</> }
			{ origin.referrer && ! [ 'direct', 'site', 'api' ].includes( origin.channel ) && (
				<> · <a href={ origin.referrer } target="_blank" rel="noopener noreferrer">{ origin.referrer.replace( /^https?:\/\//, '' ).slice( 0, 60 ) }</a></>
			) }
		</p>
	);
}

export function Icon( { name, className = '' } ) {
	return (
		<svg className={ `cfb-i ${ className }` } viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			<path d={ PATHS[ name ] } />
		</svg>
	);
}

const LETTERS = { airbnb: 'A', booking: 'B', vrbo: 'V', google: 'G' };

/**
 * A round platform mark in the platform's own colour (DESIGN.md exception). Its name
 * shows on hover; `announce` also says it to a screen reader, where no text beside the
 * mark names the source already. "Booked by you" is a pencil: a phone read as "Call".
 */
export function Mark( { src, size = '', announce = false } ) {
	const key = [ 'blocked', 'direct', 'manual', 'busy' ].includes( src ) ? src : srcKey( src );
	const inner = LETTERS[ key ]
		? LETTERS[ key ]
		: <Icon name={ { direct: 'globe', manual: 'edit', blocked: 'lock' }[ key ] || 'link' } />;
	const name = SOURCES[ key ]?.name || '';
	return (
		<>
			<span className={ `cfb-mark cfb-m-${ key } ${ size }` } aria-hidden="true" title={ name }>{ inner }</span>
			{ announce && name && <span className="screen-reader-text">{ name }</span> }
		</>
	);
}

/** A message with a tone, and at most a couple of actions at its end. Errors announce themselves. */
export function Callout( { tone = 'info', icon, role, className = '', action, children } ) {
	return (
		<div className={ `cfb-callout cfb-${ tone } ${ className }` } role={ role || ( tone === 'danger' ? 'alert' : undefined ) }>
			<Icon name={ icon || ( tone === 'info' ? 'info' : 'alert' ) } />
			<div className="grow">{ children }</div>
			{ action }
		</div>
	);
}

/** A list with nothing in it. */
export function EmptyNote( { children } ) {
	return <div className="cfb-card cfb-placeholder"><p>{ children }</p></div>;
}

export function Loading() {
	return <p className="cfb-loading" role="status">{ __( 'Loading…', 'craftforms' ) }</p>;
}

/** The head of a drawer or dialog: `<h2>` and a line under it as children. */
export function PanelHead( { mark, onClose, closeLabel, children } ) {
	return (
		<div className="cfb-panel-head">
			{ mark }
			<div>{ children }</div>
			{ onClose && (
				<button type="button" className="cfb-btn cfb-ghost cfb-icon-btn x" onClick={ onClose } aria-label={ closeLabel || __( 'Close', 'craftforms' ) }>
					<Icon name="x" />
				</button>
			) }
		</div>
	);
}

/** One of a few, in place: `options` are [ value, label, count? ]. */
export function Segmented( { label, value, onChange, options, className = '' } ) {
	// On a phone the filters scroll sideways (work.css): the chosen one is brought into
	// view, and the fading edge says there is more, as on the tabs.
	const ref = useRef( null );
	useStripMore( ref );
	useLayoutEffect( () => {
		centerInStrip( ref.current, ref.current?.querySelector( '[aria-pressed="true"]' ) );
	}, [ value ] );
	return (
		<div className={ `cfb-seg ${ className }` } ref={ ref } role="group" aria-label={ label }>
			{ options.filter( Boolean ).map( ( [ id, text, n ] ) => (
				<button key={ id } type="button" aria-pressed={ value === id } onClick={ () => onChange( id ) }>
					{ text }{ n > 0 && <span className="cfb-seg-n">{ n }</span> }
				</button>
			) ) }
		</div>
	);
}

/** `prev` / `next`: the words for a list not ordered by date ("Previous" / "Next"). */
export function Pager( { page, pages, onPage, prev = __( 'Newer', 'craftforms' ), next = __( 'Older', 'craftforms' ) } ) {
	return (
		<div className="cfb-pager">
			<button type="button" className="cfb-btn cfb-secondary" disabled={ page <= 1 } onClick={ () => onPage( page - 1 ) }><Icon name="left" />{ prev }</button>
			{ /* translators: 1: page, 2: pages */ }
			<span className="cfb-muted">{ sprintf( __( 'Page %1$d of %2$d', 'craftforms' ), page, pages ) }</span>
			<button type="button" className="cfb-btn cfb-secondary" disabled={ page >= pages } onClick={ () => onPage( page + 1 ) }>{ next }<Icon name="right" /></button>
		</div>
	);
}

/** Marks a sideways strip `more` while part of it is out of view (its edge fades in work.css). */
export function useStripMore( ref ) {
	useLayoutEffect( () => {
		const el = ref.current;
		if ( ! el ) {
			return undefined;
		}
		const check = () => el.classList.toggle( 'more', el.scrollLeft + el.clientWidth < el.scrollWidth - 2 );
		check();
		el.addEventListener( 'scroll', check, { passive: true } );
		const ro = new ResizeObserver( check );
		ro.observe( el );
		return () => {
			el.removeEventListener( 'scroll', check );
			ro.disconnect();
		};
	}, [ ref ] );
}

/** Brings a chosen item of a sideways strip (tabs, days) into view, without moving the page. */
export function centerInStrip( strip, item ) {
	if ( strip && item ) {
		strip.scrollLeft += item.getBoundingClientRect().left - strip.getBoundingClientRect().left - ( strip.clientWidth - item.offsetWidth ) / 2;
	}
}

/**
 * Alerts, most urgent first: one shows, the rest wait behind one line, so a
 * bad morning never pushes today's work off the screen. Counted from the page
 * because each alert decides for itself whether it renders.
 */
export function AlertStack( { children } ) {
	const ref = useRef( null );
	const [ count, setCount ] = useState( 0 );
	const [ open, setOpen ] = useState( false );
	useLayoutEffect( () => {
		const el = ref.current;
		const read = () => setCount( el.children.length );
		read();
		const watch = new MutationObserver( read );
		watch.observe( el, { childList: true } );
		return () => watch.disconnect();
	}, [] );
	const more = count - 1;
	return (
		<>
			<div ref={ ref } className={ `cfb-alerts ${ more > 0 && ! open ? 'folded' : '' }` }>{ children }</div>
			{ more > 0 && (
				<button type="button" className="cfb-link cfb-alerts-more" aria-expanded={ open } onClick={ () => setOpen( ! open ) }>
					{ open ? __( 'Show less', 'craftforms' )
						/* translators: %d: how many more alerts */
						: sprintf( _n( '%d more thing needs you', '%d more things need you', more, 'craftforms' ), more ) }
				</button>
			) }
		</>
	);
}

/** The page's title, the way into CraftForms, and its one main action: [ label, onClick ]. */
export function PageHead( { title, links, action } ) {
	// Help sits in the head on every work page, as Documentation does in CraftForms' own bar.
	const help = window.craftformsWork?.helpUrl;
	return (
		<div className="cfb-head">
			<div><h1>{ title }</h1>{ links && <CraftFormsLinks links={ links } /> }</div>
			<div className="cfb-head-acts">
				{ help && (
					<a className="cfb-btn cfb-ghost" href={ help } target="_blank" rel="noopener noreferrer">
						<Icon name="info" />{ __( 'Help', 'craftforms' ) }<span className="screen-reader-text">{ __( '(opens in a new tab)', 'craftforms' ) }</span>
					</a>
				) }
				{ action && <button type="button" className="cfb-btn cfb-primary" onClick={ action[ 1 ] }><Icon name="plus" />{ action[ 0 ] }</button> }
			</div>
		</div>
	);
}

/**
 * The page's sections: `items` are [ id, hash path, label ], `counts` an
 * optional { id: number } badge. The bar scrolls on a narrow screen, and its
 * fading edge says so until the end is reached.
 */
export function Tabs( { label, items, current, counts = {} } ) {
	const ref = useRef( null );
	useLayoutEffect( () => {
		centerInStrip( ref.current, ref.current.querySelector( '[aria-current="page"]' ) );
	}, [ current ] );
	useStripMore( ref );
	const here = items.find( ( [ id ] ) => id === current );
	return (
		<>
			<nav className="cfb-tabs" ref={ ref } aria-label={ label }>
				{ items.map( ( [ id, path, text ] ) => (
					<a key={ id } href={ `#${ path }` } className="cfb-tab" aria-current={ current === id ? 'page' : undefined }>
						{ text }
						{ counts[ id ] > 0 && <span className="cfb-count">{ counts[ id ] }</span> }
					</a>
				) ) }
			</nav>
			{ /* Every section starts with a heading a screen reader can jump to; the tab already shows it on screen. */ }
			{ here && <h2 className="screen-reader-text">{ here[ 2 ] }</h2> }
		</>
	);
}

export function Toast( { toast, onClose } ) {
	useEffect( () => {
		if ( ! toast || toast.kind === 'error' ) {
			return undefined;
		}
		const t = setTimeout( onClose, toast.action ? 8000 : 5000 );
		return () => clearTimeout( t );
	}, [ toast, onClose ] );
	return (
		<div className={ `cfb-toast ${ toast ? 'on' : '' } ${ toast?.kind === 'error' ? 'err' : '' }` } role="status">
			{ toast && (
				<>
					<Icon name={ toast.kind === 'error' ? 'alert' : 'check' } />
					<span>{ toast.text }</span>
					{ /* One action at most (Rentals: Undo after Out or Back). */ }
					{ toast.action && <button type="button" className="cfb-btn cfb-ghost cfb-toast-act" onClick={ () => { toast.action.onClick(); onClose(); } }>{ toast.action.label }</button> }
					{ toast.kind === 'error' && (
						<button type="button" className="cfb-btn cfb-ghost cfb-icon-btn" onClick={ onClose } aria-label={ __( 'Dismiss', 'craftforms' ) }>
							<Icon name="x" />
						</button>
					) }
				</>
			) }
		</div>
	);
}

/**
 * The side panel a booking opens in. A modal dialog for assistive tech: it is
 * named (`label`), keeps Tab inside itself while open, closes on Escape, and
 * gives focus back to what opened it.
 */
export function Drawer( { open, onClose, children, label } ) {
	const ref = useRef( null );
	// The latest onClose, without re-running the effect (and moving focus) on every render.
	const close = useRef( onClose );
	close.current = onClose;
	useEffect( () => {
		if ( ! open ) {
			return undefined;
		}
		const opener = ref.current?.ownerDocument.activeElement;
		const onKey = ( e ) => {
			// A dialog opened from the panel (a reply, saved replies) owns the keyboard:
			// its Escape closes it alone, and Tab stays inside it.
			if ( e.defaultPrevented || ref.current?.ownerDocument.querySelector( 'dialog[open]' ) ) {
				return;
			}
			if ( e.key === 'Escape' ) {
				close.current();
				return;
			}
			if ( e.key !== 'Tab' || ! ref.current ) {
				return;
			}
			const focusable = [ ...ref.current.querySelectorAll( 'a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])' ) ];
			if ( ! focusable.length ) {
				return;
			}
			const first = focusable[ 0 ];
			const last = focusable[ focusable.length - 1 ];
			if ( e.shiftKey && ( document.activeElement === first || document.activeElement === ref.current ) ) {
				e.preventDefault();
				last.focus();
			} else if ( ! e.shiftKey && document.activeElement === last ) {
				e.preventDefault();
				first.focus();
			}
		};
		document.addEventListener( 'keydown', onKey );
		// The panel itself while its content is still loading.
		( ref.current?.querySelector( 'button' ) || ref.current )?.focus();
		return () => {
			document.removeEventListener( 'keydown', onKey );
			if ( opener && opener !== opener.ownerDocument.body && typeof opener.focus === 'function' && opener.isConnected ) {
				opener.focus();
				return;
			}
			// Opened from a link, nothing on the page opened it: the page's heading, so the
			// keyboard starts somewhere sensible instead of the top of the document.
			const heading = ref.current?.ownerDocument.querySelector( '.craftforms-work h1' );
			if ( heading ) {
				heading.setAttribute( 'tabindex', '-1' );
				heading.focus();
			}
		};
	}, [ open ] );
	return (
		<>
			<div className={ `cfb-scrim ${ open ? 'on' : '' }` } onClick={ onClose } aria-hidden="true" />
			<aside ref={ ref } tabIndex={ -1 } className={ `cfb-drawer ${ open ? 'on' : '' }` } aria-hidden={ ! open } role="dialog" aria-modal="true" aria-label={ label }>
				{ open && children }
			</aside>
		</>
	);
}

/** A native <dialog>, opened modally while `open` is true. */
export function Dialog( { open, onClose, children, label } ) {
	const ref = useRef( null );
	useEffect( () => {
		const d = ref.current;
		if ( ! d ) {
			return;
		}
		if ( open && ! d.open ) {
			d.showModal();
		} else if ( ! open && d.open ) {
			d.close();
		}
	}, [ open ] );
	return (
		<dialog
			ref={ ref }
			className="cfb-dialog"
			aria-label={ label }
			onCancel={ ( e ) => {
				e.preventDefault();
				onClose();
			} }
			onClick={ ( e ) => e.target === ref.current && onClose() }
		>
			{ open && children }
		</dialog>
	);
}

export function CopyButton( { text, onCopied, label = __( 'Copy', 'craftforms' ) } ) {
	return (
		<button
			type="button"
			className="cfb-btn cfb-secondary"
			onClick={ () => {
				navigator.clipboard?.writeText( text ).catch( () => {} );
				onCopied?.();
			} }
		>
			<Icon name="copy" />
			{ label }
		</button>
	);
}

export const STATUS = {
	pending: __( 'Pending', 'craftforms' ),
	confirmed: __( 'Confirmed', 'craftforms' ),
	paid: __( 'Paid', 'craftforms' ),
	cancelled: __( 'Cancelled', 'craftforms' ),
	refunded: __( 'Refunded', 'craftforms' ),
};
const PILL = { pending: 'info', confirmed: 'success', paid: 'success', cancelled: 'neutral', refunded: 'neutral' };

/** A booking's status; one made on another site shows that site instead (its status lives there). */
export function StatusPill( { status, site } ) {
	if ( site ) {
		return <span className="cfb-pill cfb-pill-neutral">{ site }</span>;
	}
	return <span className={ `cfb-pill cfb-pill-${ PILL[ status ] || 'neutral' }` }>{ STATUS[ status ] || status }</span>;
}

/**
 * The way into CraftForms itself, on every Bookings screen: one quiet,
 * collapsed block at the bottom, never a button beside the everyday actions.
 * Bookings covers what a B&B needs; this is for the rare deeper change.
 */
/**
 * The same person on the other work pages: one email is one person, whatever a page
 * calls them (owner, 2026-11-03). Only pages this user can open; nothing when none.
 */
export function Also( { items } ) {
	if ( ! items?.length ) {
		return null;
	}
	return (
		<p className="cfb-also">
			<span>{ __( 'Also:', 'craftforms' ) }</span>
			{ items.map( ( it ) => (
				/* translators: 1: a work page's name, 2: how many records there */
				<a key={ it.page } href={ it.url }>{ sprintf( __( '%1$s (%2$d)', 'craftforms' ), it.label, it.count ) }</a>
			) ) }
		</p>
	);
}

/**
 * The person's WordPress account on this site (People::account): their role, and the
 * profile when the viewer may edit that user. Nothing for the many with no account.
 */
export function SiteUser( { account } ) {
	if ( ! account ) {
		return null;
	}
	/* translators: %s: a WordPress role, e.g. Subscriber */
	const text = account.role ? sprintf( __( 'Site user · %s', 'craftforms' ), account.role ) : __( 'Site user', 'craftforms' );
	return (
		<p className="cfb-site-user">
			<span className="cfb-pill cfb-pill-neutral">{ text }</span>
			{ account.url && <a href={ account.url }>{ __( 'Profile', 'craftforms' ) }</a> }
		</p>
	);
}

/** "Only site users": a list's filter, shown once anyone on the site has an account. */
export function AccountsOnly( { accounts, checked, onChange } ) {
	if ( ! accounts && ! checked ) {
		return null;
	}
	return (
		<label className="cfb-accounts-only">
			<input type="checkbox" checked={ checked } onChange={ ( e ) => onChange( e.target.checked ) } />
			{ __( 'Only site users', 'craftforms' ) }
		</label>
	);
}

export function Advanced( { links } ) {
	const shown = ( links || [] ).filter( ( l ) => l && l.href );
	if ( ! shown.length ) {
		return null;
	}
	return (
		<details className="cfb-advanced">
			<summary>{ __( 'Advanced settings in CraftForms', 'craftforms' ) }</summary>
			<p>{ __( 'Everything this page sets up lives in CraftForms too. Change it there only if you need something this page doesn’t offer.', 'craftforms' ) }</p>
			<ul>
				{ shown.map( ( l ) => (
					<li key={ l.href }><a href={ l.href }>{ l.label }<Icon name="ext" /></a>{ l.note && <span>{ l.note }</span> }</li>
				) ) }
			</ul>
		</details>
	);
}

/**
 * The quick way into the data in CraftForms itself, always in sight under the
 * page title (owner, 2026-10-28: managing the data there must be one click).
 * Plain links in a quiet line, never buttons beside the everyday actions.
 */
export function CraftFormsLinks( { links } ) {
	const shown = [
		[ links?.submissions, __( 'Submissions', 'craftforms' ) ],
		[ links?.catalog, __( 'Catalog', 'craftforms' ) ],
		[ links?.orders, __( 'Orders', 'craftforms' ) ],
		[ links?.forms, __( 'Forms', 'craftforms' ) ],
	].filter( ( [ href ] ) => href );
	if ( ! shown.length ) {
		return null;
	}
	return (
		<p className="cfb-cflinks">
			<span>{ __( 'In CraftForms:', 'craftforms' ) }</span>
			{ shown.map( ( [ href, label ] ) => <a key={ href } href={ href }>{ label }</a> ) }
		</p>
	);
}

/**
 * The way out of a wrong business type: one quiet line at the foot of a page, for a
 * host that manages which pages a site has. Nothing without its `businessUrl`.
 */
export function WrongBusiness( { text } ) {
	const href = window.craftformsWork?.businessUrl;
	if ( ! href ) {
		return null;
	}
	return (
		<p className="cfb-wrong-business">
			{ text }{ ' ' }<a href={ href }>{ __( 'Change your business type in your account', 'craftforms' ) }</a>
		</p>
	);
}

/**
 * The site's clock checked against this device's, for a host that gives its `timezone`
 * (`craftforms_work_script_data`), so nobody works on the wrong time without knowing:
 *
 *   still UTC      (every site was created on UTC) a warning: every time here,
 *                  "late" and the emails would be off by hours; one click
 *                  uses this device's zone
 *   different zone (a zone is set, this device is elsewhere) a question, once
 *                  per device and pair of zones: keep it (a host travelling,
 *                  an agency abroad), use this device's, or choose another
 *
 * Never changes the zone unasked.
 */
export function TimezoneCheck() {
	const tz = window.craftformsWork?.timezone;
	const [ busy, setBusy ] = useState( false );
	const [ error, setError ] = useState( '' );
	const [ kept, setKept ] = useState( false );
	const device = window.Intl?.DateTimeFormat().resolvedOptions().timeZone || '';
	if ( ! tz ) {
		return null;
	}
	const at = ( zone ) => new Date().toLocaleTimeString( window.craftformsWork?.locale || undefined, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zone } );
	const name = ( zone ) => zone.replace( /_/g, ' ' );
	// What people say: "New York time", not "America/New_York time".
	const city = ( zone ) => zone.split( '/' ).pop().replace( /_/g, ' ' );
	// Two names can be one clock (Europe/Rome and Europe/Berlin): only a different time is a mismatch.
	const differs = tz.set && device && device !== tz.zone && at( device ) !== tz.now;
	const dismissKey = `craftforms-tz-ok:${ tz.zone }:${ device }`;
	let dismissed = false;
	try {
		dismissed = window.localStorage.getItem( dismissKey ) === '1';
	} catch ( e ) {
		dismissed = false;
	}
	if ( ( tz.set && ! differs ) || dismissed || kept ) {
		return null;
	}
	const use = async () => {
		setBusy( true );
		setError( '' );
		try {
			const res = await fetch( tz.url, {
				method: 'POST',
				credentials: 'same-origin',
				headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': window.craftformsWork.nonce },
				body: JSON.stringify( { timezone: device } ),
			} );
			if ( ! res.ok ) {
				throw new Error( ( await res.json().catch( () => ( {} ) ) ).message || '' );
			}
			// Every time on the page changes: start again from the server.
			window.location.reload();
		} catch ( e ) {
			setError( e.message || __( 'Couldn’t save. Choose it under Account → Preferences.', 'craftforms' ) );
			setBusy( false );
		}
	};
	const keep = () => {
		try {
			window.localStorage.setItem( dismissKey, '1' );
		} catch ( e ) {
			// Asked again next time; nothing else is lost.
		}
		setKept( true );
	};
	const canUseDevice = device && device !== 'UTC';
	return (
		<Callout
			tone={ tz.set ? 'info' : 'warning' }
			icon="clock"
			role="status"
			className="cfb-tz"
			action={
				<div className="cfb-callout-acts">
					{ canUseDevice && (
						/* translators: %s: time zone, e.g. Europe/Rome */
						<button type="button" className="cfb-btn cfb-primary" onClick={ use } disabled={ busy }>{ busy ? __( 'Saving…', 'craftforms' ) : sprintf( __( 'Use %s time', 'craftforms' ), city( device ) ) }</button>
					) }
					<a className="cfb-btn cfb-secondary" href={ tz.prefsUrl }>{ __( 'Choose another', 'craftforms' ) }</a>
					{ /* translators: %s: time zone */ }
					{ tz.set && <button type="button" className="cfb-btn cfb-ghost" onClick={ keep }>{ sprintf( __( 'Keep %s time', 'craftforms' ), city( tz.zone ) ) }</button> }
				</div>
			}
		>
			{ tz.set ? (
					<>
						{ /* translators: %s: time zone, e.g. Europe/Rome */ }
						<b>{ sprintf( __( 'Is your business on %s time?', 'craftforms' ), city( tz.zone ) ) }</b>{ ' ' }
						{ /* translators: 1: workspace time zone, 2: its time, 3: this device's zone, 4: its time */ }
						{ sprintf( __( 'Your workspace runs on %1$s (%2$s now), this device on %3$s (%4$s). Bookings, “late”, today’s cut-off and your emails follow the workspace’s clock.', 'craftforms' ), name( tz.zone ), tz.now, name( device ), at( device ) ) }
					</>
				) : (
					<>
						<b>{ __( 'Your workspace’s clock is on UTC, not your time.', 'craftforms' ) }</b>{ ' ' }
						{ canUseDevice
							/* translators: 1: time on the workspace's clock, 2: time on this device, 3: this device's time zone */
							? sprintf( __( 'It says %1$s; where you are it is %2$s (%3$s). Bookings, “late”, today’s cut-off and your emails follow this clock, so set the time zone your business is in.', 'craftforms' ), tz.now, at( device ), name( device ) )
							: __( 'Bookings, “late”, today’s cut-off and your emails follow this clock, so set the time zone your business is in.', 'craftforms' ) }
					</>
				) }
				{ error && <span className="cfb-err"> { error }</span> }
		</Callout>
	);
}
