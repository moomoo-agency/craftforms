/**
 * Shared Field Conditions rule editor.
 *
 * Built from plain, accessible HTML controls (no @wordpress/components) on purpose:
 * it renders inside the block editor (WordPress's React) AND inside the WooCommerce
 * product panel, whose admin bundle ships its own private React — components from
 * window.wp.components would run hooks against the wrong React there.
 *
 * Rules read as sentences ("Show Delivery address when Delivery is “Yes”") and are
 * edited in place. There is no per-rule save: edits flow to the parent's list at once
 * and the parent's own Save (modal footer, product Update) is the only save.
 */
import { useState, useEffect, useRef, useMemo, Fragment } from '@wordpress/element';
import { findCircularFieldRefs } from '../../blocks/shared/utils/smart-variable-guard';
import {
    MODE_FORM, CHIP_OPERATORS, VALUE_HIDDEN_OPERATORS, NUMERIC_OPERATORS, VALUE_OPERATORS, CONTAINS_OPERATORS,
    isElementAction, isOptionAction, isBlockAction, isNumberField,
    actionOptions, operatorOptions, emptyCondition, toDraft, serializeRule, duplicateRule,
    validateDraft, describeRule, splitTemplate, listFormat,
} from './model';
import './rule-editor.css';

const { __, _n, sprintf } = window.wp.i18n;

let uid = 0;
const useUid = (prefix) => {
    const ref = useRef(null);
    if (ref.current === null) ref.current = `${prefix}-${++uid}`;
    return ref.current;
};

// ── Icons (authored SVG, 24px grid, currentColor) ───────────────────────────

const Icon = ({ d, size = 20 }) => (
    <svg className="cf-rules-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d={d} fill="currentColor" />
    </svg>
);
const ICON_MORE = 'M12 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm0 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm0 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z';
const ICON_CLOSE = 'm13.06 12 5.47-5.47-1.06-1.06L12 10.94 6.53 5.47 5.47 6.53 10.94 12l-5.47 5.47 1.06 1.06L12 13.06l5.47 5.47 1.06-1.06L13.06 12Z';
const ICON_CHECK = 'M16.7 7.1 10.5 15l-3.3-2.6-.9 1.2 4.5 3.6L17.9 8l-1.2-.9Z';
const ICON_PLUS = 'M11 12.5V17.5H12.5V12.5H17.5V11H12.5V6H11V11H6V12.5H11Z';

/* translators: %s: a field name saved in a rule that the form no longer has */
/** Real tag names: "div" or "fieldset" as a selector is deliberate, "delivery" is not. */
const HTML_TAGS = new Set(['a', 'article', 'aside', 'button', 'details', 'div', 'fieldset', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'img', 'input', 'label', 'li', 'main', 'nav', 'ol', 'p', 'section', 'select', 'span', 'summary', 'table', 'textarea', 'ul']);

const missingLabel = (name) => sprintf(__('%s (not in this form)', 'craftforms'), name);

/**
 * Labels for a field list, with the field name added where two fields share a label
 * ("Sterowanie · sterowanie_2") so pickers never show identical choices.
 */
function fieldChoices(fields) {
    const counts = {};
    fields.forEach((f) => { const l = f.label || f.name; counts[l] = (counts[l] || 0) + 1; });
    return fields.map((f) => {
        const l = f.label || f.name;
        /* translators: 1: field label, 2: field name (shown when two fields share a label) */
        const label = counts[l] > 1 && f.label ? sprintf(__('%1$s · %2$s', 'craftforms'), l, f.name) : l;
        /* translators: 1: field label, 2: the Repeater the field is in */
        return { value: f.name, label: f.repeater ? sprintf(__('%1$s (in %2$s)', 'craftforms'), label, f.repeater.label) : label };
    });
}

// ── Primitives ──────────────────────────────────────────────────────────────

