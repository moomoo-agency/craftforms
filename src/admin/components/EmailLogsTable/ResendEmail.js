/**
 * "Send again" in an email log: the same email (subject, content and the stored PDFs
 * and files it carried) to its recipient or to another address. For an email that
 * landed in spam, was deleted, or should also go to someone else (2.5.3).
 */
import { useState } from '@wordpress/element';
const { __, sprintf, _n } = wp.i18n;

import { emailLogsAPI } from '../../services/api';

const ResendEmail = ({ log, onSent }) => {
    const [to, setTo] = useState(log.sendto || '');
    const [state, setState] = useState({ busy: false, done: '', error: '' });
    const files = Array.isArray(log.attachments) ? log.attachments : [];

    const send = async () => {
        setState({ busy: true, done: '', error: '' });
        try {
            const address = to.trim();
            await emailLogsAPI.resendEmailLog(log.id, address === (log.sendto || '') ? '' : address);
            setState({
                busy: false,
                /* translators: %s: email address */
                done: sprintf(__('Sent again to %s.', 'craftforms'), address || log.sendto),
                error: '',
            });
            if (onSent) onSent();
        } catch (e) {
            setState({ busy: false, done: '', error: e.message || __('The email could not be sent.', 'craftforms') });
        }
    };

    return (
        <div className="craftforms-email-log-resend">
            <h3>{__('Send again', 'craftforms')}</h3>
            <p className="craftforms-email-log-resend__hint">
                {files.length
                    ? sprintf(
                        /* translators: 1: number of files, 2: file names */
                        _n('The same email, with %1$d attached file: %2$s.', 'The same email, with %1$d attached files: %2$s.', files.length, 'craftforms'),
                        files.length,
                        files.join(', ')
                    )
                    : __('The same email, to the same address or another one.', 'craftforms')}
            </p>
            <div className="craftforms-email-log-resend__row">
                <input
                    type="email"
                    className="craftforms-admin-input"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    aria-label={__('Send to', 'craftforms')}
                    placeholder="name@example.com"
                    multiple
                />
                <button
                    type="button"
                    className="craftforms-admin-btn craftforms-admin-btn--outlined"
                    onClick={send}
                    disabled={state.busy || !to.trim()}
                >
                    {state.busy ? __('Sending…', 'craftforms') : __('Send', 'craftforms')}
                </button>
            </div>
            {state.done && <p className="craftforms-email-log-resend__done" role="status">{state.done}</p>}
            {state.error && <p className="craftforms-email-log-resend__error" role="alert">{state.error}</p>}
        </div>
    );
};

export default ResendEmail;
