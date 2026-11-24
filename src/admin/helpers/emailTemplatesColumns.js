import { EditIcon, DeleteIcon, DuplicateIcon, WarningIcon, ExportIcon } from '../components/Icons';
import StatusBadge from '../components/StatusBadge';

const { __, sprintf } = wp.i18n;

function renderDeliveryValue(value) {
    if (!value) {
        return (
            <span className="craftforms-delivery-missing">
                <WarningIcon width={13} height={13} />
                {__('Not set', 'craftforms')}
            </span>
        );
    }
    const parts = value.split(/(\{\{[^}]+\}\})/g);
    return (
        <span>
            {parts.map((part, i) =>
                /^\{\{[^}]+\}\}$/.test(part)
                    ? <span key={i} className="craftforms-delivery-tag">{part}</span>
                    : part
            )}
        </span>
    );
}

const emailTemplatesColumns = [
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
            const adminBase = window.craftformsAdmin?.adminBaseUrl || `${window.location.origin}/wp-admin/`;
            const editUrl = data.row.original.edit_url || `${adminBase}post.php?post=${data.row.original.ID}&action=edit`;
            return (
                <div>
                    <div>
                        <a
                            href={editUrl}
                            className="craftforms-admin-table__link"
                            title={__('Edit', 'craftforms')}
                        >
                            {data.row.original.post_title || __('Untitled Template', 'craftforms')}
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
        header: __('Status', 'craftforms'),
        id: 'status',
        cell: (data) => {
            const status = data.row.original.post_status || 'draft';
            const statusLabel = status === 'publish' ? __('Published', 'craftforms') : __('Draft', 'craftforms');
            return <StatusBadge tone={status === 'publish' ? 'success' : 'warning'}>{statusLabel}</StatusBadge>;
        },
    },
    {
        header: __('Subject & Recipient', 'craftforms'),
        id: 'delivery',
        cell: (data) => {
            const subject = data.row.original.subject;
            const recipient = data.row.original.recipient;
            const isMissing = !subject || !recipient;
            return (
                <div className="craftforms-admin-table__cell--delivery">
                    <div>
                        <span className="craftforms-delivery-label">{__('Subject:', 'craftforms')}</span>
                        {renderDeliveryValue(subject)}
                    </div>
                    <div>
                        <span className="craftforms-delivery-label">{__('Recipient:', 'craftforms')}</span>
                        {renderDeliveryValue(recipient)}
                    </div>
                    {/* Optional: shown only when the template sets one. */}
                    {!!data.row.original.reply_to && (
                        <div>
                            <span className="craftforms-delivery-label">{__('Reply To:', 'craftforms')}</span>
                            {renderDeliveryValue(data.row.original.reply_to)}
                        </div>
                    )}
                    {isMissing && (
                        <div className="craftforms-delivery-warning">
                            {__('Both subject & recipient are required to send.', 'craftforms')}
                        </div>
                    )}
                </div>
            );
        },
    },
    {
        header: __('Author', 'craftforms'),
        id: 'author',
        cell: (data) => {
            return (
                <div className="craftforms-admin-table__cell-meta">
                    {data.row.original.author_name || __('Unknown', 'craftforms')}
                </div>
            );
        },
    },
    {
        header: __('Actions', 'craftforms'),
        id: 'actions',
        cell: (data) => {
            const isDeleting = data.deletingItems && data.deletingItems.has(data.row.original.ID);
            const adminBase = window.craftformsAdmin?.adminBaseUrl || `${window.location.origin}/wp-admin/`;
            const editUrl = data.row.original.edit_url || `${adminBase}post.php?post=${data.row.original.ID}&action=edit`;

            return (
                <div className="craftforms-admin-table__cell-actions">
                    <a
                        href={editUrl}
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
                            data.actionFn('duplicate', data.row.original.ID);
                        }}
                        disabled={data.duplicatingItems && data.duplicatingItems.has(data.row.original.ID)}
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
                            data.actionFn('delete', data.row.original.ID);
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
        }
    }
];

export default emailTemplatesColumns;
