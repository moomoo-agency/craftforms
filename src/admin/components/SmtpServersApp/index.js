import { useState } from '@wordpress/element';
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import PageIntro from '../PageIntro';
import SmtpServersTable from '../SmtpServersTable';
import WpMailChecker from '../WpMailChecker';
import { AddControl, QuotaCounter, QuotaNotice } from '../QuotaGate';

const { __ } = wp.i18n;

function SmtpServersApp() {
    const [totalItems, setTotalItems] = useState(0);
    const [showModal, setShowModal] = useState(false);
    const [editingServer, setEditingServer] = useState(null);

    const handleAddNew = () => {
        setEditingServer(null);
        setShowModal(true);
    };

    const handleEdit = (server) => {
        setEditingServer(server);
        setShowModal(true);
    };

    const handleCloseModal = () => {
        setShowModal(false);
        setEditingServer(null);
    };

    return (
        <>
            <TopBar />
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading
                        title={__('SMTP Servers', 'craftforms')}
                        badge={totalItems}
                        actions={
                            <>
                                <QuotaCounter resource="smtp_server" />
                                <AddControl resource="smtp_server" onClick={handleAddNew}>
                                    {__('Add New', 'craftforms')}
                                </AddControl>
                            </>
                        }
                    />
                    <PageIntro>
                        {__('The mail servers your forms can send email through.', 'craftforms')}
                        {/* Hosted sites hide the wp_mail test (see WpMailChecker). */}
                        {(window.craftformsAdmin?.showWpMailTest === undefined || !!window.craftformsAdmin.showWpMailTest) && (
                            <> {__('WordPress\'s default mailer often fails silently, so test it below before relying on it.', 'craftforms')}</>
                        )}
                    </PageIntro>
                    <QuotaNotice
                        resource="smtp_server"
                        message={__('You have reached your plan\'s SMTP server limit. Upgrade to add more.', 'craftforms')}
                    />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <WpMailChecker />
                    <SmtpServersTable
                        onTotalItemsChange={setTotalItems}
                        onEdit={handleEdit}
                        showModal={showModal}
                        setShowModal={setShowModal}
                        onCloseModal={handleCloseModal}
                        editingServer={editingServer}
                    />
                </div>
            </div>
        </>
    )
}

export default SmtpServersApp;
