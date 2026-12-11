// A Radio field keeps its preselected option as the field's `defaultValue`; its options
// carry no `checked` of their own. The option rows show it as "Checked by default", so
// these two map between the field's attributes and the rows' checked flags.

/** Options for the rows: the one whose value is the default is checked. */
export function radioOptionsWithDefault(options = [], defaultValue = '') {
    return options.map((o) => ({ ...o, checked: !!defaultValue && o.value === defaultValue }));
}

/**
 * The rows after an edit → the field's { options, defaultValue }. A newly ticked option
 * becomes the default (radio is single choice); unticking the default, or deleting it,
 * leaves none; renaming the default's value keeps it ticked under its new value.
 */
export function radioDefaultFromRows(rows = [], current = '') {
    const newly = rows.find((o) => o.checked && o.value !== current);
    const kept = !!current && rows.some((o) => o.checked && o.value === current);
    const options = rows.map(({ checked, ...o }) => o);
    return { options, defaultValue: newly ? newly.value : (kept ? current : '') };
}
