import { Fragment } from '@wordpress/element';
import { fileEntries } from '../../helpers/fileFieldLinks';

const { __ } = wp.i18n;

/**
 * A field value's uploaded file(s) as download links; deleted files as plain
 * "name (file deleted)" text. See helpers/fileFieldLinks for the value shapes.
 */
export default function FileLinks({ value, showLegacyId = false }) {
    return fileEntries(value).map((file, i) => (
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
