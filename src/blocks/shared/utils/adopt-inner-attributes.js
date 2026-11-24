import { getBlockType } from '@wordpress/blocks';

/**
 * One-time upward heal for `*-field` wrappers.
 *
 * The wrapper blocks are the editor's source of truth: an effect pushes their
 * attributes down into the inner input on every render. The guard is
 * `attributes.x !== undefined`, which is inert for any attribute that declares a
 * `default` in block.json — `placeholder` ('' ), `rows` (4), `value` (''), `cols`
 * (50) are never undefined, so the wrapper's *default* is pushed down and
 * overwrites whatever the inner block had.
 *
 * That only matters for content the wrapper never saw: markup authored by hand or
 * by WP CLI, and — the case that actually bites — an imported form, where the
 * import runs through the editor. Open such a form once and its inner-only
 * placeholder is gone, silently, with the frontend having rendered it correctly
 * right up to that moment. Attributes with no declared default (`requiredMessage`,
 * `autoComplete`, `min`, `max`) are genuinely `undefined` and survive, which is why
 * the loss looks arbitrary from outside.
 *
 * So before the first downward sync, look the other way: where the wrapper is still
 * sitting on its own default and the inner block has something real to say, adopt
 * the inner value upward. The wrapper then owns a correct value, every later
 * downward sync is a no-op, and the editor UI shows what the form actually renders.
 *
 * Only ever run this once per mount — after the user has touched the field,
 * clearing the wrapper's value is a deliberate edit, not something to undo.
 *
 * @param {string}  wrapperName  e.g. 'craftforms/text-input-field'
 * @param {string}  innerName    e.g. 'craftforms/text-input'
 * @param {readonly string[]} keys  Attributes the wrapper syncs downward.
 * @param {Object}  wrapperAttrs The wrapper's current attributes.
 * @param {Object}  innerAttrs   The inner block's current attributes.
 * @return {Object} Attributes to setAttributes() on the wrapper; empty when nothing to heal.
 */
export function collectAdoptableAttributes(wrapperName, innerName, keys, wrapperAttrs, innerAttrs) {
    const wrapperSchema = getBlockType(wrapperName)?.attributes || {};
    const innerSchema = getBlockType(innerName)?.attributes || {};
    const adopt = {};

    keys.forEach((key) => {
        if (!(key in wrapperSchema) || !(key in innerSchema)) return;

        const wrapperValue = wrapperAttrs[key];
        const innerValue = innerAttrs[key];

        // "The wrapper has nothing of its own to say" — unset, or still on the
        // default the schema handed it.
        const wrapperIsUntouched =
            wrapperValue === undefined ||
            wrapperValue === null ||
            wrapperValue === '' ||
            wrapperValue === wrapperSchema[key].default;

        // "...and the inner block does." An inner value equal to its own default
        // carries no information, so adopting it would be noise.
        const innerIsMeaningful =
            innerValue !== undefined &&
            innerValue !== null &&
            innerValue !== '' &&
            innerValue !== innerSchema[key].default;

        if (wrapperIsUntouched && innerIsMeaningful) {
            adopt[key] = innerValue;
        }
    });

    return adopt;
}
