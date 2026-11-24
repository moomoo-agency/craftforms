import { useState, useEffect } from '@wordpress/element';
import { wpMailTestAPI } from '../../services/api';
import { formatDateTime } from '../../helpers/format';
import StatusBadge from '../StatusBadge';

const { __ } = wp.i18n;

function ResultArea({ result, onConfirm }) {
    const [code, setCode] = useState('');
    const [isConfirming, setIsConfirming] = useState(false);
    const [confirmError, setConfirmError] = useState(null);

    const handleConfirm = async () => {
        setConfirmError(null);
        setIsConfirming(true);
        try {
            await onConfirm(code);
        } catch (err) {
            setConfirmError(err.message || __('An unexpected error occurred.', 'craftforms'));
        } finally {
            setIsConfirming(false);
        }
    };

    const handleCodeInput = (e) => {
        // Allow only digits, max 6
        setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
    };

    if (!result) {
        return (
            <p className="craftforms-wp-mail-checker__result-empty">
                {__('No test has been run yet.', 'craftforms')}
            </p>
        );
    }

    const { status, tested_at, confirmed_at, recipient, error_message } = result;

    return (
        <div className="craftforms-wp-mail-checker__result">
            <div className="craftforms-wp-mail-checker__result-meta">
                <span className="craftforms-wp-mail-checker__result-date">
                    {formatDateTime(confirmed_at || tested_at)}
                </span>
                <span className="craftforms-wp-mail-checker__result-recipient">
                    {__('To: ', 'craftforms')}{recipient}
                </span>
                {status === 'confirmed' && (
                    <StatusBadge tone="success">
                        {__('Confirmed — email is working', 'craftforms')}
                    </StatusBadge>
                )}
                {status === 'error' && (
                    <StatusBadge tone="danger">
                        {__('NOT OK — send failed', 'craftforms')}
                    </StatusBadge>
                )}
                {(status === 'pending' || status === 'wrong_code') && (
                    <StatusBadge tone="warning">
                        {__('Awaiting confirmation', 'craftforms')}
                    </StatusBadge>
                )}
            </div>

            {status === 'error' && error_message && (
                <p className="craftforms-wp-mail-checker__result-error">
                    {error_message}
                </p>
            )}

            {(status === 'pending' || status === 'wrong_code') && (
                <div className="craftforms-wp-mail-checker__confirm-area">
                    <p className="craftforms-wp-mail-checker__confirm-hint">
                        {__('Check your inbox — enter the 6-digit code from the test email to confirm delivery:', 'craftforms')}
                    </p>
                    <div className="craftforms-wp-mail-checker__confirm-form">
                        <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            className="craftforms-wp-mail-checker__code-input"
                            value={code}
                            onChange={handleCodeInput}
                            placeholder="000000"
                            disabled={isConfirming}
                        />
                        <button
                            className="craftforms-admin-btn craftforms-admin-btn--primary"
                            onClick={handleConfirm}
                            disabled={isConfirming || code.length !== 6}
                        >
                            {isConfirming ? __('Checking…', 'craftforms') : __('Confirm', 'craftforms')}
                        </button>
                    </div>
                    {status === 'wrong_code' && (
                        <p className="craftforms-wp-mail-checker__result-error">
                            {error_message || __('Incorrect code. Try again.', 'craftforms')}
                        </p>
                    )}
                    {confirmError && (
                        <div className="craftforms-alert craftforms-alert--error">
                            {confirmError}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// Host overrides, localized by the SMTP Servers screen (class-smtp-server-cpt.php).
// `=== undefined` rather than `!!` so a build whose PHP half lacks the flag
// still shows the test panel.
const showWpMailTest = window.craftformsAdmin?.showWpMailTest === undefined
    ? true
    : !!window.craftformsAdmin.showWpMailTest;
const hostInfoPanel = window.craftformsAdmin?.mailInfoPanel || null;

function HostInfoPanel({ panel }) {
    const paragraphs = Array.isArray(panel.paragraphs) ? panel.paragraphs : [];

    return (
        <div className="craftforms-wp-mail-checker__info-panel">
            <div className="craftforms-wp-mail-checker__info-header">
                <h3 className="craftforms-wp-mail-checker__info-title">
                    {panel.title || __('How email is sent', 'craftforms')}
                </h3>
            </div>
            <div className="craftforms-wp-mail-checker__info-col">
                {paragraphs.map((text, index) => <p key={index}>{text}</p>)}
                {panel.link?.url && (
                    <a
                        className="craftforms-wp-mail-checker__info-link"
                        href={panel.link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        {panel.link.label || panel.link.url}
                    </a>
                )}
            </div>
        </div>
    );
}

function WpMailChecker() {
    const [email, setEmail] = useState(window.craftformsAdmin?.adminEmail || '');
    const [isSending, setIsSending] = useState(false);
    const [isLoadingResult, setIsLoadingResult] = useState(showWpMailTest);
    const [lastResult, setLastResult] = useState(null);
    const [sendError, setSendError] = useState(null);

    useEffect(() => {
        if (!showWpMailTest) {
            return;
        }
        wpMailTestAPI.getLastResult()
            .then((response) => {
                if (response.success && response.data) {
                    setLastResult(response.data);
                }
            })
            .catch(() => {})
            .finally(() => setIsLoadingResult(false));
    }, []);

    const handleSendTest = async () => {
        setSendError(null);
        setIsSending(true);
        try {
            const response = await wpMailTestAPI.sendTest(email);
            if (response.success && response.data) {
                setLastResult(response.data);
            }
        } catch (err) {
            setSendError(err.message || __('An unexpected error occurred.', 'craftforms'));
        } finally {
            setIsSending(false);
        }
    };

    const handleConfirmCode = async (code) => {
        const response = await wpMailTestAPI.confirmCode(code);
        if (response.success && response.data) {
            setLastResult(response.data);
        } else if (response.error) {
            throw new Error(response.error.message);
        }
    };

    const isEmailValid = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

    return (
        <div className="craftforms-wp-mail-checker">
            {hostInfoPanel && <HostInfoPanel panel={hostInfoPanel} />}

            {showWpMailTest && (
            <div className="craftforms-wp-mail-checker__test-panel">
                <h4 className="craftforms-wp-mail-checker__test-title">
                    {__('Test WordPress Default Mail', 'craftforms')}
                </h4>
                <div className="craftforms-wp-mail-checker__test-form">
                    <input
                        type="email"
                        className="craftforms-wp-mail-checker__email-input"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={__('Enter email address', 'craftforms')}
                        disabled={isSending}
                    />
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--primary"
                        onClick={handleSendTest}
                        disabled={isSending || !isEmailValid}
                    >
                        {isSending ? __('Sending…', 'craftforms') : __('Send Test Email', 'craftforms')}
                    </button>
                </div>

                {sendError && (
                    <div className="craftforms-alert craftforms-alert--error">
                        {sendError}
                    </div>
                )}

                <div className="craftforms-wp-mail-checker__result-area">
                    {isLoadingResult ? (
                        <p className="craftforms-wp-mail-checker__result-empty">
                            {__('Loading…', 'craftforms')}
                        </p>
                    ) : (
                        <ResultArea result={lastResult} onConfirm={handleConfirmCode} />
                    )}
                </div>
            </div>
            )}
        </div>
    );
}

export default WpMailChecker;
