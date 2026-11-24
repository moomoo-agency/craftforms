import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls } from '@wordpress/block-editor';
import { __, _x } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { ReInitButton, NotificationPanels, translateBlockMetadata } from '../shared';

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 9h5m3 0h2M7 12h2m3 0h5M5 5h14c.6 0 1 .4 1 1v9c0 .6-.4 1-1 1h-6.6a1 1 0 0 0-.7.3l-2.9 2.5c-.3.3-.8.1-.8-.3V17c0-.6-.4-1-1-1H5a1 1 0 0 1-1-1V6c0-.6.4-1 1-1"/></svg>
    },
    edit: ({ attributes, setAttributes }) => {
        const { mode, position, successMessage, failMessage } = attributes;
        const blockProps = useBlockProps({ className: `craftforms-notification-editor mode-${mode} cf-struct` });

        return (
            <>
                <InspectorControls>
                    <NotificationPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                    <ReInitButton />
                </InspectorControls>
                <div {...blockProps}>
                    {/* Editor-only chrome, same language as Confirmation and Step. */}
                    <div className="cf-struct__chrome">
                        <div className="cf-struct__tab">
                            <span className="cf-struct__label">{_x('Notification', 'block title', 'craftforms')}</span>
                            <span className="cf-struct__meta">
                                {mode === 'classic'
                                    ? __('Messages pop up as toasts', 'craftforms') + ' · ' + String(position || '').replace(/-/g, ' ')
                                    : __('Messages show here, in the form', 'craftforms')}
                            </span>
                        </div>
                    </div>
                    <div className="craftforms-notification-editor__preview">
                        {/* Preview Section */}
                        <div className="craftforms-notification craftforms-notification-success craftforms-notification-inline craftforms-notification-show">
                            <p className="craftforms-notification-text">
                                {successMessage || __('Success message (default)', 'craftforms')}
                            </p>
                            <button type="button" className="craftforms-notification-close" aria-label={__('Close', 'craftforms')}>×</button>
                        </div>
                        {failMessage ? (
                            <div className="craftforms-notification craftforms-notification-alert craftforms-notification-inline craftforms-notification-show" style={{ marginTop: '8px' }}>
                                <p className="craftforms-notification-text">{failMessage}</p>
                                <button type="button" className="craftforms-notification-close" aria-label={__('Close', 'craftforms')}>×</button>
                            </div>
                        ) : null}
                    </div>
                </div>
            </>
        );
    },
    save: () => {
        return null;
    }
});