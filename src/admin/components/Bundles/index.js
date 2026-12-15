/**
 * Export bundles (kb/craftforms/features/EXPORT_BUNDLES_2.4.md): export an item with everything it
 * uses in one .craftbundle.html file, and import one with a preview of what it will do.
 *
 *   <BundleExportModal kind="form" id={12} single={{ path, name, title?, hint? }} … />
 *   <BundleImportModal … />
 */
import { useState, useEffect, useRef } from '@wordpress/element';
import Modal from '../Modal';
import { downloadFromRest } from '../../helpers/download';
import '../../styles/bundles.css';

const { __, _n, sprintf } = wp.i18n;

const api = {
    suggest: ( kind, id ) => window.wp.apiFetch( { path: `/craftforms/v1/export/bundle/suggest?kind=${ encodeURIComponent( kind ) }&id=${ id }` } ).then( ( r ) => r.data ),
    analyze: ( content ) => window.wp.apiFetch( { path: '/craftforms/v1/import/bundle/analyze', method: 'POST', data: { content } } ).then( ( r ) => r.data ),
    commit: ( content, modes ) => window.wp.apiFetch( { path: '/craftforms/v1/import/bundle/commit', method: 'POST', data: { content, modes } } ).then( ( r ) => r.data ),
};

const keyOf = ( kind, id ) => `${ kind }:${ id }`;

/**
 * The picker: the item, what it uses (ticked), and anything else to add.
 * `single`: today's one-item file, offered as "just this one": { path, name } of its
 * REST export, or { run } when the page builds it itself (a flow's JSON).
 */
