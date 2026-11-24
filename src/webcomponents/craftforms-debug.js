/**
 * CraftForms Debug Panel
 * Loaded only for admin/shop-manager when at least one form has data-debug enabled.
 * Listens for 'craftforms:debug' events emitted by craftforms-form web components.
 */
(function () {
    'use strict';

    const TABS = ['fields', 'transformations', 'price', 'payment', 'wc', 'cart'];
    const TAB_LABELS = {
        fields: 'Fields',
        transformations: 'Smart Variables',
        price: 'Price',
        payment: 'Payment',
        wc: 'WC Product',
        cart: 'Cart Items',
    };

    // Per-form event buffer: { [formUid]: { events: [], snapshot: null, formName: '', seenHiddenFields: Set, paymentStatus: null, paymentSyncs: [] } }
    const formStore = {};
    let activeUid = null;
    let activeTab = 'fields';
    let panelEl = null;
    let collapsed = false;

    // ── helpers ─────────────────────────────────────────────────────────────────

    function formatPrice(v) {
        if (v === null || v === undefined) return '<span class="cf-dbg__val-null">—</span>';
        const n = typeof v === 'number' ? v : parseFloat(v);
        if (isNaN(n)) return `<span class="cf-dbg__val">${esc(String(v))}</span>`;
        return `<span class="cf-dbg__val-num">${n.toFixed(2)}</span>`;
    }

    function formatValue(v) {
        if (v === null || v === undefined) return '<span class="cf-dbg__val-null">—</span>';
        if (typeof v === 'boolean') return v
            ? '<span class="cf-dbg__val-bool-true">true</span>'
            : '<span class="cf-dbg__val-bool-false">false</span>';
        if (typeof v === 'number') return `<span class="cf-dbg__val-num">${v}</span>`;
        if (typeof v === 'string') return `<span class="cf-dbg__val">${esc(v)}</span>`;
        if (Array.isArray(v)) return `<span class="cf-dbg__val-obj">[${v.map(formatValue).join(', ')}]</span>`;
        if (typeof v === 'object') return `<span class="cf-dbg__val-obj">${esc(JSON.stringify(v))}</span>`;
        return `<span class="cf-dbg__val">${esc(String(v))}</span>`;
    }

    function esc(s) {
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function table(headers, rows) {
        if (!rows.length) return '<p class="cf-dbg__empty">No data</p>';
        const th = headers.map(h => `<th>${esc(h)}</th>`).join('');
        const tr = rows.map(r =>
            '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>'
        ).join('');
        return `<table class="cf-dbg__table"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
    }

    function sectionTitle(t) {
        return `<div class="cf-dbg__section-title">${esc(t)}</div>`;
    }

    // Renders a 2D matrix (row0 = col headers, col0 = row headers) as an HTML table
    function renderMatrixTable(tableData) {
        if (!Array.isArray(tableData) || tableData.length === 0) {
            return '<p class="cf-dbg__empty">Empty table</p>';
        }
        const headers = tableData[0] || [];
        const dataRows = tableData.slice(1);
        const th = headers.map((h, i) =>
            i === 0
                ? '<th class="cf-dbg__mx-corner"></th>'
                : `<th class="cf-dbg__mx-col-header">${esc(String(h ?? ''))}</th>`
        ).join('');
        const tr = dataRows.map(row => {
            const cells = (row || []).map((cell, i) =>
                i === 0
                    ? `<td class="cf-dbg__mx-row-header">${esc(String(cell ?? ''))}</td>`
                    : `<td>${esc(String(cell ?? ''))}</td>`
            ).join('');
            return `<tr>${cells}</tr>`;
        }).join('');
        return `<table class="cf-dbg__table cf-dbg__mx-table"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
    }

    // ── store ────────────────────────────────────────────────────────────────────

    function ensureStore(uid, formName) {
        if (!formStore[uid]) {
            formStore[uid] = { events: [], snapshot: null, formName: formName || uid, seenHiddenFields: new Set(), paymentStatus: null, paymentSyncs: [], stripeEvents: [] };
        } else if (formName && formName !== uid) {
            formStore[uid].formName = formName;
        }
    }

    function handleDebugEvent(e) {
        const { formUid, formName, type, data } = e.detail || {};
        if (!formUid) return;

        ensureStore(formUid, formName);
        formStore[formUid].events.push({ type, data, ts: e.detail.ts });

        // Latest snapshot always wins
        if (type === 'snapshot' || type === 'state-update') {
            if (type === 'snapshot') {
                formStore[formUid].snapshot = data;
                (data.hiddenFields || []).forEach(f => formStore[formUid].seenHiddenFields.add(f));
            } else {
                // Merge state-update data into snapshot
                const s = formStore[formUid].snapshot || {};
                formStore[formUid].snapshot = {
                    ...s,
                    formData: data.formData,
                    resolvedDataPool: data.resolvedDataPool,
                    transformationsState: data.transformationsState,
                    hiddenFields: data.hiddenFields ?? s.hiddenFields ?? [],
                    disabledFields: data.disabledFields ?? s.disabledFields ?? [],
                };
                (data.hiddenFields || []).forEach(f => formStore[formUid].seenHiddenFields.add(f));
            }
        }
        if (type === 'price-calc' || type === 'price-result' || type === 'price-error') {
            const s = formStore[formUid].snapshot || {};
            if (type === 'price-calc') {
                formStore[formUid].snapshot = { ...s, _lastPriceCalc: data };
            } else if (type === 'price-result') {
                formStore[formUid].snapshot = { ...s, _lastPriceResult: data, _lastPriceError: null };
            } else {
                formStore[formUid].snapshot = { ...s, _lastPriceError: data, _lastPriceResult: null };
            }
        }
        if (type === 'payment-status') {
            formStore[formUid].paymentStatus = { ...data, ts: e.detail.ts };
        }
        if (type === 'payment-sync') {
            const syncs = formStore[formUid].paymentSyncs;
            syncs.push({ ...data, ts: e.detail.ts });
            if (syncs.length > 20) syncs.shift(); // keep last 20
        }
        if (type.startsWith('stripe-')) {
            const stripeEvents = formStore[formUid].stripeEvents;
            stripeEvents.push({ type, data, ts: e.detail.ts });
            if (stripeEvents.length > 30) stripeEvents.shift(); // keep last 30
        }

        // If no form is selected yet, pick first
        if (!activeUid) {
            activeUid = formUid;
            rebuildFormSelect();
        }

        // If this is the active form, refresh the panel
        if (formUid === activeUid && panelEl) {
            refreshTabDots();
            renderPane();
        }
    }

    // ── discover forms ───────────────────────────────────────────────────────────

    function discoverForms() {
        document.querySelectorAll('craftforms-form[data-debug]').forEach(el => {
            const uid = el.uid || el.getAttribute('data-uid') || el.id;
            if (!uid) return;
            ensureStore(uid, el.sfName || el.getAttribute('data-form-label') || uid);

            // Poll snapshot directly from the element
            if (typeof el.getDebugSnapshot === 'function') {
                const snap = el.getDebugSnapshot();
                if (snap) {
                    formStore[uid].snapshot = snap;
                    formStore[uid].formName = snap.formName || uid;
                    (snap.hiddenFields || []).forEach(f => formStore[uid].seenHiddenFields.add(f));
                }
            }
        });
    }

    // ── rendering ────────────────────────────────────────────────────────────────

    function renderFields(store) {
        const snap = store.snapshot;
        if (!snap) return '<p class="cf-dbg__empty">Waiting for first state update…</p>';

        const { resolvedDataPool, hiddenFields = [], disabledFields = [] } = snap;
        const pool = resolvedDataPool || {};
        const seenHidden = store.seenHiddenFields || new Set();

        // Always show all fields: visible pool + currently hidden fields
        const allKeys = [...new Set([...Object.keys(pool), ...hiddenFields])];

        const rows = allKeys.map(k => {
            const isHidden = hiddenFields.includes(k);
            const isDisabled = disabledFields.includes(k);
            const wasEverHidden = seenHidden.has(k);

            const badges = [
                isHidden
                    ? '<span class="cf-dbg__hidden-badge">hidden</span>'
                    : wasEverHidden
                        ? '<span class="cf-dbg__shown-badge">shown</span>'
                        : '',
                isDisabled ? '<span class="cf-dbg__disabled-badge">disabled</span>' : '',
            ].join('');

            const value = isHidden
                ? '<span class="cf-dbg__val-null">— (hidden)</span>'
                : formatValue(pool[k]);

            return [
                `<code>${esc(k)}</code>${badges}`,
                value,
            ];
        });

        return rows.length
            ? table(['Variable / Field', 'Resolved Value'], rows)
            : '<p class="cf-dbg__empty">No fields resolved yet</p>';
    }

    function renderTransformations(store) {
        const snap = store.snapshot;
        if (!snap || !snap.formConfig) return '<p class="cf-dbg__empty">Waiting for init…</p>';

        const transforms = snap.formConfig.transformations || [];
        if (!transforms.length) return '<p class="cf-dbg__empty">No smart variables configured</p>';

        const state = snap.transformationsState || {};

        const rows = transforms.map(t => {
            let exprCell;

            if (t.type === 'table') {
                const rawLen = Array.isArray(t.tableData) ? t.tableData.length : 0;
                const dataRowCount = Math.max(0, rawLen - 1);
                const hasLookup = t.colVar && t.rowVar;
                const summary = hasLookup
                    ? `Table lookup — col: <code>${esc(t.colVar)}</code>, row: <code>${esc(t.rowVar)}</code> (${dataRowCount} data rows)`
                    : `Table (${dataRowCount} data rows)`;
                const detail = renderMatrixTable(t.tableData);
                exprCell = `<details class="cf-dbg__expand"><summary class="cf-dbg__expand-summary">${summary}</summary><div class="cf-dbg__expand-body cf-dbg__expand-body--matrix">${detail}</div></details>`;
            } else if (t.type === 'conditional') {
                const conds = Array.isArray(t.conditions) ? t.conditions : [];
                const count = conds.length;
                const summary = `Conditional (${count} condition${count !== 1 ? 's' : ''})`;
                const detail = esc(JSON.stringify(conds, null, 2));
                exprCell = `<details class="cf-dbg__expand"><summary class="cf-dbg__expand-summary">${summary}</summary><pre class="cf-dbg__expand-body">${detail}</pre></details>`;
            } else {
                const expr = t.value || t.formula || '';
                if (!expr) {
                    exprCell = '<span class="cf-dbg__val-null">—</span>';
                } else if (expr.length > 60) {
                    exprCell = `<details class="cf-dbg__expand"><summary class="cf-dbg__expand-summary cf-dbg__val-obj">${esc(expr.slice(0, 60))}…</summary><pre class="cf-dbg__expand-body">${esc(expr)}</pre></details>`;
                } else {
                    exprCell = `<span class="cf-dbg__val-obj">${esc(expr)}</span>`;
                }
            }

            return [
                `<code>${esc(t.name || '—')}</code>`,
                exprCell,
                formatValue(state[t.name] ?? null),
            ];
        });

        return table(['Variable', 'Expression / Table', 'Resolved Value'], rows);
    }

    function renderPrice(store) {
        const snap = store.snapshot;
        if (!snap) return '<p class="cf-dbg__empty">Waiting for first calculation…</p>';

        const formula = snap.formConfig?.formula || null;
        const lastCalc = snap._lastPriceCalc;
        const lastResult = snap._lastPriceResult;

        if (!formula) {
            return '<p class="cf-dbg__empty">No price formula configured</p>';
        }

        let html = '';

        html += sectionTitle('Formula');
        html += `<div class="cf-dbg__formula-block">${esc(formula)}</div>`;

        if (lastCalc && lastCalc.scope) {
            html += sectionTitle('Scope (variables used in last calculation)');
            const rows = Object.entries(lastCalc.scope).map(([k, v]) => [
                `<code>${esc(k)}</code>`,
                formatValue(v),
            ]);
            html += table(['Variable', 'Value'], rows);
        }

        if (lastResult) {
            html += sectionTitle('Calculated data');
            html += table(['Raw result', 'Final (2dp)'], [
                [formatPrice(lastResult.raw), `<span class="cf-dbg__val-num">${esc(String(lastResult.final))}</span>`],
            ]);
        }

        const priceError = snap._lastPriceError;
        if (priceError) {
            html += sectionTitle('Formula Error');
            html += `<div class="cf-dbg__price-error"><span class="cf-dbg__val-bool-false">&#9888; ${esc(priceError.error)}</span></div>`;

            if (Array.isArray(priceError.parts) && priceError.parts.length > 0) {
                html += sectionTitle('Formula Parts');
                const rows = priceError.parts.map(p => [
                    `<code>${esc(p.part)}</code>`,
                    p.ok
                        ? formatValue(p.result)
                        : `<span class="cf-dbg__val-bool-false">&#9888; ${esc(p.error)}</span>`,
                ]);
                html += table(['Part', 'Result'], rows);
            }
        }

        return html;
    }

    function renderWc(store) {
        const wcSettings = (window.craftformsDebug || {}).wcProductSettings;

        if (!wcSettings) {
            return '<p class="cf-dbg__empty">Not a WooCommerce product page, or no WC settings configured</p>';
        }

        let html = '';

        // Connection info
        html += sectionTitle('Product Connection');
        html += table(['Setting', 'Value'], [
            ['CF Enabled', formatValue(wcSettings.enabled)],
            ['Connected Form ID', wcSettings.form_id ? `<code>${esc(String(wcSettings.form_id))}</code>` : formatValue(null)],
        ]);

        // Formulas — always show all rows, empty ones render as —
        const formulaProps = [
            { label: 'Price',          key: 'price_formula' },
            { label: 'Weight',         key: 'weight_formula' },
            { label: 'Length',         key: 'length_formula' },
            { label: 'Width',          key: 'width_formula' },
            { label: 'Height',         key: 'height_formula' },
            { label: 'Shipping Class', key: 'shipping_class_formula' },
        ];
        const formulaRows = formulaProps.map(p => {
            const f = wcSettings[p.key];
            const cell = f
                ? `<span class="cf-dbg__wc-row-formula">${esc(f)}</span>`
                : '<span class="cf-dbg__val-null">—</span>';
            return [esc(p.label), cell];
        });
        html += sectionTitle('Formulas (resolved server-side on submit)');
        html += table(['Property', 'Expression'], formulaRows);

        // Stock qty var
        if (wcSettings.stock_qty_var) {
            html += sectionTitle('Stock Control');
            html += table(['Setting', 'Value'], [
                ['Quantity Field', `<code>${esc(wcSettings.stock_qty_var)}</code>`],
            ]);
        }

        // WC-level smart variables
        const smartVars = wcSettings.smart_variables?.vars || [];
        if (smartVars.length) {
            const strategy = wcSettings.smart_variables?.merge_strategy || 'merge';
            html += sectionTitle(`WC Smart Variables (merge strategy: ${esc(strategy)})`);
            const varRows = smartVars.map(v => {
                const expr = v.type === 'table'
                    ? '<em>table</em>'
                    : `<span class="cf-dbg__val-obj">${esc(v.value || v.formula || '')}</span>`;
                return [`<code>${esc(v.name || '—')}</code>`, expr];
            });
            html += table(['Variable', 'Expression'], varRows);
        }

        return html;
    }

    function renderCart() {
        const cartItems = (window.craftformsDebug || {}).wcCartItems;

        if (!cartItems || !cartItems.length) {
            return '<p class="cf-dbg__empty">No CraftForms-enriched items in the current WooCommerce cart</p>';
        }

        return cartItems.map(item => {
            let html = `<div class="cf-dbg__cart-item">`;
            html += `<div class="cf-dbg__cart-item-name">${esc(item.product || 'Unknown product')}`;
            if (item.form_id) {
                html += ` <span class="cf-dbg__val-null">(form ${esc(String(item.form_id))})</span>`;
            }
            html += `</div>`;

            // WC applied values
            const wcRows = [
                ['CF Price',      formatPrice(item.price)],
                ['Weight',        formatValue(item.weight)],
                ['Length',        formatValue(item.dim_length)],
                ['Width',         formatValue(item.dim_width)],
                ['Height',        formatValue(item.dim_height)],
                ['Shipping Class',formatValue(item.shipping_class)],
                ['Submission ID', item.submission_id ? `<code>${esc(item.submission_id)}</code>` : '<span class="cf-dbg__val-null">—</span>'],
            ].filter(r => r[1] !== '<span class="cf-dbg__val-null">—</span>' || r[0] === 'CF Price');

            html += table(['Property', 'Applied Value'], wcRows);

            // Submitted CF form data
            const formData = item.form_data;
            if (formData && typeof formData === 'object') {
                const dataRows = Object.entries(formData).map(([key, value]) => {
                    if (key.startsWith('_')) return null;
                    let displayCell;
                    if (value !== null && typeof value === 'object' && 'displayName' in value) {
                        const dv = value.displayValue;
                        const str = Array.isArray(dv) ? dv.join(', ') : String(dv ?? '');
                        if (!str) return null;
                        displayCell = formatValue(str);
                    } else {
                        displayCell = formatValue(value);
                    }
                    return [`<code>${esc(key)}</code>`, displayCell];
                }).filter(Boolean);

                if (dataRows.length) {
                    html += sectionTitle('Submitted Form Data');
                    html += table(['Field', 'Value'], dataRows);
                }
            }

            html += `</div>`;
            return html;
        }).join('');
    }

    function renderPayment(store) {
        const status = store.paymentStatus;
        const syncs  = store.paymentSyncs || [];

        let html = '';

        // ── Element discovery ──────────────────────────────────────────────────
        html += sectionTitle('Payment Element Discovery');
        if (!status) {
            html += '<p class="cf-dbg__empty">Waiting for form to initialise…</p>';
        } else {
            const foundIcon = status.found
                ? '<span class="cf-dbg__val-bool-true">✓ Found</span>'
                : '<span class="cf-dbg__val-bool-false">✗ Not found</span>';
            const modeCell = status.mode
                ? `<code>${esc(status.mode)}</code>`
                : '<span class="cf-dbg__val-null">—</span>';
            html += table(['Property', 'Value'], [
                ['Element found',   foundIcon],
                ['Count',           formatValue(status.count)],
                ['Payment mode',    modeCell],
            ]);

            if (status.found && status.elements?.length) {
                const elRows = status.elements.map(el => [
                    `<code>${esc(el.tag)}</code>`,
                    `<code>${esc(el.paymentMode || '—')}</code>`,
                    formatValue(el.formControlled === 'true' || el.formControlled === true),
                    formatPrice(el.price),
                ]);
                html += sectionTitle('Discovered Elements');
                html += table(['Tag', 'Mode', 'Form-controlled', 'Initial price attr'], elRows);
            }
        }

        // ── Latest price sync ──────────────────────────────────────────────────
        html += sectionTitle('Latest Price Sync');
        if (!syncs.length) {
            html += '<p class="cf-dbg__empty">No sync events yet</p>';
        } else {
            const last = syncs[syncs.length - 1];
            const silentCell = last.isSilent
                ? '<span class="cf-dbg__val-bool-true">active — errors ignored</span>'
                : '<span class="cf-dbg__val-bool-false">inactive — errors enforced</span>';
            const errorsCell = last.errorCount > 0
                ? `<span class="cf-dbg__val-obj">${last.errorCount} error(s): ${esc((last.errorKeys || []).join(', '))}</span>`
                : '<span class="cf-dbg__val-bool-true">none</span>';
            const priceCell = parseFloat(last.effectivePrice) > 0
                ? `<span class="cf-dbg__val-num">${esc(String(last.effectivePrice))}</span>`
                : `<span class="cf-dbg__val-bool-false">${esc(String(last.effectivePrice))} (hidden)</span>`;

            html += table(['Property', 'Value'], [
                ['Effective price → element', priceCell],
                ['Formula result',            formatPrice(last.formPriceCalc)],
                ['Errors suppressed price',   formatValue(last.hasErrors)],
                ['Silent validation',         silentCell],
                ['Form errors',               errorsCell],
                ['Payment elements synced',   formatValue(last.paymentsFound)],
            ]);
        }

        // ── Sync history ──────────────────────────────────────────────────────
        if (syncs.length > 1) {
            html += sectionTitle(`Sync History (last ${syncs.length})`);
            const rows = [...syncs].reverse().slice(0, 10).map(s => {
                const priceStr = parseFloat(s.effectivePrice) > 0
                    ? `<span class="cf-dbg__val-num">${esc(String(s.effectivePrice))}</span>`
                    : `<span class="cf-dbg__val-bool-false">${esc(String(s.effectivePrice))}</span>`;
                const errStr = s.errorCount > 0
                    ? `<span class="cf-dbg__val-obj">${esc((s.errorKeys || []).join(', '))}</span>`
                    : '<span class="cf-dbg__val-bool-true">—</span>';
                const silentStr = s.isSilent
                    ? '<span class="cf-dbg__val-bool-true">silent</span>'
                    : '<span class="cf-dbg__val-bool-false">active</span>';
                return [priceStr, formatPrice(s.formPriceCalc), errStr, silentStr];
            });
            html += table(['→ element', 'formula', 'errors', 'validation'], rows);
        }

        // ── Stripe lifecycle ───────────────────────────────────────────────────
        const stripeEvents = store.stripeEvents || [];
        html += sectionTitle('Stripe Initialization Lifecycle');
        if (!stripeEvents.length) {
            html += '<p class="cf-dbg__empty">No Stripe events yet — payment element may not be connected, or form has no debug enabled</p>';
        } else {
            const rows = [...stripeEvents].reverse().slice(0, 15).map(ev => {
                const subtype = ev.type.replace(/^stripe-/, '');
                const d = ev.data || {};
                let statusCell;
                if (d.ok === true) {
                    statusCell = `<span class="cf-dbg__val-bool-true">&#10003; ${esc(d.message || 'ok')}</span>`;
                } else if (d.ok === false) {
                    statusCell = `<span class="cf-dbg__val-bool-false">&#10007; ${esc(d.message || 'error')}</span>`;
                } else {
                    statusCell = `<span class="cf-dbg__val">${esc(d.message || subtype)}</span>`;
                }
                const centsCell = d.cents != null ? formatValue(d.cents) : '<span class="cf-dbg__val-null">—</span>';
                return [`<code>${esc(subtype)}</code>`, statusCell, centsCell];
            });
            html += table(['Stage', 'Status / Message', 'Cents'], rows);
        }

        return html;
    }

    function renderPane() {
        if (!panelEl || !activeUid) return;
        const pane = panelEl.querySelector('.cf-dbg__pane.cf-dbg--active');
        if (!pane) return;

        const store = formStore[activeUid] || { events: [], snapshot: null, formName: activeUid, seenHiddenFields: new Set() };
        let html = '';

        switch (activeTab) {
            case 'fields':          html = renderFields(store); break;
            case 'transformations': html = renderTransformations(store); break;
            case 'price':           html = renderPrice(store); break;
            case 'payment':         html = renderPayment(store); break;
            case 'wc':              html = renderWc(store); break;
            case 'cart':            html = renderCart(); break;
        }

        pane.innerHTML = html;
    }

    function refreshTabDots() {
        if (!panelEl) return;
        panelEl.querySelectorAll('.cf-dbg__tab').forEach(btn => {
            const t = btn.dataset.tab;
            const store = formStore[activeUid] || {};
            let hasData = false;
            if (t === 'fields' || t === 'price' || t === 'transformations') hasData = !!(store.snapshot);
            if (t === 'payment') hasData = !!(store.paymentStatus) || !!(store.stripeEvents?.length);
            if (t === 'wc') hasData = !!(window.craftformsDebug?.wcProductSettings);
            if (t === 'cart') hasData = !!(window.craftformsDebug?.wcCartItems?.length);
            btn.classList.toggle('cf-dbg--has-data', hasData);
        });
    }

    function rebuildFormSelect() {
        if (!panelEl) return;
        const sel = panelEl.querySelector('.cf-dbg__form-select');
        if (!sel) return;

        const uids = Object.keys(formStore);
        if (uids.length <= 1) {
            sel.closest('.cf-dbg__form-wrap')?.setAttribute('hidden', '');
            return;
        }

        sel.closest('.cf-dbg__form-wrap')?.removeAttribute('hidden');
        sel.innerHTML = uids.map(uid => {
            const name = formStore[uid].formName || uid;
            return `<option value="${esc(uid)}" ${uid === activeUid ? 'selected' : ''}>${esc(name)}</option>`;
        }).join('');
    }

    // ── build panel DOM ──────────────────────────────────────────────────────────

    function buildPanel() {
        if (panelEl) return;

        const dbg = window.craftformsDebug || {};
        const isWcEnabled = dbg.isWcEnabled || false;

        const visibleTabs = TABS.filter(t => {
            if (t === 'wc')   return isWcEnabled;
            if (t === 'cart') return isWcEnabled;
            return true;
        });

        const tabsHtml = visibleTabs.map(t => `
            <button class="cf-dbg__tab${t === activeTab ? ' cf-dbg--active' : ''}" data-tab="${t}">
                <span class="cf-dbg__tab-dot"></span>${TAB_LABELS[t]}
            </button>
        `).join('');

        const panesHtml = visibleTabs.map(t => `
            <div class="cf-dbg__pane${t === activeTab ? ' cf-dbg--active' : ''}" data-pane="${t}"></div>
        `).join('');

        panelEl = document.createElement('div');
        panelEl.id = 'cf-dbg-panel';
        panelEl.innerHTML = `
            <div class="cf-dbg__resize-handle" id="cf-dbg-resize"></div>
            <div class="cf-dbg__header">
                <span class="cf-dbg__badge">CF</span>
                <span class="cf-dbg__title">CraftForms Debug</span>
                <span class="cf-dbg__form-wrap" class="cf-dbg__form-wrap" hidden>
                    <span class="cf-dbg__form-label">Form:</span>
                    <select class="cf-dbg__form-select"></select>
                </span>
                <span class="cf-dbg__spacer"></span>
                <button class="cf-dbg__btn" id="cf-dbg-refresh" title="Refresh panel">↺ Refresh</button>
                <button class="cf-dbg__btn" id="cf-dbg-collapse" title="Collapse/expand">▼</button>
            </div>
            <div class="cf-dbg__tabs">${tabsHtml}</div>
            <div class="cf-dbg__body">${panesHtml}</div>
        `;

        document.body.appendChild(panelEl);

        // Tab clicks
        panelEl.querySelectorAll('.cf-dbg__tab').forEach(btn => {
            btn.addEventListener('click', () => {
                activeTab = btn.dataset.tab;
                panelEl.querySelectorAll('.cf-dbg__tab').forEach(b => b.classList.remove('cf-dbg--active'));
                panelEl.querySelectorAll('.cf-dbg__pane').forEach(p => p.classList.remove('cf-dbg--active'));
                btn.classList.add('cf-dbg--active');
                panelEl.querySelector(`.cf-dbg__pane[data-pane="${activeTab}"]`)?.classList.add('cf-dbg--active');
                renderPane();
            });
        });

        // Collapse
        panelEl.querySelector('#cf-dbg-collapse').addEventListener('click', () => {
            collapsed = !collapsed;
            panelEl.classList.toggle('cf-dbg--collapsed', collapsed);
            panelEl.querySelector('#cf-dbg-collapse').textContent = collapsed ? '▲' : '▼';
        });

        // Refresh
        panelEl.querySelector('#cf-dbg-refresh').addEventListener('click', () => {
            discoverForms();
            rebuildFormSelect();
            refreshTabDots();
            renderPane();
        });

        // Form selector
        panelEl.querySelector('.cf-dbg__form-select').addEventListener('change', (e) => {
            activeUid = e.target.value;
            refreshTabDots();
            renderPane();
        });

        // Resize handle drag
        const resizeHandle = panelEl.querySelector('#cf-dbg-resize');
        let isResizing = false;
        let resizeStartY = 0;
        let resizeStartH = 0;

        resizeHandle.addEventListener('mousedown', e => {
            isResizing = true;
            resizeStartY = e.clientY;
            resizeStartH = panelEl.offsetHeight;
            document.body.style.userSelect = 'none';
            e.preventDefault();
        });

        document.addEventListener('mousemove', e => {
            if (!isResizing) return;
            const delta = resizeStartY - e.clientY;
            const newH = Math.max(80, Math.min(window.innerHeight * 0.9, resizeStartH + delta));
            panelEl.style.height = newH + 'px';
            panelEl.style.maxHeight = 'none';
        });

        document.addEventListener('mouseup', () => {
            if (isResizing) {
                isResizing = false;
                document.body.style.userSelect = '';
            }
        });
    }

    // ── init ─────────────────────────────────────────────────────────────────────

    function init() {
        const debugForms = document.querySelectorAll('craftforms-form[data-debug]');
        if (!debugForms.length) return;

        window.addEventListener('craftforms:debug', handleDebugEvent);

        buildPanel();

        requestAnimationFrame(() => {
            discoverForms();
            if (Object.keys(formStore).length) {
                activeUid = Object.keys(formStore)[0];
            }
            rebuildFormSelect();
            refreshTabDots();
            renderPane();
        });

        document.addEventListener('craftforms.frontend.api.ready', () => {
            setTimeout(() => {
                discoverForms();
                rebuildFormSelect();
                refreshTabDots();
                renderPane();
            }, 600);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
