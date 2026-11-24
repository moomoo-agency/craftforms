/**
 * Filters over one form's fields (owner, 2026-11-03): "Phone has an answer", "Arrival
 * on or after 1 June", "Room is Sea view". Shown under a list's own controls once a
 * form is picked, on Enquiries and on CraftForms → Submissions alike. The server does
 * the filtering (Work\Field_Filters), so it holds at any number of submissions.
 *
 * `fields`: [{ name, label, kind: text|choice|date|number, choices? }]
 * `value`:  [{ field, op, value }]; `onChange` gets the next list.
 * `ready`:  false while older answers are still being indexed.
 */
import { useState } from '@wordpress/element';
import './field-filters.css'; // not style.css: wp-scripts moves that into a separate sheet nobody enqueues

const { __, sprintf } = wp.i18n;

const OPS = {
	contains: __( 'contains', 'craftforms' ),
	is: __( 'is', 'craftforms' ),
	has: __( 'has an answer', 'craftforms' ),
	empty: __( 'is empty', 'craftforms' ),
	after: __( 'on or after', 'craftforms' ),
	before: __( 'on or before', 'craftforms' ),
	min: __( 'at least', 'craftforms' ),
	max: __( 'at most', 'craftforms' ),
};

const BY_KIND = {
	text: [ 'contains', 'is', 'has', 'empty' ],
	choice: [ 'is', 'has', 'empty' ],
	date: [ 'after', 'before', 'has', 'empty' ],
	number: [ 'min', 'max', 'has', 'empty' ],
};

const needsValue = ( op ) => ! [ 'has', 'empty' ].includes( op );

const dayLabel = ( ymd ) => {
	const d = new Date( `${ ymd }T00:00:00` );
	return Number.isNaN( d.getTime() ) ? ymd : d.toLocaleDateString( undefined, { day: 'numeric', month: 'short', year: 'numeric' } );
};

/** "Arrival on or after 1 Jun 2026", for the chip and for its Remove label. */
export function describe( filter, fields ) {
	const field = fields.find( ( f ) => f.name === filter.field );
	const label = field ? field.label : filter.field;
	if ( ! needsValue( filter.op ) ) {
		return `${ label } ${ OPS[ filter.op ] }`;
	}
	const shown = field?.kind === 'date' ? dayLabel( filter.value ) : `“${ filter.value }”`;
	return `${ label } ${ OPS[ filter.op ] } ${ shown }`;
}

export default function FieldFilters( { fields, value, onChange, ready = true } ) {
	const [ adding, setAdding ] = useState( false );
	const usable = fields.filter( ( f ) => BY_KIND[ f.kind ] );
	const [ field, setField ] = useState( '' );
	const [ op, setOp ] = useState( '' );
	const [ text, setText ] = useState( '' );

	if ( ! usable.length ) {
		return null;
	}
	if ( ! ready ) {
		return <p className="cf-ff cf-ff-note">{ __( 'Filters by answer appear once older submissions are prepared. It takes a few minutes and happens by itself.', 'craftforms' ) }</p>;
	}

	const picked = usable.find( ( f ) => f.name === field ) || usable[ 0 ];
	const ops = BY_KIND[ picked.kind ];
	const chosenOp = ops.includes( op ) ? op : ops[ 0 ];
	const canAdd = ! needsValue( chosenOp ) || text.trim() !== '';

	const start = () => {
		setField( usable[ 0 ].name );
		setOp( '' );
		setText( '' );
		setAdding( true );
	};
	const add = ( ev ) => {
		ev.preventDefault();
		if ( ! canAdd ) {
			return;
		}
		onChange( [ ...value, { field: picked.name, op: chosenOp, value: needsValue( chosenOp ) ? text.trim() : '' } ] );
		setAdding( false );
	};

	let input = null;
	if ( needsValue( chosenOp ) ) {
		if ( picked.kind === 'choice' && picked.choices?.length ) {
			input = (
				<select className="cf-ff-input" value={ text } onChange={ ( e ) => setText( e.target.value ) } aria-label={ __( 'Answer', 'craftforms' ) }>
					<option value="">{ __( 'Choose…', 'craftforms' ) }</option>
					{ picked.choices.map( ( c ) => <option key={ c } value={ c }>{ c }</option> ) }
				</select>
			);
		} else {
			const type = picked.kind === 'date' ? 'date' : picked.kind === 'number' ? 'number' : 'text';
			input = <input className="cf-ff-input" type={ type } value={ text } onChange={ ( e ) => setText( e.target.value ) } aria-label={ __( 'Answer', 'craftforms' ) } placeholder={ type === 'text' ? __( 'Text', 'craftforms' ) : undefined } />;
		}
	}

	return (
		<div className="cf-ff" role="group" aria-label={ __( 'Filter by answer', 'craftforms' ) }>
			{ value.map( ( f, i ) => (
				<span className="cf-ff-chip" key={ `${ f.field }-${ f.op }-${ f.value }-${ i }` }>
					{ describe( f, usable ) }
					<button
						type="button"
						className="cf-ff-x"
						onClick={ () => onChange( value.filter( ( _, j ) => j !== i ) ) }
						/* translators: %s: a filter, e.g. "Phone has an answer" */
						aria-label={ sprintf( __( 'Remove filter: %s', 'craftforms' ), describe( f, usable ) ) }
					>
						×
					</button>
				</span>
			) ) }
			{ adding ? (
				<form className="cf-ff-new" onSubmit={ add }>
					<select className="cf-ff-input" value={ picked.name } onChange={ ( e ) => { setField( e.target.value ); setOp( '' ); setText( '' ); } } aria-label={ __( 'Field', 'craftforms' ) }>
						{ usable.map( ( f ) => <option key={ f.name } value={ f.name }>{ f.label }</option> ) }
					</select>
					<select className="cf-ff-input" value={ chosenOp } onChange={ ( e ) => setOp( e.target.value ) } aria-label={ __( 'Condition', 'craftforms' ) }>
						{ ops.map( ( o ) => <option key={ o } value={ o }>{ OPS[ o ] }</option> ) }
					</select>
					{ input }
					<button type="submit" className="cf-ff-btn cf-ff-btn-primary" disabled={ ! canAdd }>{ __( 'Apply', 'craftforms' ) }</button>
					<button type="button" className="cf-ff-btn" onClick={ () => setAdding( false ) }>{ __( 'Cancel', 'craftforms' ) }</button>
				</form>
			) : (
				<button type="button" className="cf-ff-btn" onClick={ start }>+ { value.length ? __( 'Another filter', 'craftforms' ) : __( 'Filter by answer', 'craftforms' ) }</button>
			) }
			{ value.length > 1 && ! adding && <button type="button" className="cf-ff-link" onClick={ () => onChange( [] ) }>{ __( 'Clear filters', 'craftforms' ) }</button> }
		</div>
	);
}
