/**
 * Settings → Form styles (includes/class-form-styles.php, kb/craftforms/docs/form-styles.md).
 *
 * One mapping for every form: each public token takes a CSS value or one of the site's
 * own variables. Automatic (new setups): forms follow the detected theme or framework,
 * worked out on the server on each request; fields here hold only the owner's changes on
 * top, with the theme's value as the placeholder. The preview is the real front end (the theme's and framework's CSS) in a
 * frame; every change shows there at once, and each field says what its value resolves to
 * on this site, so a misspelt variable is caught before saving.
 */
import { useState, useEffect, useRef, useCallback } from '@wordpress/element';

const { __, sprintf } = wp.i18n;

/** Class mapping: element, label, what it is. Classes reach the markup when the form renders. */
const CLASS_ROWS = () => [
    [ 'button', __( 'Submit button', 'craftforms' ) ],
    [ 'button-secondary', __( 'Back and Next buttons', 'craftforms' ), __( 'In forms with steps', 'craftforms' ) ],
    [ 'input', __( 'Fields', 'craftforms' ), __( 'Text fields, text areas, dropdowns, date fields', 'craftforms' ) ],
    [ 'label', __( 'Labels', 'craftforms' ) ],
    [ 'field', __( 'Field wrapper', 'craftforms' ), __( 'A label, its field and its help', 'craftforms' ) ],
    [ 'option', __( 'Options', 'craftforms' ), __( 'Each radio button and checkbox', 'craftforms' ) ],
    [ 'help', __( 'Help popover', 'craftforms' ) ],
    [ 'error', __( 'Form error message', 'craftforms' ) ],
    [ 'steps', __( 'Step progress', 'craftforms' ) ],
    [ 'form', __( 'The form', 'craftforms' ) ],
];

const GROUPS = () => [
    {
        id: 'colors', title: __('Colours', 'craftforms'), tokens: [
            [ 'accent', __('Accent', 'craftforms'), __('Selected options, cards, step progress', 'craftforms') ],
            [ 'on-accent', __('Text on accent', 'craftforms') ],
            [ 'focus', __('Focus', 'craftforms') ],
            [ 'text', __('Field text', 'craftforms') ],
            [ 'text-muted', __('Placeholders and hints', 'craftforms') ],
            [ 'label-color', __('Labels', 'craftforms') ],
            [ 'field-bg', __('Field background', 'craftforms') ],
            [ 'border', __('Field border', 'craftforms') ],
            [ 'error', __('Error', 'craftforms') ],
            [ 'success', __('Valid', 'craftforms') ],
        ],
    },
    {
        id: 'type', title: __('Typography', 'craftforms'), tokens: [
            [ 'font-family', __('Font', 'craftforms') ],
            [ 'font-size', __('Field text size', 'craftforms') ],
            [ 'label-size', __('Label size', 'craftforms') ],
            [ 'label-weight', __('Label weight', 'craftforms') ],
            [ 'option-size', __('Options text size', 'craftforms') ],
            [ 'error-size', __('Error text size', 'craftforms') ],
        ],
    },
    {
        id: 'spacing', title: __('Spacing', 'craftforms'), tokens: [
            [ 'gap', __('Between fields', 'craftforms') ],
            [ 'field-gap', __('Label to field', 'craftforms') ],
            [ 'options-gap', __('Between options', 'craftforms') ],
            [ 'input-padding', __('Inside fields', 'craftforms') ],
        ],
    },
    {
        id: 'shape', title: __('Shape', 'craftforms'), tokens: [
            [ 'radius', __('Field corners', 'craftforms') ],
            [ 'card-radius', __('Card corners', 'craftforms') ],
            [ 'border-width', __('Border width', 'craftforms') ],
        ],
    },
    {
        id: 'button', title: __('Submit button', 'craftforms'), tokens: [
            [ 'button-bg', __('Background', 'craftforms') ],
            [ 'button-bg-hover', __('Background on hover', 'craftforms') ],
            [ 'button-text', __('Text', 'craftforms') ],
            [ 'button-radius', __('Corners', 'craftforms') ],
            [ 'button-padding', __('Padding', 'craftforms') ],
            [ 'button-font-weight', __('Weight', 'craftforms') ],
        ],
    },
];

