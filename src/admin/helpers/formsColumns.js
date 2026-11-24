import { EditIcon, DeleteIcon, DuplicateIcon, WarningIcon, ExportIcon, ViewIcon } from '../components/Icons';
import StatusBadge from '../components/StatusBadge';
import ActionsUsedCell from '../components/ActionUsedItem';

const { __, _n, sprintf } = wp.i18n;

const formsColumns = [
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
                            {data.row.original.post_title || __('Untitled Form', 'craftforms')}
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
        header: __('Used In', 'craftforms'),
        id: 'used_in',
        cell: (data) => {
            const usage = data.row.original.usage || { count: 0, posts: [] };
            if (!usage.count) {
                return <div className="craftforms-admin-table__cell-meta">{__('—', 'craftforms')}</div>;
            }
            const formId = data.row.original.ID;
            const more = usage.count - usage.posts.length;
            const isOpen = data.expandedUsageId === formId;
            return (
                <>
                    <ul className="craftforms-admin-table__used-in-list">
                        {usage.posts.map((post) => (
                            <li key={post.id} title={`${post.title} (${post.type_label})`}>
                                <a href={post.edit_url} target="_blank" rel="noreferrer">
                                    {post.title}
                                </a>
                                <span className="craftforms-admin-table__used-in-type"> · {post.type_label}</span>
                            </li>
                        ))}
                    </ul>
                    {more > 0 && (
                        <button
                            type="button"
                            className="craftforms-used-in-toggle"
                            aria-expanded={isOpen}
                            aria-controls={`craftforms-usage-${formId}`}
                            onClick={() => data.toggleUsage(formId)}
                        >
                            {isOpen
                                ? __('Hide list', 'craftforms')
                                : sprintf(
                                    /* translators: %d: number of other pages/posts using the form. */
                                    _n('+%d more', '+%d more', more, 'craftforms'),
                                    more
                                )}
                        </button>
                    )}
                </>
            );
        },
    },
    {
        header: __('Actions Used', 'craftforms'),
        id: 'actions_used',
        cell: (data) => {
            const submitActions = data.row.original.submit_actions || [];
            const actionsSchema = data.actionsSchema || {};

            return (
                <ActionsUsedCell
                    actions={submitActions}
                    actionsSchema={actionsSchema}
                />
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
                    {data.row.original.preview_url && (
                        <a
                            href={data.row.original.preview_url}
                            target={`craftforms-preview-${data.row.original.ID}`}
                            rel="noreferrer"
                            className="craftforms-admin-btn craftforms-admin-btn--icon"
                            title={__('Preview', 'craftforms')}
                            aria-label={__('Preview (opens in a new tab)', 'craftforms')}
                        >
                            <ViewIcon />
                        </a>
                    )}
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

export default formsColumns;