import { EditIcon, DeleteIcon, DuplicateIcon, WarningIcon, ExportIcon } from '../components/Icons';
import StatusBadge from '../components/StatusBadge';

const { __, sprintf } = wp.i18n;

const editUrlFor = (row) => {
    const adminBase = window.craftformsAdmin?.adminBaseUrl || `${window.location.origin}/wp-admin/`;
    return row.edit_url || `${adminBase}post.php?post=${row.ID}&action=edit`;
};

const pdfTemplatesColumns = [
    {
        header: __('ID', 'craftforms'),
        id: 'id',
        cell: (data) => {
            return <span className="craftforms-admin-table__id">#{data.row.original.ID}</span>;
        },
    },
    {
        header: __('Title', 'craftforms'),
        id: 'title',
        cell: (data) => {
            const row = data.row.original;
            return (
                <div>
                    <div>
                        <a href={editUrlFor(row)} className="craftforms-admin-table__link" title={__('Edit', 'craftforms')}>
                            {row.post_title || __('Untitled Template', 'craftforms')}
                        </a>
                    </div>
                </div>
            );
        },
    },
    {
        header: __('Description', 'craftforms'),
        id: 'description',
        cell: (data) => {
            const description = data.row.original.description || '';
            return (
                <div className="craftforms-admin-table__cell-meta">
                    {description || __('No description', 'craftforms')}
                </div>
            );
        },
    },
    {
        header: __('Page', 'craftforms'),
        id: 'page',
        cell: (data) => {
            const row = data.row.original;
            const pageSize = row.page_size || 'A4';
            const orientation = row.orientation === 'landscape'
                ? __('Landscape', 'craftforms')
                : __('Portrait', 'craftforms');
            return (
                <div className="craftforms-admin-table__cell-meta">
                    {pageSize} · {orientation}
                </div>
            );
        },
    },
    {
        header: __('Status', 'craftforms'),
        id: 'status',
        cell: (data) => {
            const status = data.row.original.post_status || 'draft';
            const statusLabel = status === 'publish' ? __('Published', 'craftforms') : __('Draft', 'craftforms');
            return <StatusBadge tone={status === 'publish' ? 'success' : 'warning'}>{statusLabel}</StatusBadge>;
        },
    },
    {
        header: __('Actions', 'craftforms'),
        id: 'actions',
        cell: (data) => {
            const row = data.row.original;
            const isDeleting = data.deletingItems && data.deletingItems.has(row.ID);

            return (
                <div className="craftforms-admin-table__cell-actions">
                    <a
                        href={editUrlFor(row)}
                        className="craftforms-admin-btn craftforms-admin-btn--icon"
                        title={__('Edit', 'craftforms')}
                        aria-label={sprintf(
                            /* translators: 1: action, e.g. "Edit"; 2: the item's name */
                            __('%1$s: %2$s', 'craftforms'),
                            __('Edit', 'craftforms'),
                            data.row.original.post_title || `#${data.row.original.ID}`
                        )}
                    >
                        <EditIcon />
                    </a>
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--icon"
                        onClick={(e) => {
                            e.preventDefault();
                            data.actionFn('duplicate', row.ID);
                        }}
                        disabled={data.duplicatingItems && data.duplicatingItems.has(row.ID)}
                        title={__('Duplicate', 'craftforms')}
                        aria-label={sprintf(
                            /* translators: 1: action, e.g. "Edit"; 2: the item's name */
                            __('%1$s: %2$s', 'craftforms'),
                            __('Duplicate', 'craftforms'),
                            data.row.original.post_title || `#${data.row.original.ID}`
                        )}
                    >
                        <DuplicateIcon />
                    </button>
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--icon"
                        onClick={(e) => {
                            e.preventDefault();
                            data.actionFn('export', data.row.original.ID);
                        }}
                        title={__('Export', 'craftforms')}
                        aria-label={sprintf(
                            /* translators: 1: action, e.g. "Edit"; 2: the item's name */
                            __('%1$s: %2$s', 'craftforms'),
                            __('Export', 'craftforms'),
                            data.row.original.post_title || `#${data.row.original.ID}`
                        )}
                    >
                        <ExportIcon />
                    </button>
                    <button
                        className={`craftforms-admin-btn craftforms-admin-btn--icon ${isDeleting ? 'craftforms-admin-btn--warning' : ''}`}
                        onClick={(e) => {
                            e.preventDefault();
                            data.actionFn('delete', row.ID);
                        }}
                        title={isDeleting ? __('Click again to confirm deletion', 'craftforms') : __('Delete', 'craftforms')}
                        aria-label={sprintf(
                            /* translators: 1: action, e.g. "Edit"; 2: the item's name */
                            __('%1$s: %2$s', 'craftforms'),
                            isDeleting ? __('Click again to confirm deletion', 'craftforms') : __('Delete', 'craftforms'),
                            data.row.original.post_title || `#${data.row.original.ID}`
                        )}
                    >
                        {isDeleting ? <WarningIcon /> : <DeleteIcon />}
                    </button>
                </div>
            );
        },
    },
];

export default pdfTemplatesColumns;