export function BundleExportModal( { isOpen, onClose, kind, id, single = null } ) {
    const [ data, setData ] = useState( null );
    const [ picked, setPicked ] = useState( {} ); // key → { kind, id, title }
    const [ addKind, setAddKind ] = useState( '' );
    const [ only, setOnly ] = useState( false ); // "Only this one": today's single file
    const [ busy, setBusy ] = useState( false );
    const [ error, setError ] = useState( '' );
    const [ announce, setAnnounce ] = useState( '' ); // for screen readers: what was added
    const content = useRef( null );

    // The dialog opens before its choices load and gives focus to Close: once they're
    // here, start on the first one instead (unless the user has moved on already).
    useEffect( () => {
        const root = content.current;
        if ( ! data || ! root ) {
            return;
        }
        const active = root.ownerDocument.activeElement;
        if ( ! active || active.classList?.contains( 'craftforms-admin-modal__close' ) || active.getAttribute?.( 'role' ) === 'dialog' ) {
            root.querySelector( 'input, select, button' )?.focus();
        }
    }, [ data ] );

    useEffect( () => {
        if ( ! isOpen ) {
            return;
        }
        setData( null );
        setError( '' );
        setOnly( false );
        api.suggest( kind, id ).then( ( d ) => {
            setData( d );
            const ticked = {};
            d.connected.forEach( ( c ) => { ticked[ keyOf( c.kind, c.id ) ] = c; } );
            setPicked( ticked );
            setAddKind( d.kinds[ 0 ]?.kind || '' );
        } ).catch( ( e ) => setError( e.message ) );
    }, [ isOpen, kind, id ] );

    if ( ! isOpen ) {
        return null;
    }
    // One item, one name: "Form", "Email template" (the list's plural is for the dropdown).
    const oneOf = ( k ) => data?.kinds.find( ( x ) => x.kind === k )?.one || k;
    const rootKey = keyOf( kind, id );
    // Everything shown as a row: what it uses first, then what was added by hand.
    const rows = data ? [ ...data.connected, ...Object.values( picked ).filter( ( p ) => ! data.connected.some( ( c ) => keyOf( c.kind, c.id ) === keyOf( p.kind, p.id ) ) ) ] : [];
    const toggle = ( item ) => setPicked( ( cur ) => {
        const next = { ...cur };
        const k = keyOf( item.kind, item.id );
        if ( next[ k ] ) {
            delete next[ k ];
        } else {
            next[ k ] = item;
        }
        return next;
    } );
    const addable = data?.kinds.find( ( x ) => x.kind === addKind )?.items.filter( ( it ) => keyOf( addKind, it.id ) !== rootKey && ! picked[ keyOf( addKind, it.id ) ] ) || [];
    const count = Object.keys( picked ).length;
    const name = data?.root.title || `#${ id }`;

    const download = async () => {
        setBusy( true );
        setError( '' );
        try {
            if ( only && single ) {
                await ( single.run ? Promise.resolve( single.run() ) : downloadFromRest( single.path, single.name ) );
            } else {
                await downloadFromRest( '/craftforms/v1/export/bundle', 'craftforms.craftbundle.html', {
                    method: 'POST',
                    data: { kind, id, items: Object.values( picked ).map( ( p ) => [ p.kind, p.id ] ) },
                } );
            }
            onClose();
        } catch ( e ) {
            setError( e.message );
        } finally {
            setBusy( false );
        }
    };

    return (
        /* translators: %s: name of the item being exported */
        <Modal isOpen onClose={ onClose } title={ data ? sprintf( __( 'Export “%s”', 'craftforms' ), name ) : __( 'Export', 'craftforms' ) } className="craftforms-bundle-modal">
            <div ref={ content }>
                <p className="screen-reader-text" aria-live="polite">{ announce }</p>
                { error && <p className="craftforms-bundle__error" role="alert">{ error }</p> }
                { ! data && ! error && <p className="field-hint">{ __( 'Loading…', 'craftforms' ) }</p> }
                { data && (
                    <>
                        { single && (
                            <fieldset className="craftforms-bundle__choice">
                                <legend className="screen-reader-text">{ __( 'What goes in the file', 'craftforms' ) }</legend>
                                <label>
                                    <input type="radio" name="craftforms-bundle-scope" checked={ ! only } onChange={ () => setOnly( false ) } />
                                    <span>
                                        <strong>{ __( 'This and what it uses', 'craftforms' ) }</strong>
                                        <span>{ __( 'One file with the items ticked below, ready for another site.', 'craftforms' ) }</span>
                                    </span>
                                </label>
                                <label>
                                    <input type="radio" name="craftforms-bundle-scope" checked={ only } onChange={ () => setOnly( true ) } />
                                    <span>
                                        <strong>{ single.title || __( 'Only this one', 'craftforms' ) }</strong>
                                        <span>{ single.hint || __( 'What it uses stays here; on another site it links to items with the same names.', 'craftforms' ) }</span>
                                    </span>
                                </label>
                            </fieldset>
                        ) }
                        { ! only && (
                            <>
                                <h3 className="craftforms-bundle__sub">{ __( 'Also in the file', 'craftforms' ) }</h3>
                                { rows.length === 0 && <p className="field-hint">{ __( 'It uses nothing else. Add any other item below.', 'craftforms' ) }</p> }
                                { rows.length > 0 && (
                                    <ul className="craftforms-bundle__list">
                                        { rows.map( ( r ) => (
                                            <li key={ keyOf( r.kind, r.id ) }>
                                                <label>
                                                    <input type="checkbox" checked={ !! picked[ keyOf( r.kind, r.id ) ] } onChange={ () => toggle( r ) } />
                                                    <span className="craftforms-bundle__kind">{ oneOf( r.kind ) }</span>
                                                    <span>{ r.title || `#${ r.id }` }</span>
                                                </label>
                                            </li>
                                        ) ) }
                                    </ul>
                                ) }
                                <div className="craftforms-bundle__add">
                                    <select className="craftforms-settings__select" value={ addKind } onChange={ ( e ) => setAddKind( e.target.value ) } aria-label={ __( 'Kind of item to add', 'craftforms' ) }>
                                        { data.kinds.map( ( k ) => <option key={ k.kind } value={ k.kind }>{ k.label }</option> ) }
                                    </select>
                                    <select
                                        className="craftforms-settings__select"
                                        value=""
                                        onChange={ ( e ) => {
                                            const it = addable.find( ( x ) => String( x.id ) === e.target.value );
                                            if ( it ) {
                                                toggle( { kind: addKind, id: it.id, title: it.title } );
                                                /* translators: %s: name of the item added to the file */
                                                setAnnounce( sprintf( __( 'Added “%s” to the file.', 'craftforms' ), it.title || `#${ it.id }` ) );
                                                // The list may be empty now and its control disabled: keep focus on the kind.
                                                e.target.previousElementSibling?.focus();
                                            }
                                        } }
                                        disabled={ ! addable.length }
                                        aria-label={ __( 'Item to add', 'craftforms' ) }
                                    >
                                        <option value="">{ addable.length ? __( 'Add another…', 'craftforms' ) : __( 'Nothing else to add', 'craftforms' ) }</option>
                                        { addable.map( ( it ) => <option key={ it.id } value={ it.id }>{ it.title || `#${ it.id }` }</option> ) }
                                    </select>
                                </div>
                                <p className="field-hint">
                                    { __( 'Passwords and keys never travel. SMTP servers and connections go by name only: connect them again on the other site.', 'craftforms' ) }
                                    { data.proKinds && ' ' + __( 'Flows and catalog items travel with CraftForms PRO.', 'craftforms' ) }
                                </p>
                            </>
                        ) }
                        <div className="craftforms-admin-modal__footer">
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" onClick={ onClose } disabled={ busy }>{ __( 'Cancel', 'craftforms' ) }</button>
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={ download } disabled={ busy }>
                                { busy
                                    ? __( 'Preparing…', 'craftforms' )
                                    : only || ! count
                                        ? __( 'Download', 'craftforms' )
                                        /* translators: %d: number of items in the file, besides the one being exported */
                                        : sprintf( _n( 'Download with %d more item', 'Download with %d more items', count, 'craftforms' ), count ) }
                            </button>
                        </div>
                    </>
                ) }
            </div>
        </Modal>
    );
}

