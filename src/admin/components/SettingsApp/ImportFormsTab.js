import { useState, useEffect, useCallback } from '@wordpress/element';
import Modal from '../Modal';
import { PLUGINS, formsInFile, isEntriesFile } from './importFormats';

const { __, sprintf, _n } = wp.i18n;

const apiUrl = window.craftformsAdmin?.apiUrl ?? '';
const nonce  = window.craftformsAdmin?.nonce ?? '';

function restUrl( path ) {
    const base = ( apiUrl || '' ).replace( /\/$/, '' );
    if ( base.includes( 'rest_route=' ) ) {
        const [ route, query ] = path.split( '?' );
        return base + route + ( query ? '&' + query : '' );
    }
    return base + path;
}

function api( path, body ) {
    return fetch( restUrl( path ), {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
        body: body ? JSON.stringify( body ) : undefined,
    } ).then( async ( r ) => {
        const json = await r.json().catch( () => ( {} ) );
        if ( ! r.ok ) throw new Error( json.message || `HTTP ${ r.status }` );
        return json;
    } );
}

function readJsonFile( file ) {
    return new Promise( ( resolve, reject ) => {
        const reader = new FileReader();
        reader.onload = () => {
            try {
                resolve( JSON.parse( reader.result ) );
            } catch ( e ) {
                reject( new Error( __( 'This file is not a JSON export.', 'craftforms' ) ) );
            }
        };
        reader.onerror = () => reject( reader.error );
        reader.readAsText( file );
    } );
}

const LEVELS = {
    redo:    __( 'To do by hand', 'craftforms' ),
    lost:    __( 'Not moved', 'craftforms' ),
    changed: __( 'Works differently', 'craftforms' ),
    info:    __( 'Good to know', 'craftforms' ),
};

const ACTION_NAMES = {
    save_submission: __( 'save the entry', 'craftforms' ),
    send_email: __( 'email', 'craftforms' ),
    webhook: __( 'webhook', 'craftforms' ),
};
const actionName = ( type ) => ACTION_NAMES[ type ]
    || ( type.startsWith( 'integration_' ) ? type.slice( 12 ).replace( /^fluentcrm$/, 'FluentCRM' ) : type );

/** The report of one form: what was converted and what needs a look. */
function Report( { report } ) {
    const byLevel = Object.keys( LEVELS )
        .map( ( level ) => [ level, report.notes.filter( ( n ) => n.level === level ) ] )
        .filter( ( [ , notes ] ) => notes.length );
    return (
        <div className="craftforms-import-report">
            <p>
                { sprintf(
                    /* translators: 1: fields, 2: steps, 3: condition rules */
                    __( '%1$d fields, %2$d step(s), %3$d show/hide rule(s).', 'craftforms' ),
                    report.fields.length, report.steps, report.rules
                ) }
                { ' ' }
                { __( 'After submit:', 'craftforms' ) } { report.actions.map( actionName ).join( ', ' ) || '—' }.
            </p>
            { report.existing_form_id > 0 && (
                <p className="field-hint">{ __( 'Converted before: converting again updates that form.', 'craftforms' ) }</p>
            ) }
            { byLevel.map( ( [ level, notes ] ) => (
                <div key={ level }>
                    <h3>{ LEVELS[ level ] } ({ notes.length })</h3>
                    <ul className="craftforms-cpo-warnings">
                        { notes.map( ( n, i ) => (
                            <li key={ i }><strong>{ n.where }:</strong> { n.message }</li>
                        ) ) }
                    </ul>
                </div>
            ) ) }
        </div>
    );
}

/**
 * Settings → Import forms. Forms of other plugins on this site (or from their export
 * files) become CraftForms forms: fields, steps, conditions, emails and integrations,
 * optionally with their entries. The source plugin's data is never changed.
 */
