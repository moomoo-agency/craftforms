import { useState, useCallback, useEffect, useMemo, useRef } from '@wordpress/element';
import { useReactTable, getCoreRowModel, flexRender } from '@tanstack/react-table';
import { isEmpty, head } from 'ramda';

import { submissionsAPI } from '../../services/api';
import {
    formatDate, idColumn, createdColumn, fromColumn, titleColumn, refererColumn, actionsColumn, fieldColumn,
} from '../../helpers/columns';
import { columnableFields, guessColumns, loadColumnChoice, saveColumnChoice } from '../../helpers/submissionColumns';
import ColumnChips from './ColumnChips';
import { useSealedInbox, SealedInboxBar } from './SealedInbox';
import FieldFilters from '../FieldFilters';
import { getPageIndexAfterDelete } from '../../helpers/pagination';
import { hasFiles } from '../../helpers/fileFieldLinks';
import FileLinks from '../FileLinks';
import RepeaterRows, { isRepeaterEntry } from '../RepeaterRows';
import Modal from '../Modal';
import { InfoIcon } from '../Icons';
import DetailsSection from '../DetailsSection';
import ModalPagination from '../ModalPagination';
import { shortUrl } from '../../helpers/columns';
import StatusBadge from '../StatusBadge';
import { AdminExtensionSlot, getAdminExtensions } from '../../extensions';
import TablePagination from '../TablePagination';
import { plainLabel } from '../../helpers/format';

// lang
const { __, _n, sprintf } = wp.i18n;

// Opt-in chips in every view: where the visitor was, and what extensions add (slot
// 'submissions.metaColumns': { key: '@name', label, column }, e.g. what they booked or ordered).
const metaColumns = () => ({
    '@referer': { label: __('Page', 'craftforms'), column: refererColumn },
    ...Object.fromEntries(getAdminExtensions('submissions.metaColumns').map(({ key, ...rest }) => [key, rest])),
});

// Which statuses a status filter can show, for the legend.
const LEGEND_FOR = {
    any: ['unread', 'abandoned'],
    unread: ['unread'],
    read: [],
    abandoned: ['abandoned'],
};

