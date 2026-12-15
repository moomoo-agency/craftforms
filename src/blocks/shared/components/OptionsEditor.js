import { useState, useRef } from '@wordpress/element';
import {
    TextControl,
    ToggleControl,
    Button,
    ColorPicker,
    DropdownMenu,
    Icon,
    SearchControl,
    MenuGroup,
    MenuItem,
    __experimentalNumberControl as NumberControl,
} from '@wordpress/components';
import { MediaUpload } from '@wordpress/block-editor';
import { moreVertical, chevronUp, chevronDown, arrowUp, arrowDown, copy, trash, pencil, table, plus, dragHandle } from '@wordpress/icons';
import { __, _n, sprintf } from '@wordpress/i18n';
import slugify from '../../../helpers/slugify';
import { PostChoicesGenerator } from '../pro-slots';
import OptionsTableModal from './OptionsTableModal';
import { fieldLabelWithPicker } from './DynamicDataPicker';
import { getServerTokenGroups, CUSTOM_NAMESPACE_OPTIONS } from '../utils/dynamic-data-tokens';
import { formatPriceNumber } from '../utils/format-card-price';

import './options-editor.css';
import { trimOptionValue } from '../utils/option-value';

// Resolved server-side by Merge_Tags::apply() over the assembled form HTML —
// same mechanism as a field's Default Value, since an option's `value`
// attribute ends up as a literal HTML attribute too. See class-merge-tags.php.
const FORM_RENDER_TOKEN_GROUPS = getServerTokenGroups(['post', 'term', 'custom_fields', 'site', 'user', 'date']);
const FORM_RENDER_CUSTOM_NAMESPACES = CUSTOM_NAMESPACE_OPTIONS.formRender;

let rowKeySeed = 0;
const nextRowKey = () => `cf-opt-${++rowKeySeed}`;

// Lists longer than this get a search box over the rows.
const FILTER_FROM = 10;

// Case and accents don't matter when searching ("osterreich" finds "Österreich").
const fold = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const hasPrice = (price) => price !== undefined && price !== null && price !== '';

/**
 * Editor-only row identity. Options carry no id of their own (and adding one
 * would change saved markup), so rows get transient keys that follow them
 * through the editor's own add/move/duplicate/delete operations. Changes from
 * outside (generator, table modal, undo) re-key every row.
 */
function useRowKeys(options) {
    const keysRef = useRef([]);
    const lastRef = useRef(options);
    if (lastRef.current !== options && keysRef.current.length !== options.length) {
        keysRef.current = options.map(() => nextRowKey());
    }
    while (keysRef.current.length < options.length) {
        keysRef.current.push(nextRowKey());
    }
    lastRef.current = options;
    return keysRef;
}

/**
 * The one-line summary shown for every option: swatch or thumbnail, label,
 * price, and a menu. Clicking the line opens the option for editing.
 */
const OptionSummary = ({ option, index, isOpen, optionStyle, withChecked, onToggle, buttonRef }) => {
    const title = option.label || option.value || __('(no label)', 'craftforms');
    const showImage = (optionStyle === 'image' || optionStyle === 'card') && option.image?.url;
    const showColor = optionStyle === 'color';

    return (
        <button
            type="button"
            ref={buttonRef}
            className="cf-opt-row__summary"
            aria-expanded={isOpen}
            onClick={onToggle}
        >
            {showImage && <img className="cf-opt-row__thumb" src={option.image.url} alt="" />}
            {showColor && (
                <span
                    className="cf-opt-row__swatch"
                    style={{ backgroundColor: option.color || 'transparent' }}
                    aria-hidden="true"
                />
            )}
            <span className="cf-opt-row__label">
                <span className="screen-reader-text">
                    {/* translators: %d: position of the option in the list, starting at 1. */}
                    {sprintf(__('Option %d:', 'craftforms'), index + 1)}{' '}
                </span>
                {title}
            </span>
            {withChecked && option.checked && (
                <span className="cf-opt-row__tag">{__('Checked', 'craftforms')}</span>
            )}
            {option.group && (
                <span className="cf-opt-row__tag">{option.group}</span>
            )}
            {hasPrice(option.price) && (
                <span className="cf-opt-row__price">{formatPriceNumber(option.price)}</span>
            )}
        </button>
    );
};