const COLOR = new Set([ 'accent', 'on-accent', 'focus', 'text', 'text-muted', 'label-color', 'field-bg', 'border', 'error', 'success', 'button-bg', 'button-bg-hover', 'button-text' ]);

/** Custom properties a page's own stylesheets define on :root / html / body (same origin only). */
function siteVariables( doc ) {
    const names = new Set();
    const walk = ( rules ) => {
        for ( const r of rules ) {
            if ( r.cssRules && ! r.selectorText ) {
                walk( r.cssRules );
                continue;
            }
            if ( r.selectorText && /(^|,)\s*(:root|html|body)\b/.test( r.selectorText ) && r.style ) {
                for ( let i = 0; i < r.style.length; i++ ) {
                    const p = r.style[ i ];
                    if ( p.startsWith( '--' ) && ! p.startsWith( '--cf-' ) && ! p.startsWith( '--wp-admin' ) ) {
                        names.add( p );
                    }
                }
            }
        }
    };
    for ( const sheet of doc.styleSheets ) {
        try {
            walk( sheet.cssRules );
        } catch ( e ) {
            // Another origin (a font service): its rules can't be read, and hold no tokens.
        }
    }
    return [ ...names ].sort();
}

export default function FormStylesTab() {
    const apiUrl = window.craftformsAdmin?.apiUrl ?? '';
    const nonce = window.craftformsAdmin?.nonce ?? '';
    const [ state, setState ] = useState( null );
    const [ values, setValues ] = useState( {} );
    const [ saved, setSaved ] = useState( {} );
    const [ form, setForm ] = useState( 0 );
    const [ phone, setPhone ] = useState( false );
    const [ vars, setVars ] = useState( [] );
    const [ resolved, setResolved ] = useState( {} );
    const [ saving, setSaving ] = useState( false );
    const [ notice, setNotice ] = useState( '' );
    const [ error, setError ] = useState( '' );
    const [ preset, setPreset ] = useState( '' );
    const [ mode, setMode ] = useState( 'custom' );
    const [ savedMode, setSavedMode ] = useState( 'custom' );
    const [ classes, setClasses ] = useState( {} );
    const [ savedClasses, setSavedClasses ] = useState( {} );
    // Groups folded by the user, remembered in this browser.
    const [ folded, setFolded ] = useState( () => {
        try {
            return JSON.parse( window.localStorage.getItem( 'cfFormStylesFolded' ) || '[]' );
        } catch ( e ) {
            return [];
        }
    } );
    const toggleGroup = ( id ) => setFolded( ( prev ) => {
        const next = prev.includes( id ) ? prev.filter( ( x ) => x !== id ) : [ ...prev, id ];
        try {
            window.localStorage.setItem( 'cfFormStylesFolded', JSON.stringify( next ) );
        } catch ( e ) {}
        return next;
    } );
    const frame = useRef( null );

    useEffect( () => {
        fetch( `${ apiUrl }settings/form-styles`, { headers: { 'X-WP-Nonce': nonce } } )
            .then( ( r ) => ( r.ok ? r.json() : null ) )
            .then( ( res ) => {
                if ( ! res?.data ) {
                    return;
                }
                setState( res.data );
                setValues( { ...res.data.tokens } );
                setSaved( { ...res.data.tokens } );
                setMode( res.data.mode || 'custom' );
                setSavedMode( res.data.mode || 'custom' );
                setClasses( { ...( res.data.classes || {} ) } );
                setSavedClasses( { ...( res.data.classes || {} ) } );
                setForm( res.data.forms[ 0 ]?.id || 0 );
            } )
            .catch( () => setState( null ) );
    }, [ apiUrl, nonce ] );

    const auto = state?.auto || null;
    // Forms only embedded on other websites (Form_Styles::embed_only()): no theme to follow.
    const embedOnly = !! state?.embedOnly;
    const following = 'auto' === mode && !! auto;
    const own = Object.fromEntries( Object.entries( values ).filter( ( [ , v ] ) => String( v ).trim() ) );
    // What forms really get: the theme's values under the owner's own changes.
    const effectiveKey = JSON.stringify( following ? { ...auto.tokens, ...own } : own );

    // What each value comes to on the real front end: a variable the site doesn't define
    // resolves to nothing, and says so beside the field.
    const measure = useCallback( () => {
        const doc = frame.current?.contentDocument;
        if ( ! doc?.documentElement ) {
            return;
        }
        const root = doc.documentElement;
        const probe = doc.createElement( 'span' );
        probe.style.display = 'none';
        doc.body.appendChild( probe );
        const win = frame.current.contentWindow;
        const out = {};
        const effective = JSON.parse( effectiveKey );
        Object.entries( effective ).forEach( ( [ t, v ] ) => {
            if ( ! String( v ).trim() ) {
                return;
            }
            probe.style.setProperty( '--cf-probe', String( v ) );
            const raw = win.getComputedStyle( probe ).getPropertyValue( '--cf-probe' ).trim();
            if ( COLOR.has( t ) ) {
                probe.style.color = 'rgb(1, 2, 3)';
                probe.style.color = `var(--cf-probe, rgb(1, 2, 3))`;
                const c = win.getComputedStyle( probe ).color;
                out[ t ] = { ok: !! raw && c !== 'rgb(1, 2, 3)', shown: raw ? c : '' };
            } else {
                out[ t ] = { ok: !! raw, shown: raw };
            }
        } );
        probe.remove();
        // The preview follows the unsaved values at once.
        [ ...root.style ].filter( ( p ) => p.startsWith( '--cf-form-' ) ).forEach( ( p ) => root.style.removeProperty( p ) );
        Object.entries( effective ).forEach( ( [ t, v ] ) => String( v ).trim() && root.style.setProperty( `--cf-form-${ t }`, String( v ) ) );
        // The button and label rules switch on per token: tell the form script they changed.
        win.dispatchEvent( new win.Event( 'craftforms:style-tokens' ) );
        setResolved( out );
    }, [ effectiveKey ] );

    useEffect( () => {
        measure();
    }, [ measure ] );

    if ( ! state ) {
        return <div className="craftforms-settings-section-list"><p className="field-hint">{ __( 'Loading…', 'craftforms' ) }</p></div>;
    }

    const set = ( t, v ) => {
        setValues( ( prev ) => ( { ...prev, [ t ]: v } ) );
        setNotice( '' );
    };
    const ownClasses = Object.fromEntries( Object.entries( classes ).map( ( [ k, v ] ) => [ k, String( v ).trim().replace( /\s+/g, ' ' ) ] ).filter( ( [ , v ] ) => v ) );
    const classesDirty = JSON.stringify( ownClasses ) !== JSON.stringify( savedClasses );
    const dirty = mode !== savedMode || JSON.stringify( own ) !== JSON.stringify( saved ) || classesDirty;
    const autoTokens = auto?.tokens || {};
    const setFollowing = ( on ) => {
        if ( on ) {
            setMode( 'auto' );
            setValues( {} );
            setNotice( Object.keys( own ).length
                /* translators: %s: theme or framework */
                ? sprintf( __( 'Your own values are replaced by those from %s. Save to confirm.', 'craftforms' ), auto?.label || '' )
                : __( 'Save to confirm.', 'craftforms' ) );
        } else {
            // Nothing changes on the site: the theme's values become the owner's own.
            setMode( 'custom' );
            setValues( following ? { ...autoTokens, ...own } : own );
            /* translators: %s: theme or framework */
            setNotice( auto ? sprintf( __( 'The values from %s are filled in below and stay as they are when you change theme. Save to confirm.', 'craftforms' ), auto.label ) : '' );
        }
    };
    const presets = [ ...state.presets ].sort( ( a, b ) => Number( b.detected ) - Number( a.detected ) );
    const applyPreset = () => {
        const p = presets.find( ( x ) => x.id === preset );
        if ( p ) {
            setMode( 'custom' );
            setValues( { ...p.tokens } );
            setNotice( sprintf( /* translators: %s: preset name */ __( '%s filled in. Check the preview, change anything, then save.', 'craftforms' ), p.label ) );
        }
    };
    const save = async ( next = values ) => {
        setSaving( true );
        setError( '' );
        try {
            const res = await fetch( `${ apiUrl }settings/form-styles`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
                body: JSON.stringify( { tokens: next, mode, classes: ownClasses } ),
            } );
            const json = await res.json().catch( () => null );
            if ( ! res.ok || ! json?.data ) {
                throw new Error( json?.message || __( 'Couldn’t save.', 'craftforms' ) );
            }
            setSaved( { ...json.data.tokens } );
            setValues( { ...json.data.tokens } );
            setClasses( { ...( json.data.classes || {} ) } );
            setSavedClasses( { ...( json.data.classes || {} ) } );
            if ( classesDirty ) {
                frame.current?.contentWindow?.location.reload(); // classes are added by the server
            }
            setSavedMode( json.data.mode );
            setState( ( prev ) => ( { ...prev, ...json.data } ) );
            const n = Object.keys( json.data.tokens ).length;
            if ( 'auto' === json.data.mode && json.data.auto ) {
                setNotice( n
                    /* translators: %s: theme or framework */
                    ? sprintf( __( 'Saved. Forms follow %s, with your changes.', 'craftforms' ), json.data.auto.label )
                    /* translators: %s: theme or framework */
                    : sprintf( __( 'Saved. Forms follow %s.', 'craftforms' ), json.data.auto.label ) );
            } else {
                setNotice( n ? __( 'Saved. Every form on the site uses these now.', 'craftforms' ) : __( 'Cleared. Forms use their own style again.', 'craftforms' ) );
            }
        } catch ( e ) {
            setError( e.message );
        } finally {
            setSaving( false );
        }
    };
    const previewUrl = `${ state.previewUrl.replace( /([?&])form=\d*/, `$1form=${ form }` ) }`;

    return (
        <div className="craftforms-settings-section-list cf-form-styles">
            <div className="craftforms-settings-section">
                <h2 className="craftforms-settings-section__title">{ __( 'Form styles', 'craftforms' ) }</h2>
                <div className="craftforms-settings-section__body">
                    <p className="cf-fs-intro">{ embedOnly
                        ? __( 'Use your website’s colours, fonts and spacing in every embedded form. Write a value, like #1e73be, or one of your website’s CSS variables, like var(--primary): it works on the page where the form is embedded. Leave a field empty to keep the form style’s own.', 'craftforms' )
                        : __( 'Use your site’s colours, fonts and spacing in every form. Write a value, or one of your theme’s or framework’s variables, like var(--primary). Leave a field empty to keep the form style’s own.', 'craftforms' ) }</p>
                    { ! embedOnly && <>
                    <div className={ `cf-fs-auto${ following ? ' is-on' : '' }` }>
                        <label className="cf-fs-auto__switch">
                            <input type="checkbox" checked={ 'auto' === mode } disabled={ ! auto && 'auto' !== mode } onChange={ ( e ) => setFollowing( e.target.checked ) } />
                            <span>{ auto
                                /* translators: %s: theme or framework */
                                ? sprintf( __( 'Follow %s automatically', 'craftforms' ), auto.label )
                                : __( 'Follow your theme automatically', 'craftforms' ) }</span>
                        </label>
                        <p className="field-hint">{ ! auto
                            ? __( 'No theme or framework CraftForms knows is active, so forms keep their own style. Supported: Bricks, Blocksy, Kadence, Divi, Elementor, Core Framework, Automatic.css and block themes.', 'craftforms' )
                            : following
                                /* translators: %s: theme or framework */
                                ? sprintf( __( 'Forms use the colours, fields and buttons from %s, and switch by themselves if you change theme. Change any field below to make it your own.', 'craftforms' ), auto.label )
                                : __( 'Off: forms use the values below, whatever theme the site runs.', 'craftforms' ) }</p>
                    </div>
                    <div className="cf-fs-preset">
                        <label htmlFor="cf-fs-preset">{ __( 'Start from', 'craftforms' ) }</label>
                        <select id="cf-fs-preset" value={ preset } onChange={ ( e ) => setPreset( e.target.value ) }>
                            <option value="">{ __( 'Choose a theme or framework…', 'craftforms' ) }</option>
                            { presets.map( ( p ) => <option key={ p.id } value={ p.id }>{ p.detected ? sprintf( /* translators: %s: theme or framework */ __( '%s (on this site)', 'craftforms' ), p.label ) : p.label }</option> ) }
                        </select>
                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" disabled={ ! preset } onClick={ applyPreset }>{ __( 'Fill in', 'craftforms' ) }</button>
                    </div>
                    <p className="field-hint">{ __( 'Bricks, Elementor and Divi users can also set these per form, on the CraftForms element. Bricks Style Manager and other framework variables show up as suggestions in each field.', 'craftforms' ) }</p>
                    </> }
                    { Object.keys( state.fromCode || {} ).length > 0 && (
                        <p className="field-hint">
                            { /* translators: %s: list of settings */ }
                            { sprintf( __( 'Set in code (the craftforms_form_style_tokens filter), on top of this page: %s', 'craftforms' ), Object.entries( state.fromCode ).map( ( [ t, v ] ) => `${ t } = ${ v }` ).join( ', ' ) ) }
                        </p>
                    ) }
                </div>
            </div>

            <div className="cf-fs-layout">
                <div className="cf-fs-groups">
                    <datalist id="cf-fs-vars">{ vars.map( ( v ) => <option key={ v } value={ `var(${ v })` } /> ) }</datalist>
                    { GROUPS().map( ( g ) => {
                        const open = ! folded.includes( g.id );
                        const count = g.tokens.filter( ( [ t ] ) => String( values[ t ] || '' ).trim() || ( following && autoTokens[ t ] ) ).length;
                        return (
                        <section className={ `craftforms-settings-section cf-fs-group${ open ? '' : ' is-folded' }` } key={ g.id }>
                            <h3 className="craftforms-settings-section__title cf-fs-group__title">
                                <button type="button" aria-expanded={ open } aria-controls={ `cf-fs-g-${ g.id }` } onClick={ () => toggleGroup( g.id ) }>
                                    <span>{ g.title }</span>
                                    { count > 0 && <span className="cf-fs-group__count">{ /* translators: %d: number of settings filled in */ sprintf( __( '%d set', 'craftforms' ), count ) }</span> }
                                    <span className="cf-fs-group__chevron" aria-hidden="true" />
                                </button>
                            </h3>
                            <div className="craftforms-settings-section__body" id={ `cf-fs-g-${ g.id }` } hidden={ ! open }>
                                { g.tokens.map( ( [ t, label, hint ] ) => {
                                    const r = resolved[ t ];
                                    const v = values[ t ] || '';
                                    const inherited = following && ! String( v ).trim() ? ( autoTokens[ t ] || '' ) : '';
                                    const shownValue = v || inherited;
                                    return (
                                        <div className="cf-fs-row" key={ t }>
                                            <label htmlFor={ `cf-fs-${ t }` }>{ label }{ hint && <span className="field-hint">{ hint }</span> }</label>
                                            <div className="cf-fs-input">
                                                { COLOR.has( t ) && <span className="cf-fs-swatch" style={ { background: r?.ok ? r.shown : 'transparent' } } aria-hidden="true" /> }
                                                <input id={ `cf-fs-${ t }` } type="text" list="cf-fs-vars" value={ v } onChange={ ( e ) => set( t, e.target.value ) } placeholder={ inherited || __( 'Form style’s own', 'craftforms' ) } spellCheck="false" autoComplete="off" aria-describedby={ `cf-fs-${ t }-is` } />
                                            </div>
                                            <span id={ `cf-fs-${ t }-is` } className={ `cf-fs-is${ shownValue && r && ! r.ok ? ' is-bad' : '' }` } aria-live="polite">
                                                { inherited && <span className="cf-fs-from">{ /* translators: %s: theme or framework */ sprintf( __( 'From %s', 'craftforms' ), auto.label ) } </span> }
                                                { following && v && autoTokens[ t ] && <button type="button" className="button-link cf-fs-reset" onClick={ () => set( t, '' ) }>{ /* translators: %s: theme or framework */ sprintf( __( 'Back to %s', 'craftforms' ), auto.label ) }</button> }
                                                { shownValue && r && ( r.ok
                                                    /* translators: %s: the value it comes to */
                                                    ? ( r.shown && r.shown !== shownValue ? sprintf( __( '= %s', 'craftforms' ), r.shown ) : '' )
                                                    : ( embedOnly
                                                        ? __( 'Not shown in this preview: it comes from the page where the form is embedded.', 'craftforms' )
                                                        : __( 'Not found on your site: the form style’s own is used.', 'craftforms' ) ) ) }
                                            </span>
                                        </div>
                                    );
                                } ) }
                            </div>
                        </section>
                        );
                    } ) }
                    <ClassesGroup
                        rows={ CLASS_ROWS() }
                        classes={ classes }
                        fromCode={ state.classesFromCode || {} }
                        presets={ presets.filter( ( p ) => p.classes ) }
                        embedOnly={ embedOnly }
                        open={ ! folded.includes( 'classes' ) }
                        onToggle={ () => toggleGroup( 'classes' ) }
                        onChange={ ( k, v ) => { setClasses( ( prev ) => ( { ...prev, [ k ]: v } ) ); setNotice( '' ); } }
                        onPreset={ ( p ) => { setClasses( ( prev ) => ( { ...prev, ...p.classes } ) ); setNotice( sprintf( /* translators: %s: theme or framework */ __( '%s button classes filled in. Save to see them in the preview.', 'craftforms' ), p.label ) ); } }
                    />
                    <div className="craftforms-settings__footer">
                        { error && <span className="craftforms-settings__error">{ error }</span> }
                        { notice && <span className="craftforms-settings__saved-notice">{ notice }</span> }
                        { Object.keys( saved ).length > 0 && 'auto' === savedMode && auto && <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" disabled={ saving || 'auto' !== mode } onClick={ () => save( {} ) }>{ /* translators: %s: theme or framework */ sprintf( __( 'Reset all to %s', 'craftforms' ), auto.label ) }</button> }
                        { Object.keys( saved ).length > 0 && 'custom' === savedMode && <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" disabled={ saving } onClick={ () => save( {} ) }>{ __( 'Clear all', 'craftforms' ) }</button> }
                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={ saving || ! dirty } onClick={ () => save() }>{ saving ? __( 'Saving…', 'craftforms' ) : __( 'Save', 'craftforms' ) }</button>
                    </div>
                </div>

                <div className="cf-fs-preview">
                    <div className="cf-fs-preview-bar">
                        <label htmlFor="cf-fs-form" className="screen-reader-text">{ __( 'Form to preview', 'craftforms' ) }</label>
                        <select id="cf-fs-form" value={ form } onChange={ ( e ) => setForm( Number( e.target.value ) ) }>
                            { state.forms.map( ( f ) => <option key={ f.id } value={ f.id }>{ f.title }</option> ) }
                        </select>
                        <div className="cf-fs-width" role="group" aria-label={ __( 'Preview width', 'craftforms' ) }>
                            <button type="button" aria-pressed={ ! phone } onClick={ () => setPhone( false ) }>{ __( 'Desktop', 'craftforms' ) }</button>
                            <button type="button" aria-pressed={ phone } onClick={ () => setPhone( true ) }>{ __( 'Phone', 'craftforms' ) }</button>
                        </div>
                    </div>
                    <div className="cf-fs-browser">
                    <div className="cf-fs-browser__bar" aria-hidden="true">
                        <span className="cf-fs-browser__dots"><i /><i /><i /></span>
                        <span className="cf-fs-browser__url">{ ( () => {
                            try {
                                return new URL( state.previewUrl, window.location.href ).host;
                            } catch ( e ) {
                                return '';
                            }
                        } )() }</span>
                    </div>
                    <div className={ `cf-fs-frame${ phone ? ' is-phone' : '' }` }>
                        <iframe
                            ref={ frame }
                            src={ previewUrl }
                            title={ __( 'Preview: a form on your site', 'craftforms' ) }
                            onLoad={ () => {
                                const doc = frame.current?.contentDocument;
                                if ( doc ) {
                                    setVars( siteVariables( doc ) );
                                }
                                measure();
                            } }
                        />
                    </div>
                    </div>
                    <p className="field-hint">{ embedOnly
                        ? __( 'A plain page: your website’s own variables and classes apply only where the form is embedded. Changes show here before you save.', 'craftforms' )
                        : __( 'Your site’s own page, with your theme’s styles. Changes show here before you save.', 'craftforms' ) }</p>
                </div>
            </div>
        </div>
    );
}

/**
 * Classes per element: a site's own (`btn--primary`, `bricks-button`) added to the form's
 * markup, on top of the variables above. Shown in the preview once saved.
 */
function ClassesGroup( { rows, classes, fromCode, presets, embedOnly, open, onToggle, onChange, onPreset } ) {
    const count = rows.filter( ( [ k ] ) => String( classes[ k ] || '' ).trim() ).length;
    return (
        <section className={ `craftforms-settings-section cf-fs-group${ open ? '' : ' is-folded' }` }>
            <h3 className="craftforms-settings-section__title cf-fs-group__title">
                <button type="button" aria-expanded={ open } aria-controls="cf-fs-g-classes" onClick={ onToggle }>
                    <span>{ __( 'Classes', 'craftforms' ) }</span>
                    { count > 0 && <span className="cf-fs-group__count">{ /* translators: %d: number of settings filled in */ sprintf( __( '%d set', 'craftforms' ), count ) }</span> }
                    <span className="cf-fs-group__chevron" aria-hidden="true" />
                </button>
            </h3>
            <div className="craftforms-settings-section__body" id="cf-fs-g-classes" hidden={ ! open }>
                <p className="field-hint cf-fs-classes-intro">{ embedOnly
                    ? __( 'Your website’s own classes, like its button class, added to the form’s markup: your website’s CSS styles them where the form is embedded. Separate several with spaces.', 'craftforms' )
                    : __( 'Your framework’s own classes, added to the form’s markup. Separate several with spaces. They show in the preview once saved.', 'craftforms' ) }</p>
                { presets.length > 0 && (
                    <p className="cf-fs-classes-presets">
                        { presets.map( ( p ) => (
                            <button key={ p.id } type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={ () => onPreset( p ) }>
                                { /* translators: %s: theme or framework */ sprintf( __( 'Use %s button classes', 'craftforms' ), p.label ) }
                            </button>
                        ) ) }
                    </p>
                ) }
                { rows.map( ( [ k, label, hint ] ) => (
                    <div className="cf-fs-row" key={ k }>
                        <label htmlFor={ `cf-fs-c-${ k }` }>{ label }{ hint && <span className="field-hint">{ hint }</span> }</label>
                        <div className="cf-fs-input">
                            <input id={ `cf-fs-c-${ k }` } type="text" value={ classes[ k ] || '' } onChange={ ( e ) => onChange( k, e.target.value ) } placeholder={ fromCode[ k ] || '' } spellCheck="false" autoComplete="off" />
                        </div>
                        <span className="cf-fs-is">{ fromCode[ k ] ? /* translators: %s: class names */ sprintf( __( 'From code: %s', 'craftforms' ), fromCode[ k ] ) : '' }</span>
                    </div>
                ) ) }
            </div>
        </section>
    );
}
