/**
 * The editor's Export panel (kb/craftforms/features/EXPORT_BUNDLES_2.4.md): "This and what it uses"
 * (its email and PDF templates, its flow, catalog items) in one file, or "Only this one",
 * the same choice as the export dialog on the lists. Adding any other item lives there.
 */
import { Button, CheckboxControl, Notice, RadioControl, Spinner } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useEffect, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

// Wraps for longer translations ("Mit 4 weiteren Elementen herunterladen") instead of overflowing.
const BUTTON_STYLE = { width: '100%', justifyContent: 'center', marginTop: 8, whiteSpace: 'normal', height: 'auto', minHeight: 36, textAlign: 'center' };
// Room between the warning, the label, each item and the buttons: the sidebar is narrow.
const LIST_STYLE = { display: 'grid', gap: 12, margin: '8px 0 16px' };

async function save( response, fallback ) {
	const disposition = response.headers.get( 'Content-Disposition' ) || '';
	const match = disposition.match( /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i );
	const url = URL.createObjectURL( await response.blob() );
	const a = document.createElement( 'a' );
	a.href = url;
	a.download = match ? decodeURIComponent( match[ 1 ] ) : fallback;
	document.body.appendChild( a );
	a.click();
	a.remove();
	setTimeout( () => URL.revokeObjectURL( url ), 1000 );
}

export default function ExportPanel( { postId } ) {
	const dirty = useSelect( ( select ) => select( 'core/editor' ).isEditedPostDirty(), [] );
	const { createNotice } = useDispatch( 'core/notices' );
	const [ data, setData ] = useState( null );
	const [ off, setOff ] = useState( {} ); // keys unticked
	const [ busy, setBusy ] = useState( false );
	const [ only, setOnly ] = useState( false ); // "Only this one": today's single file

	useEffect( () => {
		if ( ! postId ) {
			return;
		}
		apiFetch( { path: `/craftforms/v1/export/bundle/suggest?kind=form&id=${ postId }` } )
			.then( ( r ) => setData( r.data ) )
			.catch( () => setData( { connected: [], kinds: [] } ) ); // a new, unsaved form: alone
	}, [ postId, dirty ] );

	// The server's own reason when it gave one ("That item is no longer here."), else a retry.
	const failed = ( e ) => createNotice( 'error', e?.message || __( 'Export failed. Please try again.', 'craftforms' ), { type: 'snackbar', isDismissible: true } );
	const keyOf = ( c ) => `${ c.kind }:${ c.id }`;
	const labelOf = ( k ) => data?.kinds?.find( ( x ) => x.kind === k )?.one || k;
	const chosen = ( data?.connected || [] ).filter( ( c ) => ! off[ keyOf( c ) ] );

	const exportSingle = async () => {
		setBusy( true );
		try {
			await save( await apiFetch( { path: `/craftforms/v1/export/form/${ postId }`, parse: false } ), `form-${ postId }.craftform.html` );
		} catch ( e ) {
			failed( e );
		} finally {
			setBusy( false );
		}
	};
	const exportBundle = async () => {
		setBusy( true );
		try {
			const response = await apiFetch( {
				path: '/craftforms/v1/export/bundle',
				method: 'POST',
				data: { kind: 'form', id: postId, items: chosen.map( ( c ) => [ c.kind, c.id ] ) },
				parse: false,
			} );
			await save( response, `form-${ postId }.craftbundle.html` );
		} catch ( e ) {
			failed( e );
		} finally {
			setBusy( false );
		}
	};

	return (
		<>
			{ dirty && (
				<Notice status="warning" isDismissible={ false }>
					{ __( 'Save the form first: the export uses the saved version.', 'craftforms' ) }
				</Notice>
			) }
			{ ! data && <Spinner /> }
			{ data && data.connected.length > 0 && (
				<RadioControl
					label={ __( 'What goes in the file', 'craftforms' ) }
					hideLabelFromVision
					selected={ only ? 'only' : 'with' }
					options={ [
						{ value: 'with', label: __( 'This and what it uses', 'craftforms' ) },
						{ value: 'only', label: __( 'Only this one', 'craftforms' ) },
					] }
					onChange={ ( v ) => setOnly( v === 'only' ) }
				/>
			) }
			{ data && ! only && data.connected.length > 0 && (
				<div style={ LIST_STYLE }>
					{ data.connected.map( ( c ) => (
						<CheckboxControl
							key={ keyOf( c ) }
							__nextHasNoMarginBottom
							label={ `${ c.title || '#' + c.id } (${ labelOf( c.kind ) })` }
							checked={ ! off[ keyOf( c ) ] }
							onChange={ ( on ) => setOff( { ...off, [ keyOf( c ) ]: ! on } ) }
						/>
					) ) }
				</div>
			) }
			{ data && (
				<Button
					variant="primary"
					onClick={ only || ! data.connected.length ? exportSingle : exportBundle }
					disabled={ busy || dirty }
					style={ BUTTON_STYLE }
				>
					{ only || ! chosen.length
						? __( 'Download', 'craftforms' )
						/* translators: %d: number of items in the file, besides the form */
						: sprintf( _n( 'Download with %d more item', 'Download with %d more items', chosen.length, 'craftforms' ), chosen.length ) }
				</Button>
			) }
			{ data && (
				<p className="cf-panel-description" style={ { marginTop: 8 } }>
					{ __( 'Passwords and keys never travel. To add other items, export from the Forms list.', 'craftforms' ) }
				</p>
			) }
		</>
	);
}
