const { __, sprintf } = wp.i18n;

/**
 * Previous / "Page X of Y" / Next plus a rows-per-page select, shared by every
 * admin table. `info` replaces the "Page X of Y" text when a screen adds more
 * (Files: "· 120 files"); leave `onPageSizeChange` out to hide the select.
 */
const TablePagination = ({
    page,
    pageCount,
    canPrevious = page > 1,
    canNext = page < (pageCount || 1),
    onPrevious,
    onNext,
    info,
    pageSize,
    pageSizes = [10, 20, 30, 40, 50],
    onPageSizeChange,
    pageSizeLabel = __('Rows per page', 'craftforms'),
}) => (
    <div className="craftforms-admin-table__pagination">
        <div className="craftforms-admin-table__pagination-nav">
            <button
                type="button"
                className="craftforms-admin-btn craftforms-admin-btn--outlined"
                onClick={onPrevious}
                disabled={!canPrevious}
            >
                {__('Previous', 'craftforms')}
            </button>
            <span className="craftforms-admin-table__pagination-info">
                {info || sprintf(__('Page %d of %d', 'craftforms'), page, pageCount || 1)}
            </span>
            <button
                type="button"
                className="craftforms-admin-btn craftforms-admin-btn--outlined"
                onClick={onNext}
                disabled={!canNext}
            >
                {__('Next', 'craftforms')}
            </button>
        </div>
        {onPageSizeChange && (
            <div className="craftforms-admin-table__pagination-size">
                <select
                    className="craftforms-admin-select"
                    aria-label={pageSizeLabel}
                    value={pageSize}
                    onChange={(e) => onPageSizeChange(Number(e.target.value))}
                >
                    {pageSizes.map((size) => (
                        <option key={size} value={size}>{size}</option>
                    ))}
                </select>
            </div>
        )}
    </div>
);

export default TablePagination;
