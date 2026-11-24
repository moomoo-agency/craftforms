import { useState } from '@wordpress/element';
import { BundleImportModal } from '../Bundles';

// Components
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import PdfTemplatesTable from '../PdfTemplatesTable';
import { AddControl, QuotaCounter, QuotaNotice } from '../QuotaGate';

// lang
const { __ } = wp.i18n;

/**
 * Admin screen listing PDF templates. Mirrors the Email Templates app (top bar +
 * page heading + paginated table) so the two authoring surfaces feel identical.
 */
export default function PdfTemplatesApp() {
    const addNewUrl = window.craftformsAdmin?.pdfAddNewUrl
        || window.craftformsAdmin?.addNewUrl
        || `${window.location.origin}/wp-admin/post-new.php?post_type=craftforms_pdf`;
    // One Import for every file Export makes (Bundles): this page's templates, or more.
    const [importing, setImporting] = useState(false);

    return (
        <>
            <TopBar/>
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading
                        title={__('PDF Templates', 'craftforms')}
                        actions={
                            <>
                                <QuotaCounter resource="pdf_template" />
                                <AddControl resource="pdf_template" href={addNewUrl}>
                                    {__('Add New', 'craftforms')}
                                </AddControl>
                                <button
                                    className="craftforms-admin-btn craftforms-admin-btn--outlined"
                                    onClick={() => setImporting(true)}
                                >
                                    {__('Import', 'craftforms')}
                                </button>
                            </>
                        }
                    />
                    <QuotaNotice
                        resource="pdf_template"
                        message={__('You have reached your plan\'s PDF template limit. Upgrade to add more.', 'craftforms')}
                    />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <PdfTemplatesTable/>
                </div>
            </div>
            <BundleImportModal isOpen={importing} onClose={() => setImporting(false)} onImported={() => window.location.reload()} />
        </>
    );
}