const ColorField = ({ option, index, onChange }) => {
    const [open, setOpen] = useState(false);
    return (
        <div className="cf-opt-row__field">
            <span className="cf-opt-row__field-label">{__('Color', 'craftforms')}</span>
            <div className="cf-opt-row__inline">
                <Button
                    className="cf-opt-row__swatch-button"
                    onClick={() => setOpen((o) => !o)}
                    aria-expanded={open}
                    label={option.color
                        /* translators: %s: hex colour value. */
                        ? sprintf(__('Change colour (%s)', 'craftforms'), option.color)
                        : __('Choose colour', 'craftforms')}
                >
                    <span
                        className="cf-opt-row__swatch"
                        style={{ backgroundColor: option.color || 'transparent' }}
                        aria-hidden="true"
                    />
                </Button>
                {option.color && (
                    <Button variant="tertiary" size="small" onClick={() => onChange(index, 'color', '')}>
                        {__('Clear', 'craftforms')}
                    </Button>
                )}
            </div>
            {open && (
                <ColorPicker
                    color={option.color || '#cccccc'}
                    onChangeComplete={({ hex }) => onChange(index, 'color', hex)}
                    disableAlpha
                />
            )}
        </div>
    );
};

const ImageField = ({ option, index, onChange }) => (
    <div className="cf-opt-row__field">
        <span className="cf-opt-row__field-label">{__('Image', 'craftforms')}</span>
        {option.image?.url && (
            <img className="cf-opt-row__preview" src={option.image.url} alt={option.image.alt || option.label || ''} />
        )}
        <div className="cf-opt-row__inline">
            <MediaUpload
                onSelect={(media) => onChange(index, 'image', { id: media.id, url: media.url, alt: media.alt || '' })}
                allowedTypes={['image']}
                value={option.image?.id}
                render={({ open }) => (
                    <Button variant="secondary" size="small" onClick={open}>
                        {option.image?.url ? __('Replace Image', 'craftforms') : __('Select Image', 'craftforms')}
                    </Button>
                )}
            />
            {option.image?.url && (
                <Button variant="tertiary" isDestructive size="small" onClick={() => onChange(index, 'image', {})}>
                    {__('Remove image', 'craftforms')}
                </Button>
            )}
        </div>
    </div>
);

/**
 * The expanded editor for one option.
 */
