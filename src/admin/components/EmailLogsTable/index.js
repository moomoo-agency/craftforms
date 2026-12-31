import { useState, useCallback, useEffect, useRef } from '@wordpress/element';
import { useReactTable, getCoreRowModel, flexRender } from '@tanstack/react-table';
import { isEmpty } from 'ramda';

import { emailLogsAPI } from '../../services/api';
import columns from '../../helpers/emailLogsColumns';
import { getPageIndexAfterDelete } from '../../helpers/pagination';
import Modal from '../Modal';
import { InfoIcon } from '../Icons';
import DetailsSection from '../DetailsSection';
import ModalPagination from '../ModalPagination';
import StatusBadge from '../StatusBadge';
import { formatDateTime } from '../../helpers/format';
import TablePagination from '../TablePagination';
import ResendEmail from './ResendEmail';

// lang
const {__, _n, sprintf} = wp.i18n;

function EmailLogsTable({onTotalItemsChange}) {
    const [logs, setLogs] = useState([]);
    const [selectedLog, setSelectedLog] = useState({});
    const [selectedLogIndex, setSelectedLogIndex] = useState(null);
    const [openModal, setOpenModal] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [deleteTimer, setDeleteTimer] = useState(null);
    const [deletingItems, setDeletingItems] = useState(new Set());
    const [selectedRows, setSelectedRows] = useState(new Set());
    const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('any');
    const searchTimer = useRef(null);
    const requestId = useRef(0);
    const isFiltered = search !== '' || status !== 'any';

    useEffect(() => () => clearTimeout(searchTimer.current), []);

    // Debounce the search box into the query; a new search starts on page 1.
    const onSearchChange = (value) => {
        setSearchInput(value);
        clearTimeout(searchTimer.current);
        searchTimer.current = setTimeout(() => {
            setSearch(value.trim());
            setPagination(prev => ({ ...prev, pageIndex: 0 }));
        }, 300);
    };

    const onStatusChange = (value) => {
        setStatus(value);
        setPagination(prev => ({ ...prev, pageIndex: 0 }));
    };

    // Fetch email logs from API
    const fetchLogs = useCallback(async () => {
        // Responses can arrive out of order while typing — only the latest wins.
        const current = ++requestId.current;
        setLoading(true);
        setError(null);

        try {
            const response = await emailLogsAPI.getEmailLogs({
                page: pagination.pageIndex + 1,
                per_page: pagination.pageSize,
                status,
                search,
            });
            if (current !== requestId.current) return;

            setLogs(response.data);
            setTotalItems(response.total);
            setTotalPages(response.totalPages);

            // The page heading badge counts all logs, not the filtered subset.
            if (onTotalItemsChange && search === '' && status === 'any') {
                onTotalItemsChange(response.total);
            }
        } catch (err) {
            if (current !== requestId.current) return;
            setError(err.message);
            console.error('Error fetching email logs:', err);
        } finally {
            if (current === requestId.current) setLoading(false);
        }
    }, [pagination.pageIndex, pagination.pageSize, status, search, onTotalItemsChange]);

    // Fetch data on mount and pagination changes
    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    // Clear selection when navigating to a different page
    useEffect(() => {
        setSelectedRows(new Set());
    }, [pagination.pageIndex]);

    // Handle actions
    const handleAction = (action, ...args) => {
        if (action === 'view') {
            const [log, index] = args;
            setSelectedLog(log);
            setSelectedLogIndex(index);
            setOpenModal(true);
        } else if (action === 'delete') {
            handleDeleteClick(args[0]);
        }
    };

    // Delete with confirmation (two-click)
    const handleDeleteClick = (id) => {
        if (deletingItems.has(id)) {
            // Second click - actually delete
            deleteLog(id);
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

    const deleteLog = async (id) => {
        try {
            await emailLogsAPI.deleteEmailLog(id);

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
                fetchLogs();
            }
        } catch (err) {
            console.error('Error deleting log:', err);
            alert(__('Failed to delete email log.', 'craftforms'));
        }
    };

    const onSelectRow = (id, checked) => {
        setSelectedRows(prev => {
            const next = new Set(prev);
            checked ? next.add(id) : next.delete(id);
            return next;
        });
    };

    const onSelectAll = (checked) => {
        setSelectedRows(checked ? new Set(logs.map(l => l.id)) : new Set());
    };

    const handleBulkDelete = async () => {
        if (!confirmingBulkDelete) {
            setConfirmingBulkDelete(true);
            setTimeout(() => setConfirmingBulkDelete(false), 3000);
            return;
        }
        setConfirmingBulkDelete(false);
        const ids = [...selectedRows];
        try {
            await Promise.all(ids.map(id => emailLogsAPI.deleteEmailLog(id)));

            const newPageIndex = getPageIndexAfterDelete(
                pagination.pageIndex, totalItems, ids.length, pagination.pageSize
            );
            if (newPageIndex !== pagination.pageIndex) {
                setPagination(prev => ({ ...prev, pageIndex: newPageIndex }));
            } else {
                fetchLogs();
            }
        } catch (err) {
            console.error('Error deleting selected email logs:', err);
        }
        setSelectedRows(new Set());
    };

    const checkboxColumn = {
        id: 'select',
        header: () => {
            const allSelected = logs.length > 0 && logs.every(l => selectedRows.has(l.id));
            const someSelected = logs.some(l => selectedRows.has(l.id));
            return (
                <input
                    type="checkbox"
                    checked={allSelected}
                    ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                    onChange={e => onSelectAll(e.target.checked)}
                    aria-label={__('Select all on this page', 'craftforms')}
                />
            );
        },
        cell: ({ row }) => (
            <input
                type="checkbox"
                checked={selectedRows.has(row.original.id)}
                onChange={e => onSelectRow(row.original.id, e.target.checked)}
                aria-label={sprintf(__('Select email log #%d', 'craftforms'), row.original.id)}
            />
        ),
    };

    const table = useReactTable({
        columns: [
            checkboxColumn,
            ...columns.map(col => ({
                ...col,
                cell: (props) => col.cell({
                    ...props,
                    actionFn: handleAction,
                    deletingItems
                }),
            })),
        ],
        data: logs,
        getCoreRowModel: getCoreRowModel(),
        manualPagination: true,
        pageCount: totalPages,
        onPaginationChange: setPagination,
        state: {
            pagination
        },
    });

    // Navigate between logs
    const navigateLog = (direction) => {
        const newIndex = direction === 'next' ? selectedLogIndex + 1 : selectedLogIndex - 1;
        if (newIndex >= 0 && newIndex < logs.length) {
            setSelectedLog(logs[newIndex]);
            setSelectedLogIndex(newIndex);
        }
    };

    // Loading and error states render below the toolbar, so the search box keeps focus.
    const renderContent = () => {
        if (loading && logs.length === 0) {
            return (
                <div className="craftforms-admin-table-wrapper__loading">
                    {__('Loading email logs...', 'craftforms')}
                </div>
            );
        }

        if (error) {
            return (
                <div className="craftforms-admin-table-wrapper__error">
                    {sprintf(__('Error: %s', 'craftforms'), error)}
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--outlined"
                        onClick={() => fetchLogs()}
                    >
                        {__('Retry', 'craftforms')}
                    </button>
                </div>
            );
        }

        return !isEmpty(logs)
                ? (
                    <>
                        {selectedRows.size > 0 && (
                            <div className="craftforms-admin-table__toolbar">
                                <span className="craftforms-admin-table__toolbar-count">
                                    {sprintf(__('%d selected', 'craftforms'), selectedRows.size)}
                                </span>
                                <button
                                    className={`craftforms-admin-btn ${confirmingBulkDelete ? 'craftforms-admin-btn--danger' : 'craftforms-admin-btn--outlined'}`}
                                    onClick={handleBulkDelete}
                                >
                                    {confirmingBulkDelete
                                        ? __('Confirm delete', 'craftforms')
                                        : sprintf(__('Delete %d selected', 'craftforms'), selectedRows.size)
                                    }
                                </button>
                            </div>
                        )}
                        <div className="craftforms-admin-table-scroll">
                            <table className="craftforms-admin-table craftforms-admin-table--email-logs">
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
                                    <tr key={row.id}
                                        className={`craftforms-admin-table__row craftforms-admin-table__row--${row.original.status}`}>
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
                        {isFiltered
                            ? __('No email logs match your search.', 'craftforms')
                            : __('No email logs', 'craftforms')}
                    </div>
                );
    };

    return (
        <div className="craftforms-admin-table-wrapper">
            <div className="craftforms-admin-table-toolbar">
                <input
                    type="search"
                    className="craftforms-admin-input craftforms-admin-search"
                    placeholder={__('Search by recipient or subject…', 'craftforms')}
                    
                    value={searchInput}
                    onChange={(e) => onSearchChange(e.target.value)}
                    aria-label={__('Search email logs', 'craftforms')}
                />
                <select
                    className="craftforms-admin-select"
                    value={status}
                    onChange={(e) => onStatusChange(e.target.value)}
                    aria-label={__('Filter by status', 'craftforms')}
                >
                    <option value="any">{__('All statuses', 'craftforms')}</option>
                    <option value="success">{__('Success', 'craftforms')}</option>
                    <option value="fail">{__('Failed', 'craftforms')}</option>
                </select>
                {isFiltered && (
                    <span className="craftforms-admin-table__total-count">
                        {sprintf(
                            /* translators: %d: number of matching email logs. */
                            _n('%d match', '%d matches', totalItems, 'craftforms'),
                            totalItems
                        )}
                    </span>
                )}
            </div>
            {renderContent()}

            <Modal
                isOpen={openModal}
                onClose={() => setOpenModal(false)}
                title={__('Email Log Details', 'craftforms')}
                size="large"
            >
                <div className="craftforms-email-log-modal">
                    {selectedLog.response && (
                        <DetailsSection
                            icon={<InfoIcon />}
                            title={__('Email Response', 'craftforms')}
                        >
                            <pre className="craftforms-email-log-modal__response-content">
                                {selectedLog.response}
                            </pre>
                        </DetailsSection>
                    )}

                    <DetailsSection
                        icon={<InfoIcon />}
                        title={__('Email Details', 'craftforms')}
                    >
                        <div className="craftforms-admin__meta">
                            <div className="craftforms-admin__meta-item column">
                                <div>
                                    <span>{__('ID:', 'craftforms')}</span>
                                    <span>{selectedLog.id}</span>
                                </div>
                                <div>
                                    <span>{__('Sent:', 'craftforms')}</span>
                                    <span>{formatDateTime(selectedLog.created_at)}</span>
                                </div>
                            </div>
                            <div className="craftforms-admin__meta-item column">
                                <div>
                                    <span>{__('To:', 'craftforms')}</span>
                                    <span>{selectedLog.sendto || (selectedLog.private ? __('Not kept', 'craftforms') : '')}</span>
                                </div>
                                <div>
                                    <span>{__('Subject:', 'craftforms')}</span>
                                    <span>{selectedLog.private ? __('Not kept', 'craftforms') : selectedLog.subject}</span>
                                </div>
                            </div>
                            <div className="craftforms-admin__meta-item column">
                                <div>
                                    <span>{__('Transport:', 'craftforms')}</span>
                                    <span>{selectedLog.transport}</span>
                                </div>
                                <div>
                                    <span>{__('Status:', 'craftforms')}</span>
                                    <StatusBadge tone={selectedLog.status === 'success' ? 'success' : 'danger'}>
                                        {selectedLog.status === 'success' ? __('Success', 'craftforms') : __('Failed', 'craftforms')}
                                    </StatusBadge>
                                </div>
                            </div>
                        </div>
                    </DetailsSection>

                    {selectedLog.id && !selectedLog.private && (
                        <ResendEmail
                            key={selectedLog.id}
                            log={selectedLog}
                            onSent={() => fetchLogs()}
                        />
                    )}

                    {/* Email Content */}
                    <div className="craftforms-email-log-modal__content">
                        <h3>{__('Email Content', 'craftforms')}</h3>
                        {selectedLog.private ? (
                            <p>🔒 {__('This form uses the encrypted inbox, so the log doesn’t keep the subject, the content or an address the visitor gave.', 'craftforms')}</p>
                        ) : (!selectedLog.content_type || selectedLog.content_type === 'text/plain') ? (
                            <pre className="craftforms-email-log-modal__plain-text">
                                {selectedLog.html}
                            </pre>
                        ) : (
                            <iframe
                                className="craftforms-email-log-modal__iframe"
                                srcDoc={selectedLog.html || ''}
                                title={__('Email Content', 'craftforms')}
                                sandbox="allow-same-origin"
                            />
                        )}
                    </div>

                    <ModalPagination
                        onPrev={() => navigateLog('prev')}
                        onNext={() => navigateLog('next')}
                        disablePrev={selectedLogIndex === 0}
                        disableNext={selectedLogIndex === logs.length - 1}
                        currentIndex={selectedLogIndex !== null ? selectedLogIndex : 0}
                        totalItems={logs.length}
                    />

                    {/* Footer */}
                    <div className="craftforms-email-log-modal__footer">
                        <button
                            onClick={() => setOpenModal(false)}
                            className="craftforms-admin-btn craftforms-admin-btn--primary"
                        >
                            {__('Close', 'craftforms')}
                        </button>
                    </div>
                </div>
            </Modal>
        </div>
    )
}

export default EmailLogsTable;
