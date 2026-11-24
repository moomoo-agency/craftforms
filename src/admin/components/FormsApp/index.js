
// Components
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import FormsTable from '../FormsTable';
import CF7ImportModal from '../CF7ImportModal';
import { BundleImportModal, BundleExportAllModal } from '../Bundles';
import { AddControl, QuotaCounter, QuotaNotice } from '../QuotaGate';
import { useState } from '@wordpress/element';

// lang
const { __ } = wp.i18n;

export default function FormsApp() {
    const addNewUrl = window.craftformsAdmin?.addNewUrl
        || `${window.location.origin}/wp-admin/post-new.php?post_type=craftforms_form`;
    const [showCF7Modal, setShowCF7Modal] = useState(false);
    const [showBundle, setShowBundle] = useState(false);
    const [exportAll, setExportAll] = useState(false);

    return (
        <>
            <TopBar/>
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading
                        title={__('Forms', 'craftforms')}
                        actions={
                            <>
                                <QuotaCounter resource="form" />
                                <AddControl resource="form" href={addNewUrl}>
                                    {__('Add New', 'craftforms')}
                                </AddControl>
                                <button
                                    className="craftforms-admin-btn craftforms-admin-btn--secondary"
                                    onClick={() => setShowBundle(true)}
                                >
                                    {__('Import', 'craftforms')}
                                </button>
                                <button
                                    className="craftforms-admin-btn craftforms-admin-btn--secondary"
                                    onClick={() => setExportAll(true)}
                                >
                                    {__('Export all', 'craftforms')}
                                </button>
                                {window.craftformsAdmin?.cf7Available && (
                                    <button
                                        className="craftforms-admin-btn craftforms-admin-btn--secondary"
                                        onClick={() => setShowCF7Modal(true)}
                                    >
                                        {__('Import from CF7', 'craftforms')}
                                    </button>
                                )}
                            </>
                        }
                    />
                    <QuotaNotice
                        resource="form"
                        message={__('You have reached your plan\'s form limit. Upgrade to create more forms.', 'craftforms')}
                    />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <FormsTable/>
                </div>
            </div>
            {showCF7Modal && <CF7ImportModal onClose={() => setShowCF7Modal(false)} />}
            {/* Reload after an import: the table, the counts and the quota all change. */}
            <BundleExportAllModal isOpen={exportAll} onClose={() => setExportAll(false)} kind="form" title={__('Export all forms', 'craftforms')} />
            <BundleImportModal isOpen={showBundle} onClose={() => setShowBundle(false)} onImported={() => window.location.reload()} />
        </>
    );
}