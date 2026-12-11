/**
 * Render a submission field's uploaded file(s) as download link(s).
 *
 * A file-field entry's `value` takes three shapes, and every admin screen that
 * shows submission data has to handle all of them:
 *
 *   - single upload   → { file_id, url, name, … }
 *   - multiple upload → [ { file_id, url, name, … }, … ]
 *   - legacy upload   → { attachment_id, url, name, … }  (pre-August-2026 Media Library)
 *   - deleted upload  → { file_id, name, removed }       (no url — the file is gone)
 *
 * Screens that only checked the single-object shape silently degraded multi-file
 * fields to a bare comma-joined filename, and a screen that only checked
 * `attachment_id` degraded every current upload the same way. This helper is the
 * single place that decision lives.
 */

/**
 * Normalize a field entry's value into a flat list of files.
 *
 * Files an admin deleted (Files screen, retention, a privacy erasure) stay in the
 * submission as `{ file_id, name, removed }` with no url, so the submission still
 * says what was uploaded and that it is gone.
 *
 * @param {*} value Raw `value` from a transformed field entry.
 * @return {Array<{url: string, name: string, legacyId: number|null, removed: boolean, previewUrl: string}>}
 *         `previewUrl` is the inline (view) link of an image file, '' for other files.
 *         Empty when the value isn't a file upload, or carries no servable URL (e.g.
 *         a temp upload that was never promoted into protected storage).
 */
function isWebUrl( url ) {
	return typeof url === 'string' && /^(https?:)?\/\//i.test( url.trim() );
}

export function fileEntries( value ) {
	const candidates = Array.isArray( value ) ? value : [ value ];

	return candidates
		.filter(
			( f ) =>
				f &&
				typeof f === 'object' &&
				( ( f.url && ( f.file_id || f.attachment_id ) ) ||
					( f.removed && f.file_id ) )
		)
		// Only web links: a stored value is never a javascript:/data: URL, so one
		// that is can only have been made up and must not become a clickable link.
		.filter( ( f ) => f.removed || isWebUrl( f.url ) )
		.map( ( f ) => ( {
			url: f.removed ? '' : f.url,
			name: f.name || f.file_id || '',
			legacyId: f.attachment_id ? Number( f.attachment_id ) : null,
			removed: Boolean( f.removed ),
			previewUrl:
				! f.removed &&
				f.inline_url &&
				/^image\//.test( f.mime || '' ) &&
				isWebUrl( f.inline_url )
					? f.inline_url
					: '',
		} ) );
}

/**
 * Whether a field entry's value holds at least one file (downloadable or removed).
 *
 * @param {*} value Raw `value` from a transformed field entry.
 * @return {boolean}
 */
export function hasFiles( value ) {
	return fileEntries( value ).length > 0;
}
