/**
 * The name a Section should have. It keeps its own name unless it has none or an
 * earlier section (in document order) already uses it: a copy takes the next free
 * "section_N", and the original keeps the name its Field Conditions rules target.
 *
 * @param {string}   name    The section's current name.
 * @param {string[]} earlier Names of the sections before it.
 * @param {string[]} taken   Names of every other section.
 * @return {string} The name to keep or to set.
 */
export const sectionNameFor = (name, earlier = [], taken = []) => {
    if (name && !earlier.includes(name)) {
        return name;
    }
    let n = 1;
    while (taken.includes(`section_${n}`)) n++;
    return `section_${n}`;
};
