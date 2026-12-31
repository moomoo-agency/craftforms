import { DeleteIcon, WarningIcon, ViewIcon } from '../components/Icons';
import StatusBadge from '../components/StatusBadge';
import { formatDateTime } from './format';

const { __, sprintf } = wp.i18n;

const columns = [
    {
        header: __('ID', 'craftforms'),
        id: 'id',
        cell: (data) => {
            return <span className="craftforms-admin-table__id">#{data.row.original.id}</span>
        },
    },
    {
        header: __('Date', 'craftforms'),
        id: 'date',
        cell: (data) => {
            return (
                <button
                    type="button"
                    className="craftforms-admin-table__link craftforms-admin-table__cell-meta"
                    onClick={() => data.actionFn('view', data.row.original, data.row.index)}
                    title={__('View email', 'craftforms')}
                >
                    {formatDateTime(data.row.original.created_at)}
                </button>
            );
        }
    },
    {
        header: __('To', 'craftforms'),
        id: 'sendto',
        cell: (data) => {
            const sendto = data.row.original.sendto || '';
            return (
                <div className="craftforms-admin-table__cell-truncate" title={sendto}>
                    {sendto || (data.row.original.private && <span className="craftforms-admin-table__cell-meta">{__('Not kept', 'craftforms')}</span>)}
                </div>
            );
        },
    },
    {
        header: __('Subject', 'craftforms'),
        id: 'subject',
        cell: (data) => {
            const subject = data.row.original.subject || '';
            if (data.row.original.private) {
                return <span>🔒 {__('Private form', 'craftforms')}</span>;
            }
            return (
                <div className="craftforms-admin-table__cell-truncate" title={subject}>
                    {subject || <span className="craftforms-admin-table__cell-meta">{__('(no subject)', 'craftforms')}</span>}
                </div>
            );
        },
    },
    {
        header: __('Transport', 'craftforms'),
        id: 'transport',
        cell: (data) => {
            return (
                <div className="craftforms-admin-table__cell-meta">
                    {data.row.original.transport}
                </div>
            );
        },
    },
    {
        header: __('Status', 'craftforms'),
        id: 'status',
        cell: (data) => {
            const status = data.row.original.status;
            return status === 'success'
                ? <StatusBadge tone="success">{__('Success', 'craftforms')}</StatusBadge>
                : <StatusBadge tone="danger">{__('Failed', 'craftforms')}</StatusBadge>;
        },
    },
    {
        header: __('Actions', 'craftforms'),
        id: 'actions',
        cell: (data) => {
            const isDeleting = data.deletingItems && data.deletingItems.has(data.row.original.id);

            return (
                <div className="craftforms-admin-table__cell-actions">
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--icon"
                        onClick={(e) => {
                            e.preventDefault();
                            data.actionFn('view', data.row.original, data.row.index);
                        }}
                        title={__('View', 'craftforms')}
                        aria-label={sprintf(
                            /* translators: 1: action, e.g. "Edit"; 2: the item's name */
                            __('%1$s: %2$s', 'craftforms'),
                            __('View', 'craftforms'),
                            `#${data.row.original.id}`
                        )}
                    >
                        <ViewIcon />
                    </button>
                    <button
                        className={`craftforms-admin-btn craftforms-admin-btn--icon ${isDeleting ? 'craftforms-admin-btn--warning' : ''}`}
                        onClick={(e) => {
                            e.preventDefault();
                            data.actionFn('delete', data.row.original.id);
                        }}
                        title={isDeleting ? __('Click again to confirm deletion', 'craftforms') : __('Delete', 'craftforms')}
                        aria-label={sprintf(
                            /* translators: 1: action, e.g. "Edit"; 2: the item's name */
                            __('%1$s: %2$s', 'craftforms'),
                            isDeleting ? __('Click again to confirm deletion', 'craftforms') : __('Delete', 'craftforms'),
                            `#${data.row.original.id}`
                        )}
                    >
                        {isDeleting ? <WarningIcon /> : <DeleteIcon />}
                    </button>
                </div>
            );
        },
    },
];

export default columns;
