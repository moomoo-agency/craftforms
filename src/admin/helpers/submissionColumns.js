/**
 * Per-form field columns on the Submissions screen.
 *
 * With one form picked, the table shows a few of its fields as columns. The
 * first time, guessColumns() picks the ones people usually scan for (email,
 * name, phone, company, message); after that the admin's own chip choice is
 * remembered per form in localStorage.
 */

const STORAGE_KEY = 'craftforms_submission_columns';

// Most columns shown by default: more than this squeezes the date and actions.
export const DEFAULT_COLUMN_LIMIT = 4;

// Types that never make a useful one-line column.
const NON_COLUMN_TYPES = ['signature-field', 'repeater', 'file-field'];

const TEXTLIKE_TYPES = ['text-input', 'select', 'radio-field', 'checkboxes-field', 'range-slider', 'booking-datepicker'];

// Each rule matches a field by its input type, name or label. Rules run in
// order and each adds at most one column (two for first + last name).
const RULES = [
    {
        key: 'email',
        test: (f) => f.input === 'email' || /e-?mail/i.test(f.name) || /e-?mail/i.test(f.label),
    },
    {
        key: 'name',
        test: (f) => /^(full_?name|your_?name|name|first_?name|firstname|fname|contact_?name)$/i.test(f.name)
            || /^(your |full |first )?name$/i.test(f.label.trim()),
    },
    {
        key: 'phone',
        test: (f) => f.input === 'tel' || /phone|mobile|^tel/i.test(f.name) || /phone|mobile/i.test(f.label),
    },
    {
        key: 'company',
        test: (f) => /company|organi[sz]ation|business/i.test(f.name) || /company|organi[sz]ation|business/i.test(f.label),
    },
    {
        key: 'message',
        test: (f) => /message|notes?|comments?|subject|enquiry|inquiry|question|details/i.test(f.name)
            || /message|notes?|comments?|subject|enquiry|inquiry|question/i.test(f.label)
            || f.type === 'textarea',
    },
];

const isLastName = (f) => /^(last_?name|lastname|lname|surname|family_?name)$/i.test(f.name);

/**
 * The fields that can be columns at all.
 *
 * @param {Array} fields getSubmissionFormFields() output.
 * @return {Array}
 */
export const columnableFields = (fields) => fields.filter((f) => !NON_COLUMN_TYPES.includes(f.type));

/**
 * Pick the default columns for a form: well-known fields first, then the
 * first plain fields when nothing matched. Returned in form order.
 *
 * @param {Array} fields getSubmissionFormFields() output.
 * @return {string[]} Field names.
 */
export function guessColumns(fields) {
    const candidates = columnableFields(fields);
    const picked = new Set();

    RULES.forEach((rule) => {
        if (picked.size >= DEFAULT_COLUMN_LIMIT) {
            return;
        }
        const match = candidates.find((f) => !picked.has(f.name) && rule.test(f));
        if (!match) {
            return;
        }
        picked.add(match.name);
        // "First name" alone reads as half a name.
        if (rule.key === 'name' && /first/i.test(match.name + match.label)) {
            const last = candidates.find(isLastName);
            if (last && picked.size < DEFAULT_COLUMN_LIMIT) {
                picked.add(last.name);
            }
        }
    });

    if (picked.size === 0) {
        candidates
            .filter((f) => TEXTLIKE_TYPES.includes(f.type) || f.type === 'textarea')
            .slice(0, 3)
            .forEach((f) => picked.add(f.name));
    }

    return candidates.filter((f) => picked.has(f.name)).map((f) => f.name);
}

const readAll = () => {
    try {
        const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
        // localStorage unavailable or corrupt: no remembered choices.
        return {};
    }
};

/**
 * The admin's remembered column choice for a form, or null when none.
 *
 * @param {number} formId
 * @return {string[]|null}
 */
export function loadColumnChoice(formId) {
    const saved = readAll()[formId];
    return Array.isArray(saved) ? saved : null;
}

/**
 * Remember the column choice for a form.
 *
 * @param {number}   formId
 * @param {string[]} names
 */
export function saveColumnChoice(formId, names) {
    try {
        const all = readAll();
        all[formId] = names;
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch (e) {
        // Persistence is best-effort.
    }
}
