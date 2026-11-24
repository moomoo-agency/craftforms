import { useState } from '@wordpress/element';
import { BundleImportModal } from '../Bundles';

// Components
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import EmailTemplatesTable from '../EmailTemplatesTable';
import { AddControl, QuotaCounter, QuotaNotice } from '../QuotaGate';

// lang
const { __ } = wp.i18n;

export default function EmailTemplatesApp() {
    const addNewUrl      = window.craftformsAdmin?.addNewUrl
        || `${window.location.origin}/wp-admin/post-new.php?post_type=craftforms_email`;
    // One Import for every file Export makes (Bundles): this page's templates, or more.
    const [importing, setImporting] = useState(false);

    return (
        <>
            <TopBar/>
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading
                        title={__('Email Templates', 'craftforms')}
                        actions={
                            <>
                                <QuotaCounter resource="email_template" />
                                <AddControl resource="email_template" href={addNewUrl}>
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
                        resource="email_template"
                        message={__('You have reached your plan\'s email template limit. Upgrade to add more.', 'craftforms')}
                    />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <EmailTemplatesTable/>
                </div>
            </div>
            <BundleImportModal isOpen={importing} onClose={() => setImporting(false)} onImported={() => window.location.reload()} />
        </>
    );
}
