/**
 * Puts a form on one of this site's pages: at the end of an existing page, or on a new
 * draft. `place( target )` is the page's own route, so its level is the one checked.
 * The picker is the wizard's own; its look here comes from work.css.
 */
import { useState } from '@wordpress/element';
const { __ } = wp.i18n;
import PagePicker from '../../components/DashboardApp/PagePicker';
import { Icon } from './ui';

export default function Place( { title, place, onPlaced, notify, label, primary = false } ) {
	const [ open, setOpen ] = useState( false );
	const [ page, setPage ] = useState( null );
	const [ busy, setBusy ] = useState( false );
	const run = async ( target ) => {
		setBusy( true );
		try {
			const r = await place( target );
			notify( r.appended ? __( 'The form is on that page.', 'craftforms' ) : __( 'A draft page with the form is ready.', 'craftforms' ) );
			setOpen( false );
			setPage( null );
			onPlaced( r );
		} catch ( e ) {
			notify( e.message, 'error' );
		} finally {
			setBusy( false );
		}
	};
	if ( ! open ) {
		return (
			<button type="button" className={ `cfb-btn ${ primary ? 'cfb-primary' : 'cfb-secondary' }` } onClick={ () => setOpen( true ) }>
				<Icon name="plus" />{ label || __( 'Put it on a page', 'craftforms' ) }
			</button>
		);
	}
	return (
		<div className="cfb-place">
			<div className="cfb-place-head">
				<b>{ __( 'Choose a page for the form', 'craftforms' ) }</b>
				<button type="button" className="cfb-btn cfb-ghost cfb-icon-btn" onClick={ () => setOpen( false ) } aria-label={ __( 'Close', 'craftforms' ) }><Icon name="x" /></button>
			</div>
			<PagePicker value={ page } onChange={ setPage } />
			<p className="cfb-hint cfb-m0">{ __( 'The form goes at the end of the page. You can move it in the page editor.', 'craftforms' ) }</p>
			<div className="cfb-place-foot">
				<button type="button" className="cfb-btn cfb-primary" disabled={ busy || ! page } onClick={ () => run( { pageId: page.id } ) }>{ __( 'Add to this page', 'craftforms' ) }</button>
				<span className="cfb-muted cfb-m0">{ __( 'or', 'craftforms' ) }</span>
				<button type="button" className="cfb-btn cfb-ghost" disabled={ busy } onClick={ () => run( { title } ) }>{ __( 'Make a new draft page', 'craftforms' ) }</button>
			</div>
		</div>
	);
}
