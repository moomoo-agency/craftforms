/**
 * The one status pill used across the admin screens.
 *
 * Tones carry meaning, not colour: success (done, paid, published, sent),
 * warning (needs attention, pending, draft), danger (failed, refunded),
 * info (new, unread, in progress) and neutral (inactive, read, cancelled).
 * The colours live in general.css (.craftforms-badge--<tone>).
 */
export const STATUS_TONES = ['success', 'warning', 'danger', 'info', 'neutral'];

const StatusBadge = ({ tone = 'neutral', title, className = '', children }) => (
    <span
        className={`craftforms-badge craftforms-badge--${STATUS_TONES.includes(tone) ? tone : 'neutral'}${className ? ` ${className}` : ''}`}
        title={title}
    >
        {children}
    </span>
);

export default StatusBadge;