function FormSubmissionsTable({ onTotalItemsChange, onFiltersChange }) {
    const [submissions, setSubmissions] = useState([]);
    // Encrypted inbox: sealed rows opened in the browser with the passphrase.
    const inbox = useSealedInbox();
    const [selectedItem, setSelectedItem] = useState({});
    const [selectedItemIndex, setSelectedItemIndex] = useState(null);
    const [openDeleteModal, setOpenDeleteModal] = useState(false);
    const [openInfoModal, setOpenInfoModal] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [deleteTimer, setDeleteTimer] = useState(null);
    const [deletingItems, setDeletingItems] = useState(new Set());
    const [selectedRows, setSelectedRows] = useState(new Set());
    const [confirmingBulkDelete, setConfirmingBulkDelete] = useState(false);
    // ?status=unread (from the Overview's "All N unread") starts the list filtered.
    const [statusFilter, setStatusFilter] = useState(() => {
        const param = new URLSearchParams(window.location.search).get('status') || '';
        return ['unread', 'read', 'abandoned'].includes(param) ? param : 'any';
    });
    // Delete confirmation for submissions that carry uploaded files: { ids, fileCount }.
    const [deleteRequest, setDeleteRequest] = useState(null);
    const [deleteFilesToo, setDeleteFilesToo] = useState(false);
    const [deletingWithFiles, setDeletingWithFiles] = useState(false);
    const [notice, setNotice] = useState('');
    // The full submission behind the open modal is still loading (list rows are lean).
    const [detailLoading, setDetailLoading] = useState(false);
    const openIdRef = useRef(null);
    // "Marked as read" after opening an unread submission, shown in the modal
    // footer and spoken by its live region.
    const [readNotice, setReadNotice] = useState('');
    // Second click of the modal's Delete (no timer; resets when the modal moves on).
    const [modalConfirmDelete, setModalConfirmDelete] = useState(false);
    // Last delete, for "Moved to trash · Undo": { ids }. Stays until the next
    // delete or until used — no timeout to race.
    const [undo, setUndo] = useState(null);
    // ?s= search, kept in the URL; the input updates `search` after a pause.
    const [searchInput, setSearchInput] = useState(() => new URLSearchParams(window.location.search).get('s') || '');
    const [search, setSearch] = useState(searchInput.trim());
    // Created: newest first (desc) or oldest first (asc).
    const [order, setOrder] = useState('desc');
    // A picked form's filters by answer and the field it is sorted by ('' = the date).
    const [fieldFilters, setFieldFilters] = useState([]);
    const [sortField, setSortField] = useState('');
    const [filtersReady, setFiltersReady] = useState(false);

    // ?form=<id> starts the list on one form (and is kept in the URL).
    const [formId, setFormId] = useState(() => parseInt(new URLSearchParams(window.location.search).get('form') || '0', 10) || 0);
    const [forms, setForms] = useState([]);
    // { formId, fields } — fields of the picked form, so a stale response for
    // another form is never used.
    const [formFields, setFormFields] = useState({ formId: 0, fields: [] });
    // Visible columns for the picked form: field names, plus metaColumns() keys
    // (All forms keeps its meta chips under form 0).
    const [visibleColumns, setVisibleColumns] = useState(() => (loadColumnChoice(0) || []).filter((key) => metaColumns()[key]));
    // The form and fields the rows on screen were fetched for. Columns follow
    // this, not the picked form, so a form switch never shows the new form's
    // columns over the old rows (all "—") while the new rows load.
    const [rowsView, setRowsView] = useState({ formId: 0, fields: [] });

    const [pagination, setPagination] = useState({
        pageIndex: 0,
        pageSize: 10,
    });
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(0);

    // Every column-able field comes back with the rows, so toggling a chip
    // needs no refetch.
    const fieldNames = formFields.fields.map((f) => f.name);

    // Fetch submissions from API
    const fetchSeq = useRef(0);
    const fetchSubmissions = useCallback(async () => {
        // A slow answer to an earlier search must not replace a newer one.
        const seq = ++fetchSeq.current;
        setLoading(true);
        setError(null);

        try {
            const size = pagination.pageSize;
            const query = { per_page: size, status: statusFilter, formId, view: 'list', fields: formId ? fieldNames : [], order };
            const getPage = (page) => submissionsAPI.getSubmissions({
                ...query, page, search, filters: formId ? fieldFilters : [], sort: formId ? sortField : '',
            });
            let response;
            // The server can't search encrypted answers: the browser does, and shows its
            // matches before the server's. A "#123" search is by ID; filters by answer
            // leave encrypted ones out.
            if (search && !/^#\d+$/.test(search) && !(formId && fieldFilters.length)) {
                const found = await inbox.searchSealed(
                    search,
                    JSON.stringify([statusFilter, formId, order, query.fields]),
                    (page) => submissionsAPI.getSubmissions({ ...query, per_page: 100, page, sealed: 'only' }),
                    query.fields
                );
                const start = pagination.pageIndex * size;
                const own = found.slice(start, start + size);
                // The server's rows continue after them, so they can start inside one of its pages.
                const offset = Math.max(0, start - found.length);
                const first = Math.floor(offset / size) + 1;
                const skip = offset % size;
                response = await getPage(first);
                let rows = response.data.slice(skip);
                if (skip && own.length + rows.length < size && first < response.totalPages) {
                    rows = rows.concat((await getPage(first + 1)).data);
                }
                const total = response.total + found.length;
                response = { data: [...own, ...rows].slice(0, size), total, totalPages: Math.ceil(total / size) };
            } else {
                inbox.forgetSearch();
                response = await getPage(pagination.pageIndex + 1);
            }
            const rows = await inbox.openRows(response.data, formId ? fieldNames : []);
            if (seq !== fetchSeq.current) return;

            setSubmissions(rows);
            setRowsView({ formId, fields: formFields.fields });
            setTotalItems(response.total);
            setTotalPages(response.totalPages);

            // Notify parent component of total items change
            if (onTotalItemsChange) {
                onTotalItemsChange(response.total);
            }
        } catch (err) {
            if (seq !== fetchSeq.current) return;
            setError(err.message);
            console.error('Error fetching submissions:', err);
        } finally {
            if (seq === fetchSeq.current) setLoading(false);
        }
    }, [pagination.pageIndex, pagination.pageSize, statusFilter, formId, formFields, search, order, fieldFilters, sortField, inbox.openRows, inbox.searchSealed, inbox.forgetSearch]);

    // Typing pauses for 300ms before the list searches; ?s= follows.
    useEffect(() => {
        const next = searchInput.trim();
        if (next === search) return;
        const timer = setTimeout(() => {
            setSearch(next);
            setSelectedRows(new Set());
            setPagination(p => ({ ...p, pageIndex: 0 }));
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    useEffect(() => {
        const url = new URL(window.location.href);
        if (search) {
            url.searchParams.set('s', search);
        } else {
            url.searchParams.delete('s');
        }
        window.history.replaceState(null, '', url.toString());
    }, [search]);

    // The page's Export follows what's on screen.
    useEffect(() => {
        if (onFiltersChange) {
            const form = forms.find((f) => f.id === formId);
            onFiltersChange({ formId, formTitle: form ? form.title : '', status: statusFilter, search, total: totalItems, fieldFilters, sort: sortField, order });
        }
    }, [formId, forms, statusFilter, search, totalItems, fieldFilters, sortField, order]);

    // Fetch data on mount and on pagination/filter changes — for a picked form,
    // once its fields (and so its columns) are known.
    useEffect(() => {
        if (formId && formFields.formId !== formId) {
            return;
        }
        fetchSubmissions();
    }, [fetchSubmissions, formFields.formId]);

    useEffect(() => {
        submissionsAPI.getSubmissionForms()
            .then(setForms)
            .catch((err) => console.error('Error fetching submission forms:', err));
    }, []);

    // A picked form: load its fields, then its remembered or guessed columns.
    useEffect(() => {
        const url = new URL(window.location.href);
        if (formId) {
            url.searchParams.set('form', formId);
        } else {
            url.searchParams.delete('form');
        }
        window.history.replaceState(null, '', url.toString());

        // Another form: its own filters and sort, from none.
        setFieldFilters([]);
        setSortField('');
        if (!formId) {
            setFormFields({ formId: 0, fields: [] });
            setVisibleColumns((loadColumnChoice(0) || []).filter((key) => metaColumns()[key]));
            return;
        }
        let cancelled = false;
        submissionsAPI.getSubmissionFormFields(formId)
            .then((fields) => {
                if (cancelled) return;
                const usable = columnableFields(fields);
                const names = usable.map((f) => f.name);
                const saved = loadColumnChoice(formId);
                setVisibleColumns(saved
                    ? saved.filter((key) => names.includes(key) || metaColumns()[key])
                    : guessColumns(usable));
                setFiltersReady(!!fields.filtersReady);
                setFormFields({ formId, fields: usable });
            })
            .catch((err) => {
                if (cancelled) return;
                console.error('Error fetching form fields:', err);
                setVisibleColumns([]);
                setFormFields({ formId, fields: [] });
            });
        return () => { cancelled = true; };
    }, [formId]);

    const onToggleColumn = (key) => {
        setVisibleColumns((prev) => {
            const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
            saveColumnChoice(formId, next);
            return next;
        });
    };

    // Deep link from the Files screen: ?submission=<id> opens that submission.
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const deepId = parseInt(params.get('submission') || '0', 10);
        if (!deepId) return;

        submissionsAPI.getSubmission(deepId)
            .then((item) => {
                readItem(item, null);
                setOpenInfoModal(true);
            })
            .catch((err) => setNotice(err.message));
    }, []);

    // Clear selection when navigating to a different page
    useEffect(() => {
        setSelectedRows(new Set());
    }, [pagination.pageIndex]);

    const onSelectRow = (id, checked) => {
        setSelectedRows(prev => {
            const next = new Set(prev);
            checked ? next.add(id) : next.delete(id);
            return next;
        });
    };

    const onSelectAll = (checked) => {
        setSelectedRows(checked ? new Set(submissions.map(s => s.id)) : new Set());
    };

    const filesIn = (ids) => submissions
        .filter(s => ids.includes(s.id))
        .reduce((sum, s) => sum + (s.file_count || 0), 0);

    // Re-fetch after deleting `count` rows, staying on the same page when possible.
    const refreshAfterDelete = (count) => {
        inbox.forgetSearch();
        const newPageIndex = getPageIndexAfterDelete(
            pagination.pageIndex, totalItems, count, pagination.pageSize
        );
        if (newPageIndex !== pagination.pageIndex) {
            setPagination(prev => ({ ...prev, pageIndex: newPageIndex }));
        } else {
            fetchSubmissions();
        }
    };

    // Trash `ids`, refresh, and offer Undo — unless the files went too, which
    // a restore can't bring back. Failures land in the notice line; the list
    // stays as it was.
    const deleteIds = async (ids, { deleteFiles = false } = {}) => {
        try {
            const results = await Promise.all(ids.map(id =>
                submissionsAPI.deleteSubmission(id, deleteFiles ? { deleteFiles: true } : undefined)
            ));
            const kept = results.reduce((sum, r) => sum + ((r && r.files_kept) || 0), 0);
            setNotice(kept > 0
                ? sprintf(_n(
                    '%d file was kept because a WooCommerce order still links to it.',
                    '%d files were kept because a WooCommerce order still links to them.',
                    kept, 'craftforms'
                ), kept)
                : '');
            setUndo(deleteFiles ? null : { ids });
            setSelectedRows(new Set());
            refreshAfterDelete(ids.length);
        } catch (err) {
            console.error('Error deleting submissions:', err);
            setUndo(null);
            setNotice(sprintf(__('Could not delete: %s', 'craftforms'), err.message));
        }
    };

    const undoDelete = async () => {
        if (!undo) return;
        const { ids } = undo;
        setUndo(null);
        try {
            await Promise.all(ids.map(id => submissionsAPI.restoreSubmission(id)));
            setNotice(sprintf(_n('%d submission restored.', '%d submissions restored.', ids.length, 'craftforms'), ids.length));
            inbox.forgetSearch();
            fetchSubmissions();
        } catch (err) {
            setNotice(sprintf(__('Could not restore: %s', 'craftforms'), err.message));
        }
    };

    const confirmDeleteWithFiles = async () => {
        if (!deleteRequest) return;
        setDeletingWithFiles(true);
        await deleteIds(deleteRequest.ids, { deleteFiles: deleteFilesToo });
        setDeletingWithFiles(false);
        setDeleteRequest(null);
    };

    const handleBulkDelete = async () => {
        const selectedIds = [...selectedRows];
        const fileCount = filesIn(selectedIds);
        if (fileCount > 0) {
            setDeleteFilesToo(false);
            setDeleteRequest({ ids: selectedIds, fileCount });
            return;
        }

        // Two steps, no timer: the button asks until clicked again or left.
        if (!confirmingBulkDelete) {
            setConfirmingBulkDelete(true);
            return;
        }
        setConfirmingBulkDelete(false);
        await deleteIds(selectedIds);
    };

    const checkboxColumn = {
        id: 'select',
        header: () => {
            const allSelected = submissions.length > 0 && submissions.every(s => selectedRows.has(s.id));
            const someSelected = submissions.some(s => selectedRows.has(s.id));
            return (
                <input
                    type="checkbox"
                    checked={allSelected}
                    ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                    onChange={e => onSelectAll(e.target.checked)}
                    aria-label={__('Select all submissions on this page', 'craftforms')}
                />
            );
        },
        cell: ({ row }) => (
            <input
                type="checkbox"
                checked={selectedRows.has(row.original.id)}
                onChange={e => onSelectRow(row.original.id, e.target.checked)}
                aria-label={sprintf(__('Select submission #%d', 'craftforms'), row.original.id)}
            />
        ),
    };

    // The person first: All forms shows the guessed sender, one form shows its
    // chosen fields (form order) and the first of them opens the row. With no
    // field picked the date opens it. ID sits last, next to the actions.
    const tableColumns = useMemo(() => {
        const metaCols = Object.keys(metaColumns())
            .filter((key) => visibleColumns.includes(key))
            .map((key) => metaColumns()[key].column);
        if (!rowsView.formId) {
            return [checkboxColumn, fromColumn, titleColumn, createdColumn(false), ...metaCols, idColumn, actionsColumn];
        }
        const fieldCols = rowsView.fields
            .filter((f) => visibleColumns.includes(f.name))
            .map((f, i) => fieldColumn(f, i === 0));
        return [checkboxColumn, ...fieldCols, createdColumn(fieldCols.length === 0), ...metaCols, idColumn, actionsColumn];
    }, [rowsView, visibleColumns, submissions, selectedRows]);

    const table = useReactTable({
        columns: tableColumns,
        data: submissions,
        getCoreRowModel: getCoreRowModel(),
        manualPagination: true,
        pageCount: totalPages,
        onPaginationChange: setPagination,
        state: {
            pagination
        },
    });

    // List rows are lean: show what the row has at once, then the full
    // submission (marking it read on the way, which returns it too).
    // Legend entries only for statuses on screen (and possible under the filter).
    const legend = LEGEND_FOR[statusFilter].filter((st) => submissions.some((row) => row.status === st));

    // The column that opens the row also heads each item in the list view.
    const primaryColumnId = (tableColumns.find((c) => c.id === 'from' || c.id.startsWith('field-')) || { id: 'created' }).id;

    const readItem = async (item, index) => {
        if (!item.id) return;

        openIdRef.current = item.id;
        setReadNotice('');
        setModalConfirmDelete(false);
        setSelectedItem(item);
        setSelectedItemIndex(index);
        if (item.data) return;

        setDetailLoading(true);
        try {
            let full;
            if (item.status === 'unread') {
                full = await submissionsAPI.updateStatus(item.id, 'read');
                setSubmissions(prev => prev.map(sub =>
                    sub.id === item.id ? { ...sub, status: 'read' } : sub
                ));
                if (openIdRef.current === item.id) {
                    setReadNotice(__('Marked as read', 'craftforms'));
                }
            } else {
                full = await submissionsAPI.getSubmission(item.id);
            }
            full = await inbox.openFull(full);
            // Paging through the modal can outrun a response.
            if (openIdRef.current === item.id) {
                setSelectedItem(full);
            }
        } catch (err) {
            console.error('Error loading submission:', err);
            setNotice(err.message);
        } finally {
            if (openIdRef.current === item.id) {
                setDetailLoading(false);
            }
        }
    };

    // IP address and browser are not kept for the encrypted inbox.
    const unknownMeta = selectedItem?.sealed ? __('Not kept', 'craftforms') : __('Unknown', 'craftforms');

    // The inbox was unlocked or locked: reload the rows, and the open submission.
    const afterUnlock = () => {
        inbox.forgetSearch();
        fetchSubmissions();
        if (selectedItem?.id) {
            readItem({ ...selectedItem, data: undefined, status: 'read' }, selectedItemIndex);
        }
    };

    // Handle delete button click - first click shows warning, second click deletes
    const handleDeleteClick = (id) => {
        const fileCount = filesIn([id]);
        if (fileCount > 0) {
            setDeleteFilesToo(false);
            setDeleteRequest({ ids: [id], fileCount });
            return;
        }

        if (deletingItems.has(id)) {
            cancelDelete(id);
            deleteIds([id]);
        } else {
            // First click: the row's delete turns into a "Delete?" button.
            setDeletingItems(prev => new Set(prev).add(id));
        }
    };

    const cancelDelete = (id) => {
        setDeletingItems(prev => {
            const next = new Set(prev);
            next.delete(id);
            return next;
        });
    };

    const doSetStatus = async (newStatus) => {
        if (!selectedItem.id) return;

        try {
            const response = await submissionsAPI.updateStatus(selectedItem.id, newStatus);
            
            // Update local state
            setReadNotice(newStatus === 'read' ? __('Marked as read', 'craftforms') : __('Marked as unread', 'craftforms'));
            setSelectedItem(prev => ({ ...prev, status: newStatus }));
            setSubmissions(prev => prev.map(sub => 
                sub.id === selectedItem.id ? { ...sub, status: newStatus } : sub
            ));
        } catch (err) {
            console.error('Error updating submission status:', err);
            setReadNotice(sprintf(__('Could not change the status: %s', 'craftforms'), err.message));
        }
    };

    // The modal's Delete: files get the usual confirmation modal, otherwise a
    // second click on "Delete?" trashes it, closes the modal and offers Undo.
    const deleteFromModal = () => {
        const id = selectedItem.id;
        if (!id) return;
        if ((selectedItem.file_count || 0) > 0) {
            setDeleteFilesToo(false);
            setDeleteRequest({ ids: [id], fileCount: selectedItem.file_count });
            doCloseInfoModal();
            return;
        }
        if (!modalConfirmDelete) {
            setModalConfirmDelete(true);
            return;
        }
        doCloseInfoModal();
        deleteIds([id]);
    };

    const doOpenInfoModal = (id) => {
        const submission = head(submissions.filter(o => o.id === id));
        const index = submissions.map(o => o.id).indexOf(id);

        readItem(submission, index);
        setOpenInfoModal(true);
    };

    const doCloseInfoModal = () => {
        openIdRef.current = null;
        setDetailLoading(false);
        setReadNotice('');
        setModalConfirmDelete(false);
        const url = new URL(window.location.href);
        if (url.searchParams.has('submission')) {
            url.searchParams.delete('submission');
            window.history.replaceState(null, '', url.toString());
        }
        setSelectedItem({});
        setSelectedItemIndex(null);
        setOpenInfoModal(false);
    };

    const actionFn = (type, id) => {
        if ('delete' === type) {
            handleDeleteClick(id);
        } else if ('cancel-delete' === type) {
            cancelDelete(id);
        } else if ('view' === type) {
            doOpenInfoModal(id);
        }
    };

    const goPrev = useCallback(() => {
        const newIndex = selectedItemIndex - 1;
        const newItem = submissions[newIndex];
        if (newItem && !isEmpty(newItem)) {
            readItem(newItem, newIndex);
        }
    }, [selectedItemIndex, submissions]);

    const goNext = useCallback(() => {
        const newIndex = selectedItemIndex + 1;
        const newItem = submissions[newIndex];
        if (newItem && !isEmpty(newItem)) {
            readItem(newItem, newIndex);
        }
    }, [selectedItemIndex, submissions]);

    const maybeDisablePrev = useCallback(() => {
        const newIndex = selectedItemIndex - 1;
        const newItem = submissions[newIndex];
        return newIndex < 0 || !newItem || isEmpty(newItem);
    }, [selectedItemIndex, submissions]);

    const maybeDisableNext = useCallback(() => {
        const newIndex = selectedItemIndex + 1;
        const newItem = submissions[newIndex];
        return newIndex >= submissions.length || !newItem || isEmpty(newItem);
    }, [selectedItemIndex, submissions]);

    const getProperFieldLabel = (v) => {
        const labels = {
            name: __('Name', 'craftforms'),
            email: __('Email', 'craftforms'),
            message: __('Message', 'craftforms'),
            subject: __('Subject', 'craftforms'),
        };

        return labels[v] ? labels[v] : v;
    };

    return (
        <div className="craftforms-admin-table-wrapper">
            <div className="craftforms-submissions-toolbar">
                <input
                    type="search"
                    className="craftforms-admin-input craftforms-admin-search"
                    placeholder={__('Search submissions…', 'craftforms')}
                    aria-label={__('Search submissions', 'craftforms')}
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                />
                {forms.length > 0 && (
                    <select
                        className="craftforms-admin-select"
                        aria-label={__('Filter by form', 'craftforms')}
                        value={formId}
                        onChange={(e) => {
                            setFormId(parseInt(e.target.value, 10) || 0);
                            setSelectedRows(new Set());
                            setPagination(p => ({ ...p, pageIndex: 0 }));
                        }}
                    >
                        <option value={0}>{__('All forms', 'craftforms')}</option>
                        {formId > 0 && !forms.some((f) => f.id === formId) && (
                            <option value={formId}>{sprintf(__('Form #%d', 'craftforms'), formId)}</option>
                        )}
                        {forms.map((f) => (
                            <option key={f.id} value={f.id}>{`${f.title} (${f.total})`}</option>
                        ))}
                    </select>
                )}
                <select
                    className="craftforms-admin-select"
                    aria-label={__('Filter by status', 'craftforms')}
                    value={statusFilter}
                    onChange={(e) => {
                        setStatusFilter(e.target.value);
                        setPagination(p => ({ ...p, pageIndex: 0 }));
                    }}
                >
                    <option value="any">{__('All statuses', 'craftforms')}</option>
                    <option value="unread">{__('Unread', 'craftforms')}</option>
                    <option value="read">{__('Read', 'craftforms')}</option>
                    <option value="abandoned">{__('Abandoned', 'craftforms')}</option>
                </select>
                {legend.length > 0 && (
                    <span className="craftforms-submissions-legend" aria-hidden="true">
                        {legend.includes('unread') && (
                            <span className="craftforms-submissions-legend__item craftforms-submissions-legend__item--unread">{__('Unread', 'craftforms')}</span>
                        )}
                        {legend.includes('abandoned') && (
                            <span className="craftforms-submissions-legend__item craftforms-submissions-legend__item--abandoned">{__('Abandoned', 'craftforms')}</span>
                        )}
                    </span>
                )}
                <span className="craftforms-submissions-toolbar__notice" role="status">
                    {undo ? (
                        <>
                            {sprintf(_n('%d submission moved to the trash.', '%d submissions moved to the trash.', undo.ids.length, 'craftforms'), undo.ids.length)}
                            {' '}
                            <button type="button" className="craftforms-admin-table__link" onClick={undoDelete}>
                                {__('Undo', 'craftforms')}
                            </button>
                        </>
                    ) : notice}
                </span>
            </div>
            {formFields.formId === formId && (loading || !isEmpty(submissions)) && (
                <ColumnChips
                    fields={formFields.fields}
                    metaColumns={metaColumns()}
                    visible={visibleColumns}
                    onToggle={onToggleColumn}
                    needsField={formId > 0 && !formFields.fields.some((f) => visibleColumns.includes(f.name))}
                />
            )}
            {formId > 0 && formFields.formId === formId && (
                <div className="craftforms-submissions-filters">
                <FieldFilters
                    fields={formFields.fields}
                    value={fieldFilters}
                    ready={filtersReady}
                    onChange={(next) => {
                        setFieldFilters(next);
                        setSelectedRows(new Set());
                        setPagination(p => ({ ...p, pageIndex: 0 }));
                    }}
                />
                </div>
            )}
            <SealedInboxBar inbox={inbox} onChange={afterUnlock} />
            {error ? (
                <div className="craftforms-admin-table-wrapper__error" role="alert">
                    <span>{__('The submissions could not be loaded.', 'craftforms')} {error}</span>
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--outlined"
                        onClick={() => fetchSubmissions()}
                    >
                        {__('Retry', 'craftforms')}
                    </button>
                </div>
            ) : loading && isEmpty(submissions) ? (
                <div className="craftforms-admin-table-wrapper__loading" role="status">
                    {__('Loading submissions…', 'craftforms')}
                </div>
            ) : !isEmpty(submissions)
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
                                    onBlur={() => setConfirmingBulkDelete(false)}
                                >
                                    {confirmingBulkDelete
                                        ? __('Confirm delete', 'craftforms')
                                        : sprintf(__('Delete %d selected', 'craftforms'), selectedRows.size)
                                    }
                                </button>
                            </div>
                        )}
                        <div className={`craftforms-admin-table-scroll${loading ? ' is-loading' : ''}`} aria-busy={loading || undefined}>
                            <table className="craftforms-admin-table craftforms-admin-table--form-submissions">
                                <thead>
                                {table.getHeaderGroups().map(headerGroup => (
                                    <tr key={headerGroup.id}>
                                        {headerGroup.headers.map(header => {
                                            const context = header.getContext();
                                            const isPrimary = header.id === primaryColumnId;
                                            // The date always sorts; a field's column too once answers are indexed.
                                            const sortKey = header.id === 'created' ? '' : (filtersReady && header.id.startsWith('field-') ? header.id.slice(6) : null);
                                            const sorted = sortKey !== null && sortKey === sortField;
                                            return (
                                                <th key={header.id} colSpan={header.colSpan}
                                                    data-cf-primary={isPrimary ? '' : undefined}
                                                    data-select-all-label={header.id === 'select' ? __('Select all', 'craftforms') : undefined}
                                                    aria-sort={sorted ? (order === 'desc' ? 'descending' : 'ascending') : undefined}
                                                    className={`craftforms-admin-table__col craftforms-admin-table__col--${context.header.id}`}>
                                                    {sortKey !== null ? (
                                                        <button
                                                            type="button"
                                                            className={`craftforms-admin-table__sort${sorted ? '' : ' is-idle'}`}
                                                            onClick={() => {
                                                                if (sorted) {
                                                                    setOrder(o => (o === 'desc' ? 'asc' : 'desc'));
                                                                } else {
                                                                    setSortField(sortKey);
                                                                    // A field reads A to Z first; the date newest first.
                                                                    setOrder(sortKey ? 'asc' : 'desc');
                                                                }
                                                                setPagination(p => ({ ...p, pageIndex: 0 }));
                                                            }}
                                                            title={!sorted
                                                                ? __('Sort by this column', 'craftforms')
                                                                : sortKey
                                                                    ? (order === 'asc' ? __('A to Z, earliest or lowest first — turn round', 'craftforms') : __('Z to A, latest or highest first — turn round', 'craftforms'))
                                                                    : (order === 'desc' ? __('Newest first — show oldest first', 'craftforms') : __('Oldest first — show newest first', 'craftforms'))}
                                                        >
                                                            {flexRender(header.column.columnDef.header, context)}
                                                            <svg
                                                                className={`craftforms-admin-table__sort-icon${sorted && order === 'asc' ? ' is-asc' : ''}`}
                                                                width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"
                                                            >
                                                                <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                                                            </svg>
                                                        </button>
                                                    ) : flexRender(header.column.columnDef.header, context)}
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
                                        `craftforms-admin-table__row--${row.original.status}`,
                                        selectedRows.has(row.original.id) ? 'craftforms-admin-table__row--selected' : '',
                                    ].filter(Boolean);
                                    return (
                                        <tr key={row.id} className={trClasses.join(' ')}>
                                            {row.getVisibleCells().map(cell => {
                                                return (
                                                    <td key={cell.id} className={`craftforms-admin-table__cell craftforms-admin-table__cell--${cell.column.id}${cell.column.id === primaryColumnId ? ' craftforms-admin-table__cell--primary' : ''}`}>
                                                        {flexRender(
                                                            cell.column.columnDef.cell,
                                                            { ...cell.getContext(), actionFn, deletingItems }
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
                        {formId || statusFilter !== 'any' || search ? (
                            <>
                                <p>{__('No submissions match these filters', 'craftforms')}</p>
                                <p className="craftforms-submissions-empty__actions">
                                    {search && (
                                        <button type="button" className="craftforms-admin-table__link" onClick={() => { setSearchInput(''); setSearch(''); }}>
                                            {__('Clear search', 'craftforms')}
                                        </button>
                                    )}
                                    {statusFilter !== 'any' && (
                                        <button type="button" className="craftforms-admin-table__link" onClick={() => setStatusFilter('any')}>
                                            {__('Show all statuses', 'craftforms')}
                                        </button>
                                    )}
                                    {formId > 0 && (
                                        <button type="button" className="craftforms-admin-table__link" onClick={() => setFormId(0)}>
                                            {__('Show all forms', 'craftforms')}
                                        </button>
                                    )}
                                </p>
                            </>
                        ) : __('No form submissions', 'craftforms')}
                    </div>
                )}


            {/* Delete confirmation for submissions with uploaded files */}
            <Modal
                isOpen={deleteRequest !== null}
                onClose={() => !deletingWithFiles && setDeleteRequest(null)}
                title={deleteRequest && deleteRequest.ids.length > 1
                    ? sprintf(__('Delete %d submissions?', 'craftforms'), deleteRequest.ids.length)
                    : __('Delete submission?', 'craftforms')}
                className="craftforms-admin-modal--small"
            >
                <div className="craftforms-admin-modal__content">
                    <p>
                        {deleteRequest && sprintf(
                            _n(
                                'Moves to the trash. %d uploaded file is attached.',
                                'Moves to the trash. %d uploaded files are attached.',
                                deleteRequest.fileCount, 'craftforms'
                            ),
                            deleteRequest.fileCount
                        )}
                    </p>
                    <label className="craftforms-admin-checkbox craftforms-submissions-delete-files">
                        <input
                            type="checkbox"
                            checked={deleteFilesToo}
                            onChange={(e) => setDeleteFilesToo(e.target.checked)}
                        />
                        <span>{__('Also permanently delete the uploaded files now', 'craftforms')}</span>
                    </label>
                    <p className="craftforms-admin-field-hint">
                        {deleteFilesToo
                            ? __('This cannot be undone. Files a WooCommerce order still links to are kept.', 'craftforms')
                            : __('Files are kept until the submission is permanently deleted from the trash.', 'craftforms')}
                    </p>
                </div>
                <div className="craftforms-admin-modal__footer">
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--outlined"
                        onClick={() => setDeleteRequest(null)}
                        disabled={deletingWithFiles}
                    >
                        {__('Cancel', 'craftforms')}
                    </button>
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--danger"
                        onClick={confirmDeleteWithFiles}
                        disabled={deletingWithFiles}
                    >
                        {deletingWithFiles ? __('Deleting…', 'craftforms') : __('Delete', 'craftforms')}
                    </button>
                </div>
            </Modal>

            {/* View Submission Modal */}
            <Modal
                isOpen={openInfoModal}
                onClose={doCloseInfoModal}
                title={(() => {
                    // "Contact form · Jane Doe · #3343": which form, who, which one.
                    const who = selectedItem.from?.name || selectedItem.from?.email;
                    const form = selectedItem.title;
                    const base = form
                        ? (who
                            /* translators: 1: form title, 2: sender name or email, 3: submission ID */
                            ? sprintf(__('%1$s · %2$s · #%3$d', 'craftforms'), form, who, selectedItem.id || 0)
                            /* translators: 1: form title, 2: submission ID */
                            : sprintf(__('%1$s · #%2$d', 'craftforms'), form, selectedItem.id || 0))
                        : sprintf(__('Form submission #%d', 'craftforms'), selectedItem.id || 0);
                    if (!selectedItem.price_formatted || !selectedItem.currency) return base;
                    let symbol = selectedItem.currency;
                    try {
                        symbol = new Intl.NumberFormat('en', {
                            style: 'currency', currency: selectedItem.currency,
                            minimumFractionDigits: 0, maximumFractionDigits: 0,
                        }).formatToParts(0).find(p => p.type === 'currency')?.value ?? selectedItem.currency;
                    } catch(e) {}
                    return `${base} \u2014 ${symbol}${selectedItem.price_formatted}`;
                })()}
                className="craftforms-admin-modal--large"
            >
                <div className="craftforms-admin-modal__content">
                    {detailLoading && !selectedItem.data ? (
                        <p className="craftforms-admin-modal__loading">{__('Loading…', 'craftforms')}</p>
                    ) : (
                    <>
                        {/* When, where and in what language — what an owner reads first,
                            so it isn't folded away with the technical details. */}
                        <p className="craftforms-admin-submission__summary">
                            {[
                                formatDate(selectedItem.created_at),
                                selectedItem.referer ? shortUrl(selectedItem.referer) : null,
                                selectedItem.language,
                                selectedItem.related_item,
                            ].filter(Boolean).join(' · ')}
                        </p>
                        <DetailsSection
                            icon={<InfoIcon />}
                            title={__('Technical details', 'craftforms')}
                        >
                            <div className="craftforms-admin__meta">
                                <div className="craftforms-admin__meta-item">
                                    <div>
                                        <span>{__('Date', 'craftforms')}</span>
                                        <span>{formatDate(selectedItem.created_at)}</span>
                                    </div>
                                </div>
                                <div className="craftforms-admin__meta-item">
                                    <div>
                                        <span>ID</span>
                                        <span>#{selectedItem.id ? selectedItem.id : 0}</span>
                                    </div>
                                    <div>
                                        <span>{__('Referer/URL', 'craftforms')}</span>
                                        <span>{selectedItem.referer}</span>
                                    </div>
                                </div>
                                <div className="craftforms-admin__meta-item">
                                    <div>
                                        <span>IP</span>
                                        <span>{selectedItem && selectedItem.meta && selectedItem.meta.ip_address ? selectedItem.meta.ip_address : unknownMeta}</span>
                                    </div>
                                    <div>
                                        <span>{__('User agent', 'craftforms')}</span>
                                        <span>{selectedItem && selectedItem.meta && selectedItem.meta.user_agent ? selectedItem.meta.user_agent : unknownMeta}</span>
                                    </div>
                                </div>
                                {selectedItem.meta?.last_step?.position > 0 && (
                                    <div className="craftforms-admin__meta-item">
                                        <div>
                                            <span>{__('Left at step', 'craftforms')}</span>
                                            <span>
                                                {sprintf(
                                                    /* translators: 1: step number, 2: number of steps, 3: step title */
                                                    __('%1$d of %2$d: %3$s', 'craftforms'),
                                                    selectedItem.meta.last_step.position,
                                                    selectedItem.meta.last_step.total,
                                                    selectedItem.meta.last_step.label || '—'
                                                )}
                                            </span>
                                        </div>
                                    </div>
                                )}
                                {(selectedItem.related_item || selectedItem.language) && (
                                    <div className="craftforms-admin__meta-item">
                                        {selectedItem.related_item && (
                                            <div>
                                                <span>{__('Related item', 'craftforms')}</span>
                                                <span>{selectedItem.related_item}</span>
                                            </div>
                                        )}
                                        {selectedItem.language && (
                                            <div>
                                                <span>{__('Language', 'craftforms')}</span>
                                                <span>{selectedItem.language}</span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                            {((selectedItem.system_data && Object.keys(selectedItem.system_data).length > 0) || selectedItem.payment_info) && (
                                <div className="craftforms-admin__meta craftforms-admin__meta--system">
                                    {/* Payment details and the like (slot 'submissions.details'). */}
                                    {selectedItem.payment_info && <AdminExtensionSlot slot="submissions.details" item={selectedItem} />}
                                    {selectedItem.system_data && Object.entries(selectedItem.system_data).map(([key, value]) => (
                                        <div className="craftforms-admin__meta-item" key={key}>
                                            <div>
                                                <span>{key}</span>
                                                <span>{typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '—')}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </DetailsSection>
                        {selectedItem.locked && (
                            <SealedInboxBar inbox={{ ...inbox, lockedCount: 1, unsearched: null }} onChange={afterUnlock} />
                        )}
                        {selectedItem && selectedItem.data
                            ? (
                            <dl className="craftforms-admin-submission__info">
                                {Object.keys(selectedItem.data).map(fieldName => {
                                    const fieldData = selectedItem.data[fieldName];

                                    // Support both old (string) and new (object) formats
                                    let displayName, displayValue;

                                    if (typeof fieldData === 'object' && fieldData !== null && !Array.isArray(fieldData)) {
                                        // New format: structured object
                                        displayName = plainLabel(fieldData.displayName) || getProperFieldLabel(fieldName);
                                        displayValue = fieldData.displayValue ?? '';
                                    } else {
                                        // Old format: string or primitive value
                                        displayName = getProperFieldLabel(fieldName);
                                        displayValue = fieldData ?? '';
                                    }

                                    return (
                                        <div key={fieldName} className="craftforms-admin-submission__field">
                                            <dt className="craftforms-admin-submission__field-label">
                                                {displayName}
                                            </dt>
                                            <dd className="craftforms-admin-submission__field-value">
                                                {/* file-field entries carry a download url — one file or a
                                                    list of them. See helpers/fileFieldLinks. */}
                                                {isRepeaterEntry(fieldData)
                                                    ? <RepeaterRows entry={fieldData} thumbnails />
                                                    : hasFiles(fieldData?.value)
                                                        ? <FileLinks value={fieldData.value} thumbnails />
                                                        : displayValue
                                                }
                                                {/* Consent field: what the visitor agreed to, word for word
                                                    (Consent_Field::record()), so the proof is readable here. */}
                                                {fieldData?.consent?.text_plain && (
                                                    <span className="craftforms-admin-submission__consent">
                                                        <q>{fieldData.consent.text_plain}</q>
                                                        <small>
                                                            {/* translators: 1: short wording version id, 2: language code, e.g. en_GB */}
                                                            {sprintf(__('Wording version %1$s · %2$s', 'craftforms'), fieldData.consent.version || '—', fieldData.consent.locale || '—')}
                                                        </small>
                                                    </span>
                                                )}
                                            </dd>
                                        </div>
                                    );
                                })}
                            </dl>
                            )
                            : <p>{__('No data', 'craftforms')}</p>
                        }
                        {Array.isArray(selectedItem.documents) && selectedItem.documents.length > 0 && (
                            <DetailsSection title={__('Documents', 'craftforms')}>
                                <div className="craftforms-admin-submission__documents">
                                    {selectedItem.documents.map((doc, i) => (
                                        <div
                                            key={doc.file_id || doc.media_id || i}
                                            className="craftforms-admin-submission__document"
                                        >
                                            <span>
                                                <strong>{doc.label || doc.filename}</strong>
                                                {doc.filename && doc.label ? <span className="craftforms-admin-submission__document-file">{` — ${doc.filename}`}</span> : ''}
                                            </span>
                                            {doc.download_url && (
                                                <a
                                                    className="craftforms-admin-btn craftforms-admin-btn--secondary"
                                                    href={doc.download_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >
                                                    {__('Download', 'craftforms')}
                                                </a>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </DetailsSection>
                        )}
                    </>
                    )}
                    {selectedItemIndex !== null && <ModalPagination
                        onPrev={goPrev}
                        onNext={goNext}
                        disablePrev={maybeDisablePrev()}
                        disableNext={maybeDisableNext()}
                        currentIndex={selectedItemIndex !== null ? selectedItemIndex : 0}
                        totalItems={submissions.length}
                    />}
                </div>
                <div className="craftforms-admin-modal__footer craftforms-admin-modal__footer--between">
                    {selectedItem.status === 'abandoned' ? (
                    // Not a submission yet: read/unread doesn't apply. It only leaves
                    // this status when the visitor submits (promoted in place) or the
                    // retention cleanup deletes it.
                    <div className="craftforms-admin-switch-wrapper">
                        <StatusBadge tone="warning">{__('Abandoned', 'craftforms')}</StatusBadge>
                        <span className="craftforms-admin-switch__label">
                            {__('Not submitted. Becomes an Unread submission if the visitor sends the form.', 'craftforms')}
                        </span>
                    </div>
                    ) : (
                    <div className="craftforms-submissions-modal__status">
                        {/* A one-off action, so a button rather than a setting-style switch. */}
                        <button
                            type="button"
                            className="craftforms-admin-btn craftforms-admin-btn--outlined"
                            onClick={() => doSetStatus(selectedItem.status === 'read' ? 'unread' : 'read')}
                            disabled={!selectedItem.id}
                        >
                            {selectedItem.status === 'read' ? __('Mark as unread', 'craftforms') : __('Mark as read', 'craftforms')}
                        </button>
                        {/* Always rendered so the live region exists before it changes. */}
                        <span className="craftforms-submissions-read-notice" role="status">{readNotice}</span>
                    </div>
                    )}
                    <div className="craftforms-submissions-modal__actions">
                        {selectedItem.from?.email && (
                            <a
                                className="craftforms-admin-btn craftforms-admin-btn--outlined"
                                href={`mailto:${encodeURIComponent(selectedItem.from.email).replace(/%40/g, '@')}?subject=${encodeURIComponent(sprintf(__('Re: %s', 'craftforms'), selectedItem.title || ''))}`}
                            >
                                {sprintf(__('Reply to %s', 'craftforms'), selectedItem.from.name || selectedItem.from.email)}
                            </a>
                        )}
                        <button
                            type="button"
                            className={`craftforms-admin-btn ${modalConfirmDelete ? 'craftforms-admin-btn--danger' : 'craftforms-admin-btn--outlined'}`}
                            onClick={deleteFromModal}
                            onBlur={() => setModalConfirmDelete(false)}
                            disabled={!selectedItem.id}
                        >
                            {modalConfirmDelete ? __('Delete?', 'craftforms') : __('Delete', 'craftforms')}
                        </button>
                        <button className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={doCloseInfoModal} data-autofocus>
                            {__('Close', 'craftforms')}
                        </button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}

export default FormSubmissionsTable;