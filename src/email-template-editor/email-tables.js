/**
 * Email layouts as tables (2.5.6).
 *
 * Gutenberg lays out Columns, a Group with the Row layout and Buttons with flexbox, and
 * Media & Text with CSS grid. Outlook (Windows) reads neither, and Gmail only part of
 * them: columns came out stacked or squeezed, a centered button on the left. Here each
 * such row becomes a real <table>: one cell per column, with the column's width and
 * vertical alignment as the cell's width and valign, which every email app reads.
 *
 * With { stack: true } (PRO), columns that stack on phones get the classes cf-col /
 * cf-gap, and PRO sends CSS in the email's <head> that stacks them. Without it the
 * columns stay side by side on phones too.
 *
 * Runs on the compiled copy, after styles are inlined and before classes go.
 */

const VALIGN = { top: 'top', center: 'middle', bottom: 'bottom' };

// Flex and grid settings that mean nothing once the row is a table.
const ROW_PROPS = [
    'display', 'justify-content', 'align-items', 'align-content', 'flex-wrap', 'flex-flow',
    'flex-direction', 'gap', 'column-gap', 'row-gap', 'grid-template-columns', 'grid-template-rows',
    'grid-template-areas', 'grid-auto-flow',
];
const ITEM_PROPS = ['flex', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-self', 'order', 'grid-column', 'grid-row', 'grid-area', 'justify-self'];

/** Alignment from Gutenberg's classes: is-vertically-aligned-top → 'top'. */
function valignFromClass(el, prefix) {
    for (const cls of Array.from(el.classList || [])) {
        const m = cls.match(new RegExp(`^${prefix}-(top|center|bottom)$`));
        if (m) {
            return VALIGN[m[1]];
        }
    }
    return '';
}

/** valign from a flex row's align-items. */
function valignFromAlignItems(value) {
    const v = (value || '').trim();
    if (v === 'center') {
        return 'middle';
    }
    if (v === 'flex-end' || v === 'end') {
        return 'bottom';
    }
    return 'top';
}

/** A column's own width: its flex-basis (or the basis of the flex shorthand), in % or px. */
export function columnWidth(el) {
    const isWidth = (v) => /^[\d.]+(px|%)$/.test(v) && parseFloat(v) > 0;
    const basis = (el.style.flexBasis || '').trim();
    if (isWidth(basis)) {
        return basis;
    }
    const parts = (el.style.flex || '').trim().split(/\s+/);
    const last = parts[parts.length - 1] || '';
    return isWidth(last) ? last : '';
}

/** The space between the columns of a row (column-gap, or gap's second value). */
function columnGap(el) {
    const cg = (el.style.columnGap || '').trim();
    if (cg && cg !== 'normal') {
        return cg;
    }
    const g = (el.style.gap || '').trim();
    if (!g || g === 'normal') {
        return '';
    }
    const parts = g.split(/\s+/);
    return parts.length > 1 ? parts[1] : parts[0];
}

function isZero(len) {
    return !len || /^0(px|em|rem|%)?$/.test(len);
}

function keepClass(el, cls) {
    const now = (el.getAttribute('data-cf-keep-class') || '').split(/\s+/).filter(Boolean);
    if (!now.includes(cls)) {
        now.push(cls);
    }
    el.setAttribute('data-cf-keep-class', now.join(' '));
}

/** Widths of the columns of a Columns block: own widths, the others share the rest. */
function columnsWidths(kids) {
    const widths = kids.map((k) => columnWidth(k));
    const fixedPx = widths.some((w) => w.endsWith('px'));
    const usedPercent = widths.filter((w) => w.endsWith('%')).reduce((sum, w) => sum + parseFloat(w), 0);
    const flexible = widths.filter((w) => w === '').length;
    if (!fixedPx && flexible > 0) {
        const share = Math.max(0, 100 - usedPercent) / flexible;
        for (let i = 0; i < widths.length; i++) {
            if (widths[i] === '') {
                widths[i] = `${Number(share.toFixed(2))}%`;
            }
        }
    }
    return widths;
}

/**
 * Media & Text widths from grid-template-columns ("40% auto", "auto 30%", "50% 1fr"):
 * [media, text], in %.
 */
export function mediaTextWidths(el) {
    const right = el.classList.contains('has-media-on-the-right');
    const parts = (el.style.gridTemplateColumns || '').trim().split(/\s+/);
    const mediaPart = right ? parts[parts.length - 1] : parts[0];
    let media = /^[\d.]+%$/.test(mediaPart || '') ? parseFloat(mediaPart) : 50;
    media = Math.min(100, Math.max(0, media));
    return [`${Number(media.toFixed(2))}%`, `${Number((100 - media).toFixed(2))}%`];
}

/**
 * The parts of one row, in the order they show, with their cell settings.
 *
 * @returns {Array<{ el: HTMLElement, width: string, valign: string, align: string, unwrap: boolean }>}
 */
function rowParts(row, kind) {
    const kids = Array.from(row.children).filter((n) => n.nodeType === 1 && n.tagName !== 'STYLE');
    if (kind === 'columns') {
        const rowValign = valignFromClass(row, 'are-vertically-aligned') || 'top';
        const widths = columnsWidths(kids);
        return kids.map((k, i) => ({
            el: k,
            width: widths[i],
            valign: valignFromClass(k, 'is-vertically-aligned') || rowValign,
            align: '',
            unwrap: k.classList.contains('wp-block-column'),
        }));
    }
    if (kind === 'media-text') {
        const media = kids.find((k) => k.classList.contains('wp-block-media-text__media'));
        const text = kids.find((k) => k.classList.contains('wp-block-media-text__content'));
        if (!media || !text) {
            return [];
        }
        const valign = valignFromClass(row, 'is-vertically-aligned') || 'middle';
        const [mw, tw] = mediaTextWidths(row);
        const parts = [
            { el: media, width: mw, valign, align: 'center', unwrap: false },
            { el: text, width: tw, valign, align: '', unwrap: false },
        ];
        return row.classList.contains('has-media-on-the-right') ? parts.reverse() : parts;
    }
    // Row group or Buttons: cells as wide as their content.
    const justify = (row.style.justifyContent || '').trim();
    const valign = valignFromAlignItems(row.style.alignItems);
    return kids.map((k, i) => ({
        el: k,
        width: columnWidth(k),
        valign,
        align: justify === 'space-between' && kids.length > 1
            ? (i === 0 ? 'left' : (i === kids.length - 1 ? 'right' : 'center'))
            : '',
        unwrap: false,
    }));
}

/**
 * Turn one row into a table inside the row element.
 *
 * @param {HTMLElement} row
 * @param {string}      kind  'columns' | 'media-text' | 'row'
 * @param {boolean}     stack Mark cells for the phone CSS (PRO).
 * @returns {boolean} true when the row stacks on phones.
 */
function rowToTable(row, kind, stack) {
    const doc = row.ownerDocument;
    const parts = rowParts(row, kind);
    if (!parts.length) {
        return false;
    }
    const stacks = stack && (
        (kind === 'columns' && !row.classList.contains('is-not-stacked-on-mobile'))
        || (kind === 'media-text' && row.classList.contains('is-stacked-on-mobile'))
    );
    const justify = (row.style.justifyContent || '').trim();
    const gap = kind === 'media-text' ? '' : columnGap(row);

    const table = doc.createElement('table');
    table.setAttribute('role', 'presentation');
    table.setAttribute('cellpadding', '0');
    table.setAttribute('cellspacing', '0');
    table.setAttribute('border', '0');
    table.style.setProperty('border-collapse', 'collapse');
    if (kind !== 'row' || justify === 'space-between') {
        table.setAttribute('width', '100%');
        table.style.setProperty('width', '100%');
    } else if (justify === 'center') {
        table.setAttribute('align', 'center');
        table.style.setProperty('margin', '0 auto');
    } else if (justify === 'flex-end' || justify === 'right' || justify === 'end') {
        table.setAttribute('align', 'right');
        table.style.setProperty('margin-left', 'auto');
    }
    const tbody = doc.createElement('tbody');
    const tr = doc.createElement('tr');
    tbody.appendChild(tr);
    table.appendChild(tbody);

    parts.forEach((part, i) => {
        if (i > 0 && !isZero(gap)) {
            const spacer = doc.createElement('td');
            if (/^[\d.]+px$/.test(gap)) {
                spacer.setAttribute('width', String(Math.round(parseFloat(gap))));
            }
            // The height is the space between stacked columns on a phone.
            spacer.setAttribute('style', `width: ${gap}; min-width: ${gap}; height: ${gap}; font-size: 0px; line-height: 0px;`);
            spacer.innerHTML = '&nbsp;';
            if (stacks) {
                keepClass(spacer, 'cf-gap');
            }
            tr.appendChild(spacer);
        }

        const td = doc.createElement('td');
        const { el } = part;
        if (part.unwrap) {
            // The column itself becomes the cell: its background, padding and border
            // then fill the row's full height, as in the editor.
            td.setAttribute('style', el.getAttribute('style') || '');
            [...ITEM_PROPS, 'display', 'width', 'min-width', 'max-width'].forEach((p) => td.style.removeProperty(p));
            const keep = el.getAttribute('data-cf-keep-class');
            if (keep) {
                td.setAttribute('data-cf-keep-class', keep);
            }
            while (el.firstChild) {
                td.appendChild(el.firstChild);
            }
            el.remove();
        } else {
            ITEM_PROPS.forEach((p) => el.style.removeProperty(p));
            if (kind === 'media-text' && el.classList.contains('wp-block-media-text__media')) {
                // The editor sizes the media box itself (its resize handle): the cell
                // has that width now, so the box fills the cell.
                ['width', 'min-width', 'max-width', 'height'].forEach((p) => el.style.removeProperty(p));
                el.style.setProperty('width', '100%');
                el.style.setProperty('margin', '0');
                el.querySelectorAll('div:empty').forEach((d) => d.remove());
            }
            td.appendChild(el);
        }
        td.setAttribute('valign', part.valign);
        td.style.setProperty('vertical-align', part.valign);
        if (part.width) {
            td.setAttribute('width', part.width.endsWith('px') ? String(Math.round(parseFloat(part.width))) : part.width);
            td.style.setProperty('width', part.width);
        }
        if (part.align) {
            td.setAttribute('align', part.align);
        }
        if (stacks) {
            keepClass(td, 'cf-col');
        }
        tr.appendChild(td);
    });

    ROW_PROPS.forEach((p) => row.style.removeProperty(p));
    row.style.setProperty('display', 'block');
    Array.from(row.childNodes).forEach((n) => {
        if (!(n.nodeType === 1 && n.tagName === 'STYLE')) {
            n.remove();
        }
    });
    row.appendChild(table);
    return stacks;
}

const SELECTORS = [
    ['.wp-block-columns', 'columns'],
    ['.wp-block-media-text', 'media-text'],
    ['.wp-block-group.is-layout-flex:not(.is-vertical)', 'row'],
    ['.wp-block-buttons.is-layout-flex:not(.is-vertical)', 'row'],
];

/**
 * Every Columns, Media & Text, Row group and Buttons row of a compiled email, as tables.
 *
 * @param {HTMLElement} container      Compiled copy, styles inlined, classes still on.
 * @param {Object}      [options]
 * @param {boolean}     [options.stack] Mark stacking cells for the phone CSS (PRO).
 * @param {string[]}    [options.only]  Only these kinds ('columns', 'media-text', 'row').
 * @returns {{ rows: number, stacked: boolean }}
 */
export function convertLayoutsToTables(container, options = {}) {
    const found = [];
    SELECTORS.forEach(([selector, kind]) => {
        if (options.only && !options.only.includes(kind)) {
            return;
        }
        container.querySelectorAll(selector).forEach((el) => found.push([el, kind]));
    });
    // Outer rows first, in page order (a row inside a column is converted after it).
    found.sort((a, b) => (a[0].compareDocumentPosition(b[0]) & 4 ? -1 : 1)); // eslint-disable-line no-bitwise
    let stacked = false;
    found.forEach(([el, kind]) => {
        if (rowToTable(el, kind, !!options.stack)) {
            stacked = true;
        }
    });
    return { rows: found.length, stacked };
}