/** Pick a file → see what it would do → import. Analyze writes nothing. */
export function BundleImportModal( { isOpen, onClose, onImported, onCatalogFile = null } ) {
    const [ content, setContent ] = useState( '' );
    const [ analysis, setAnalysis ] = useState( null );
    const [ modes, setModes ] = useState( {} );
    const [ result, setResult ] = useState( null );
    const [ busy, setBusy ] = useState( false );
    const [ error, setError ] = useState( '' );
    const [ announce, setAnnounce ] = useState( '' );
    const previewHeading = useRef( null );

    const reset = () => {
        setContent( '' );
        setAnalysis( null );
        setModes( {} );
        setResult( null );
        setError( '' );
    };
    const close = () => {
        const changed = !! result?.items?.some( ( i ) => [ 'created', 'copied', 'replaced' ].includes( i.action ) );
        reset();
        onClose();
        if ( changed && onImported ) {
            onImported();
        }
    };
    if ( ! isOpen ) {
        return null;
    }

    const readFile = ( event ) => {
        const file = event.target.files?.[ 0 ];
        if ( ! file ) {
            return;
        }
        reset();
        const reader = new FileReader();
        reader.onload = async () => {
            const text = String( reader.result || '' );
            // On the Catalog page, a catalog export goes to its own import (update an item
            // in place, stock, images); everywhere else this preview reads it too.
            if ( onCatalogFile && /Type:\s*catalog-bundle/i.test( text.slice( 0, 400 ) ) ) {
                reset();
                onClose();
                onCatalogFile( text, file.name );
                return;
            }
            setContent( text );
            setBusy( true );
            try {
                const a = await api.analyze( text );
                setAnalysis( a );
                /* translators: %d: number of items in the file */
                setAnnounce( sprintf( _n( '%d item found.', '%d items found.', a.items.length, 'craftforms' ), a.items.length ) );
                // The file input is gone now: start the keyboard on what the file will do.
                setTimeout( () => previewHeading.current?.focus(), 0 );
                setModes( Object.fromEntries( a.items.map( ( i ) => [ i.key, i.mode ] ) ) );
            } catch ( e ) {
                setError( e.message );
            } finally {
                setBusy( false );
            }
        };
        reader.onerror = () => setError( __( 'Could not read that file.', 'craftforms' ) );
        reader.readAsText( file );
    };

    const runImport = async () => {
        setBusy( true );
        setError( '' );
        try {
            const r = await api.commit( content, modes );
            setResult( r );
            const done = r.items.filter( ( i ) => i.action !== 'skipped' ).length;
            /* translators: %d: number of items */
            setAnnounce( sprintf( _n( 'Imported: %d item.', 'Imported: %d items.', done, 'craftforms' ), done ) );
        } catch ( e ) {
            setError( e.message );
        } finally {
            setBusy( false );
        }
    };

    const status = ( i ) => {
        if ( i.blocked ) {
            return i.blocked;
        }
        if ( ! i.match ) {
            return __( 'New', 'craftforms' );
        }
        return i.match.by === 'title'
            /* translators: %s: name of the item already on this site */
            ? sprintf( __( 'Same name as “%s” here', 'craftforms' ), i.match.title )
            : __( 'Already on this site', 'craftforms' );
    };
    const ACTIONS = {
        created: __( 'created', 'craftforms' ),
        copied: __( 'imported as a copy', 'craftforms' ),
        reused: __( 'already here, used as it is', 'craftforms' ),
        skipped: __( 'left out', 'craftforms' ),
        replaced: __( 'replaced; its previous version is kept as a revision', 'craftforms' ),
    };
    // What the button promises: only what is written here. "Use the one here" writes nothing.
    const importing = analysis ? analysis.items.filter( ( i ) => ! i.blocked && [ 'create', 'copy', 'replace' ].includes( modes[ i.key ] ) ).length : 0;
    const replacing = analysis ? analysis.items.filter( ( i ) => ! i.blocked && modes[ i.key ] === 'replace' ).length : 0;
    const reusing = analysis ? analysis.items.filter( ( i ) => ! i.blocked && modes[ i.key ] === 'reuse' ).length : 0;
    const made = ( result?.items || [] ).filter( ( i ) => [ 'created', 'copied' ].includes( i.action ) && i.editUrl );
    const opened = made.length === 1 ? made[ 0 ] : null;

    return (
        <Modal isOpen onClose={ close } title={ __( 'Import', 'craftforms' ) } className="craftforms-bundle-modal">
            <div>
                <p className="screen-reader-text" aria-live="polite">{ announce }</p>
                { error && <p className="craftforms-bundle__error" role="alert">{ error }</p> }
                { ! result && ! analysis && (
                    <>
                        <p>{ __( 'Choose a file exported from CraftForms: a form, a template, a flow, a catalog item or several at once. You see what it will do before anything changes.', 'craftforms' ) }</p>
                        <p className="craftforms-bundle__file">
                            <label htmlFor="craftforms-import-file">{ __( 'File to import', 'craftforms' ) }</label>
                            <input id="craftforms-import-file" type="file" accept=".html,.json,.txt" onChange={ readFile } />
                        </p>
                        { ! busy && (
                            <div className="craftforms-admin-modal__footer">
                                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" onClick={ close }>{ __( 'Cancel', 'craftforms' ) }</button>
                            </div>
                        ) }
                    </>
                ) }
                { busy && ! analysis && <p className="field-hint" role="status">{ __( 'Reading the file…', 'craftforms' ) }</p> }
                { analysis && ! result && (
                    <>
                        <h3 className="craftforms-bundle__sub" ref={ previewHeading } tabIndex={ -1 }>{ __( 'What this file will do', 'craftforms' ) }</h3>
                        <table className="craftforms-bundle__table">
                            <thead>
                                <tr>
                                    <th scope="col">{ __( 'Item', 'craftforms' ) }</th>
                                    <th scope="col">{ __( 'On this site', 'craftforms' ) }</th>
                                    <th scope="col">{ __( 'Import', 'craftforms' ) }</th>
                                </tr>
                            </thead>
                            <tbody>
                                { analysis.items.map( ( i ) => (
                                    <tr key={ i.key } className={ i.blocked ? 'is-blocked' : '' }>
                                        <td>
                                            <span className="craftforms-bundle__kind">{ i.kindLabel }</span>
                                            <strong>{ i.title }</strong>
                                        </td>
                                        <td>{ status( i ) }</td>
                                        <td>
                                            { i.blocked ? '—' : (
                                                <select className="craftforms-settings__select" value={ modes[ i.key ] } onChange={ ( e ) => setModes( { ...modes, [ i.key ]: e.target.value } ) } aria-label={ sprintf( /* translators: %s: item name */ __( 'What to do with %s', 'craftforms' ), i.title ) }>
                                                    { i.match
                                                        ? <option value="reuse">{ __( 'Use the one here', 'craftforms' ) }</option>
                                                        : <option value="create">{ __( 'Import', 'craftforms' ) }</option> }
                                                    { i.match && <option value="copy">{ __( 'Import a copy', 'craftforms' ) }</option> }
                                                    { i.canReplace && <option value="replace">{ __( 'Replace the one here', 'craftforms' ) }</option> }
                                                    <option value="skip">{ __( 'Leave out', 'craftforms' ) }</option>
                                                </select>
                                            ) }
                                        </td>
                                    </tr>
                                ) ) }
                            </tbody>
                        </table>
                        <p className="field-hint craftforms-bundle__safe">
                            { replacing
                                /* translators: %d: number of items to replace */
                                ? sprintf( _n( '%d item here will be replaced. Its current version is kept as a revision: open it and use Revisions to go back. Pages, flows and catalog items that use it keep working.', '%d items here will be replaced. Their current versions are kept as revisions: open one and use Revisions to go back. Pages, flows and catalog items that use them keep working.', replacing, 'craftforms' ), replacing )
                                : __( 'Nothing on this site is changed or overwritten: an item already here is used as it is, or imported as a copy.', 'craftforms' ) }
                            { analysis.items.some( ( i ) => i.kind === 'flow' && ! i.blocked ) && ' ' + __( 'Flows arrive as drafts: they run once you publish them.', 'craftforms' ) }
                        </p>
                        { analysis.media > 0 && (
                            <p className="field-hint">
                                { /* translators: %d: number of images and files */ }
                                { sprintf( _n( '%d image or file comes along. One already in your media library is used, not added twice.', '%d images and files come along. Those already in your media library are used, not added twice.', analysis.media, 'craftforms' ), analysis.media ) }
                            </p>
                        ) }
                        { analysis.reconnect.length > 0 && (
                            <>
                                <h3 className="craftforms-bundle__sub">{ __( 'Connected by name', 'craftforms' ) }</h3>
                                <ul className="craftforms-bundle__list">
                                    { analysis.reconnect.map( ( r, n ) => (
                                        <li key={ n }>
                                            <span className="craftforms-bundle__kind">{ r.what === 'smtp' ? __( 'SMTP server', 'craftforms' ) : __( 'Connection', 'craftforms' ) }</span>
                                            <span>{ r.title }</span>{ ' ' }
                                            <span className={ r.here ? 'craftforms-bundle__ok' : 'craftforms-bundle__missing' }>
                                                { r.here ? __( 'found here', 'craftforms' ) : __( 'not on this site: set it up, then pick it in the action', 'craftforms' ) }
                                            </span>
                                        </li>
                                    ) ) }
                                </ul>
                            </>
                        ) }
                        { analysis.warnings.length > 0 && (
                            <ul className="craftforms-bundle__warnings">
                                { analysis.warnings.map( ( w, n ) => <li key={ n }>{ w }</li> ) }
                            </ul>
                        ) }
                        { reusing > 0 && (
                            <p className="field-hint craftforms-bundle__count">
                                { /* translators: %d: number of items already on this site */ }
                                { sprintf( _n( '%d already here is used as it is.', '%d already here are used as they are.', reusing, 'craftforms' ), reusing ) }
                            </p>
                        ) }
                        <div className="craftforms-admin-modal__footer">
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" onClick={ close } disabled={ busy }>{ __( 'Cancel', 'craftforms' ) }</button>
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={ runImport } disabled={ busy || ! importing }>
                                { busy
                                    ? __( 'Importing…', 'craftforms' )
                                    : importing
                                        /* translators: %d: number of items */
                                        ? sprintf( _n( 'Import %d item', 'Import %d items', importing, 'craftforms' ), importing )
                                        : __( 'Nothing to import', 'craftforms' ) }
                            </button>
                        </div>
                    </>
                ) }
                { result && (
                    <>
                        <ul className="craftforms-bundle__list craftforms-bundle__result">
                            { result.items.map( ( i ) => (
                                <li key={ i.key }>
                                    <strong>{ i.title }</strong> { ACTIONS[ i.action ] || i.action }
                                    { i.editUrl && i.action !== 'skipped' && <> · <a href={ i.editUrl }>{ __( 'Open', 'craftforms' ) }</a></> }
                                </li>
                            ) ) }
                        </ul>
                        { result.warnings.length > 0 && (
                            <ul className="craftforms-bundle__warnings">
                                { result.warnings.map( ( w, n ) => <li key={ n }>{ w }</li> ) }
                            </ul>
                        ) }
                        <div className="craftforms-admin-modal__footer">
                            { /* One new item (a template, a flow): straight into it, as the single imports did. */ }
                            { opened && <a className="craftforms-admin-btn craftforms-admin-btn--secondary" href={ opened.editUrl }>{ __( 'Open it', 'craftforms' ) }</a> }
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={ close }>{ __( 'Done', 'craftforms' ) }</button>
                        </div>
                    </>
                ) }
            </div>
        </Modal>
    );
}

