/**
 * List view for admin tables on narrow screens.
 *
 * Below 800px every `.craftforms-admin-table` is restyled as a stacked list
 * (see general.css, "TABLE LIST VIEW"). CSS can't read a header's text into
 * its cells, so this module copies each column header onto its cells as
 * `data-label`, and marks the row's roles the list layout needs:
 *   data-cf-role="select"  – the bulk checkbox, kept beside the heading
 *   data-cf-role="primary" – the row's heading line (title / name / ref, or
 *                            the column whose th has data-cf-primary)
 *   data-cf-role="actions" – row actions, kept together at the bottom
 *
 * One mechanism for every table: tables render their own markup (react-table
 * or hand-written), and a MutationObserver labels whatever is in the DOM.
 * Imported for its side effect by each admin entry point.
 */
const { __ } = wp.i18n;

const TABLE_SELECTOR = 'table.craftforms-admin-table';

// Column ids (from `craftforms-admin-table__col--{id}`) that make the best
// row heading, in order of preference.
const PRIMARY_IDS = [ 'title', 'name', 'ref', 'subject' ];

const colId = ( th ) => {
    const match = ( th.className || '' ).match( /craftforms-admin-table__col--([a-z_]+)/ );
    return match ? match[ 1 ] : '';
};

const headerText = ( th ) => {
    if ( ! th ) {
        return '';
    }
    // Screen-reader-only spans (sort hints) and controls are not the label.
    const clone = th.cloneNode( true );
    clone.querySelectorAll( '.screen-reader-text, input, button svg' ).forEach( ( el ) => el.remove() );
    return ( clone.textContent || '' ).replace( /\s+/g, ' ' ).trim();
};

const isSelectColumn = ( th ) =>
    !! th && ( !! th.querySelector( 'input[type="checkbox"]' )
        || /__col--select|__select\b|craftforms-files-table__select/.test( th.className || '' ) );

const isActionsColumn = ( th, index, count ) => {
    if ( ! th ) {
        return false;
    }
    const cls = th.className || '';
    if ( /__col--actions\b|__actions\b/.test( cls ) ) {
        return true;
    }
    const text = headerText( th );
    if ( text && text === __( 'Actions', 'craftforms' ) ) {
        return true;
    }
    // An unlabelled last column holds row buttons.
    return ! text && index === count - 1 && ! isSelectColumn( th );
};

const labelTable = ( table ) => {
    const headRow = table.tHead && table.tHead.rows[ table.tHead.rows.length - 1 ];
    if ( ! headRow ) {
        return;
    }
    const ths = Array.from( headRow.cells );
    const count = ths.length;

    const roles = ths.map( ( th, i ) => {
        if ( isSelectColumn( th ) ) {
            return 'select';
        }
        if ( isActionsColumn( th, i, count ) ) {
            return 'actions';
        }
        return '';
    } );

    // A table can name its heading column outright (data-cf-primary on the th).
    let primary = ths.findIndex( ( th ) => th.hasAttribute( 'data-cf-primary' ) );
    for ( const id of primary === -1 ? PRIMARY_IDS : [] ) {
        primary = ths.findIndex( ( th ) => colId( th ) === id );
        if ( primary !== -1 ) {
            break;
        }
    }
    if ( primary === -1 ) {
        primary = ths.findIndex( ( th, i ) => ! roles[ i ] && colId( th ) !== 'id' );
    }
    if ( primary === -1 ) {
        primary = roles.findIndex( ( r ) => ! r );
    }
    if ( primary !== -1 ) {
        roles[ primary ] = 'primary';
    }

    const labels = ths.map( headerText );
    table.classList.add( 'craftforms-admin-table--listable' );

    Array.from( table.tBodies ).forEach( ( tbody ) => {
        Array.from( tbody.rows ).forEach( ( row ) => {
            const cells = Array.from( row.cells );
            // Full-width rows (empty state, expanded details) stay as they are.
            if ( cells.length === 1 && cells[ 0 ].colSpan > 1 ) {
                cells[ 0 ].setAttribute( 'data-cf-role', 'full' );
                return;
            }
            let col = 0;
            cells.forEach( ( cell ) => {
                const label = labels[ col ] || '';
                const role = roles[ col ] || '';
                if ( cell.getAttribute( 'data-label' ) !== label ) {
                    cell.setAttribute( 'data-label', label );
                }
                if ( ( cell.getAttribute( 'data-cf-role' ) || '' ) !== role ) {
                    if ( role ) {
                        cell.setAttribute( 'data-cf-role', role );
                    } else {
                        cell.removeAttribute( 'data-cf-role' );
                    }
                }
                col += cell.colSpan || 1;
            } );
        } );
    } );
};

const labelAll = () => {
    document.querySelectorAll( TABLE_SELECTOR ).forEach( labelTable );
};

let scheduled = false;
const schedule = () => {
    if ( scheduled ) {
        return;
    }
    scheduled = true;
    window.requestAnimationFrame( () => {
        scheduled = false;
        labelAll();
    } );
};

const start = () => {
    labelAll();
    // Our own attribute writes don't trigger it (childList only).
    new window.MutationObserver( schedule ).observe( document.body, { childList: true, subtree: true, characterData: true } );
};

if ( typeof window !== 'undefined' && ! window.__craftformsResponsiveTables ) {
    window.__craftformsResponsiveTables = true;
    if ( document.readyState === 'loading' ) {
        document.addEventListener( 'DOMContentLoaded', start );
    } else {
        start();
    }
}
