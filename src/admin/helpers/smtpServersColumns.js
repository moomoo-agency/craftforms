import { DeleteIcon, WarningIcon, EditIcon } from '../components/Icons';

const { __, sprintf } = wp.i18n;

const columns = [
    {
        header: __('Name', 'craftforms'),
        id: 'name',
        cell: (data) => {
            return (
                <div className="craftforms-admin-table__cell-primary">
                    <strong>{data.row.original.name}</strong>
                </div>
            );
        },
    },
    {
        header: __('Description', 'craftforms'),
        id: 'description',
        cell: (data) => {
            const description = data.row.original.description || __('No description', 'craftforms');
            return (
                <div className="craftforms-admin-table__cell-meta">
                    {description}
                </div>
            );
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
                            data.actionFn('edit', data.row.original);
                        }}
                        title={__('Edit', 'craftforms')}
                        aria-label={sprintf(
                            /* translators: 1: action, e.g. "Edit"; 2: the item's name */
                            __('%1$s: %2$s', 'craftforms'),
                            __('Edit', 'craftforms'),
                            data.row.original.name || `#${data.row.original.id}`
                        )}
                    >
                        <EditIcon />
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
                            data.row.original.name || `#${data.row.original.id}`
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