function Select({ label, value, options, onChange, groups, invalid, className = '' }) {
    const id = useUid('cf-rules-select');
    return (
        <span className={`cf-rules-control ${className}`}>
            <label htmlFor={id} className="cf-rules-sr">{label}</label>
            <select
                id={id}
                className="cf-rules-select"
                value={value}
                aria-invalid={invalid || undefined}
                onChange={(e) => onChange(e.target.value)}
            >
                {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                {(groups || []).filter((g) => g.options.length).map((g) => (
                    <optgroup key={g.label} label={g.label}>
                        {g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </optgroup>
                ))}
            </select>
        </span>
    );
}

function Input({ label, value, onChange, type = 'text', placeholder, invalid, hint, className = '' }) {
    const id = useUid('cf-rules-input');
    const hintId = hint ? `${id}-hint` : undefined;
    return (
        <span className={`cf-rules-control ${className}`}>
            <label htmlFor={id} className="cf-rules-sr">{label}</label>
            <input
                id={id}
                className="cf-rules-input"
                type={type}
                value={value ?? ''}
                placeholder={placeholder}
                aria-invalid={invalid || undefined}
                aria-describedby={hintId}
                onChange={(e) => onChange(e.target.value)}
            />
            {hint && <span id={hintId} className="cf-rules-hint">{hint}</span>}
        </span>
    );
}

/** Multi-select as a wrap of toggle chips — every choice visible, no ctrl-click. */
function ChipPicker({ label, options, selected, onChange, invalid, emptyText }) {
    const id = useUid('cf-rules-chips');
    if (!options.length) {
        return <p className="cf-rules-empty-note">{emptyText}</p>;
    }
    const toggle = (val) => onChange(selected.includes(val) ? selected.filter((v) => v !== val) : [...selected, val]);
    return (
        <div className={`cf-rules-chips${invalid ? ' is-invalid' : ''}`} role="group" aria-labelledby={id}>
            <span id={id} className="cf-rules-sr">{label}</span>
            {options.map((o) => {
                const on = selected.includes(o.value);
                return (
                    <button
                        key={o.value}
                        type="button"
                        className={`cf-rules-chip${on ? ' is-selected' : ''}`}
                        aria-pressed={on}
                        onClick={() => toggle(o.value)}
                    >
                        {on && <Icon d={ICON_CHECK} size={16} />}
                        <span>{o.label}</span>
                    </button>
                );
            })}
        </div>
    );
}

/** Two-to-four way switch as a native radio group, styled as a segmented control. */
function Segmented({ label, value, options, onChange }) {
    const name = useUid('cf-rules-seg');
    return (
        <fieldset className="cf-rules-segmented">
            <legend className="cf-rules-sr">{label}</legend>
            {options.map((o) => (
                <label key={o.value} className={`cf-rules-segmented__option${value === o.value ? ' is-checked' : ''}`}>
                    <input
                        type="radio"
                        name={name}
                        value={o.value}
                        checked={value === o.value}
                        onChange={() => onChange(o.value)}
                    />
                    <span>{o.label}</span>
                </label>
            ))}
        </fieldset>
    );
}

/** "⋯" menu: button + role=menu list, arrow keys, Esc returns focus to the button. */
function MoreMenu({ label, items }) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);
    const btnRef = useRef(null);
    const itemRefs = useRef([]);
    const menuId = useUid('cf-rules-menu');
    const enabled = items.filter((it) => !it.disabled);

    useEffect(() => {
        if (!open) return undefined;
        const first = itemRefs.current.find((el) => el && !el.disabled);
        if (first) first.focus();
        const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [open]);

    const close = (refocus = true) => {
        setOpen(false);
        if (refocus && btnRef.current) btnRef.current.focus();
    };

    const onKeyDown = (e) => {
        const els = itemRefs.current.filter((el) => el && !el.disabled);
        const idx = els.indexOf(document.activeElement);
        if (e.key === 'Escape') {
            // Keep Esc from also reaching the surrounding modal.
            e.stopPropagation();
            e.nativeEvent?.stopImmediatePropagation?.();
            close();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            els[(idx + 1) % els.length]?.focus();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            els[(idx - 1 + els.length) % els.length]?.focus();
        } else if (e.key === 'Home') {
            e.preventDefault();
            els[0]?.focus();
        } else if (e.key === 'End') {
            e.preventDefault();
            els[els.length - 1]?.focus();
        } else if (e.key === 'Tab') {
            close(false);
        }
    };

    return (
        <div className="cf-rules-menu" ref={wrapRef}>
            <button
                ref={btnRef}
                type="button"
                className="cf-rules-iconbtn"
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                disabled={!enabled.length}
                onClick={() => setOpen((o) => !o)}
            >
                <Icon d={ICON_MORE} />
            </button>
            {open && (
                <ul id={menuId} className="cf-rules-menu__list" role="menu" aria-label={label} onKeyDown={onKeyDown}>
                    {items.map((it, i) => (
                        <li key={it.key} role="none">
                            <button
                                ref={(el) => { itemRefs.current[i] = el; }}
                                type="button"
                                role="menuitem"
                                className={`cf-rules-menu__item${it.destructive ? ' is-destructive' : ''}`}
                                disabled={it.disabled}
                                onClick={() => { close(!it.movesFocus); it.onSelect(); }}
                            >
                                {it.label}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

// ── Sentence rendering ──────────────────────────────────────────────────────

function Piece({ arg }) {
    if (arg.code) return <code className="cf-rules-sentence__code">{arg.text}</code>;
    if (arg.strong) return <strong>{arg.text}</strong>;
    return <>{arg.text}</>;
}

function TemplateText({ template, args, renderArg }) {
    return splitTemplate(template).map((part, i) => (
        typeof part === 'string'
            ? <Fragment key={i}>{part}</Fragment>
            : <Fragment key={i}>{renderArg(args[part.arg - 1], part.arg)}</Fragment>
    ));
}

function ConditionsText({ arg }) {
    // Each condition becomes a phrase; the phrases are joined with the locale's
    // "and"/"or" via Intl.ListFormat, rendered by splitting on placeholders.
    const marker = (i) => `\u0000${i}\u0000`;
    const joined = listFormat(arg.conditions.map((_, i) => marker(i)), arg.logic === 'or' ? 'disjunction' : 'conjunction');
    return joined.split(/\u0000(\d+)\u0000/).map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
        const cond = arg.conditions[Number(part)];
        return (
            <Fragment key={i}>
                <TemplateText template={cond.template} args={cond.args} renderArg={(a) => (a ? <Piece arg={a} /> : null)} />
            </Fragment>
        );
    });
}

export function RuleSentence({ rule, fields, mode }) {
    const { template, args } = describeRule(rule, fields, mode);
    return (
        <TemplateText
            template={template}
            args={args}
            renderArg={(a) => (!a ? null : a.conditions ? <ConditionsText arg={a} /> : <Piece arg={a} />)}
        />
    );
}

// ── Conditions block (also used alone by the Flows condition step) ──────────

function smartVarChoices(smartVariables) {
    return smartVariables.filter((v) => v?.name).map((v) => ({
        name: v.name,
        label: v.name,
        type: 'smart-variable',
        isSmartVar: true,
        options: [],
        __transformation: v,
    }));
}

function ConditionRow({ condition, index, total, fields, smartVars, systemFields = [], mode, showErrors, problemKeys, onChange, onRemove }) {
    const { field, operator, value, values = [], valueSource = 'value', valueField = '' } = condition;
    const all = [...fields, ...smartVars, ...systemFields];
    const fieldObj = all.find((f) => f.name === field);
    const hasOptions = (fieldObj?.options?.length || 0) > 0;
    const isChip = CHIP_OPERATORS.includes(operator);
    const hideValue = VALUE_HIDDEN_OPERATORS.includes(operator);
    const isNumeric = NUMERIC_OPERATORS.includes(operator);
    const canCompareField = mode === MODE_FORM && VALUE_OPERATORS.includes(operator) && !fieldObj?.isSystem;
    const invalid = showErrors && problemKeys.has(`condition-${condition.id || index}`);
    const n = index + 1;

    const reset = mode === MODE_FORM
        ? { value: '', values: [], valueSource: 'value', valueField: '' }
        : { value: '', values: [] };

    const setField = (val) => {
        const next = all.find((f) => f.name === val);
        const nextHasOptions = (next?.options?.length || 0) > 0;
        if (next?.isSystem) {
            // Request type: "is A quote request" straight away.
            onChange({ ...condition, field: val, operator: 'equals', ...reset, value: String(next.options[0]?.value ?? '') });
            return;
        }
        onChange({ ...condition, field: val, operator: nextHasOptions ? 'one-of' : 'equals', ...reset });
    };

    const optionList = (fieldObj?.options || []).map((o) => ({ value: o.value ?? o.label, label: o.label || String(o.value) }));

    const compareFields = fields
        .filter((f) => f.name !== field && (!isNumeric || isNumberField(f)));
    const compareChoices = fieldChoices(compareFields);

    let valueControl = null;
    if (!hideValue && field) {
        if (canCompareField && valueSource === 'field') {
            valueControl = (
                <Select
                    /* translators: %d: condition number */
                    label={sprintf(__('Condition %d: field to compare with', 'craftforms'), n)}
                    value={valueField}
                    invalid={invalid}
                    options={[
                        { value: '', label: __('Choose a field…', 'craftforms') },
                        ...(valueField && !compareFields.some((f) => f.name === valueField) ? [{ value: valueField, label: missingLabel(valueField) }] : []),
                        ...compareChoices,
                    ]}
                    onChange={(v) => onChange({ ...condition, valueField: v })}
                />
            );
        } else if (isChip) {
            valueControl = (
                <ChipPicker
                    /* translators: %d: condition number */
                    label={sprintf(__('Condition %d: values', 'craftforms'), n)}
                    options={optionList}
                    selected={values}
                    invalid={invalid}
                    emptyText={__('This field has no choices.', 'craftforms')}
                    onChange={(next) => onChange({ ...condition, values: next })}
                />
            );
        } else if (hasOptions && (operator === 'equals' || operator === 'not-equals')) {
            valueControl = (
                <Select
                    /* translators: %d: condition number */
                    label={sprintf(__('Condition %d: value', 'craftforms'), n)}
                    value={value}
                    invalid={invalid}
                    options={[{ value: '', label: __('Choose a value…', 'craftforms') }, ...optionList]}
                    onChange={(v) => onChange({ ...condition, value: v })}
                />
            );
        } else {
            valueControl = (
                <Input
                    /* translators: %d: condition number */
                    label={sprintf(__('Condition %d: value', 'craftforms'), n)}
                    type={isNumeric ? 'number' : 'text'}
                    value={value}
                    invalid={invalid}
                    hint={CONTAINS_OPERATORS.includes(operator) ? __('Not case-sensitive.', 'craftforms') : undefined}
                    onChange={(v) => onChange({ ...condition, value: v })}
                />
            );
        }
    }

    return (
        <li className={`cf-rules-condition${invalid ? ' is-invalid' : ''}`}>
            <div className="cf-rules-line">
                <Select
                    /* translators: %d: condition number */
                    label={sprintf(__('Condition %d: field', 'craftforms'), n)}
                    value={field}
                    invalid={invalid && !field}
                    options={[
                        { value: '', label: __('Choose a field…', 'craftforms') },
                        // Keep a saved reference visible even if the form lost that field.
                        ...(field && !fieldObj ? [{ value: field, label: missingLabel(field) }] : []),
                        ...fieldChoices(fields),
                    ]}
                    groups={[
                        { label: __('Smart variables', 'craftforms'), options: smartVars.map((v) => ({ value: v.name, label: v.label })) },
                        { label: __('Where the form is placed', 'craftforms'), options: systemFields.filter((f) => !f.group).map((f) => ({ value: f.name, label: f.label })) },
                        // Other system values name their own group ("Repeater": Row number).
                        ...[...new Set(systemFields.filter((f) => f.group).map((f) => f.group))].map((g) => ({
                            label: g,
                            options: systemFields.filter((f) => f.group === g).map((f) => ({ value: f.name, label: f.label })),
                        })),
                    ]}
                    onChange={setField}
                />
                {field && (
                    <Select
                        /* translators: %d: condition number */
                        label={sprintf(__('Condition %d: comparison', 'craftforms'), n)}
                        value={operator}
                        options={operatorOptions(fieldObj, mode)}
                        onChange={(op) => onChange({ ...condition, operator: op, ...reset })}
                    />
                )}
                {canCompareField && field && (
                    <Segmented
                        /* translators: %d: condition number */
                        label={sprintf(__('Condition %d: compare to', 'craftforms'), n)}
                        value={valueSource}
                        options={[
                            { value: 'value', label: __('a value', 'craftforms') },
                            { value: 'field', label: __('another field', 'craftforms') },
                        ]}
                        onChange={(src) => onChange({ ...condition, valueSource: src, value: '', valueField: '' })}
                    />
                )}
                {valueControl && !isChip && valueControl}
                {total > 1 && (
                    <button
                        type="button"
                        className="cf-rules-iconbtn cf-rules-condition__remove"
                        /* translators: %d: condition number */
                        aria-label={sprintf(__('Remove condition %d', 'craftforms'), n)}
                        onClick={onRemove}
                    >
                        <Icon d={ICON_CLOSE} />
                    </button>
                )}
            </div>
            {valueControl && isChip && <div className="cf-rules-condition__chips">{valueControl}</div>}
        </li>
    );
}

/**
 * The "when …" part of a rule: condition rows, all/any switch, add button.
 *
 * @param {Object}   props
 * @param {Array}    props.conditions
 * @param {string}   props.conditionLogic 'and' | 'or'
 * @param {Function} props.onChange       ({ conditions, conditionLogic }) => void
 */
export function ConditionsEditor({ conditions, conditionLogic, onChange, fields, smartVariables = [], systemFields = [], mode = MODE_FORM, showErrors = false, problemKeys = new Set(), lead }) {
    const smartVars = smartVarChoices(smartVariables);
    const listRef = useRef(null);

    const update = (i, next) => onChange({ conditions: conditions.map((c, j) => (j === i ? next : c)), conditionLogic });
    const remove = (i) => onChange({ conditions: conditions.filter((_, j) => j !== i), conditionLogic });
    const add = () => {
        onChange({ conditions: [...conditions, emptyCondition(mode)], conditionLogic });
        // Move focus to the new row's field picker once it renders.
        setTimeout(() => {
            const selects = listRef.current?.querySelectorAll('.cf-rules-condition .cf-rules-select');
            selects?.[selects.length - 1]?.focus();
        }, 0);
    };

    return (
        <div className="cf-rules-conditions">
            <div className="cf-rules-line cf-rules-line--lead">
                {lead}
                {conditions.length > 1 ? (
                    <>
                        <span>{__('when', 'craftforms')}</span>
                        <Select
                            label={__('Conditions that must match', 'craftforms')}
                            value={conditionLogic === 'or' ? 'or' : 'and'}
                            options={[
                                { value: 'and', label: __('all', 'craftforms') },
                                { value: 'or', label: __('any', 'craftforms') },
                            ]}
                            onChange={(v) => onChange({ conditions, conditionLogic: v })}
                        />
                        <span>{__('of these are true:', 'craftforms')}</span>
                    </>
                ) : (
                    <span>{__('when', 'craftforms')}</span>
                )}
            </div>
            <ol className="cf-rules-condition-list" ref={listRef}>
                {conditions.map((c, i) => (
                    <ConditionRow
                        key={c.id || i}
                        condition={c}
                        index={i}
                        total={conditions.length}
                        fields={fields}
                        smartVars={smartVars}
                        systemFields={systemFields}
                        mode={mode}
                        showErrors={showErrors}
                        problemKeys={problemKeys}
                        onChange={(next) => update(i, next)}
                        onRemove={() => remove(i)}
                    />
                ))}
            </ol>
            <button type="button" className="cf-rules-textbtn" onClick={add}>
                <Icon d={ICON_PLUS} />
                {__('Add condition', 'craftforms')}
            </button>
        </div>
    );
}

// ── One rule, edited in place ───────────────────────────────────────────────

function RuleBody({ draft, mode, fields, targetFields = fields, smartVariables, systemFields = [], showErrors, problems, onChange }) {
    const { action, targets, cssSelector, targetField, targetOptions, message } = draft;
    const problemKeys = new Set(problems.map((p) => p.key));
    const targetInvalid = showErrors && problemKeys.has('target');
    const set = (patch) => onChange({ ...draft, ...patch });

    const optionFields = fields.filter((f) => (f.options?.length || 0) > 0);
    const targetFieldObj = fields.find((f) => f.name === targetField);

    // Circular-dependency guard (advisory): a condition on a smart variable whose own
    // expression reads one of this rule's targets can flip the rule back and forth.
    const smartVars = smartVarChoices(smartVariables);
    const targeted = isOptionAction(action) ? (targetField ? [targetField] : [])
        : (isElementAction(action) || isBlockAction(action)) ? [] : targets;
    const circular = draft.conditions
        .map((c) => {
            const sv = smartVars.find((v) => v.name === c.field);
            if (!sv) return null;
            const overlap = findCircularFieldRefs(sv.__transformation, targeted);
            return overlap.length ? { variable: sv.name, fields: overlap } : null;
        })
        .filter(Boolean);

    // Fields inside a Repeater: each row is checked with its own answers, so a row's
    // answer changes only the fields of that row.
    const repeaterOf = (name) => fields.find((f) => f.name === name)?.repeater || null;
    const conditionRepeaters = draft.conditions.map((c) => repeaterOf(c.field)).filter(Boolean)
        .filter((r, i, all) => all.findIndex((x) => x.name === r.name) === i);
    const targetRepeaterNames = new Set(targeted.map(repeaterOf).filter(Boolean).map((r) => r.name));
    const repeaterNotes = mode !== MODE_FORM ? [] : conditionRepeaters.map((r) => {
        if (targetRepeaterNames.has(r.name)) {
            /* translators: %s: Repeater label */
            return { warning: false, text: sprintf(__('Checked in each row of “%s” on its own: the answer in a row shows or hides the fields of that row only.', 'craftforms'), r.label) };
        }
        if (isElementAction(action)) {
            /* translators: %s: Repeater label */
            return { warning: false, text: sprintf(__('An element inside “%s” is checked in each row on its own. An element outside it can’t read a row’s answer.', 'craftforms'), r.label) };
        }
        if (targeted.length) {
            /* translators: %s: Repeater label */
            return { warning: true, text: sprintf(__('This condition reads a field inside “%s”. A row’s answer can only change fields of the same Repeater: pick the target fields there.', 'craftforms'), r.label) };
        }
        return null;
    }).filter(Boolean);

    let target;
    if (mode === MODE_FORM && isBlockAction(action)) {
        target = (
            <Input
                className="cf-rules-control--grow"
                label={__('Message shown while submission is blocked', 'craftforms')}
                value={message}
                invalid={targetInvalid}
                placeholder={__('e.g. Width + depth + height cannot exceed 300 cm.', 'craftforms')}
                hint={__('Shown to the customer while the form is blocked, and returned if the submission is attempted anyway. Say what the limit is and how to get under it.', 'craftforms')}
                onChange={(v) => set({ message: v })}
            />
        );
    } else if (isElementAction(action)) {
        // A class or id typed without its "." or "#" ("delivery") is a tag selector that
        // matches nothing, so the element never changes: say what to type instead.
        const bare = String(cssSelector || '').split(',').map((p) => p.trim())
            .find((p) => /^[A-Za-z_][\w-]*$/.test(p) && !HTML_TAGS.has(p.toLowerCase()));
        target = (
            <Input
                className="cf-rules-control--grow"
                label={__('CSS Selector', 'craftforms')}
                value={cssSelector}
                invalid={targetInvalid || !!bare}
                placeholder=".my-class, #my-id, [data-section='summary']"
                hint={bare
                    /* translators: 1: what was typed, 2: as a class, 3: as an id */
                    ? sprintf(__('“%1$s” matches no element. For a class type %2$s, for an id %3$s.', 'craftforms'), bare, `.${bare}`, `#${bare}`)
                    : __('A class starts with a dot (.delivery), an id with # (#delivery): add it to a Group block under Advanced → Additional CSS class or HTML anchor. Fields inside a hidden element aren’t sent and aren’t required. To hide a group of fields, a Section block is simpler: pick it under Target Fields.', 'craftforms')}
                onChange={(v) => set({ cssSelector: v })}
            />
        );
    } else if (isOptionAction(action)) {
        target = (
            <>
                <span>{__('in', 'craftforms')}</span>
                <Select
                    label={__('Target Field', 'craftforms')}
                    value={targetField}
                    invalid={targetInvalid && !targetField}
                    options={[
                        { value: '', label: __('Choose a field…', 'craftforms') },
                        ...(targetField && !optionFields.some((f) => f.name === targetField) ? [{ value: targetField, label: missingLabel(targetField) }] : []),
                        ...fieldChoices(optionFields),
                    ]}
                    onChange={(v) => set({ targetField: v, targetOptions: [] })}
                />
            </>
        );
    }

    return (
        <div className="cf-rules-body">
            <div className="cf-rules-line">
                <Select
                    label={__('Action', 'craftforms')}
                    value={action}
                    options={actionOptions(mode)}
                    onChange={(v) => set({ action: v })}
                />
                {target}
            </div>

            {!isElementAction(action) && !isOptionAction(action) && !(mode === MODE_FORM && isBlockAction(action)) && (
                <ChipPicker
                    label={__('Target Fields', 'craftforms')}
                    options={[
                        ...fieldChoices(targetFields),
                        ...targets.filter((t) => !targetFields.some((f) => f.name === t)).map((t) => ({ value: t, label: missingLabel(t) })),
                    ]}
                    selected={targets}
                    invalid={targetInvalid}
                    emptyText={__('No fields found in the form.', 'craftforms')}
                    onChange={(next) => set({ targets: next })}
                />
            )}

            {isOptionAction(action) && targetFieldObj && (
                <ChipPicker
                    label={__('Target Choices', 'craftforms')}
                    options={(targetFieldObj.options || []).map((o) => ({ value: o.value ?? o.label, label: o.label || String(o.value) }))}
                    selected={targetOptions}
                    invalid={targetInvalid}
                    emptyText={__('This field has no choices.', 'craftforms')}
                    onChange={(next) => set({ targetOptions: next })}
                />
            )}

            <ConditionsEditor
                conditions={draft.conditions}
                conditionLogic={draft.conditionLogic}
                fields={fields}
                smartVariables={smartVariables}
                systemFields={systemFields}
                mode={mode}
                showErrors={showErrors}
                problemKeys={problemKeys}
                onChange={({ conditions, conditionLogic }) => set({ conditions, conditionLogic })}
            />

            {repeaterNotes.map((n, i) => (
                <p key={`rep${i}`} className={n.warning ? 'cf-rules-note cf-rules-note--warning' : 'cf-rules-note'}>{n.text}</p>
            ))}

            {circular.map((w, i) => (
                <p key={i} className="cf-rules-note cf-rules-note--warning">
                    {sprintf(
                        __('⚠ "%1$s" reads its value from %2$s, which this rule also targets. Hiding/showing that field can change what "%1$s" evaluates to, flipping this rule back and forth — pick a different smart variable or target field.', 'craftforms'),
                        w.variable,
                        w.fields.join(', ')
                    )}
                </p>
            ))}

            {showErrors && problems.length > 0 && (
                <ul className="cf-rules-problems" role="list">
                    {problems.map((p) => <li key={p.key + p.message}>{p.message}</li>)}
                </ul>
            )}
        </div>
    );
}

// ── The list ────────────────────────────────────────────────────────────────

/**
 * Controlled list of rules with inline editing.
 *
 * @param {Object}   props
 * @param {Array}    props.rules          Saved-shape rules.
 * @param {Function} props.onChange       (nextRules) => void — called on every edit.
 * @param {string}   props.mode           'form' | 'wc'
 * @param {Array}    props.fields         Form fields ({ name, label, type, options }).
 * @param {Array}    props.smartVariables Smart variables usable as condition fields.
 * @param {Array}    props.systemFields   Values the placement sets, usable as condition fields
 *                                        only ({ name, label, options, isSystem: true }).
 * @param {boolean}  props.showErrors     Show every rule's problems (after a save attempt).
 * @param {Array}    props.openIds        Rule ids to open (e.g. a rule just added).
 */
export function RuleList({ rules, onChange, mode = MODE_FORM, fields = [], sections = [], smartVariables = [], systemFields = [], showErrors = false, openIds = [], emptyText }) {
    // What Show/Hide/Enable/Disable can target: the fields, then the form's sections
    // ("section:<name>"), which cover every field inside them.
    const targetFields = useMemo(() => [
        ...fields,
        /* translators: %s: section heading or name */
        ...sections.map((sec) => ({ name: `section:${sec.name}`, label: sprintf(__('Section: %s', 'craftforms'), sec.label || sec.name) })),
    ], [fields, sections]);
    const [open, setOpen] = useState(() => new Set(openIds));
    const [drafts, setDrafts] = useState({});
    const [touched, setTouched] = useState(() => new Set());
    const [announcement, setAnnouncement] = useState('');
    const listRef = useRef(null);
    // The saved rule and its draft as they were when editing started, so an edit that
    // nets out to nothing hands back the original object, not a re-serialized copy.
    const origins = useRef({});

    const keyOf = (rule, i) => rule.id ?? `idx-${i}`;
    const pin = (rule, key) => {
        const draft = toDraft(rule, mode);
        if (!origins.current[key]) origins.current[key] = { rule, draft: JSON.stringify(draft) };
        return draft;
    };

    useEffect(() => {
        if (!openIds.length) return;
        setOpen((prev) => new Set([...prev, ...openIds]));
        // Pin a stable draft for each rule opened from outside (new or invalid rules).
        setDrafts((d) => {
            const next = { ...d };
            rules.forEach((r, i) => {
                const key = keyOf(r, i);
                if (openIds.includes(key) && !next[key]) next[key] = pin(r, key);
            });
            return next;
        });
    }, [openIds.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

    const draftFor = (rule, i) => drafts[keyOf(rule, i)] || toDraft(rule, mode);

    const toggle = (rule, i) => {
        const key = keyOf(rule, i);
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(key)) {
                next.delete(key);
                // Closing a rule is the moment to tell the user what it still needs.
                setTouched((t) => new Set([...t, key]));
            } else {
                next.add(key);
                // Pin a stable draft (condition ids) for the editing session.
                setDrafts((d) => (d[key] ? d : { ...d, [key]: pin(rule, key) }));
            }
            return next;
        });
    };

    const edit = (i, nextDraft) => {
        const rule = rules[i];
        const key = keyOf(rule, i);
        setDrafts((d) => ({ ...d, [key]: nextDraft }));
        const origin = origins.current[key];
        let saved;
        if (origin && origin.draft === JSON.stringify(nextDraft)) {
            saved = origin.rule;
        } else {
            saved = serializeRule(nextDraft, mode);
            if (rule.id !== undefined) saved.id = rule.id;
        }
        onChange(rules.map((r, j) => (j === i ? saved : r)));
    };

    const move = (i, dir) => {
        const j = i + dir;
        if (j < 0 || j >= rules.length) return;
        const next = [...rules];
        [next[i], next[j]] = [next[j], next[i]];
        onChange(next);
        /* translators: %d: new position of the rule */
        setAnnouncement(sprintf(__('Rule moved to position %d.', 'craftforms'), j + 1));
    };

    const duplicate = (i) => {
        const copy = duplicateRule(rules[i]);
        const next = [...rules.slice(0, i + 1), copy, ...rules.slice(i + 1)];
        onChange(next);
        setAnnouncement(__('Rule duplicated.', 'craftforms'));
    };

    const remove = (i) => {
        const next = rules.filter((_, j) => j !== i);
        onChange(next);
        setAnnouncement(__('Rule deleted.', 'craftforms'));
        // Keep keyboard users in the list: focus the rule that took its place.
        setTimeout(() => {
            const btns = listRef.current?.querySelectorAll('.cf-rules-item__edit');
            const target = btns?.[Math.min(i, (btns?.length || 1) - 1)];
            target?.focus();
        }, 0);
    };

    if (!rules.length) {
        return (
            <>
                {emptyText && <p className="cf-rules-empty">{emptyText}</p>}
                <p className="cf-rules-sr" aria-live="polite">{announcement}</p>
            </>
        );
    }

    return (
        <div className="cf-rules">
            <ol className="cf-rules-list" ref={listRef}>
                {rules.map((rule, i) => {
                    const key = keyOf(rule, i);
                    const isOpen = open.has(key);
                    const draft = draftFor(rule, i);
                    const problems = validateDraft(draft, mode);
                    const reveal = showErrors || touched.has(key);
                    const incomplete = reveal && problems.length > 0;
                    const bodyId = `cf-rules-body-${String(key).replace(/[^\w-]/g, '')}`;
                    const n = i + 1;
                    return (
                        <li key={key} className={`cf-rules-item${isOpen ? ' is-open' : ''}${incomplete ? ' is-invalid' : ''}`}>
                            <div className="cf-rules-item__head">
                                <span className="cf-rules-item__num" aria-hidden="true">{n}</span>
                                <div className="cf-rules-item__sentence">
                                    <RuleSentence rule={isOpen ? serializeRule(draft, mode) : rule} fields={[...targetFields, ...systemFields]} mode={mode} />
                                </div>
                                {incomplete && (
                                    <span className="cf-rules-badge">
                                        {sprintf(
                                            /* translators: %d: number of problems in the rule */
                                            _n('%d thing to fix', '%d things to fix', problems.length, 'craftforms'),
                                            problems.length
                                        )}
                                    </span>
                                )}
                                <button
                                    type="button"
                                    className="cf-rules-textbtn cf-rules-item__edit"
                                    aria-expanded={isOpen}
                                    aria-controls={bodyId}
                                    /* translators: %d: rule number */
                                    aria-label={sprintf(isOpen ? __('Done editing rule %d', 'craftforms') : __('Edit rule %d', 'craftforms'), n)}
                                    onClick={() => toggle(rule, i)}
                                >
                                    {isOpen ? __('Done', 'craftforms') : __('Edit', 'craftforms')}
                                </button>
                                <MoreMenu
                                    /* translators: %d: rule number */
                                    label={sprintf(__('More actions for rule %d', 'craftforms'), n)}
                                    items={[
                                        { key: 'up', label: __('Move up', 'craftforms'), disabled: i === 0, onSelect: () => move(i, -1) },
                                        { key: 'down', label: __('Move down', 'craftforms'), disabled: i === rules.length - 1, onSelect: () => move(i, 1) },
                                        { key: 'dup', label: __('Duplicate', 'craftforms'), onSelect: () => duplicate(i) },
                                        { key: 'del', label: __('Delete', 'craftforms'), destructive: true, movesFocus: true, onSelect: () => remove(i) },
                                    ]}
                                />
                            </div>
                            {isOpen && (
                                <div id={bodyId} className="cf-rules-item__body">
                                    <RuleBody
                                        draft={draft}
                                        mode={mode}
                                        fields={fields}
                                        targetFields={targetFields}
                                        smartVariables={smartVariables}
                                        systemFields={systemFields}
                                        showErrors={reveal}
                                        problems={problems}
                                        onChange={(next) => edit(i, next)}
                                    />
                                </div>
                            )}
                        </li>
                    );
                })}
            </ol>
            <p className="cf-rules-sr" aria-live="polite">{announcement}</p>
        </div>
    );
}

export { MODE_FORM, MODE_WC, createRule, isRuleValid, validateDraft, toDraft, serializeRule } from './model';
