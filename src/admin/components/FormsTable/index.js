import { useState, useCallback, useEffect, useRef, Fragment } from '@wordpress/element';
import { useReactTable, getCoreRowModel, flexRender } from '@tanstack/react-table';
import { isEmpty } from 'ramda';

import { formsAPI } from '../../services/api';
import formsColumns from '../../helpers/formsColumns';
import { getPageIndexAfterDelete } from '../../helpers/pagination';
import { downloadFromRest } from '../../helpers/download';
import TablePagination from '../TablePagination';
import UsagePanel from './UsagePanel';
import { BundleExportModal } from '../Bundles';

// lang
const { __, _n, sprintf } = wp.i18n;

function FormsTable() {
    const [forms, setForms] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [deletingItems, setDeletingItems] = useState(new Set());
    const [duplicatingItems, setDuplicatingItems] = useState(new Set());
    const [exporting, setExporting] = useState(0); // a form id: the export picker is open
    const [actionsSchema, setActionsSchema] = useState({});
    const [expandedUsageId, setExpandedUsageId] = useState(null);

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const searchTimer = useRef(null);
    const requestId = useRef(0);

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

    // Fetch forms from API
    const fetchForms = useCallback(async () => {
        // Responses can arrive out of order while typing — only the latest wins.
        const current = ++requestId.current;
        setLoading(true);
        setError(null);
        
        try {
            const response = await formsAPI.getForms({
                page: pagination.pageIndex + 1,
                per_page: pagination.pageSize,
                search,
            });
            if (current !== requestId.current) return;

            setForms(response.data);
            setTotalItems(response.total);
            setTotalPages(response.totalPages);
        } catch (err) {
            if (current !== requestId.current) return;
            setError(err.message);
            console.error('Error fetching forms:', err);
        } finally {
            if (current === requestId.current) setLoading(false);
        }
    }, [pagination.pageIndex, pagination.pageSize, search]);

    // Fetch actions schema on mount
    useEffect(() => {
        const fetchActionsSchema = async () => {
            try {
                const schema = await wp.apiFetch({
                    path: '/craftforms/v1/submit-actions/schema'
                });
                setActionsSchema(schema);
            } catch (err) {
                console.error('Error fetching actions schema:', err);
            }
        };
        fetchActionsSchema();
    }, []);

    // Fetch data on mount and pagination changes
    useEffect(() => {
        fetchForms();
    }, [fetchForms]);

    // A new page or search shows other forms: close the open "Used In" list.
    useEffect(() => {
        setExpandedUsageId(null);
    }, [pagination.pageIndex, pagination.pageSize, search]);

    // One "Used In" list open at a time. Closing puts focus back on its toggle.
    const toggleUsage = (id) => setExpandedUsageId((current) => (current === id ? null : id));
    const closeUsage = (id) => {
        setExpandedUsageId(null);
        window.requestAnimationFrame(() => {
            document.querySelector(`[aria-controls="craftforms-usage-${id}"]`)?.focus();
        });
    };

    const table = useReactTable({
        columns: formsColumns,
        data: forms,
        getCoreRowModel: getCoreRowModel(),
        manualPagination: true,
        pageCount: totalPages,
        onPaginationChange: setPagination,
        state: {
            pagination
        },
    });

    // Handle delete button click - first click shows warning, second click deletes
    const handleDeleteClick = (id) => {
        if (deletingItems.has(id)) {
            // Second click - actually delete
            performDelete(id);
        } else {
            // First click - show warning timer
            setDeletingItems(prev => new Set(prev).add(id));
            
            // Remove warning after 3 seconds
            setTimeout(() => {
                setDeletingItems(prev => {
                    const newSet = new Set(prev);
                    newSet.delete(id);
                    return newSet;
                });
            }, 3000);
        }
    };

    const performDelete = async (id) => {
        try {
            await formsAPI.deleteForm(id);

            // Remove from deleting items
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
                fetchForms();
            }
        } catch (err) {
            console.error('Error deleting form:', err);
            setError(err.message);
        }
    };

    const performDuplicate = async (id) => {
        setDuplicatingItems(prev => new Set(prev).add(id));
        try {
            await formsAPI.duplicateForm(id);
            fetchForms();
        } catch (err) {
            setError(err.message);
        } finally {
            setDuplicatingItems(prev => { const s = new Set(prev); s.delete(id); return s; });
        }
    };

    const actionFn = (type, id) => {
        if ('delete' === type) {
            handleDeleteClick(id);
        }
        if ('duplicate' === type) {
            performDuplicate(id);
        }
        if ('export' === type) {
            setExporting(id); // the picker: the form alone, or with everything it uses
        }
    };

    const renderContent = () => {
        if (error) {
            return (
                <div className="craftforms-admin-table-wrapper__error">
                    {sprintf(__('Error: %s', 'craftforms'), error)}
                    <button 
                        className="craftforms-admin-btn craftforms-admin-btn--outlined"
                        onClick={() => fetchForms()}
                    >
                        {__('Retry', 'craftforms')}
                    </button>
                </div>
            );
        }

        if (loading && forms.length === 0) {
            return (
                <div className="craftforms-admin-table-wrapper__loading">
                    {__('Loading forms...', 'craftforms')}
                </div>
            );
        }

        return !isEmpty(forms)
            ? (
                <>
                    <div className="craftforms-admin-table-scroll">
                        <table className="craftforms-admin-table craftforms-admin-table--forms">
                            <thead>
                            {table.getHeaderGroups().map(headerGroup => (
                                <tr key={headerGroup.id}>
                                    {headerGroup.headers.map(header => {
                                        const context = header.getContext();
                                        return (
                                            <th key={header.id} colSpan={header.colSpan}
                                                className={`craftforms-admin-table__col craftforms-admin-table__col--${context.header.id}`}>
                                                <div
                                                    {...{
                                                        className: header.column.getCanSort()
                                                            ? 'cursor-pointer select-none'
                                                            : '',
                                                        onClick: header.column.getToggleSortingHandler(),
                                                    }}
                                                >
                                                    {flexRender(
                                                        header.column.columnDef.header,
                                                        header.getContext()
                                                    )}
                                                </div>
                                            </th>
                                        );
                                    })}
                                </tr>
                            ))}
                            </thead>
                            <tbody>
                            {table.getRowModel().rows.map(row => {
                                const trClasses = [
                                    'craftforms-admin-table__row',
                                    row.id % 2 ? 'craftforms-admin-table__row--even' : 'craftforms-admin-table__row--odd',
                                ];
                                const formId = row.original.ID;
                                return (
                                    <Fragment key={row.id}>
                                    <tr className={trClasses.join(' ')}>
                                        {row.getVisibleCells().map(cell => {
                                            return (
                                                <td key={cell.id} className={`craftforms-admin-table__cell craftforms-admin-table__cell--${cell.column.id}`}>
                                                    {flexRender(
                                                        cell.column.columnDef.cell,
                                                        { ...cell.getContext(), actionFn, deletingItems, duplicatingItems, actionsSchema, expandedUsageId, toggleUsage }
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                    {expandedUsageId === formId && (
                                        <tr className="craftforms-admin-table__row craftforms-admin-table__row--details">
                                            <td colSpan={row.getVisibleCells().length} className="craftforms-admin-table__cell craftforms-admin-table__cell--details">
                                                <UsagePanel
                                                    formId={formId}
                                                    formTitle={row.original.post_title || `#${formId}`}
                                                    onClose={() => closeUsage(formId)}
                                                />
                                            </td>
                                        </tr>
                                    )}
                                    </Fragment>
                                );
                            })}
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
                    {search
                        ? __('No forms match your search.', 'craftforms')
                        : __('No forms found', 'craftforms')}
                </div>
            );
    };

    return (
        <div className="craftforms-admin-table-wrapper">
            <div className="craftforms-admin-table-toolbar">
                <input
                    type="search"
                    className="craftforms-admin-input craftforms-admin-search"
                    placeholder={__('Search forms by name…', 'craftforms')}
                    
                    value={searchInput}
                    onChange={(e) => onSearchChange(e.target.value)}
                    aria-label={__('Search forms', 'craftforms')}
                />
                <span className="craftforms-admin-table__total-count">
                    {sprintf(
                        /* translators: %d: number of forms. */
                        _n('%d form', '%d forms', totalItems, 'craftforms'),
                        totalItems
                    )}
                </span>
            </div>
            {renderContent()}
            <BundleExportModal
                isOpen={!!exporting}
                onClose={() => setExporting(0)}
                kind="form"
                id={exporting}
                single={{ path: `/craftforms/v1/export/form/${exporting}`, name: `form-${exporting}.craftform.html` }}
            />
        </div>
    );
}

export default FormsTable;