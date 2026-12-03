import { Fragment } from '@wordpress/element';
import { fileEntries } from '../../helpers/fileFieldLinks';

const { __ } = wp.i18n;

/**
 * A field value's uploaded file(s) as download links; deleted files as plain
 * "name (file deleted)" text. See helpers/fileFieldLinks for the value shapes.
 * With `thumbnails`, an image file shows as a picture (its name under it), so a
 * submission shows what was uploaded or configured, e.g. a Layered Image preview.
 */
export default function FileLinks({ value, showLegacyId = false, thumbnails = false }) {
    const files = fileEntries(value);
    if (thumbnails && files.some((f) => f.previewUrl)) {
        return (
            <span className="craftforms-admin-file-thumbs">
                {files.map((file, i) => (
                    file.previewUrl ? (
                        <a key={file.url || i} className="craftforms-admin-file-thumb" href={file.url} target="_blank" rel="noreferrer">
                            <img src={file.previewUrl} alt={file.name} loading="lazy" />
                            <span>{file.name}</span>
                        </a>
                    ) : (
                        <span key={file.url || `${file.name}-${i}`} className="craftforms-admin-file-thumb craftforms-admin-file-thumb--plain">
                            {file.removed
                                ? <span className="craftforms-admin-file-removed">{file.name} {__('(file deleted)', 'craftforms')}</span>
                                : <a href={file.url} target="_blank" rel="noreferrer">{file.name}</a>}
                        </span>
                    )
                ))}
            </span>
        );
    }
    return files.map((file, i) => (
        <Fragment key={file.url || `${file.name}-${i}`}>
            {i > 0 && ', '}
            {file.removed ? (
                <span className="craftforms-admin-file-removed">
                    {file.name} {__('(file deleted)', 'craftforms')}
                </span>
            ) : (
                <a href={file.url} target="_blank" rel="noreferrer">{file.name}</a>
            )}
            {showLegacyId && file.legacyId ? ` (attachment #${file.legacyId})` : ''}
        </Fragment>
    ));
}
