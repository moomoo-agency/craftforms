import { DeleteIcon, ViewIcon } from '../components/Icons';
import { formatDateTime, formatDateTimeShort } from './format';

const { __, _x, sprintf } = wp.i18n;

// "https://example.com/booking/?a=1" -> "example.com/booking/". The cell shows
// this on one line; the full URL stays in the title attribute.
export const shortUrl = (url) => {
    if (!url) {
        return '';
    }
    try {
        const parsed = new URL(url);
        return parsed.host + (parsed.pathname === '/' ? '' : parsed.pathname);
    } catch (e) {
        return url;
    }
};

// Kept as an export for the screens that import it from here.
export const formatDate = formatDateTime;

// Spoken status for each row (the row's coloured left edge shows it visually).
const STATUS_LABELS = {
    unread:    __('Unread', 'craftforms'),
    abandoned: __('Abandoned', 'craftforms'),
};

/**
 * The value that opens the submission: the person who sent it when we know
 * them, else the date. Carries the spoken status, since the coloured edge
 * is visual only.
 */
const OpenLink = ({ data, children, muted = false }) => {
    const { status, id } = data.row.original;
    return (
        <button
            type="button"
            className={`craftforms-admin-table__link${muted ? ' craftforms-admin-table__link--muted' : ''}`}
            onClick={() => data.actionFn('view', id)}
        >
            {STATUS_LABELS[status] && (
                <span className="screen-reader-text">{STATUS_LABELS[status]}, </span>
            )}
            {children}
        </button>
    );
};

export const idColumn = {
    header: __('ID', 'craftforms'),
    id: 'id',
    cell: (data) => {
        return <span className="craftforms-admin-table__id">#{data.row.original.id}</span>
    },
};

/**
 * @param {boolean} asLink The date opens the row (no person column shown).
 */
export const createdColumn = (asLink) => ({
    header: __('Created', 'craftforms'),
    id: 'created',
    cell: (data) => {
        const { status, created_at } = data.row.original;
        // Short in the list; the full date in the site's format on hover.
        const short = formatDateTimeShort(created_at);
        return (
            <>
                {asLink
                    ? <OpenLink data={data}>{short}</OpenLink>
                    : <span className="craftforms-admin-table__cell-meta" title={formatDate(created_at)}>{short}</span>}
                {status === 'abandoned' && (
                    <span className="craftforms-admin-table__status-note">{__('Not submitted', 'craftforms')}</span>
                )}
            </>
        );
    }
});

// All forms: who sent it, guessed server-side from the usual name/email fields.
export const fromColumn = {
    header: _x('From', 'submission sender', 'craftforms'),
    id: 'from',
    cell: (data) => {
        const from = data.row.original.from || {};
        const label = from.name || from.email;
        // Product configurators and orders often ask for neither.
        if (!label) {
            return <OpenLink data={data} muted>{__('No name or email', 'craftforms')}</OpenLink>;
        }
        return (
            <>
                <OpenLink data={data}>{label}</OpenLink>
                {from.name && from.email && (
                    <span className="craftforms-admin-table__cell-sub" title={from.email}>{from.email}</span>
                )}
            </>
        );
    },
};

export const titleColumn = {
    header: __('Form name', 'craftforms'),
    id: 'title',
    cell: (data) => {
        const title = data.row.original.title;
        return (
            <div className="craftforms-admin-table__cell-meta craftforms-admin-table__cell-truncate" title={title}>
                {title}
            </div>
        );
    },
};

export const refererColumn = {
    header: __('Page', 'craftforms'),
    id: 'referer',
    cell: (data) => {
        const referer = data.row.original.referer;
        return (
            <div className="craftforms-admin-table__cell-meta craftforms-admin-table__cell-truncate" title={referer || undefined}>
                {shortUrl(referer) || '—'}
            </div>
        );
    },
};

export const actionsColumn = {
    header: __('Actions', 'craftforms'),
    id: 'actions',
    cell: (data) => {
        const isDeleting = data.deletingItems && data.deletingItems.has(data.row.original.id);
        
        return (
            <div className="craftforms-admin-table__cell-actions">
                <button
                    className="craftforms-admin-btn craftforms-admin-btn--icon"
                    onClick={(e) => {
                        e.preventDefault();
                        data.actionFn('view', data.row.original.id);
                    }}
                    title={__('View', 'craftforms')}
                    aria-label={sprintf(__('View submission #%d', 'craftforms'), data.row.original.id)}
                >
                    <ViewIcon />
                </button>
                {isDeleting ? (
                    // Second step, in words and with no timer: it stays until
                    // confirmed, or cancelled by Escape or by focus leaving it.
                    <button
                        type="button"
                        className="craftforms-admin-btn craftforms-admin-btn--danger craftforms-admin-btn--small"
                        autoFocus
                        onClick={(e) => {
                            e.preventDefault();
                            data.actionFn('delete', data.row.original.id);
                        }}
                        onBlur={() => data.actionFn('cancel-delete', data.row.original.id)}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                                e.stopPropagation();
                                data.actionFn('cancel-delete', data.row.original.id);
                            }
                        }}
                        aria-label={sprintf(__('Confirm: delete submission #%d', 'craftforms'), data.row.original.id)}
                    >
                        {__('Delete?', 'craftforms')}
                    </button>
                ) : (
                    <button
                        type="button"
                        className="craftforms-admin-btn craftforms-admin-btn--icon"
                        onClick={(e) => {
                            e.preventDefault();
                            data.actionFn('delete', data.row.original.id);
                        }}
                        title={__('Delete', 'craftforms')}
                        aria-label={sprintf(__('Delete submission #%d', 'craftforms'), data.row.original.id)}
                    >
                        <DeleteIcon />
                    </button>
                )}
            </div>
        );
    }
};

/**
 * A column for one form field; the value comes from the list row's `columns`.
 * The first field column (name, email…) opens the row.
 *
 * @param {{name: string, label: string}} field
 * @param {boolean} asLink
 */
export const fieldColumn = (field, asLink = false) => ({
    header: field.label,
    id: `field-${field.name}`,
    cell: (data) => {
        const value = data.row.original.columns?.[field.name];
        if (asLink) {
            return (
                <OpenLink data={data}>{value || formatDateTimeShort(data.row.original.created_at)}</OpenLink>
            );
        }
        return (
            <div className="craftforms-admin-table__cell-meta craftforms-admin-table__cell-truncate" title={value || undefined}>
                {value || '—'}
            </div>
        );
    },
});

// All forms: the person, the form, then when.
const columns = [fromColumn, titleColumn, createdColumn(false)];

export default columns;