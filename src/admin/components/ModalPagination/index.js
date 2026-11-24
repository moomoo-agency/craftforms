
const { __, sprintf } = wp.i18n;

/**
 * ModalPagination Component
 * Reusable pagination controls for modal navigation
 *
 * @param {Object} props
 * @param {Function} props.onPrev - Handler for previous button
 * @param {Function} props.onNext - Handler for next button
 * @param {boolean} props.disablePrev - Disable previous button
 * @param {boolean} props.disableNext - Disable next button
 * @param {number} props.currentIndex - Current item index (0-based)
 * @param {number} props.totalItems - Total number of items
 * @param {string} props.className - Additional CSS classes
 */
function ModalPagination({
    onPrev,
    onNext,
    disablePrev,
    disableNext,
    currentIndex,
    totalItems,
    className = ''
}) {
    return (
        <div className={`craftforms-admin__pagination ${className}`}>
            <div>
                <button
                    className="craftforms-admin-btn craftforms-admin-btn--outlined"
                    disabled={disablePrev}
                    onClick={onPrev}
                >
                    {__('Previous', 'craftforms')}
                </button>
                <span className="craftforms-admin__pagination-counter">
                    {sprintf(__('%d of %d', 'craftforms'), currentIndex + 1, totalItems)}
                </span>
                <button
                    className="craftforms-admin-btn craftforms-admin-btn--outlined"
                    disabled={disableNext}
                    onClick={onNext}
                >
                    {__('Next', 'craftforms')}
                </button>
            </div>
        </div>
    );
}

export default ModalPagination;