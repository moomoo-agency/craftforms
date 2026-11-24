import { useState, useCallback, useEffect } from '@wordpress/element';
import { useReactTable, getCoreRowModel, flexRender } from '@tanstack/react-table';
import { isEmpty } from 'ramda';

import { smtpServersAPI } from '../../services/api';
import columns from '../../helpers/smtpServersColumns';
import { getPageIndexAfterDelete } from '../../helpers/pagination';
import SmtpServerModal from '../SmtpServerModal';
import TablePagination from '../TablePagination';

// lang
const {__, sprintf} = wp.i18n;

function SmtpServersTable({onTotalItemsChange, onEdit, showModal, setShowModal, onCloseModal, editingServer}) {
    const [servers, setServers] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [deletingItems, setDeletingItems] = useState(new Set());

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(0);

    // Fetch SMTP servers from API
    const fetchServers = useCallback(async () => {
        setLoading(true);
        setError(null);

        try {
            const response = await smtpServersAPI.getServers({
                page: pagination.pageIndex + 1,
                per_page: pagination.pageSize,
            });

            setServers(response.data);
            setTotalItems(response.total);
            setTotalPages(response.totalPages);

            // Notify parent component of total items change
            if (onTotalItemsChange) {
                onTotalItemsChange(response.total);
            }
        } catch (err) {
            setError(err.message);
            console.error('Error fetching SMTP servers:', err);
        } finally {
            setLoading(false);
        }
    }, [pagination.pageIndex, pagination.pageSize, onTotalItemsChange]);

    // Fetch data on mount and pagination changes
    useEffect(() => {
        fetchServers();
    }, [fetchServers]);

    // Handle actions
    const handleAction = (action, ...args) => {
        if (action === 'edit') {
            const [server] = args;
            onEdit(server);
        } else if (action === 'delete') {
            handleDeleteClick(args[0]);
        }
    };

    // Delete with confirmation (two-click)
    const handleDeleteClick = (id) => {
        if (deletingItems.has(id)) {
            // Second click - actually delete
            deleteServer(id);
        } else {
            // First click - show warning
            setDeletingItems(prev => new Set(prev).add(id));

            // Reset after 3 seconds
            setTimeout(() => {
                setDeletingItems(prev => {
                    const newSet = new Set(prev);
                    newSet.delete(id);
                    return newSet;
                });
            }, 3000);
        }
    };

    const deleteServer = async (id) => {
        try {
            await smtpServersAPI.deleteServer(id);

            // Remove from deletingItems set
            setDeletingItems(prev => {
                const newSet = new Set(prev);
                newSet.delete(id);
                return newSet;
            });

            // Re-fetch items, staying on the same page when possible
            const newPageIndex = getPageIndexAfterDelete(
                pagination.pageIndex, totalItems, 1, pagination.pageSize
            );
            if (newPageIndex !== pagination.pageIndex) {
                setPagination(prev => ({ ...prev, pageIndex: newPageIndex }));
            } else {
                fetchServers();
            }
        } catch (err) {
            console.error('Error deleting SMTP server:', err);
            alert(__('Failed to delete SMTP server.', 'craftforms'));
        }
    };

    // Handle successful save from modal
    const handleSaveSuccess = () => {
        // Refresh the list
        fetchServers();
        // Close modal
        onCloseModal();
    };

    const table = useReactTable({
        columns: columns.map(col => ({
            ...col,
            cell: (props) => col.cell({
                ...props,
                actionFn: handleAction,
                deletingItems
            }),
        })),
        data: servers,
        getCoreRowModel: getCoreRowModel(),
        manualPagination: true,
        pageCount: totalPages,
        onPaginationChange: setPagination,
        state: {
            pagination
        },
    });

    if (loading && servers.length === 0) {
        return (
            <div className="craftforms-admin-table-wrapper">
                <div className="craftforms-admin-table-wrapper__loading">
                    {__('Loading SMTP servers...', 'craftforms')}
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="craftforms-admin-table-wrapper">
                <div className="craftforms-admin-table-wrapper__error">
                    {sprintf(__('Error: %s', 'craftforms'), error)}
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--outlined"
                        onClick={() => fetchServers()}
                    >
                        {__('Retry', 'craftforms')}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="craftforms-admin-table-wrapper">
            {!isEmpty(servers)
                ? (
                    <>
                        <div className="craftforms-admin-table-scroll">
                            <table className="craftforms-admin-table craftforms-admin-table--smtp-server">
                                <thead>
                                {table.getHeaderGroups().map(headerGroup => (
                                    <tr key={headerGroup.id}>
                                        {headerGroup.headers.map(header => {
                                            const context = header.getContext();
                                            return (
                                                <th key={header.id} className={`craftforms-admin-table__col craftforms-admin-table__col--${context.header.id}`}>
                                                    {header.isPlaceholder
                                                        ? null
                                                        : flexRender(
                                                            header.column.columnDef.header,
                                                            context
                                                        )}
                                                </th>
                                            );
                                        })}
                                    </tr>
                                ))}
                                </thead>
                                <tbody>
                                {table.getRowModel().rows.map(row => (
                                    <tr key={row.id} className="craftforms-admin-table__row">
                                        {row.getVisibleCells().map(cell => (
                                            <td key={cell.id} className={`craftforms-admin-table__cell craftforms-admin-table__cell--${cell.column.id}`}>
                                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                                </tbody>
                            </table>
                        </div>
                        <TablePagination
                            page={pagination.pageIndex + 1}
                            pageCount={totalPages}
                            canPrevious={table.getCanPreviousPage()}
                            canNext={table.getCanNextPage()}
                            onPrevious={() => table.previousPage()}
                            onNext={() => table.nextPage()}
                            pageSize={table.getState().pagination.pageSize}
                            onPageSizeChange={(size) => table.setPageSize(size)}
                        />
                    </>
                ) : (
                    <div className="craftforms-admin-table-wrapper__empty">
                        {__('No SMTP servers found. Click "Add New" to create one.', 'craftforms')}
                    </div>
                )}

            <SmtpServerModal
                isOpen={showModal}
                onClose={onCloseModal}
                server={editingServer}
                onSaveSuccess={handleSaveSuccess}
            />
        </div>
    );
}

export default SmtpServersTable;