function ImportFormsTab() {
    // A host whose sites can't run other form plugins (CraftForms Cloud) turns this
    // off: only the export-file import applies there. wp_localize_script sends
    // false as "", absent means on.
    const fromSite = window.craftformsAdmin?.importFromSite === undefined ? true : !! window.craftformsAdmin.importFromSite;
    const [ sources, setSources ]     = useState( null );
    const [ error, setError ]         = useState( '' );
    const [ busy, setBusy ]           = useState( '' );       // key of the running action
    const [ withEntries, setWithEntries ] = useState( true );
    // Off by default: on a copy of a live site, reused keys would post into the live chat.
    const [ reuseKeys, setReuseKeys ] = useState( false );
    const [ report, setReport ]       = useState( null );     // { title, report }
    const [ done, setDone ]           = useState( {} );       // key -> result
    const [ fileForms, setFileForms ] = useState( [] );       // forms read from an export file
    const [ fileEntries, setFileEntries ] = useState( null );
    const [ embeds, setEmbeds ]       = useState( [] );
    const [ swappedIds, setSwappedIds ] = useState( [] );

    const load = useCallback( () => {
        api( '/converters' ).then( setSources ).catch( ( e ) => setError( e.message ) );
        Promise.all( PLUGINS.map( ( plugin ) => api( `/converters/${ plugin }/embeds` )
            .then( ( res ) => ( { plugin, res } ) )
            .catch( () => ( { plugin, res: { rows: [], swapped: [] } } ) ) ) )
            .then( ( all ) => {
                setEmbeds( all.flatMap( ( { plugin, res } ) => ( res.rows || [] ).map( ( row ) => ( { ...row, plugin } ) ) ) );
                setSwappedIds( [ ...new Set( all.flatMap( ( { res } ) => res.swapped || [] ) ) ] );
            } );
    }, [] );
    useEffect( load, [ load ] );

    // One call, or several in order (embeds of every plugin): calls = [ [ path, body ], … ].
    const run = ( key, path, body, onDone, calls = null ) => {
        setBusy( key );
        setError( '' );
        const request = calls
            ? calls.reduce( ( p, [ cPath, cBody ] ) => p.then( () => api( cPath, cBody ) ), Promise.resolve() )
            : api( path, body );
        return request
            .then( ( res ) => { onDone( res ); } )
            .catch( ( e ) => setError( e.message ) )
            .finally( () => setBusy( '' ) );
    };

    const analyze = ( plugin, key, body, title ) => run( key, `/converters/${ plugin }/analyze`, body, ( res ) => setReport( { title, report: res } ) );
    const convert = ( plugin, key, body ) => run( key, `/converters/${ plugin }/convert`, { ...body, entries: withEntries, reuseKeys, entriesFile: fileEntries || undefined }, ( res ) => {
        setDone( ( d ) => ( { ...d, [ key ]: res } ) );
        load();
    } );

    const onFormsFile = ( e ) => {
        const file = e.target.files?.[ 0 ];
        if ( ! file ) return;
        readJsonFile( file ).then( ( data ) => {
            const forms = formsInFile( data );
            if ( ! forms.length && isEntriesFile( data ) ) {
                throw new Error( __( 'This is an entries export. Choose the forms export here, and this file under “Entries file”.', 'craftforms' ) );
            }
            if ( ! forms.length ) throw new Error( __( 'No forms in this file. Use the plugin\'s own form export: Fluent Forms → Tools → Export Forms, Gravity Forms → Import/Export → Export Forms, WPForms → Tools → Export, or WS Form → Forms → Export.', 'craftforms' ) );
            setFileForms( forms );
            setError( '' );
        } ).catch( ( err ) => setError( err.message ) );
    };
    const onEntriesFile = ( e ) => {
        const file = e.target.files?.[ 0 ];
        if ( ! file ) return;
        readJsonFile( file ).then( ( data ) => setFileEntries( Array.isArray( data ) ? data : null ) ).catch( ( err ) => setError( err.message ) );
    };

    const convertedResult = ( key, formId ) => {
        const res = done[ key ];
        if ( res ) {
            return (
                <span>
                    <a href={ res.edit_url }>{ res.action === 'created' ? __( 'Created', 'craftforms' ) : __( 'Updated', 'craftforms' ) } →</a>
                    { res.entries && ! res.entries.error && (
                        <> · { sprintf( _n( '%d entry copied', '%d entries copied', res.entries.imported, 'craftforms' ), res.entries.imported ) }</>
                    ) }
                    { ' · ' }
                    <button type="button" className="craftforms-cpo-notes-btn" onClick={ () => setReport( { title: __( 'Report', 'craftforms' ), report: { ...res, fields: [], steps: 0, rules: 0, actions: [] } } ) }>
                        { sprintf( _n( '%d note', '%d notes', res.notes.length, 'craftforms' ), res.notes.length ) }
                    </button>
                </span>
            );
        }
        return formId ? <a href={ `post.php?post=${ formId }&action=edit` }>{ __( 'Converted', 'craftforms' ) } →</a> : <span className="field-hint">—</span>;
    };

    const actions = ( plugin, key, body, title, formId ) => (
        <>
            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary craftforms-admin-btn--sm" disabled={ !! busy } onClick={ () => analyze( plugin, key + ':a', body, title ) }>
                { busy === key + ':a' ? __( 'Checking…', 'craftforms' ) : __( 'Check', 'craftforms' ) }
            </button>
            { ' ' }
            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm" disabled={ !! busy } onClick={ () => convert( plugin, key, body ) }>
                { busy === key ? __( 'Converting…', 'craftforms' ) : ( formId ? __( 'Convert again', 'craftforms' ) : __( 'Convert', 'craftforms' ) ) }
            </button>
        </>
    );

    const pending = embeds.filter( ( row ) => row.embeds.some( ( e ) => e.form_id ) );

    return (
        <div className="craftforms-settings-section-list">
            <div className="craftforms-settings-section">
                <h2 className="craftforms-settings-section__title">{ __( 'Import Forms', 'craftforms' ) }</h2>
                <div className="craftforms-settings-section__body">
                    <div className="craftforms-settings__embed-notice">
                        { __( 'Turn forms made with another form plugin into CraftForms forms: fields, steps, show/hide rules, emails and integrations. Check a form first to see what moves and what needs a look. The other plugin\'s forms and entries are never changed, and converting again updates the same CraftForms form.', 'craftforms' ) }
                    </div>
                    { error && <p className="craftforms-settings__error">{ error }</p> }
                    <label className="craftforms-import-forms__entries">
                        <input type="checkbox" checked={ withEntries } onChange={ ( e ) => setWithEntries( e.target.checked ) } />
                        { ' ' }{ __( 'Copy the entries too (already copied ones are skipped)', 'craftforms' ) }
                    </label>
                    { fromSite && <label className="craftforms-import-forms__entries">
                        <input type="checkbox" checked={ reuseKeys } onChange={ ( e ) => setReuseKeys( e.target.checked ) } />
                        { ' ' }{ __( 'Bring over the keys: reuse the Telegram bot and Notion connection set up in the other plugin on this site', 'craftforms' ) }
                        <span className="craftforms-import-forms__hint">{ __( 'Leave this off on a copy of a live site, or test entries will reach the live chat and Notion.', 'craftforms' ) }</span>
                    </label> }

                    { fromSite && sources === null && <p>{ __( 'Looking for forms…', 'craftforms' ) }</p> }
                    { fromSite && sources && ! sources.some( ( src ) => src.forms.length ) && (
                        <p className="field-hint">{ sprintf( __( 'No forms from %s on this site. You can still convert an export file below.', 'craftforms' ), sources.map( ( src ) => src.title ).join( ', ' ) ) }</p>
                    ) }
                    { sources && sources.filter( ( src ) => src.forms.length ).map( ( src ) => (
                        <div key={ src.plugin }>
                            <h3>{ src.title }</h3>
                            { src.forms.length === 0
                                ? <p className="field-hint">{ sprintf( __( 'No %s forms on this site. You can still convert an export file below.', 'craftforms' ), src.title ) }</p>
                                : (
                                    <div className="craftforms-cpo-table-scroll">
                                        <table className="craftforms-admin-table">
                                            <thead>
                                                <tr>
                                                    <th>{ __( 'Form', 'craftforms' ) }</th>
                                                    <th>{ __( 'Fields', 'craftforms' ) }</th>
                                                    <th>{ __( 'Entries', 'craftforms' ) }</th>
                                                    <th>{ __( 'CraftForms', 'craftforms' ) }</th>
                                                    <th></th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                { src.forms.map( ( f ) => {
                                                    const key = `${ src.plugin }:${ f.id }`;
                                                    return (
                                                        <tr key={ key }>
                                                            <td>{ f.title } { f.status !== 'published' && <span className="field-hint">({ f.status })</span> }</td>
                                                            <td>{ f.fields }</td>
                                                            <td>{ f.entries }</td>
                                                            <td>{ convertedResult( key, f.converted_form_id ) }</td>
                                                            <td>{ actions( src.plugin, key, { id: f.id }, f.title, f.converted_form_id ) }</td>
                                                        </tr>
                                                    );
                                                } ) }
                                            </tbody>
                                        </table>
                                    </div>
                                ) }
                        </div>
                    ) ) }
                </div>
            </div>

            <div className="craftforms-settings-section">
                <h2 className="craftforms-settings-section__title">{ __( 'From an export file', 'craftforms' ) }</h2>
                <div className="craftforms-settings-section__body">
                    <p>{ __( 'Moving from another site? Export the forms there and choose the file here: Fluent Forms → Tools → Export Forms, Gravity Forms → Import/Export → Export Forms, WPForms → Tools → Export, or WS Form → Forms → Export. For Fluent Forms entries, add its entries export too.', 'craftforms' ) }</p>
                    <p>
                        <label>{ __( 'Forms file', 'craftforms' ) } <input type="file" accept=".json,application/json" onChange={ onFormsFile } /></label>
                        { ' ' }
                        <label>{ __( 'Entries file (optional)', 'craftforms' ) } <input type="file" accept=".json,application/json" onChange={ onEntriesFile } /></label>
                    </p>
                    { fileForms.length > 0 && (
                        <table className="craftforms-admin-table">
                            <tbody>
                                { fileForms.map( ( f, i ) => {
                                    const key = `file:${ i }`;
                                    const source = ( sources || [] ).find( ( src ) => src.plugin === f.plugin );
                                    return (
                                        <tr key={ key }>
                                            <td>{ f.title } <span className="field-hint">{ source ? source.title : f.plugin }</span></td>
                                            <td>{ convertedResult( key, 0 ) }</td>
                                            <td>{ actions( f.plugin, key, { form: f.form }, f.title, 0 ) }</td>
                                        </tr>
                                    );
                                } ) }
                            </tbody>
                        </table>
                    ) }
                </div>
            </div>

            { fromSite && <div className="craftforms-settings-section">
                <h2 className="craftforms-settings-section__title">{ __( 'Replace on your pages', 'craftforms' ) }</h2>
                <div className="craftforms-settings-section__body">
                    { embeds.length === 0
                        ? <p className="field-hint">{ __( 'No pages show a form from another form plugin.', 'craftforms' ) }</p>
                        : (
                            <>
                                <p>{ __( 'These pages, patterns and templates show a form you converted. Replace swaps it for the CraftForms form; Undo puts the page back exactly as it was.', 'craftforms' ) }</p>
                                <table className="craftforms-admin-table">
                                    <thead>
                                        <tr><th>{ __( 'Where', 'craftforms' ) }</th><th>{ __( 'Form', 'craftforms' ) }</th></tr>
                                    </thead>
                                    <tbody>
                                        { embeds.map( ( row ) => (
                                            <tr key={ `${ row.plugin }:${ row.post_id }` }>
                                                <td><a href={ row.edit_url }>{ row.title || `#${ row.post_id }` }</a> <span className="field-hint">{ row.type }</span></td>
                                                <td>{ row.embeds.map( ( e ) => ( e.form_id ? `#${ e.source_id } → #${ e.form_id }` : `#${ e.source_id } (${ __( 'not converted', 'craftforms' ) })` ) ).join( ', ' ) }</td>
                                            </tr>
                                        ) ) }
                                    </tbody>
                                </table>
                            </>
                        ) }
                    <p>
                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={ !! busy || ! pending.length } onClick={ () => run( 'swap', null, null, load, [ ...new Set( pending.map( ( row ) => row.plugin ) ) ].map( ( plugin ) => [ `/converters/${ plugin }/embeds`, { action: 'swap' } ] ) ) }>
                            { sprintf( _n( 'Replace on %d page', 'Replace on %d pages', pending.length, 'craftforms' ), pending.length ) }
                        </button>
                        { ' ' }
                        { swappedIds.length > 0 ? (
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" disabled={ !! busy } onClick={ () => run( 'undo', null, null, load, PLUGINS.map( ( plugin ) => [ `/converters/${ plugin }/embeds`, { action: 'undo' } ] ) ) }>
                                { sprintf( _n( 'Undo on %d page', 'Undo on %d pages', swappedIds.length, 'craftforms' ), swappedIds.length ) }
                            </button>
                        ) : null }
                    </p>
                </div>
            </div> }

            <Modal isOpen={ !! report } onClose={ () => setReport( null ) } title={ report ? report.title : '' } className="craftforms-cpo-notes-modal">
                { report && <Report report={ report.report } /> }
            </Modal>
        </div>
    );
}

export default ImportFormsTab;
