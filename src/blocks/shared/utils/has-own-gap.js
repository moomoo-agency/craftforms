/**
 * Whether a block's attributes hold its own Block spacing ('0' counts: it is a choice).
 * Mirrors PHP Form_Styles::has_own_gap().
 *
 * @param {Object} attributes Block attributes.
 * @return {boolean}
 */
export function hasOwnGap(attributes) {
    let gap = attributes?.style?.spacing?.blockGap;
    if (gap && typeof gap === 'object') {
        gap = Object.values(gap).filter((v) => v !== null && v !== undefined).join('');
    }
    return gap !== null && gap !== undefined && String(gap) !== '';
}
