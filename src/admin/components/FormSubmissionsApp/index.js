import { useState } from '@wordpress/element';

// Components
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import FormSubmissionsTable from '../FormSubmissionsTable';
import ExportSubmissionsModal from '../ExportSubmissionsModal';

// lang
// Exporting records needs Manage on a page (owner, 2026-11-06); "" means no. Absent: an older PHP half, keep it.
const canExport = window.craftformsAdmin?.canExport === undefined ? true : !!window.craftformsAdmin.canExport;

const { __, _n, sprintf } = wp.i18n;

export default function FormSubmissionsApp() {
    // null until the first load: a "0" badge would claim an empty inbox.
    const [totalItems, setTotalItems] = useState(null);
    const [openExportModal, setOpenExportModal] = useState(false);
    // What the table shows (form, status, search, total); Export follows it.
    const [filters, setFilters] = useState({ formId: 0, formTitle: '', status: 'any', search: '', total: 0 });
    const filtered = filters.formId > 0 || filters.status !== 'any' || filters.search !== '';

    return (
        <>
            <TopBar/>
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading
                        title={__('Submissions', 'craftforms')}
                        badge={totalItems}
                        actions={canExport && (
                            <button
                                className="craftforms-admin-btn craftforms-admin-btn--outlined"
                                onClick={() => setOpenExportModal(true)}
                            >
                                {filtered && filters.total > 0
                                    ? sprintf(_n('Export %d to CSV', 'Export %d to CSV', filters.total, 'craftforms'), filters.total)
                                    : __('Export to CSV', 'craftforms')}
                            </button>
                        )}
                    />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <FormSubmissionsTable onTotalItemsChange={setTotalItems} onFiltersChange={setFilters}/>
                </div>
            </div>

            {openExportModal && (
                <ExportSubmissionsModal filters={filters} onClose={() => setOpenExportModal(false)} />
            )}
        </>
    );
}