const OptionFields = ({ option, index, onChange, onLabelChange, onValueChange, onLabelBlur, withChecked, optionStyle, facets, onDelete, withGroups = false }) => (
    <div className="cf-opt-row__body">
        <TextControl
            label={__('Label', 'craftforms')}
            value={option.label || ''}
            onChange={(value) => onLabelChange(index, value)}
            onBlur={() => onLabelBlur(index)}
            __nextHasNoMarginBottom
        />
        <TextControl
            label={fieldLabelWithPicker(__('Value', 'craftforms'), option.value, (value) => onValueChange(index, value), {
                groups: FORM_RENDER_TOKEN_GROUPS,
                customNamespaces: FORM_RENDER_CUSTOM_NAMESPACES,
            })}
            value={option.value || ''}
            onChange={(value) => onValueChange(index, value)}
            // A space or tab around the value is invisible here and broke submissions.
            onBlur={() => {
                const trimmed = trimOptionValue(option.value || '');
                if (trimmed !== (option.value || '')) onValueChange(index, trimmed);
            }}
            help={__('Saved with the submission. Filled in from the label until you change it.', 'craftforms')}
            __nextHasNoMarginBottom
        />
        {withGroups && (
            <TextControl
                label={__('Group', 'craftforms')}
                value={option.group || ''}
                onChange={(value) => onChange(index, 'group', value)}
                help={__('Options with the same group, one after another, are listed under it as a heading. Leave empty for no group.', 'craftforms')}
                __nextHasNoMarginBottom
            />
        )}
        {withChecked && (
            <ToggleControl
                label={__('Checked by default', 'craftforms')}
                checked={option.checked || false}
                onChange={(value) => onChange(index, 'checked', value)}
                __nextHasNoMarginBottom
            />
        )}
        <NumberControl
            label={__('Price', 'craftforms')}
            value={option.price ?? ''}
            onChange={(value) => onChange(index, 'price', value !== '' && value !== undefined ? parseFloat(value) : undefined)}
            min={0}
            step={0.01}
            help={__('Optional price for formula calculations', 'craftforms')}
        />
        <TextControl
            label={__('Annotation', 'craftforms')}
            value={option.annotation || ''}
            onChange={(value) => onChange(index, 'annotation', value)}
            help={__('Optional text or {{template}} shown beside label', 'craftforms')}
            __nextHasNoMarginBottom
        />
        {facets.map((facet) => (
            <TextControl
                key={facet.key}
                label={facet.label || facet.key}
                value={option.facets?.[facet.key] || ''}
                onChange={(value) => onChange(index, 'facets', { ...(option.facets || {}), [facet.key]: value })}
                help={__('Filter value. Separate several with commas.', 'craftforms')}
                __nextHasNoMarginBottom
            />
        ))}
        {optionStyle === 'card' && (
            <TextControl
                label={__('Description', 'craftforms')}
                value={option.description || ''}
                onChange={(value) => onChange(index, 'description', value)}
                help={__('Short line shown under the title on the card', 'craftforms')}
                __nextHasNoMarginBottom
            />
        )}
        {optionStyle === 'color' && <ColorField option={option} index={index} onChange={onChange} />}
        {(optionStyle === 'image' || optionStyle === 'card') && <ImageField option={option} index={index} onChange={onChange} />}
        <div className="cf-opt-row__body-actions">
            <Button variant="tertiary" isDestructive size="small" icon={trash} onClick={() => onDelete(index)}>
                {__('Delete option', 'craftforms')}
            </Button>
        </div>
    </div>
);

/**
 * OptionsEditor — the options of a choice field (radio, checkboxes, select).
 *
 * Every option is one compact row (thumbnail · label · price · menu); clicking
 * a row opens it for editing, one at a time. "Edit as table" opens the whole
 * list in a modal for bulk work. The saved `options` array keeps exactly the
 * same shape as before — only the editing UI changed.
 *
 * @param {Array}    options      Current options array
 * @param {Function} onChange     Called with the updated options array
 * @param {boolean}  withChecked  Show "Checked by default" toggle (checkboxes; radio maps it to defaultValue)
 * @param {string}   optionStyle  Current option style ('default' | 'card' | 'color' | 'image' | 'text')
 * @param {Array}    facets       Filter & Search facets [{key, label}] — one value input per option each
 * @param {Function} onGenerate   Optional: receives {options, facets, optionStyle, sync} from "Generate from
 *                                products…" (shown only on PRO + WooCommerce)
 */
