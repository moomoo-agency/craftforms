/**
 * Export files of the form plugins the converters read (Settings → Import Forms).
 * No WordPress here, so it is unit-tested on its own (test/importFormats.test.js).
 */

/** Source plugins the converters know, for the export-file reader and embeds. */
export const PLUGINS = [ 'fluentform', 'gravityforms', 'wpforms' ];

/**
 * The forms in an export file, each with the plugin it came from:
 *   Fluent Forms  [ { form_fields, … } ]
 *   Gravity Forms { "0": { fields: [ { type } ], title }, …, "version": "…" }
 *   WPForms       [ { fields: { "1": { type } }, settings: { form_title } } ]
 */
export function formsInFile( data ) {
    const list = Array.isArray( data ) ? data : ( data && typeof data === 'object' ? Object.keys( data ).filter( ( k ) => k !== 'version' ).map( ( k ) => data[ k ] ) : [] );
    const out = [];
    list.forEach( ( f ) => {
        if ( ! f || typeof f !== 'object' ) return;
        if ( f.form_fields ) {
            out.push( { plugin: 'fluentform', title: f.title || '', form: f } );
        } else if ( Array.isArray( f.fields ) && 'title' in f ) {
            out.push( { plugin: 'gravityforms', title: f.title || '', form: f } );
        } else if ( f.fields && typeof f.fields === 'object' && f.settings ) {
            out.push( { plugin: 'wpforms', title: f.settings.form_title || '', form: f } );
        }
    } );
    return out;
}

/** An entries export (Fluent Forms, WPForms) chosen where the forms file goes. */
export function isEntriesFile( data ) {
    return Array.isArray( data ) && !! data[ 0 ] && typeof data[ 0 ] === 'object' && ( 'response' in data[ 0 ] || 'form_id' in data[ 0 ] || 'entry_id' in data[ 0 ] );
}
