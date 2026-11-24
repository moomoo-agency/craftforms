/**
 * Decide which page to show after deleting items.
 * Stays on the current page if it still has rows; otherwise clamps
 * down to the new last page. Never returns below 0.
 *
 * @param {number} currentPageIndex 0-based current page
 * @param {number} totalItems       total BEFORE deletion
 * @param {number} deletedCount     number of items just deleted
 * @param {number} pageSize         items per page
 * @returns {number} new 0-based page index
 */
export const getPageIndexAfterDelete = (currentPageIndex, totalItems, deletedCount, pageSize) => {
    const newTotal = Math.max(0, totalItems - deletedCount);
    const newLastPage = Math.max(0, Math.ceil(newTotal / pageSize) - 1);
    return Math.min(currentPageIndex, newLastPage);
};