const OptionsEditor = ({ options = [], onChange, withChecked = false, optionStyle = 'default', facets = [], onGenerate, plainList = false, withGroups = false }) => {
    const canGenerate = !!onGenerate && !!window.craftformsBlocksData?.features;
    const keysRef = useRowKeys(options);
    const freshRef = useRef(new Set());
    const summaryRefs = useRef({});
    const [openKey, setOpenKey] = useState(null);
    const [tableOpen, setTableOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [drag, setDrag] = useState(null); // { from, over, after }
    const tableButtonRef = useRef(null);

    const keys = keysRef.current;

    const focusRow = (key) => {
        // After a move/duplicate the row re-renders; focus on the next frame.
        window.requestAnimationFrame(() => summaryRefs.current[key]?.focus());
    };

    const handleOptionChange = (index, field, value) => {
        if (!options[index]) return;
        const next = [...options];
        next[index] = { ...next[index], [field]: value };
        onChange(next);
    };

    // While an option is new and its value still mirrors its label, typing a
    // label keeps the value in step. An existing option's value is never
    // rewritten here: conditions, prices and past submissions may refer to it.
    const handleLabelChange = (index, label) => {
        const option = options[index];
        if (!option) return;
        const key = keys[index];
        const next = [...options];
        const mirrors = !option.value || option.value === slugify(option.label || '');
        next[index] = freshRef.current.has(key) && mirrors
            ? { ...option, label, value: slugify(label) }
            : { ...option, label };
        onChange(next);
    };

    const handleValueChange = (index, value) => {
        freshRef.current.delete(keys[index]);
        handleOptionChange(index, 'value', value);
    };

    const handleLabelBlur = (index) => {
        const option = options[index];
        if (option && option.label && !option.value) {
            const next = [...options];
            next[index] = { ...option, value: slugify(option.label) };
            onChange(next);
        }
    };

    // A new, empty option at `at` (the end when left out): above or below an
    // existing one from its menu, or at the end from "+ Add option".
    const addOption = (at = options.length) => {
        const blank = withChecked
            ? { label: '', value: '', checked: false }
            : { label: '', value: '' };
        const key = nextRowKey();
        const nextKeys = [...keys];
        nextKeys.splice(at, 0, key);
        keysRef.current = nextKeys;
        freshRef.current.add(key);
        setOpenKey(key);
        const next = [...options];
        next.splice(at, 0, blank);
        onChange(next);
    };

    const deleteOption = (index) => {
        const key = keys[index];
        const neighbour = keys[index + 1] || keys[index - 1] || null;
        keysRef.current = keys.filter((_, i) => i !== index);
        freshRef.current.delete(key);
        if (openKey === key) setOpenKey(null);
        onChange(options.filter((_, i) => i !== index));
        if (neighbour) focusRow(neighbour);
    };

    const duplicateOption = (index) => {
        const source = options[index];
        if (!source) return;
        const used = new Set(options.map((o) => o.value));
        let value = source.value ? `${source.value}-copy` : '';
        let n = 2;
        while (value && used.has(value)) value = `${source.value}-copy-${n++}`;
        // A copy of a "checked by default" option starts unchecked.
        const copyOption = source.checked ? { ...source, value, checked: false } : { ...source, value };
        const key = nextRowKey();
        const nextKeys = [...keys];
        nextKeys.splice(index + 1, 0, key);
        keysRef.current = nextKeys;
        const next = [...options];
        next.splice(index + 1, 0, copyOption);
        setOpenKey(key);
        onChange(next);
        focusRow(key);
    };

    // Takes the option at `from` out and puts it back at `to` (an index of the
    // list without it). Move up/down, to the top/bottom and drag and drop.
    const moveOptionTo = (from, to, focus = true) => {
        const target = Math.max(0, Math.min(options.length - 1, to));
        if (from === target || !options[from]) return;
        const next = [...options];
        const nextKeys = [...keys];
        const [moved] = next.splice(from, 1);
        const [movedKey] = nextKeys.splice(from, 1);
        next.splice(target, 0, moved);
        nextKeys.splice(target, 0, movedKey);
        keysRef.current = nextKeys;
        onChange(next);
        if (focus) focusRow(movedKey);
    };

    const moveOption = (index, dir) => moveOptionTo(index, index + dir);

    // Drag and drop by the handle at the start of a row. The drop line shows
    // above or below the row under the pointer, by which half it is over.
    const onDragStart = (index) => (event) => {
        event.dataTransfer.effectAllowed = 'move';
        // Firefox starts a drag only with some data set.
        event.dataTransfer.setData('text/plain', String(index));
        const row = event.currentTarget.closest('.cf-opt-row');
        if (row) event.dataTransfer.setDragImage(row, 16, 16);
        setDrag({ from: index, over: null, after: false });
    };
    const onDragOver = (index) => (event) => {
        if (!drag) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const box = event.currentTarget.getBoundingClientRect();
        const after = event.clientY > box.top + box.height / 2;
        if (drag.over !== index || drag.after !== after) setDrag({ ...drag, over: index, after });
    };
    const onDrop = (index) => (event) => {
        if (!drag) return;
        event.preventDefault();
        const box = event.currentTarget.getBoundingClientRect();
        const after = event.clientY > box.top + box.height / 2;
        let to = index + (after ? 1 : 0);
        if (drag.from < to) to -= 1;
        setDrag(null);
        moveOptionTo(drag.from, to, false);
    };
    const onDragEnd = () => setDrag(null);

    // Bulk-add: pick several Media Library images at once and turn each into an
    // Image Swatch option, instead of adding options one at a time and picking
    // an image for each. Skips images already used by an existing option.
    const addImagesFromLibrary = (mediaItems) => {
        const existingIds = new Set(options.map(o => o.image?.id).filter(Boolean));
        const usedValues = new Set(options.map(o => o.value));
        const uniqueValue = (base) => {
            let value = base, n = 2;
            while (usedValues.has(value)) value = `${base}-${n++}`;
            usedValues.add(value);
            return value;
        };
        const additions = (Array.isArray(mediaItems) ? mediaItems : [mediaItems])
            .filter(media => media && !existingIds.has(media.id))
            .map(media => {
                const label = media.title || media.alt || media.filename || '';
                return {
                    label,
                    value: uniqueValue(slugify(label) || `image-${media.id}`),
                    image: { id: media.id, url: media.url, alt: media.alt || '' },
                };
            });
        if (additions.length) onChange([...options, ...additions]);
    };

    const closeTable = () => {
        setTableOpen(false);
        window.requestAnimationFrame(() => tableButtonRef.current?.focus());
    };

    return (
        <div className="cf-opt-editor">
            {options.length > 0 && (
                <p className="cf-opt-editor__count">
                    {/* translators: %d: number of options. */}
                    {sprintf(_n('%d option', '%d options', options.length, 'craftforms'), options.length)}
                </p>
            )}
            {(options.length > FILTER_FROM || query) && (
                <SearchControl
                    className="cf-opt-editor__search"
                    label={__('Search options', 'craftforms')}
                    placeholder={__('Search options', 'craftforms')}
                    value={query}
                    onChange={setQuery}
                    __nextHasNoMarginBottom
                />
            )}
            {options.length === 0 ? (
                <p className="cf-opt-editor__empty">{__('No options yet. Add the first one below.', 'craftforms')}</p>
            ) : (
                <ul className="cf-opt-editor__list" aria-label={__('Options', 'craftforms')}>
                    {options.map((option, index) => {
                        const key = keys[index];
                        const isOpen = openKey === key;
                        const title = option.label || option.value || __('(no label)', 'craftforms');
                        // The open option stays in view while searching (a new one has no label yet).
                        const q = fold(query.trim());
                        if (q && !isOpen && ![option.label, option.value, option.group].some((t) => fold(t).includes(q))) {
                            return null;
                        }
                        const dropClass = drag && drag.over === index && drag.from !== index
                            ? (drag.after ? ' is-drop-after' : ' is-drop-before')
                            : '';
                        return (
                            <li
                                key={key}
                                className={`cf-opt-row${isOpen ? ' is-open' : ''}${drag && drag.from === index ? ' is-dragging' : ''}${dropClass}`}
                                onDragOver={onDragOver(index)}
                                onDrop={onDrop(index)}
                            >
                                <div className="cf-opt-row__head">
                                    {options.length > 1 && (
                                        <span
                                            className="cf-opt-row__handle"
                                            draggable
                                            onDragStart={onDragStart(index)}
                                            onDragEnd={onDragEnd}
                                            title={__('Drag to reorder', 'craftforms')}
                                            aria-hidden="true"
                                        >
                                            <Icon icon={dragHandle} size={18} />
                                        </span>
                                    )}
                                    <OptionSummary
                                        option={option}
                                        index={index}
                                        isOpen={isOpen}
                                        optionStyle={optionStyle}
                                        withChecked={withChecked}
                                        onToggle={() => setOpenKey(isOpen ? null : key)}
                                        buttonRef={(el) => { summaryRefs.current[key] = el; }}
                                    />
                                    <DropdownMenu
                                        icon={moreVertical}
                                        /* translators: %s: option label. */
                                        label={sprintf(__('Actions for option “%s”', 'craftforms'), title)}
                                        className="cf-opt-row__menu"
                                        popoverProps={{ placement: 'bottom-end' }}
                                    >
                                        {({ onClose }) => (
                                            <>
                                                <MenuGroup>
                                                    <MenuItem icon={pencil} onClick={() => { setOpenKey(key); onClose(); }}>
                                                        {__('Edit', 'craftforms')}
                                                    </MenuItem>
                                                    <MenuItem icon={copy} onClick={() => { duplicateOption(index); onClose(); }}>
                                                        {__('Duplicate', 'craftforms')}
                                                    </MenuItem>
                                                    <MenuItem icon={chevronUp} disabled={index === 0} onClick={() => { moveOption(index, -1); onClose(); }}>
                                                        {__('Move up', 'craftforms')}
                                                    </MenuItem>
                                                    <MenuItem icon={chevronDown} disabled={index === options.length - 1} onClick={() => { moveOption(index, 1); onClose(); }}>
                                                        {__('Move down', 'craftforms')}
                                                    </MenuItem>
                                                    <MenuItem icon={arrowUp} disabled={index === 0} onClick={() => { moveOptionTo(index, 0); onClose(); }}>
                                                        {__('Move to top', 'craftforms')}
                                                    </MenuItem>
                                                    <MenuItem icon={arrowDown} disabled={index === options.length - 1} onClick={() => { moveOptionTo(index, options.length - 1); onClose(); }}>
                                                        {__('Move to bottom', 'craftforms')}
                                                    </MenuItem>
                                                </MenuGroup>
                                                <MenuGroup>
                                                    <MenuItem icon={plus} onClick={() => { onClose(); addOption(index); }}>
                                                        {__('Add option above', 'craftforms')}
                                                    </MenuItem>
                                                    <MenuItem icon={plus} onClick={() => { onClose(); addOption(index + 1); }}>
                                                        {__('Add option below', 'craftforms')}
                                                    </MenuItem>
                                                </MenuGroup>
                                                <MenuGroup>
                                                    <MenuItem icon={trash} isDestructive onClick={() => { onClose(); deleteOption(index); }}>
                                                        {__('Delete option', 'craftforms')}
                                                    </MenuItem>
                                                </MenuGroup>
                                            </>
                                        )}
                                    </DropdownMenu>
                                </div>
                                {isOpen && (
                                    <OptionFields
                                        option={option}
                                        index={index}
                                        onChange={handleOptionChange}
                                        onLabelChange={handleLabelChange}
                                        onValueChange={handleValueChange}
                                        onLabelBlur={handleLabelBlur}
                                        withChecked={withChecked}
                                        optionStyle={optionStyle}
                                        facets={facets}
                                        withGroups={withGroups}
                                        onDelete={deleteOption}
                                    />
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="cf-opt-editor__actions">
                <Button variant="secondary" className="cf-opt-editor__action" onClick={() => addOption()}>
                    {__('+ Add option', 'craftforms')}
                </Button>
                <Button
                    variant="tertiary"
                    icon={table}
                    className="cf-opt-editor__action"
                    onClick={() => setTableOpen(true)}
                    ref={tableButtonRef}
                >
                    {__('Edit as table', 'craftforms')}
                </Button>
                {canGenerate && (
                    <PostChoicesGenerator options={options} optionStyle={optionStyle} onApply={onGenerate} plainList={plainList} />
                )}
                {optionStyle === 'image' && (
                    <MediaUpload
                        multiple="add"
                        gallery={false}
                        allowedTypes={['image']}
                        onSelect={addImagesFromLibrary}
                        render={({ open }) => (
                            <Button variant="tertiary" className="cf-opt-editor__action" onClick={open}>
                                {__('Add images from Media Library', 'craftforms')}
                            </Button>
                        )}
                    />
                )}
            </div>

            {tableOpen && (
                <OptionsTableModal
                    options={options}
                    withChecked={withChecked}
                    withGroups={withGroups}
                    optionStyle={optionStyle}
                    facets={facets}
                    onClose={closeTable}
                    onSave={(next) => {
                        keysRef.current = next.map(() => nextRowKey());
                        freshRef.current = new Set();
                        setOpenKey(null);
                        onChange(next);
                        closeTable();
                    }}
                />
            )}
        </div>
    );
};

export default OptionsEditor;
