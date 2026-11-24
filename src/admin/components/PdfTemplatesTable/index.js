import { useState, useCallback, useEffect } from '@wordpress/element';
import { useReactTable, getCoreRowModel, flexRender } from '@tanstack/react-table';
import { isEmpty } from 'ramda';

import { pdfTemplatesAPI } from '../../services/api';
import pdfTemplatesColumns from '../../helpers/pdfTemplatesColumns';
import { getPageIndexAfterDelete } from '../../helpers/pagination';
import { downloadFromRest } from '../../helpers/download';
import { BundleExportModal } from '../Bundles';
import TablePagination from '../TablePagination';

// lang
const { __, sprintf } = wp.i18n;

function PdfTemplatesTable() {
    const [templates, setTemplates] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [exporting, setExporting] = useState(0);
    const [deletingItems, setDeletingItems] = useState(new Set());
    const [duplicatingItems, setDuplicatingItems] = useState(new Set());

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(0);

    // Fetch PDF templates from API
    const fetchTemplates = useCallback(async () => {
        setLoading(true);
        setError(null);

        try {
            const response = await pdfTemplatesAPI.getTemplates({
                page: pagination.pageIndex + 1,
                per_page: pagination.pageSize,
            });

            setTemplates(response.data);
            setTotalItems(response.total);
            setTotalPages(response.totalPages);
        } catch (err) {
            setError(err.message);
            console.error('Error fetching PDF templates:', err);
        } finally {
            setLoading(false);
        }
    }, [pagination.pageIndex, pagination.pageSize]);

    // Fetch data on mount and pagination changes
    useEffect(() => {
        fetchTemplates();
    }, [fetchTemplates]);

    const table = useReactTable({
        columns: pdfTemplatesColumns,
        data: templates,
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
            await pdfTemplatesAPI.deleteTemplate(id);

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
                fetchTemplates();
            }
        } catch (err) {
            console.error('Error deleting PDF template:', err);
            setError(err.message);
        }
    };

    const performDuplicate = async (id) => {
        setDuplicatingItems(prev => new Set(prev).add(id));
        try {
            await pdfTemplatesAPI.duplicateTemplate(id);
            fetchTemplates();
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
            setExporting(id); // the picker: the template alone, or with other items
        }
    };

    if (loading && templates.length === 0) {
        return (
            <div className="craftforms-admin-table-wrapper">
                <div className="craftforms-admin-table-wrapper__loading">
                    {__('Loading PDF templates...', 'craftforms')}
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
                        onClick={() => fetchTemplates()}
                    >
                        {__('Retry', 'craftforms')}
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="craftforms-admin-table-wrapper">
            {!isEmpty(templates)
                ? (
                    <>
                        <div className="craftforms-admin-table-scroll">
                            <table className="craftforms-admin-table craftforms-admin-table--pdf-templates">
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
                                    return (
                                        <tr key={row.id} className={trClasses.join(' ')}>
                                            {row.getVisibleCells().map(cell => {
                                                return (
                                                    <td key={cell.id} className={`craftforms-admin-table__cell craftforms-admin-table__cell--${cell.column.id}`}>
                                                        {flexRender(
                                                            cell.column.columnDef.cell,
                                                            { ...cell.getContext(), actionFn, deletingItems, duplicatingItems }
                                                        )}
                                                    </td>
                                                );
                                            })}
                                        </tr>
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
                        {__('No PDF templates found', 'craftforms')}
                    </div>
                )}
            <BundleExportModal
                isOpen={!!exporting}
                onClose={() => setExporting(0)}
                kind="pdf"
                id={exporting}
                single={{ path: `/craftforms/v1/export/pdf-template/${exporting}`, name: `pdf-template-${exporting}.craftpdf.html` }}
            />
        </div>
    );
}

export default PdfTemplatesTable;