/**
 * Export all on a list (Forms, Flows): every item of the kind in one file, with what
 * they use unless unticked. The Catalog keeps its own Export all (stock, images).
 */
export function BundleExportAllModal( { isOpen, onClose, kind, title, extras = [], usesLabel = '' } ) {
    const [ uses, setUses ] = useState( true );
    // Kind-specific choices sent as `options` (Catalog: images on, stock off).
    const [ options, setOptions ] = useState( () => Object.fromEntries( extras.map( ( x ) => [ x.key, !! x.on ] ) ) );
    const [ busy, setBusy ] = useState( false );
    const [ error, setError ] = useState( '' );
    if ( ! isOpen ) {
        return null;
    }
    const download = async () => {
        setBusy( true );
        setError( '' );
        try {
            await downloadFromRest( '/craftforms/v1/export/bundle', `all-${ kind }.craftbundle.html`, { method: 'POST', data: { kind, all: true, uses, options } } );
            onClose();
        } catch ( e ) {
            setError( e.message );
        } finally {
            setBusy( false );
        }
    };
    return (
        <Modal isOpen onClose={ onClose } title={ title } className="craftforms-bundle-modal">
            <div>
                { error && <p className="craftforms-bundle__error" role="alert">{ error }</p> }
                <p>{ __( 'One file with all of them, to move to another site or keep as a backup. Import it there with Import.', 'craftforms' ) }</p>
                <label className="craftforms-bundle__uses">
                    <input type="checkbox" checked={ uses } onChange={ ( e ) => setUses( e.target.checked ) } />
                    <span>{ usesLabel || __( 'Include what they use: email and PDF templates, flows, catalog items', 'craftforms' ) }</span>
                </label>
                { extras.map( ( x ) => (
                    <label key={ x.key } className="craftforms-bundle__uses">
                        <input type="checkbox" checked={ !! options[ x.key ] } onChange={ ( e ) => setOptions( { ...options, [ x.key ]: e.target.checked } ) } />
                        <span>{ x.label }{ x.hint && <small className="field-hint craftforms-bundle__extra-hint">{ x.hint }</small> }</span>
                    </label>
                ) ) }
                <p className="field-hint">{ __( 'Passwords and keys never travel. SMTP servers and connections go by name only: connect them again on the other site.', 'craftforms' ) }</p>
                <div className="craftforms-admin-modal__footer">
                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" onClick={ onClose } disabled={ busy }>{ __( 'Cancel', 'craftforms' ) }</button>
                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={ download } disabled={ busy }>{ busy ? __( 'Preparing…', 'craftforms' ) : __( 'Download', 'craftforms' ) }</button>
                </div>
            </div>
        </Modal>
    );
}
