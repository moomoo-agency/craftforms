import { useState } from '@wordpress/element';
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import EmailLogsTable from '../EmailLogsTable';

const { __ } = wp.i18n;

function EmailLogsApp() {
    const [totalItems, setTotalItems] = useState(0);

    return (
        <>
            <TopBar />
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading
                        title={__('Email Logs', 'craftforms')}
                        badge={totalItems}
                    />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <EmailLogsTable onTotalItemsChange={setTotalItems} />
                </div>
            </div>
        </>
    );
}

export default EmailLogsApp;
