import FileLinks from '../FileLinks';
import { hasFiles } from '../../helpers/fileFieldLinks';

/**
 * A Repeater's answers, row by row: each row's title, then its answers as
 * "label  value" lines; file answers as links (images as thumbnails).
 *
 * `entry.rows` comes from Submission_Data_Formatter::repeater_rows():
 * [{ title, fields: [{ name, label, value, file? }] }]. A file answer's links are
 * read from the row in `entry.value`, where the stored file carries its url.
 *
 * @param {Object}  props
 * @param {Object}  props.entry      A submission field entry with `rows`.
 * @param {boolean} props.thumbnails Show image files as pictures.
 */
export function isRepeaterEntry( entry ) {
	return !! entry && typeof entry === 'object' && Array.isArray( entry.rows );
}

export default function RepeaterRows( { entry, thumbnails = false } ) {
	const raw = ( Array.isArray( entry.value ) ? entry.value : Object.values( entry.value || {} ) )
		.filter( ( row ) => row && typeof row === 'object' );

	return (
		<div className="craftforms-admin-repeater-rows">
			{ entry.rows.map( ( row, i ) => (
				<div key={ i } className="craftforms-admin-repeater-row">
					<div className="craftforms-admin-repeater-row__title">{ row.title }</div>
					{ ( row.fields || [] ).length > 0 ? (
						<dl className="craftforms-admin-repeater-row__fields">
							{ row.fields.map( ( field ) => (
								<div key={ field.name } className="craftforms-admin-repeater-row__field">
									<dt>{ field.label }</dt>
									<dd>
										{ field.file && hasFiles( raw[ i ]?.[ field.name ] )
											? <FileLinks value={ raw[ i ][ field.name ] } thumbnails={ thumbnails } />
											: field.value }
									</dd>
								</div>
							) ) }
						</dl>
					) : <span className="craftforms-admin-repeater-row__empty">—</span> }
				</div>
			) ) }
		</div>
	);
}
