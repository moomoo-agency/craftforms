import {
    isNil,
    pathOr,
    toLower,
    replace,
    isEmpty,
    startsWith,
    difference,
    is,
    uniq,
    without,
    equals,
    match,
    hasIn
} from 'ramda';
import { deepmergeCustom } from 'deepmerge-ts';
import { htmlUnescape } from 'escape-goat';
import { wrap } from 'object-path-immutable';
import isMergeableObject from 'is-mergeable-object';
import equal from 'fast-deep-equal';
import observable from 'proxy-observable';
import { flatten, unflatten } from 'flat';
import { omitField, blankField } from '../shared/repeater-rows';
import { uniqueIds } from '../shared/unique-ids';
import debounceFn from 'debounce-fn';
import { createListenerTracker } from '../../helpers/listenerTracker';
import { needsTemplateLogic, loadedTemplateLogic, loadTemplateLogic } from '../shared/template-logic-loader';
import { sanitizeBasicHtml } from '../shared/sanitize-html';
import { fetchWithRestFallback } from '../shared/rest-fallback';

/**
 * <craftforms-form>: the free form runtime (validation, steps, spam checks,
 * submission, confirmation, analytics, prefill). The element is defined by
 * craftforms-form.js (free) or by the full version, which extends this class
 * with the PRO features through the extension points at the end of the class.
 */

// === WHITELABEL CONFIG ===
const COMPONENT_NAME = 'CraftForms'; // whitelabel: change to rebrand all debug logs
const GLOBAL_NAMESPACE = 'CraftForms'; // whitelabel: window.{namespace}.API
const EVENT_PREFIX = 'craftforms'; // whitelabel: event prefix (craftforms.frontend.api.ready)
const TAG_PREFIX = 'CRAFTFORMS'; // whitelabel: custom element tag prefix (CRAFTFORMS-NOTIFICATION, etc.)
const ELEMENT_NAME = 'craftforms-form'; // whitelabel: main element tag name
const FIELD_DATA_ATTR = 'craftformsField'; // whitelabel: camelCase of data-{yourbrand}-field HTML attribute
const BRAND_PREFIX = 'craftforms'; // whitelabel: CSS class prefix (craftforms-submit-block-notice)

// URL prefill parts for components holding an object value: ?{field}.{part}=…
// (booking datepicker ranges, dates, slots and durations; two-handle range sliders).
const STRUCTURED_PREFILL_PARTS = ['checkin', 'checkout', 'date', 'time', 'length', 'start', 'end', 'count', 'from', 'to'];
// =========================

// The proof-of-work solver (shared/proof-of-work.js) is a separate file too, fetched
// with the first form token: pages whose form is never seen never load it.
const solvePow = (pow) => import(
    /* webpackChunkName: "craftforms-pow" */ '../shared/proof-of-work'
).then(m => m.solvePow(pow), () => null);

// The multi-step runtime is a separate file, loaded only by forms that have steps
// (where it's fetched from: shared/public-path.js).
let FormSteps = null;
let formStepsLoading = null;
const loadFormSteps = () => formStepsLoading || (formStepsLoading = import(
    /* webpackChunkName: "craftforms-form-steps" */ '../shared/form-steps'
).then((m) => {
    FormSteps = m.default;
    return FormSteps;
}, (e) => {
    formStepsLoading = null; // let the next form try again
    throw e;
}));

// The Email field's typo suggestion (2.6.3), loaded only by forms that use it.
const loadEmailTypo = () => import(
    /* webpackChunkName: "craftforms-email-typo" */ '../shared/email-typo'
);

// Answers to a submit that mean the form can't be sent now (Form_Availability): the
// form is replaced by the message.
const AVAILABILITY_ERRORS = ['form_before', 'form_closed', 'form_full', 'form_already'];

// setTimeout can't wait longer than this (about 24.8 days).
const MAX_TIMER_MS = 2147483000;

// prefix whitelabel: class name

/**
 * A number typed the way the site writes numbers, as a plain numeric string: "9,5" or
 * "1.234,5" where the decimal mark is a comma, "1,234.5" where it is a point. Anything else
 * is returned unchanged. Same rule as Formula_Evaluator::localized_number() on the server.
 * Spaces are never read as thousands separators, so phone numbers stay text.
 */
export function localizedNumber(v, fmt = 'dot_comma') {
    if (typeof v !== 'string') return v;
    const s = v.trim();
    if (fmt === 'comma_dot' || fmt === 'comma_space') {
        if (/^-?\d+,\d+$/.test(s)) return s.replace(',', '.');
        if (fmt === 'comma_dot' && /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return s.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
        return s.replace(/,/g, '');
    }
    return v;
}

/**
 * Form styles (kb/craftforms/docs/form-styles-css-variables.md). The submit button on its default style
 * carries no class and looks like the theme's buttons, and a theme's bare `label { color }`
 * beats the stylesheet's zero-specificity label rule. So the button and label variables
 * get rules of their own (craftforms-form.css), switched on per variable by this marker:
 * a variable the site sets (its own CSS, an embed's host page, Settings) is listed, one it
 * doesn't set, or that names a variable the page lacks, is not, and the theme's look stays.
 */
const CF_PART_TOKENS = ['button-bg', 'button-bg-hover', 'button-text', 'button-radius', 'button-padding', 'button-font-weight', 'label-color'];
function cfMarkStyleTokens(form) {
    if (!form || !form.isConnected) return;
    const cs = window.getComputedStyle(form);
    const set = CF_PART_TOKENS.filter((t) => cs.getPropertyValue('--cf-form-' + t).trim() !== '');
    if (set.length) {
        form.setAttribute('data-cf-tokens', set.join(' '));
    } else {
        form.removeAttribute('data-cf-tokens');
    }
}
function cfMarkAllStyleTokens() {
    document.querySelectorAll('form.wp-block-craftforms-form').forEach(cfMarkStyleTokens);
}
// Again once every stylesheet is in, and whenever a page changes the variables
// (Settings → Form styles' preview sends this into its frame).
window.addEventListener('load', cfMarkAllStyleTokens);
window.addEventListener('craftforms:style-tokens', cfMarkAllStyleTokens);

export class CraftFormsFormBase extends HTMLElement {
    static get observedAttributes() {
        return [];
    }

    constructor() {
        super();

        // internal
        this.uid = '_' + Math.random().toString(36).substring(2, 9);
        this.formEl = null;
        this.formInitiated = false;
        this.fieldEls = {};
        this.fieldObservers = {};
        this.formElId = '';

        // Debounced updaters. Created here, not in _setElements(): event listeners
        // (craftforms-meta-update, booking changes…) are attached in connectedCallback,
        // before the form has parsed its elements, and other components — e.g. a
        // third-party photo editor mounting on the same page — can fire them that
        // early. Each one no-ops until _setElements() has found the <form>.
        this.debounced = debounceFn(() => {
            if (!this.formEl) return;
            this._getElementsFromHtml();
        }, {wait: 250});

        this.debouncedValidation = debounceFn(() => {
            if (!this.formEl) return;
            this._performValidationStateUpdate();
            this._performUiUpdate();
            const eventData = this._getDataForEvent();
            this._renderOptionAnnotations(eventData);
            // Re-sync payment after validation so error state is fresh
            this._syncPaymentPrice();
            this._dispatchEvent('oninput', {
                data: eventData,
                uid: this.uid
            });
        }, {wait: 100});

        this.debouncedUIUpdate = debounceFn(() => {
            if (!this.formEl) return;
            this._performUiUpdate();
        }, {wait: 100});

        // transition state
        // true from a submit attempt until the user next changes any field's
        // value — while true, validation messages/invalid styling show and
        // the submit button is blocked on error; editing any field flips it
        // back to false (hide messages, re-enable submit) so the user isn't
        // stuck behind full-form validity to try again — the next submit
        // click re-attempts and re-reports whatever is still invalid
        this.isSubmissionAttempted = false;
        this.isSubmitting = false;
        // Fields whose message shows before any submit attempt: the visitor left them
        // holding a value the form refuses (2.5.3). Typing in one hides it again.
        this.revealedErrors = new Set();

        // Abandoned-form capture: only beacon once the visitor has actually
        // interacted with the form — see _setupAbandonedCapture()/_resetAbandonedIdleTimer().
        this.isFirstTouched = false;

        // comp internal state
        this.formVirtualState = {};
        this.formState = observable({});
        this.stateObservableCallback = null;
        this.hiddenFields = new Set();
        this.disabledFields = new Set();
        this.resolvedDataPool = {};
        this.formErrors = {};
        this.formErrorsArr = [];
        this.revealedErrors = new Set();
        this.formPriceCalc = 0;
        this.formPaymentData = {};


        this.unsubscribe = null;
        this.collections = [];
        this.notifications = [];
        this.payments = [];
        this.paymentWrapperEl = null;
        this.paymentGateway = null;
        this.submitBtn = [];
        this.eh = {};
        this.sfName = '';
        this.sfAction = '';

        // Spam protection signals
        this.spamSignals = {
            mouseMovement: false,
            focusEvents: 0,
            keystrokes: 0,
            formStartTime: null,
            inputChanges: new Map(),
            pasteDetected: false,
            submitButtonHovered: false,
            touchInteraction: false,
            formRendered: false,
        };

        // Pending files for submit-time upload { fieldName: File | File[] }
        this.pendingFiles = {};

        // multi steps
        this.formSteps = null;
        this._stepsLoading = false;
        this.currentStep = 1;

        // validation
        this.validationScheme = {};
        this.dataAttributeValidators = {}; // Stores parsed data-validate-* attributes

        // External metadata injected into the resolved pool by web components or resource bindings.
        // Keys are pool variable names (e.g. booking_capacity, stock_qty).
        this._externalMeta = {};

        // Dynamic validation expressions parsed from data-cf-* attributes.
        // Resolved on every state change and applied to the corresponding native HTML attributes.
        this.dynamicAttrExpressions = {};

        // constants
        this.formConstants = {};

        // form config
        this.formConfig = {
            formatSubmitData: {},
            statusMessages: {}
        };

        // Performance optimization: cached queries and batched updates
        this.cachedFieldKeys = [];
        this.updatesPending = false;
        this._getElementsFromHtml = this._getElementsFromHtml.bind(this);
        this._formElSubmit = this._formElSubmit.bind(this);
        this._unRegisterField = this._unRegisterField.bind(this);
        this._enhancedMerge = deepmergeCustom({
            clone: true,
            //arrayMerge: (destinationArray, sourceArray) => sourceArray,
            isMergeableObject: (value) => {
                if (value instanceof File || value instanceof FileList || value instanceof FormData) {
                    return false;
                } else {
                    return isMergeableObject(value);
                }
            },
            mergeArrays: (values, utils) => {
                return utils.defaultMergeFunctions.mergeOthers(values);
            },
            mergeOthers: (values, utils, meta) => {
                const isValArr = is(Array, values[0]);

                if (isValArr) {
                    const {key, parents} = meta;
                    return pathOr(null, [1, key], parents);
                } else {
                    return utils.defaultMergeFunctions.mergeOthers(values);
                }
            }
        });

        this.onReadyCb = () => {
            if (!this.formInitiated && CraftFormsFormBase.isApiReady()) {
                this.eh = createListenerTracker();
                this.formInitiated = true;
                this.maybeInitiate();
            }
        };

        this.maybeInitiate = () => {
            if (CraftFormsFormBase.isApiReady()) {
                this.sfName = this.dataFormcraftKey;
                this.sfAction = this._parseDataset('action');
                this._setFormConfig();
                this._setFormConstants();
                this._initAlaSqlTables();
                const result = this._initiateScript();
                if (this.formConfig?.shouldDebug) {
                    setTimeout(() => this._emitDebug('snapshot', this.getDebugSnapshot()), 500);
                }
                return result;
            }
        };

        this.observerCfg = {
            childList: false,
            attributes: true,
            attributesFilter: ['value', 'checked'],
            subtree: false
        };

        document.addEventListener(
            `${EVENT_PREFIX}.frontend.api.ready`,
            () => {
                this.onReadyCb();
            },
            false
        );

    }

    connectedCallback() {
        this.formElId = this.uid;

        // Another form earlier on the page may use the same field ids (two forms with
        // an Email field): give this one its own, before anything reads them.
        uniqueIds(this);

        this._connectEarly();

        const form = this.querySelector('form');
        if (form) {
            form.reset();
            cfMarkStyleTokens(form);
        }

        this._observeWidth();

        // Mark a control as touched on a real (user-made) change. The valid/invalid
        // styling keys off :user-valid / :user-invalid, but Chrome never sets that
        // flag for number-spinner clicks (only for typed edits), so a value picked
        // with the spinner stayed unstyled. [data-cf-touched] is the fallback the
        // CSS also accepts. isTrusted keeps our own synthetic 'change' dispatches
        // (prefill, state sync) from lighting fields up.
        this.addEventListener('change', (e) => {
            const el = e.target;
            if (e.isTrusted && el && el.willValidate !== undefined && typeof el.setAttribute === 'function') {
                el.setAttribute('data-cf-touched', '');
            }
        });
        this._connectFieldListeners(form);
        if (form) {
            form.addEventListener('reset', () => {
                form.querySelectorAll('[data-cf-touched]').forEach(el => el.removeAttribute('data-cf-touched'));
            });
        }

        // Initialize spam protection tracking
        this.spamSignals.formStartTime = Date.now();

        // Track mouse movement (once is enough to prove human)
        this.addEventListener('mousemove', () => {
            this.spamSignals.mouseMovement = true;
        }, {once: true});

        // Track paste events
        this.addEventListener('paste', () => {
            this.spamSignals.pasteDetected = true;
        });

        // Render delay trap: bots submit before a human could read the form
        setTimeout(() => { this.spamSignals.formRendered = true; }, 150);

        // Track touch interaction for mobile (touchstart proves a human tapped)
        this.addEventListener('touchstart', () => {
            this.spamSignals.touchInteraction = true;
        }, {once: true});

        this._connectExtraListeners();

        // Form schedule and places left (2.6.3).
        this._setupAvailability();
        if (form && form.querySelector('[data-cf-email-suggest]')) {
            loadEmailTypo().then((m) => m.attachEmailSuggest(form), () => {});
        }

        // Generic protocol: any web component can fire craftforms-meta-update to inject
        // arbitrary variables into the resolved pool.
        // Supports { key, value } for a single var or { vars: { key: value, … } } for multiple.
        this.addEventListener('craftforms-meta-update', (e) => {
            const { key, value, vars } = e.detail || {};

            if (vars && typeof vars === 'object') {
                Object.entries(vars).forEach(([k, v]) => this._injectExternalMeta(k, v, false));
                if (!this.formEl) return; // stored; the init pass picks it up
                this._resolveDataStore();
                // debouncedValidation (not the raw validation/UI calls) is what dispatches
                // 'oninput' — infoblocks/dynamic labels only refresh their cached content
                // off that event, so skipping it left externally-injected vars (e.g. the
                // image-cropper's stripe/panel count) invisible on the page despite being
                // correctly present in resolvedDataPool.
                this.debouncedValidation();
            } else if (key !== undefined) {
                this._injectExternalMeta(key, value);
            }
        });

        // Abandoned-form capture (opt-in per form — "Capture abandoned submissions" on the Save Submission action).
        // data-abandoned-action is only rendered server-side when enabled, so its
        // absence is the feature's off switch; no per-form REST round-trip needed.
        // Not while editing a WooCommerce cart line: that configuration is already known.
        if (this.dataset.abandonedAction && !this.dataset.editCartItem) {
            this._setupAbandonedCapture();
        }

        this.onReadyCb();
    }

    /**
     * Form schedule (2.6.3, Form_Availability): a page kept by a page cache still shows
     * the form at the right time. data-opens / data-closes are UTC; before the opening
     * the form is hidden behind its message, after the closing it is replaced by it.
     * data-entries-left gives {{form.entries_left}} and _entries_left.
     */
    _setupAvailability() {
        const left = this.dataset.entriesLeft;
        if (left !== undefined && left !== '' && !isNaN(Number(left))) {
            this._injectExternalMeta('_entries_left', Number(left), false);
        }
        clearTimeout(this._availabilityTimer);
        const opens = Date.parse(this.dataset.opens || '');
        const closes = Date.parse(this.dataset.closes || '');
        const now = Date.now();
        if (!isNaN(closes) && now >= closes) {
            this._showAvailabilityNotice(this.dataset.msgClosed || '', 'closed');
            return;
        }
        if (!isNaN(opens) && now < opens) {
            this._showAvailabilityNotice(this.dataset.msgBefore || '', 'before');
            if (opens - now < MAX_TIMER_MS) {
                this._availabilityTimer = setTimeout(() => this._setupAvailability(), opens - now + 500);
            }
            return;
        }
        this._hideAvailabilityNotice();
        if (!isNaN(closes) && closes - now < MAX_TIMER_MS) {
            this._availabilityTimer = setTimeout(() => this._setupAvailability(), closes - now + 500);
        }
    }

    /** The form's place shows a message instead (closed, not open yet, full, already sent). */
    _showAvailabilityNotice(message, state) {
        const form = this.querySelector('form');
        let notice = this.querySelector(':scope > .cf-availability-notice');
        if (!notice) {
            notice = document.createElement('div');
            notice.setAttribute('role', 'status');
            const p = document.createElement('p');
            notice.appendChild(p);
            this.insertBefore(notice, this.firstChild);
        }
        notice.className = `cf-availability-notice cf-availability-notice--${state}`;
        notice.firstChild.textContent = message;
        if (form) form.hidden = true;
        // The server's own notice beside a held form (see Form_Availability::render_block).
        const held = this.previousElementSibling;
        if (held && held.matches('.cf-availability-notice[data-cf-held]')) held.remove();
        this.hidden = false;
    }

    _hideAvailabilityNotice() {
        const notice = this.querySelector(':scope > .cf-availability-notice');
        const held = this.previousElementSibling;
        if (held && held.matches('.cf-availability-notice[data-cf-held]')) held.remove();
        if (!notice && !this.hidden) return;
        notice?.remove();
        const form = this.querySelector('form');
        if (form) form.hidden = false;
        this.hidden = false;
    }

    /**
     * data-cf-narrow while the form is narrower than NARROW_FORM_WIDTH. Core stacks
     * Columns only when the whole window is under 782px, so two columns kept their row
     * in a narrow place on a wide screen (a product page's summary column on a tablet)
     * and the fields got squeezed. craftforms-form.css stacks Columns inside a narrow
     * form, except those with "Stack on mobile" turned off (2.6.7). An observer, not a
     * CSS container query: a query container contains layout, which would change
     * position: fixed overlays inside the form.
     */
    _observeWidth() {
        if (this._widthObserver || typeof ResizeObserver === 'undefined') return;
        const NARROW_FORM_WIDTH = 480;
        this._widthObserver = new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect?.width || 0;
            if (width <= 0) return; // hidden: keep the last state
            this.toggleAttribute('data-cf-narrow', width < NARROW_FORM_WIDTH);
        });
        this._widthObserver.observe(this);
    }

    disconnectedCallback() {
        clearTimeout(this._availabilityTimer);
        this._widthObserver?.disconnect();
        this._widthObserver = null;
        document.removeEventListener(
            `${EVENT_PREFIX}.frontend.api.ready`,
            this.onReadyCb,
            false
        );

        this._formTokenObserver?.disconnect();
        this._turnstileObserver?.disconnect();
        if (this._turnstileId !== undefined && window.turnstile) {
            try { window.turnstile.remove(this._turnstileId); } catch (e) { /* already gone */ }
            this._turnstileId = undefined;
        }

        if (this._onAbandonedVisibilityChange) {
            document.removeEventListener('visibilitychange', this._onAbandonedVisibilityChange);
            window.removeEventListener('pagehide', this._onAbandonedPageHide);
            clearTimeout(this._abandonedIdleTimer);
        }
    }

    /**
     * Wire up the debounced beacon: fires on tab-hide, page-unload, and a 30s
     * idle timer reset by input/change — whichever happens first for this visit.
     * The actual send is gated in _maybeSendAbandonedDraft() on the form having
     * been touched at all, so an untouched form never beacons empty data.
     */
    _setupAbandonedCapture() {
        this._abandonedSubmitted = false;
        this._lastAbandonedPayload = null;

        this._onAbandonedVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                this._maybeSendAbandonedDraft(false);
            }
        };
        this._onAbandonedPageHide = () => {
            this._maybeSendAbandonedDraft(true);
        };
        this._resetAbandonedIdleTimer = () => {
            this.isFirstTouched = true;
            clearTimeout(this._abandonedIdleTimer);
            this._abandonedIdleTimer = setTimeout(() => this._maybeSendAbandonedDraft(false), 30000);
        };

        document.addEventListener('visibilitychange', this._onAbandonedVisibilityChange);
        window.addEventListener('pagehide', this._onAbandonedPageHide);
        this.addEventListener('input', this._resetAbandonedIdleTimer);
        this.addEventListener('change', this._resetAbandonedIdleTimer);
    }

    /**
     * Get this visitor's persistent draft-session token, creating one on first
     * use. Distinct from `this.uid` (per-page-load, not stable across saves).
     * Shared across every form on the site — safe, since the server always
     * scopes a draft lookup to (form_id, session_token) together.
     */
    /** `_cf_origin` for the submit: a JSON string, '{}' when the page says nothing (direct). */
    _originPayload() {
        try {
            const params = new URL(window.location.href).searchParams;
            const out = {};
            ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach((key) => {
                const value = params.get(key);
                if (value) out[key] = value.slice(0, 100);
            });
            const click = ['gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid', 'ttclid', 'li_fat_id'].find((key) => params.get(key));
            if (click) out.click = click;
            if (document.referrer) out.referrer = document.referrer.slice(0, 500);
            return JSON.stringify(out);
        } catch (e) {
            return '';
        }
    }

    _getOrCreateSessionToken() {
        const STORAGE_KEY = 'craftforms_session_token';
        const makeToken = () => '_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        try {
            let token = window.localStorage.getItem(STORAGE_KEY);
            if (!token) {
                token = makeToken();
                window.localStorage.setItem(STORAGE_KEY, token);
            }
            return token;
        } catch (e) {
            // Storage unavailable (some private-browsing modes throw on setItem, e.g.
            // Safari Private Browsing) — fall back to an in-memory token for the
            // current page view rather than disabling capture entirely. Not shared
            // across forms/reloads like the persisted token, but still lets the
            // draft-then-promote flow work for this one visit.
            if (!CraftFormsFormBase._inMemorySessionToken) {
                CraftFormsFormBase._inMemorySessionToken = makeToken();
            }
            return CraftFormsFormBase._inMemorySessionToken;
        }
    }

    _maybeSendAbandonedDraft(isUnloading) {
        const abandonedAction = this.dataset.abandonedAction;
        if (!abandonedAction || !this.formInitiated || !this.isFirstTouched || this.isSubmissionAttempted) {
            return;
        }

        // Capture stays off for the rest of this page view once the form has been
        // submitted successfully. Unlike isSubmissionAttempted (which any field edit
        // clears, so validation errors can be re-reported), this stays set —
        // otherwise the post-submit reset, or a stray field event while the redirect
        // to the payment gateway is still pending, re-creates an "Abandoned" row for
        // a lead that just converted. A reload starts a new visit and re-enables it.
        if (this._abandonedSubmitted) {
            return;
        }

        const token = this._getOrCreateSessionToken();
        if (!token) {
            return;
        }

        const data = this.getFormData();
        delete data.paymentData; // never beacon payment-intent data
        this._stripUnsendableAbandonedData(data);
        data._cf_session_token = token;
        // Multi-step: where the visitor stopped ("Left at step 2 of 4: Details").
        if (this.formSteps) {
            const path = this.formSteps.path();
            const stepEl = this.formSteps.steps[this.formSteps.current];
            data._cf_step = {
                id: stepEl?.dataset.cfStep || '',
                label: stepEl?.dataset.stepLabel || '',
                position: path.indexOf(this.formSteps.current) + 1,
                total: path.length,
            };
        }

        // Closing a tab fires visibilitychange('hidden') and pagehide back-to-back,
        // and an idle-timer tick can land on top of either — three near-simultaneous
        // POSTs of identical data, each racing the others to create the same draft
        // row. Skip a resend whose payload is unchanged from the one already sent or
        // in flight; the server collapses whatever still slips through.
        const payloadKey = (() => {
            try {
                return JSON.stringify(data);
            } catch (e) {
                return null; // non-serializable value — fall through and just send
            }
        })();

        if (payloadKey && payloadKey === this._lastAbandonedPayload) {
            return;
        }
        this._lastAbandonedPayload = payloadKey;

        const nonce = this.dataset?.nonce || this.querySelector?.('[name="_nonce"]')?.value || '';
        if (nonce) {
            data._nonce = nonce;
        }

        // keepalive lets the request outlive the page during pagehide/unload;
        // the response is never read, so failures are swallowed intentionally.
        // A failed send clears the payload memo so the next trigger retries it.
        this._callApi(abandonedAction, 'post', data, this._withRestNonce(isUnloading ? { keepalive: true } : {})).catch(() => {
            if (this._lastAbandonedPayload === payloadKey) {
                this._lastAbandonedPayload = null;
            }
        });
    }

    /**
     * Drop media/file-upload values before beaconing a draft — never sent, so
     * disk usage never grows from repeatedly re-saving the same abandoned draft.
     * Covers base64 data: URLs (Ambient Scene/Image Cropper/Layered Image/Picture
     * Frame previews, easily several MB each) and file-field upload metadata
     * (single/multiple `{path, ...}` objects). A real submit still imports these
     * normally — this only affects the pre-submit draft beacon. Mutates and
     * returns `data` in place (mirrors delete data.paymentData above).
     */
    _stripUnsendableAbandonedData(data) {
        const isDataUrl = (v) => typeof v === 'string' && v.startsWith('data:');
        const isFileObject = (v) => v && typeof v === 'object' && typeof v.path === 'string';

        Object.keys(data).forEach((key) => {
            const value = data[key];
            if (
                isDataUrl(value)
                || isFileObject(value)
                || (Array.isArray(value) && value.some((item) => isFileObject(item) || isDataUrl(item)))
                || (value && typeof value === 'object' && !Array.isArray(value) && isDataUrl(value.value))
            ) {
                delete data[key];
            }
        });

        // Never store what the visitor typed into a password field in a draft they
        // didn't choose to submit. The server drops these too (by block attributes).
        (this.formEl?.querySelectorAll('input[type="password"][name]') || []).forEach((input) => {
            delete data[input.name];
        });

        return data;
    }

    // prefix whitelabel: rename to data{YourBrand}Key (matches data-{yourbrand}-key HTML attribute)
    set dataFormcraftKey(value) {
        this.maybeInitiate();
    }

    // prefix whitelabel: rename to data{YourBrand}Key (matches data-{yourbrand}-key HTML attribute)
    get dataFormcraftKey() {
        return this._parseDataset('craftformsKey'); // prefix whitelabel: rename to '{yourbrand}Key'
    }

    attributeChangedCallback(name) {
        this._upgradeProperty(name);
    }

    _on(el, ev, callback, listener, once = false) {
        this.eh.addEventListener(
            el,
            ev,
            callback,
            {listenerName: listener, once}
        );
    }

    _off(el, ev, listener) {
        this.eh.clearEventListener(el, ev, listener);
    }

    _is(el, ev, listener) {
        return this.eh.hasEventListener(el, ev, listener);
    }

    _upgradeProperty(prop) {
        const camelized = this._camalize(prop);

        if (hasIn(camelized, this)) {
            let value = this[camelized];
            delete this[camelized];
            this[camelized] = value;
        }
    }

    // Consolidated data parsing method
    _getConfigData(key, defaultValue = null) {
        const { defaults: dataTypeDefaults, base64 } = this._configDataTypes();

        const isStringType = ['submitMethod'].includes(key);
        const isBase64Type = base64.includes(key);
        const data = isStringType ? this._fromDataset(key) : isBase64Type ? this._parseBase64Dataset(key) : this._parseDataset(key);

        if (isNil(data)) {
            return defaultValue !== null ? defaultValue : dataTypeDefaults[key];
        }

        if (Array.isArray(dataTypeDefaults[key]) && isEmpty(data)) {
            return dataTypeDefaults[key];
        }

        return data;
    }

    _camalize(str) {
        return str
            .toLowerCase()
            .replace(/[^a-zA-Z0-9]+(.)/g, (m, chr) => chr.toUpperCase());
    }

    _fromDataset(name, el = null) {
        const dataset = !isNil(el) ? {...el.dataset} : {...this.dataset};
        return !isNil(dataset[name]) ? htmlUnescape(dataset[name]) : dataset[name];
    }

    _inDataset(name, el = null, fallback = null) {
        const dataset = !isNil(el) ? {...el.dataset} : {...this.dataset};
        return fallback ? pathOr(fallback, [name], dataset) : name in dataset;
    }

    _parseDataset(name, el = null) {
        let value = this._fromDataset(name, el);
        return this._parseJson(value);
    }

    _parseBase64Dataset(key) {
        const raw = this._fromDataset(key);
        if (isNil(raw)) return raw;
        try {
            const decoded = atob(raw);
            return this._parseJson(decoded);
        } catch (e) {
            // fallback: try regular JSON parse (handles legacy non-base64 data)
            return this._parseDataset(key);
        }
    }

    /**
     * The data-* settings the form reads: each one's default, and which arrive base64-encoded.
     * @return {{defaults: Object, base64: string[]}}
     */
    _configDataTypes() {
        return {
            defaults: {
                'formatSubmitData': {},
                'initialState': {},
                'statusMessages': {},
                'submitMethod': 'post',
                'validationDefaults': {}
            },
            base64: ['validationDefaults'],
        };
    }

    /** Settings an extension reads from the element, merged into formConfig. */
    _extraFormConfig() {
        return {};
    }

    _setFormConfig() {
        this.formConfig = {
            initialState: this._getConfigData('initialState'),
            formatSubmitData: this._getConfigData('formatSubmitData'),
            validationDefaults: this._getConfigData('validationDefaults'),
            statusMessages: this._getConfigData('statusMessages'),
            submitMethod: this._getConfigData('submitMethod'),
            formatResponseData: this._parseDataset('formatResponseData'),
            requestCfg: this._inDataset('requestCfg') ? this._parseDataset('requestCfg') : {},
            shouldSubmitFormattedData: this._inDataset('submitFormattedData'),
            shouldSubmitOnlyFormattedData: this._inDataset('submitOnlyFormattedData'),
            shouldSubmitAsFormData: this._inDataset('submitAsFormData'),
            shouldDebug: this._inDataset('debug'),
            shouldValidateSilently: this._inDataset('enableSilentValidation', this, true),
            shouldResetAfterSubmit: this._inDataset('enableResetAfterSubmit', this, true),
            ...this._extraFormConfig()
        };

        if (this.formConfig.shouldDebug) {
            this._emitDebug('init', { formConfig: this.formConfig });
        }
    }

    _emitDebug(type, data) {
        window.dispatchEvent(new CustomEvent('craftforms:debug', {
            bubbles: false,
            detail: { formUid: this.uid, formName: this.sfName, type, data, ts: Date.now() }
        }));
    }

    getDebugSnapshot() {
        return {
            formConfig: this.formConfig,
            formConstants: this.formConstants,
            resolvedDataPool: { ...this.resolvedDataPool },
            transformationsState: { ...this.transformationsState },
            formPriceCalc: this.formPriceCalc,
            formData: this._getDataForEvent?.() ?? {},
            hiddenFields: [...(this.hiddenFields || [])],
            disabledFields: [...(this.disabledFields || [])],
            uid: this.uid,
            formName: this.sfName,
        };
    }

    _setFormConstants() {
        const {shouldDebug} = this.formConfig;
        const dataset = {...this.dataset};

        this.formConstants = Object.keys(dataset)
            .filter(k => startsWith('constant', k))
            .reduce((acc, cur) => {
                acc[cur] = this._parseDataset(cur);
                return acc;
            }, {});

        // Merge catalog constants (exact key names, e.g. base_price) for use in formulas
        const catalogJson = this.dataset.catalogConstants;
        if (catalogJson) {
            try {
                Object.assign(this.formConstants, JSON.parse(catalogJson));
            } catch(e) {}
        }

    }

    _parseJson(data) {
        let json = {};

        if (is(Array, data)) {
            json = data.map(o => this._parseJson(o));
        } else if (is(Object, data)) {
            for (let k in data) {
                // Every string below is JSON-parsed, so a cell like "1.50" or "true" would
                // change here. Data tables keep theirs: dataTableValue() decides what they are.
                json[k] = this._isRawTableData(k, data)
                    ? data[k]
                    : this._parseJson(data[k]);
            }
        } else if (is(String, data)) {
            data = CraftFormsFormBase.fromJson(data);
            json = is(Object, data) ? this._parseJson(data) : data;
        } else {
            json = data;
        }

        return json;
    }

    _initiateScript() {
        try {
            this.isSubmissionAttempted = false;

            if (isEmpty(this.sfName) || isNil(this.sfName)) {
                throw new Error('Form label is required! Define it in the setting below.');
            }

            this._setElements();
            this._initSpamChecks();
            this._initTurnstile();
            this._initSteps();
            this._initReturnedConfirmation();
            this._initSwatchTooltips();
            this._initChoiceFilters();

            const {formEl} = this;

            if (isNil(formEl)) {
                throw new Error('Add <form> element and keep it as a direct child of Smart Form.');
            }


            if (!this._is(formEl, 'submit', `event-submit-${this.formElId}`)) {
                this._on(formEl, 'submit', this._formElSubmit, `event-submit-${this.formElId}`);
            }

            this._initResourceBindings();
        } catch (err) {
            if (this.formConfig?.shouldDebug && err.message) {
                this._emitDebug('error', { message: err.message });
            }
            return err.message;
        }
    }

    _formElSubmit(e) {
        e.preventDefault();

        // Enter in a field submits the form natively; before the last step that means Next.
        // While the step code is still loading there is no step to check yet.
        if (this._stepsLoading) {
            return;
        }
        if (this.formSteps && !this.formSteps.isOnTerminalStep()) {
            this.formSteps.next();
            return;
        }

        this.isSubmissionAttempted = true;
        const {shouldDebug} = this.formConfig;

        if (shouldDebug) {
            this._emitDebug('submit-start', {});
        }

        this._performValidationStateUpdate();

        const errors = this._getFormErrors();
        const errorKeys = Object.keys(errors);

        // Listeners (e.g. Picture Frame's forced re-composite on submit) can call
        // waitUntil(promise) to delay submission until their async work — and any
        // craftforms-meta-update it emits — has landed in formState.
        const pendingSubmitWork = [];
        this._dispatchEvent('onsubmit', {
            data: this._getDataForEvent(),
            uid: this.uid,
            waitUntil: (promise) => { pendingSubmitWork.push(promise); }
        });

        if (!isEmpty(errorKeys)) {
            this._setSubmitBtnDisableState(true);
            this.formSteps?.revealError(errorKeys);
            this.debouncedUIUpdate();
            this._revealFirstInvalidField(errorKeys);

            if (shouldDebug) {
                this._emitDebug('validation', { errors });
            }

            return;
        }

        const continueSubmit = () => {
            if (this._submitViaPayment()) {
                return; // the payment component submits the form once it has paid
            }

            this._performFormSubmit();
        };

        if (pendingSubmitWork.length) {
            Promise.all(pendingSubmitWork).then(continueSubmit);
        } else {
            continueSubmit();
        }
    }

    /**
     * After a blocked submit, bring the first invalid field (in page order) into
     * view and focus it. Otherwise a long form just disables its button, and the
     * error sits somewhere off screen. Errors without a visible field (hidden by
     * a parent, validation-scheme keys) are skipped.
     */
    _revealFirstInvalidField(errorKeys) {
        // A Repeater row folded into its summary line hides its fields: open the rows
        // with an error first, so the error can be seen and its field focused.
        errorKeys.forEach((name) => {
            const el = this.fieldEls[name];
            const node = is(Node, el) ? el : (is(Object, el) ? Object.values(el).find(n => is(Node, n)) : null);
            const row = node?.closest?.('.cf-repeater-item.is-collapsed');
            row?.closest('craftforms-repeater')?.expandRowOf?.(node);
        });
        const targets = errorKeys
            .map((name) => {
                const el = this.fieldEls[name];
                const control = is(Node, el) ? el : (is(Object, el) ? Object.values(el).find(n => is(Node, n)) : null);
                if (!control) return null;
                const wrapper = control.closest('[data-craftforms-field]') || control;
                const visible = typeof wrapper.checkVisibility === 'function'
                    ? wrapper.checkVisibility()
                    : wrapper.getClientRects().length > 0;
                return visible ? { wrapper, control } : null;
            })
            .filter(Boolean)
            .sort((a, b) => (a.wrapper.compareDocumentPosition(b.wrapper) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

        if (!targets.length) return;

        const { wrapper, control } = targets[0];
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        wrapper.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        if (typeof control.focus === 'function') {
            control.focus({ preventScroll: true });
        }
    }

    _setElements() {
        // Reset payment wrapper each parse so stale state never leaks across re-parses.
        this.paymentWrapperEl = null;

        // Combined TreeWalker traversal - find form and process elements in single pass
        const elements = {
            form: null,
            fields: {},
            state: {},
            collections: [],
            notifications: [],
            payments: [],
            submitButtons: []
        };

        const treeWalker = document.createTreeWalker(
            this,
            NodeFilter.SHOW_ELEMENT,
            {
                acceptNode() {
                    return NodeFilter.FILTER_ACCEPT;
                }
            }
        );

        // Single traversal to collect all elements
        while (treeWalker.nextNode()) {
            const curNode = treeWalker.currentNode;
            const isAttrHas = this._fromDataset('has', curNode);

            // More defensive null check
            if (!curNode || !curNode.nodeName) {
                continue;
            }

            if (this._isOneOfParents(curNode, ['TEMPLATE'])) {
                continue;
            }

            if ('FORM' === curNode.nodeName) {
                elements.form = curNode;
                this.formEl = curNode;
                this.formEl.setAttribute('novalidate', '');
            } else if (isAttrHas && isAttrHas === 'interactive') {
                elements.collections.push(curNode);
            } else if (isAttrHas && this._collectExtraNode(curNode, isAttrHas, elements)) {
                // Taken by an extension (PRO: the payment wrapper).
            } else if (`${TAG_PREFIX}-NOTIFICATION` === curNode.nodeName) {
                elements.notifications.push(curNode);
            }

            // Submit buttons - separate if (not else if) to allow INPUT to also be processed as form field
            if (
                ('BUTTON' === curNode.nodeName || 'INPUT' === curNode.nodeName) &&
                typeof curNode.getAttribute === 'function'
            ) {
                const typeAttr = curNode.getAttribute('type');
                if (typeAttr === 'submit') {
                    elements.submitButtons.push(curNode);
                }
            }

            // Form fields - separate if to ensure all field types are collected
            if (this._isFormField(curNode)) {
                this._processFormField(curNode, elements);
            }
        }

        // GET-param prefill: only fields whose name is already present in the form
        // are touched, so this can't be used to inject values into arbitrary fields.
        // Must run before initialFieldValues is snapshotted below so post-submit
        // reset restores the prefilled value rather than an empty one.
        const queryParams = new URLSearchParams(window.location.search);
        const structuredPrefill = {};
        const groupsPrefilled = new Set();
        for (const [key, value] of queryParams.entries()) {
            if (groupsPrefilled.has(key)) continue; // ?extras=a&extras=b: read once, as a list
            // Radio and Checkboxes groups, ticked by default or not, take only their own
            // choices. A group with nothing ticked has no state yet (an empty answer isn't
            // stored), so ?size=large used to leave it unticked: only groups with a default
            // took the link's value.
            const group = elements.fields[key];
            if (group && !is(Node, group) && is(Object, group)) {
                const input = group[String(value)];
                if (is(Node, input) && input.type === 'radio') {
                    elements.state[key] = input.value;
                    groupsPrefilled.add(key);
                    continue;
                }
                if (is(Node, input) && input.type === 'checkbox') {
                    elements.state[key] = queryParams.getAll(key).filter(v => is(Node, group[v]));
                    groupsPrefilled.add(key);
                    continue;
                }
            }
            // A multi-select holds a list: ?extras=a&extras=b, its own options only.
            if (is(Node, group) && group.type === 'select-multiple') {
                const own = Array.from(group.options).map(o => o.value).filter(v => v !== '');
                elements.state[key] = queryParams.getAll(key).filter(v => own.includes(v));
                groupsPrefilled.add(key);
                continue;
            }
            if (Object.prototype.hasOwnProperty.call(elements.state, key)) {
                elements.state[key] = String(value).slice(0, 500);
                continue;
            }
            // {field}.{part}: one part of a component that holds an object value, e.g.
            // ?dates.checkin=2026-06-02&dates.checkout=2026-06-06 for a booking datepicker
            // named "dates", or ?budget.from=100&budget.to=300 for a two-handle range slider.
            // Same rule as above: only fields the form really has, only known parts.
            // {field}_{part} is accepted too: PHP turns dots in query names into
            // underscores, so any WordPress redirect (canonical URL, ?page_id=, login)
            // hands the page dates.checkin back as dates_checkin. A real field with that
            // exact name was already matched above, so it can't be shadowed.
            const sep = Math.max(key.lastIndexOf('.'), key.lastIndexOf('_'));
            if (sep > 0) {
                const name = key.slice(0, sep);
                const part = key.slice(sep + 1);
                const node = elements.fields[name];
                if (STRUCTURED_PREFILL_PARTS.includes(part) && is(Node, node) && startsWith(TAG_PREFIX, node.nodeName)) {
                    structuredPrefill[name] = structuredPrefill[name] || {};
                    structuredPrefill[name][part] = String(value).slice(0, 40);
                }
            }
        }
        if (!this._structuredPrefillApplied) {
            this._structuredPrefillApplied = true;
            this._applyStructuredPrefill(elements.fields, structuredPrefill);
        }

        // Values extensions put in before the snapshot (PRO: a cart line being edited, Field Links pairs).
        this._beforeStateSnapshot(elements, queryParams);

        // Assign collected elements to instance properties
        this.notifications = elements.notifications;
        this.payments      = elements.payments;
        this.submitBtn     = elements.submitButtons;
        this.fieldEls      = Object.assign({}, elements.fields);

        // Snapshot DOM-rendered values so post-submit reset restores to initial state
        // (e.g. PHP-injected hidden inputs keep their server-set value after reset)
        this.initialFieldValues = Object.assign({}, elements.state);

        // Track hover over submit buttons (desktop human signal)
        this.submitBtn.forEach(btn => {
            btn.addEventListener('mouseenter', () => {
                this.spamSignals.submitButtonHovered = true;
            }, {once: true});
        });

        // Components extensions wire up (PRO: payments).
        this._setupExtraElements();

        // Register all fields
        this._registerFieldsProcess(this.fieldEls);

        // State setup
        if (!isNil(this.stateObservableCallback)) {
            this.formState.off(this.stateObservableCallback);
            this.stateObservableCallback = null;
        }

        const oldState = this._getterFormState();
        const fltnState = flatten(oldState, {safe: true});
        this.formState = observable({});
        const fltnStateWeUse = !isEmpty(this.formConfig.initialState)
            ? flatten(this.formConfig.initialState)
            : flatten(elements.state);

        Object.keys(fltnStateWeUse).map((k) => {
            let properFieldKey = k;
            if (!isEmpty(match(/\.\d+$/, k))) {
                properFieldKey = replace(/\.\d+$/, '', k);
            }
            this.formState[k] = this._castValue(k, pathOr(fltnStateWeUse[k], [k], fltnState));
            this._setFormField(properFieldKey, this.formState[k]);
        });
        this.formConfig.initialState = {};

        this.stateObservableCallback = this.formState.once('any', (value, prev, prop) => {
            const casted = this._castValue(prop, value);
            if (!equal(casted, this.formState[prop])) {
                this._setFormField(prop, value, prev);
            }
        });

        this._dispatchEvent('set-elements');
        this._onFormStateUpdated();

        this._afterSetElements();
    }

    /**
     * Multipart body for a submit that carries files (or when the form asks for FormData).
     * PHP only builds a list from repeated keys that end in `[]`; see the comments inside.
     *
     * @param {Object} data          getFormData() output.
     * @param {Object} pendingFiles  fieldName → File | File[].
     * @return {FormData}
     */
    _buildMultipartBody(data, pendingFiles = {}) {
        const formData = new FormData();

        for (const key in data) {
            if (Array.isArray(data[key])) {
                // List values (checkbox groups, multi-selects) need the `[]` suffix too — same PHP
                // rule as the files below. Under a plain repeated key PHP keeps only the last value
                // as a scalar string, so a form with a file upload submitted `engraving=yes` instead
                // of ['yes']: list conditions ("yes" in engraving) failed on the server, the
                // server price came out lower and "Price verification failed" (400) was returned.
                data[key].forEach(v => formData.append(`${key}[]`, (v !== null && typeof v === 'object') ? JSON.stringify(v) : v));
            } else {
                const v = data[key];
                formData.append(key, (v !== null && typeof v === 'object') ? JSON.stringify(v) : v);
            }
        }

        for (const fieldName in pendingFiles) {
            const files = pendingFiles[fieldName];
            if (Array.isArray(files)) {
                // PHP only aggregates repeated multipart keys into an array (`$_FILES[name]['name']`
                // as an array) when the key is suffixed `[]` — without it, PHP's native parser
                // silently keeps only the LAST file under that key, discarding the rest. This only
                // affects the wire-format key; `fieldName` itself (input.name, pendingFiles keys,
                // form schema matching) stays unsuffixed everywhere else.
                files.forEach(f => formData.append(`${fieldName}[]`, f));
            } else if (files instanceof File) {
                formData.append(fieldName, files);
            }
        }

        return formData;
    }

    /**
     * Hand each structured URL prefill ({checkin, checkout}, {date, time}, {from, to}…) to
     * its component. Components live in their own bundles and may define themselves after
     * this form has scanned its fields, so wait for the definition, then for the form to
     * finish wiring its listeners: the component reports its new value with an 'input'
     * event like any customer change, so state, conditions and price all follow. A
     * component with applyPrefill() validates the value itself (the booking datepicker
     * waits for availability and drops dates it can't book).
     */
    _applyStructuredPrefill(fields, prefill) {
        Object.keys(prefill).forEach(name => {
            const node = fields[name];
            const apply = () => {
                if (!node.isConnected) return;
                if (typeof node.applyPrefill === 'function') {
                    node.applyPrefill(prefill[name]);
                } else if (typeof node.setValue === 'function') {
                    node.setValue(prefill[name]);
                    node.dispatchEvent(Object.assign(new Event('input', { bubbles: true }), { cfProgrammatic: true }));
                }
            };
            if (window.customElements && node.localName.includes('-')) {
                window.customElements.whenDefined(node.localName).then(() => setTimeout(apply, 0));
            } else {
                setTimeout(apply, 0);
            }
        });
    }

    /** Whether a file is chosen for a field (pendingFiles: File, File[] or null). */
    _hasPendingFiles(fieldName) {
        const pending = this.pendingFiles?.[fieldName];
        return Array.isArray(pending) ? pending.length > 0 : !!pending;
    }

    _isFormField(node) {
        return (
            startsWith(TAG_PREFIX, node.nodeName) ||
            (['INPUT', 'SELECT', 'TEXTAREA'].includes(node.nodeName) &&
                !isNil(node.name) && !isEmpty(node.name))
        );
    }

    _processFormField(curNode, elements) {
        const name = this._getElName(curNode);

        if (startsWith(TAG_PREFIX, curNode.nodeName) && name) {
            elements.fields[name] = curNode;
            const initialValue = typeof curNode.getValue === 'function' ? curNode.getValue() : '';
            elements.state = wrap(elements.state).set([name], initialValue).value();
        } else if (name) {
            // Skip native inputs that live inside a craftforms custom element acting as the
            // field — the custom element is registered first (above) and uses getValue().
            let host = curNode.parentElement;
            while (host) {
                if (startsWith(TAG_PREFIX, host.nodeName) &&
                    host.dataset && host.dataset.fieldName === name &&
                    typeof host.getValue === 'function') {
                    return; // webcomponent owns this field
                }
                host = host.parentElement;
            }

            const {value, type, checked} = curNode;

            if (['radio', 'checkbox'].includes(type)) {
                elements.fields = wrap(elements.fields).set([name, value], curNode).value();
                let oldVal = !isNil(elements.state[name]) ?
                    elements.state[name] :
                    ('radio' === type ? '' : []);
                let newVal;

                if ('checkbox' === type) {
                    if (!checked) {
                        newVal = without([value], oldVal);
                    } else {
                        if (!oldVal.includes(value)) {
                            newVal = wrap(oldVal).insert([], value, 0).value();
                        } else {
                            newVal = oldVal;
                        }
                    }
                } else {
                    newVal = checked ? value : '';
                }

                if (!isEmpty(newVal)) {
                    elements.state = wrap(elements.state).set([name], newVal).value();
                }
            } else if ('select-multiple' === type) {
                let selectedOptions = [];

                for (const option of curNode.options) {
                    const isSelectedOpt = option.getAttribute('selected');

                    if (option.selected && isSelectedOpt) {
                        selectedOptions.push(option.value);
                    }
                }

                elements.state = wrap(elements.state).set([name], selectedOptions).value();
                elements.fields = wrap(elements.fields).set([name], curNode).value();
            } else {
                if ('file' === type) {
                    elements.state = wrap(elements.state).set([name], curNode.files[0]).value();
                } else {
                    const storedValue = 'number' === type && value !== ''
                        ? parseFloat(value)
                        : value;
                    elements.state = wrap(elements.state).set([name], storedValue).value();
                }

                elements.fields = wrap(elements.fields).set([name], curNode).value();
            }
        }
    }

    /**
     * Handles incremental DOM updates (mutations).
     * Called via debounce when form structure changes dynamically.
     * Detects added/removed fields and updates registrations accordingly.
     */
    _getElementsFromHtml() {
        const treeWalker = document.createTreeWalker(
            this,
            NodeFilter.SHOW_ELEMENT,
            {
                acceptNode() {
                    return NodeFilter.FILTER_ACCEPT;
                }
            }
        );
        let localRegFields = {};
        let localState = {};

        while (treeWalker.nextNode()) {
            const curNode = treeWalker.currentNode;

            // More defensive null check
            if (!curNode || !curNode.nodeName) {
                continue;
            }

            if (this._isOneOfParents(curNode, ['TEMPLATE'])) {
                continue;
            }

            if (`${TAG_PREFIX}-NOTIFICATION` === curNode.nodeName) {
                this.notifications.push(curNode);
            }


            // submit el(s) - add extra safety
            if (
                curNode &&
                curNode.nodeName &&
                ('BUTTON' === curNode.nodeName || 'INPUT' === curNode.nodeName) &&
                typeof curNode.getAttribute === 'function'
            ) {
                const typeAttr = curNode.getAttribute('type');
                if (typeAttr === 'submit') {
                    this.submitBtn = this.submitBtn.filter(el => !el.isSameNode(curNode));
                    this.submitBtn.push(curNode);
                    curNode.addEventListener('mouseenter', () => {
                        this.spamSignals.submitButtonHovered = true;
                    }, {once: true});
                }
            }

            // Form fields - reuse existing helpers
            if (this._isFormField(curNode)) {
                const localElements = {fields: localRegFields, state: localState};
                this._processFormField(curNode, localElements);
                localRegFields = localElements.fields;
                localState = localElements.state;
            }
        }

        // form fields update started
        const diffDeleted = difference(Object.keys(this.fieldEls), Object.keys(localRegFields));

        diffDeleted.map((v) => {
            if (!isNil(this.fieldEls[v])) {
                if (is(Array, this.fieldEls[v])) {
                    this.fieldEls[v].forEach(f => this._unRegisterField(f, v));
                } else if (!is(Node, this.fieldEls[v]) && is(Object, this.fieldEls[v])) {
                    Object.values(this.fieldEls[v]).forEach(elem => this._unRegisterField(elem, v));
                } else if (is(Node, this.fieldEls[v])) {
                    this._unRegisterField(this.fieldEls[v], v);
                }
            }

            delete localState[v];
            delete localRegFields[v];
            // A field that is gone (a removed repeater row, or the last row's old number
            // after renumbering) must stop being validated. A text field's stale entry read
            // the renamed input's value and passed; a required upload looked for a file under
            // the old name, found none, and hid the payment options for good.
            delete this.dataAttributeValidators[v];
        });

        this.fieldEls = Object.assign({}, localRegFields);
        this._registerFieldsProcess(this.fieldEls);

        // Keep initial snapshot in sync with DOM mutations so newly added fields
        // (e.g. dynamically injected hidden inputs) also survive post-submit reset.
        // Only fields not seen before: a re-scan (adding a Repeater row) happens after
        // the visitor typed, and taking their answers as "initial" kept them in the
        // form after a successful submit.
        this.initialFieldValues = Object.assign({}, localState, this.initialFieldValues || {});
        // form fields update ended

        // state update started
        if (!isNil(this.stateObservableCallback)) {
            this.formState.off(this.stateObservableCallback);
            this.stateObservableCallback = null;
        }

        const oldState = this._getterFormState();
        const fltnState = flatten(oldState, {safe: true});
        this.formState = observable({});
        const fltnStateWeUse = !isEmpty(this.formConfig.initialState)
            ? flatten(this.formConfig.initialState)
            : flatten(localState);

        Object.keys(fltnStateWeUse).map((k) => {
            let properFieldKey = k;
            if (!isEmpty(match(/\.\d+$/, k))) {
                properFieldKey = replace(/\.\d+$/, '', k);
            }
            this.formState[k] = this._castValue(k, pathOr(fltnStateWeUse[k], [k], fltnState));
            this._setFormField(properFieldKey, this.formState[k]);
        });
        this.formConfig.initialState = {};

        this.stateObservableCallback = this.formState.once('any', (value, prev, prop) => {
            // update field values?
            const casted = this._castValue(prop, value);
            if (!equal(casted, this.formState[prop])) {
                this._setFormField(prop, value, prev);
            }
        });
        // state update ended

        this.appendEventsCount = 0;
        this._onFormStateUpdated();

        //console.log('*** state after fields update:', this._getterFormState());
    }

    _registerFieldsProcess(fields) {
        if (!isEmpty(fields)) {
            Object.values(fields).forEach((el) => {
                if (is(Node, el)) {
                    this._registerField(el);
                } else {
                    Object.keys(el).forEach(name => this._registerField(el[name], name));
                }
            });
        }
    }

    /**
     *
     * @param input {Node}  HTML element
     * @param subname {string|null} Key of one input in a radio/checkbox group (its value).
     *   '' is a real key (an option whose value is empty), so "no key" is null.
     * @private
     */
    _registerField(input, subname = null) {
        const name = this._getElName(input);
        //console.log('reg:', name, input, this._is(input, 'blur', `event-blur-${this.formElId}`));

        // Parse data-validate attributes
        this._parseDataValidationAttributes(input, name);

        if (!this._is(input, 'blur', `event-blur-${this.formElId}`)) {
            this._on(input, 'blur', (e) => {
                this._revealOnLeave(e.target, name);
            }, `event-blur-${this.formElId}`);

            this._on(input, 'input', (e) => {
                this.revealedErrors.delete(name);
                this._onFieldValueChanged();
                const isCustomElLocal = startsWith(TAG_PREFIX, e.target.nodeName);
                let value = (isCustomElLocal && typeof e.target.getValue === 'function')
                    ? e.target.getValue()
                    : e.target.value;

                // Clear custom validity on input
                if (typeof e.target.setCustomValidity === 'function') {
                    e.target.setCustomValidity('');
                }

                if (['checkbox', 'radio'] === e.target.type) {
                    e.target.setAttribute('checked', true);
                } else {
                    // JSON-serialize objects so the mutation observer fires on every distinct
                    // value change (otherwise two different date objects both stringify to
                    // "[object Object]" and the observer is skipped the second time).
                    const attrValue = (value !== null && typeof value === 'object')
                        ? JSON.stringify(value)
                        : value;
                    e.target.setAttribute('value', attrValue);
                }

                // Track input changes for autofill detection
                const currentCount = this.spamSignals.inputChanges.get(name) || 0;
                this.spamSignals.inputChanges.set(name, currentCount + 1);
            }, `event-input-${this.formElId}`);

            // File inputs (PRO): kept for the submit-time upload.
            this._registerFileInput(input);

            // Add CHANGE event listener for radio/checkbox fields
            if (['checkbox', 'radio'].includes(input.type) && !this._is(input, 'change', `event-change-${this.formElId}`)) {
                this._on(input, 'change', (e) => {
                    this._onFieldValueChanged();

                    // Update checked attribute to trigger state update
                    if (e.target.checked) {
                        e.target.setAttribute('checked', 'checked');
                    } else {
                        e.target.removeAttribute('checked');
                    }

                    // Clear custom validity on change
                    if (typeof e.target.setCustomValidity === 'function') {
                        e.target.setCustomValidity('');
                    }

                    // Track for spam detection
                    const currentCount = this.spamSignals.inputChanges.get(name) || 0;
                    this.spamSignals.inputChanges.set(name, currentCount + 1);
                }, `event-change-${this.formElId}`);
            }

            // Track keystrokes for spam detection
            this._on(input, 'keydown', () => {
                this.spamSignals.keystrokes++;
            }, `event-keydown-${this.formElId}`);

            // A group's observers sit in a map keyed by option value; a single field's is
            // the observer itself. An option with an empty value ('') once took the single
            // branch and replaced the whole map: the other options' observers were never
            // disconnected again and fed a never-ending update loop after a submit.
            if (!isNil(subname)) {
                const group = this.fieldObservers[name];
                if (isNil(group) || !isNil(group.disconnect)) {
                    group?.disconnect();
                    this.fieldObservers[name] = {};
                }
                this.fieldObservers[name][subname]?.disconnect();
                this.fieldObservers[name][subname] = this.setObserver(input, name);
                if (input && input.nodeType === Node.ELEMENT_NODE) {
                    this.fieldObservers[name][subname].observe(input, this.observerCfg);
                }
            } else {
                this.fieldObservers[name]?.disconnect?.();
                this.fieldObservers[name] = this.setObserver(input, name);
                if (input && input.nodeType === Node.ELEMENT_NODE) {
                    this.fieldObservers[name].observe(input, this.observerCfg);
                }
            }

            this._on(input, 'focus', () => {
                // Track focus events for spam detection
                this.spamSignals.focusEvents++;
            }, `event-focus-${this.formElId}`);
        }
    }

    setObserver(input, name) {
        return new MutationObserver((mutationsList) => {
            mutationsList.forEach((mutation) => {
                const {attributeName, target} = mutation;

                if (['checked', 'value', 'data-field-value'].includes(attributeName)) {
                    const isCustomElLocal = startsWith(TAG_PREFIX, target.nodeName);
                    let value = (isCustomElLocal && typeof target.getValue === 'function')
                        ? target.getValue()
                        : target.value;

                    if ('checkbox' === target.type) {
                        let oldVal = this._getterFormState([name]);
                        oldVal = !is(Array, oldVal) ? [] : oldVal;
                        oldVal = oldVal.map(v => String(v));

                        if (!input.checked) {
                            value = without([value], oldVal);
                        } else {
                            if (!oldVal.includes(value)) {
                                value = wrap(oldVal).insert([], value, 0).value();
                            } else {
                                value = oldVal;
                            }
                        }
                        // Nothing ticked any more: no value, as on page load. An empty list is
                        // "not empty" to the expression engine (!![] is true), so an "is not
                        // empty" condition (a Consent box) kept its field shown after unticking.
                        if (!value.length) {
                            value = '';
                        }
                    } else if ('radio' === target.type && !target.checked) {
                        // Unchecked option: the group's value is whichever option is still
                        // checked, or none. Its own value would select it again, and as a
                        // set 'checked' attribute can't re-check an option the visitor
                        // already clicked, that repeated without end.
                        const group = this.fieldEls[name];
                        const nodes = is(Node, group) ? [group] : Object.values(group || {});
                        value = nodes.find(n => n && n.checked)?.value ?? '';
                    } else if ('select-multiple' === target.type) {
                        let selectedOptions = [];

                        for (const option of target.options) {
                            // '' is the "— Select —" placeholder, not a choice
                            if (option.selected && option.value !== '') {
                                selectedOptions.push(option.value);
                            }
                        }

                        value = selectedOptions;
                    } else if ('file' === target.type) {
                        value = target.files;
                    } else if (['number', 'range'].includes(target.type) && value !== '') {
                        const n = parseFloat(value);
                        value = isNaN(n) ? value : n;
                    }

                    // File inputs: skip setting raw FileList — handled by change event listener
                    if ('file' === target.type) {
                        return;
                    }

                    this._setterFormState(name, value);
                }
            });
        });
    }

    _unRegisterField(input, name) {
        const elName = this._getElName(input);

        this._off(input, 'blur', `event-blur-${this.formElId}`);
        this._off(input, 'input', `event-input-${this.formElId}`);
        this._off(input, 'focus', `event-focus-${this.formElId}`);
        this._off(input, 'keydown', `event-keydown-${this.formElId}`);

        uniq([name, elName]).filter(v => !isEmpty(v) && !isNil(v)).forEach((oName) => {
            if (!isNil(this.fieldObservers[oName]) && !isNil(this.fieldObservers[oName].disconnect)) {
                this.fieldObservers[oName].disconnect();
            } else if (!isNil(this.fieldObservers[oName])) {
                Object.keys(this.fieldObservers[oName])
                    .forEach((subname) => {
                        if (!isNil(this.fieldObservers[oName][subname].disconnect)) {
                            this.fieldObservers[oName][subname].disconnect();
                        }
                    });
            }
        });
    }

    // Element carrying a file input's data-validate-* attributes. The craftforms-file-upload
    // component renders them on the <input> itself and later wraps it in its own
    // .craftforms-file-dropzone div (no attributes) — resolving to that wrapper silently
    // dropped every file limit (size/type/count/required) client-side. Only the legacy,
    // component-less markup keeps them on the dropzone parent.
    _getFileValidationEl(input) {
        if (input.closest(`${BRAND_PREFIX}-file-upload`)) return input;
        return input.closest('.craftforms-file-dropzone') || input;
    }

    _parseDataValidationAttributes(element, fieldName) {
        // For checkbox/radio groups, check the parent fieldset for validators
        let validationElement = element;
        if (['checkbox', 'radio'].includes(element.type)) {
            const fieldset = element.closest('[data-fieldname]');
            // Normalize field name by removing [] suffix for comparison with fieldset.
            // In a Repeater row the inputs are renamed (travellers.0.extras) but the
            // wrapper keeps data-fieldname="extras": compare without the row prefix, or
            // the group's rules (Minimum selection…) were never read inside a Repeater.
            const baseFieldName = fieldName.replace(/\[\]$/, '').replace(/^(?:[^.]+\.\d+\.)+/, '');
            if (fieldset && fieldset.getAttribute('data-fieldname') === baseFieldName) {
                validationElement = fieldset;
            }
        } else if (element.type === 'file') {
            validationElement = this._getFileValidationEl(element);
        } else if (startsWith(TAG_PREFIX, element.nodeName)) {
            // Custom web components: data-validate-* attributes live on the [data-craftforms-field] wrapper
            const fieldWrapper = element.closest('[data-craftforms-field]');
            if (fieldWrapper) {
                validationElement = fieldWrapper;
            }
        }

        const validators = [];
        const messages = {};

        // Parse all data-validate-* attributes
        Array.from(validationElement.attributes).forEach(attr => {
            if (attr.name.startsWith('data-validate-')) {
                const parts = attr.name.replace('data-validate-', '').split('-');

                if (parts[parts.length - 1] === 'message') {
                    // This is an error message
                    const validatorName = parts.slice(0, -1).join('-');
                    messages[validatorName] = attr.value;
                } else {
                    // This is a validator
                    const validatorName = parts.join('-');
                    validators.push({
                        name: validatorName,
                        value: attr.value,
                        element: validationElement
                    });
                }
            }
        });

        // For number/range inputs, also register native max/min as custom validators.
        // This ensures template-variable values like "form.booking_capacity" are resolved
        // at validation time, since HTML5 ignores non-numeric max/min attribute values.
        if (['number', 'range'].includes(element.type)) {
            const maxAttr = element.getAttribute('max');
            if (maxAttr !== null && !validators.find(v => v.name === 'max')) {
                validators.push({ name: 'max', value: maxAttr, element: validationElement });
            }
            const minAttr = element.getAttribute('min');
            if (minAttr !== null && !validators.find(v => v.name === 'min')) {
                validators.push({ name: 'min', value: minAttr, element: validationElement });
            }
        }

        if (validators.length > 0) {
            this.dataAttributeValidators[fieldName] = { validators, messages };
        }

        this._parseDynamicAttrs(element, validationElement, fieldName);
    }

    _getCheckedCount(fieldName) {
        const fieldEl = this.fieldEls[fieldName];
        if (!fieldEl) return 0;

        if (is(Object, fieldEl) && !is(Node, fieldEl)) {
            // Checkbox/radio group
            return Object.values(fieldEl).filter(el => el.checked).length;
        }
        return 0;
    }

    // Fallback for a data-validate-* rule the author gave no *-message for — resolved
    // from the form's site-wide default table so it's translated/overridable once.
    // minselected=1 is how radio/checkbox groups express "required", so it reads the
    // required_choice default rather than the "at least {{min}}" one.
    _getDefaultValidatorMessage(validatorName, validatorValue, element) {
        if (validatorName === 'minselected' && parseInt(validatorValue, 10) === 1) {
            return this._getDefaultTemplate('required_choice');
        }
        if (validatorName === 'required') {
            // Groups, file uploads and custom widgets have no text to "fill out".
            const isTextLike = element && ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.nodeName)
                && !['radio', 'checkbox', 'file'].includes(element.type);
            return this._getDefaultTemplate(isTextLike ? 'required' : 'required_choice');
        }
        return this._getDefaultTemplate(validatorName) || 'Validation failed';
    }

    _getterFormState(path = null) {
        let stateObj = {...this.formState};
        stateObj = Object.keys(stateObj).reduce((acc, cur) => {
            if (!isNil(stateObj[cur])) {
                acc[cur] = stateObj[cur];
            }
            return acc;
        }, {});
        const state = unflatten(stateObj);
        return isNil(path) ? state : pathOr(undefined, path, state);
    }

    _setterFormState(path, data) {
        // this is "silent" update of the state values, we do not notify immediately fields about new value
        if (!isNil(this.stateObservableCallback)) {
            this.formState.off(this.stateObservableCallback);
            this.stateObservableCallback = null;
        }

        this._performStateUpdate(path, data);
        this._onFormStateUpdated();

        this.stateObservableCallback = this.formState.once('any', (value, prev, prop) => {
            const casted = this._castValue(prop, value);
            if (!equal(casted, this.formState[prop])) {
                this._setFormField(prop, value, prev);
            }
        });

        this._afterStateCommitted(path);
    }

    _performStateUpdate(path, data = '') {
        const oldState = this._getterFormState();
        let tempState;

        const newVal = this._castValue(path, data);
        tempState = wrap(oldState).set(path, newVal).value();

        const fltnState = flatten(tempState, {safe: true});

        // Remove stale scalar keys that conflict with new dotted sub-keys.
        // e.g. delete formState['date_times'] = '' when about to set 'date_times.checkin'
        // so unflatten() doesn't resolve the conflict back to the scalar ''.
        const newDottedRoots = new Set(
            Object.keys(fltnState)
                .filter(k => k.includes('.'))
                .map(k => k.substring(0, k.indexOf('.')))
        );
        newDottedRoots.forEach(root => {
            if (Object.prototype.hasOwnProperty.call(this.formState, root)) {
                delete this.formState[root];
            }
        });

        // Remove stale nested keys when switching back to a scalar/empty value.
        // e.g. clearing {fieldname.checkin: 'x', fieldname.checkout: 'y'} → {fieldname: ''}
        // Without this, unflatten() restores the old nested object from leftover dotted keys.
        const pathPrefix = path + '.';
        if (!Object.keys(fltnState).some(k => k.startsWith(pathPrefix))) {
            Object.keys(this.formState).forEach(k => {
                if (k.startsWith(pathPrefix)) {
                    delete this.formState[k];
                }
            });
        }

        Object.keys(fltnState).map((k) => {
            this.formState[k] = fltnState[k];
            this._setFormField(k, fltnState[k]);
        });

        //console.log('====== this.formState after:', this._getterFormState());
    }

    _setFormField(path, value = undefined, old = undefined) { // eslint-disable-line no-unused-vars
        let maybeFieldNode = this.fieldEls[path];
        //if (path === 'service') {
        //console.log('_setFormField:', path, value);
        //console.log('_setFormField - maybeFieldNode:', maybeFieldNode, this.fieldEls);
        //}

        if (isNil(maybeFieldNode)) {
            return false;
        }

        // disable observer/events for fields
        /*if (!is(Node, maybeFieldNode) && is(Object, maybeFieldNode)) {
            Object.values(maybeFieldNode).forEach(f => this._unRegisterField(f));
        } else {
            this._unRegisterField(maybeFieldNode);
        }*/
        if (is(Array, maybeFieldNode)) {
            maybeFieldNode.forEach(f => this._unRegisterField(f, path));
        } else if (!is(Node, maybeFieldNode) && is(Object, maybeFieldNode)) {
            Object.values(maybeFieldNode).forEach(elem => this._unRegisterField(elem, path));
        } else if (is(Node, maybeFieldNode)) {
            this._unRegisterField(maybeFieldNode, path);
        }

        // update form field value/attribute
        try {
            if (!isNil(value)) {
                if (!is(Node, maybeFieldNode) && is(Object, maybeFieldNode)) {
                    // '' clears the group, so every option is visited (an option whose value
                    // is '' would otherwise take it alone and the checked one stayed checked).
                    if ('' !== value && !isNil(maybeFieldNode[value])) {
                        this._setFieldAttrAndVal(maybeFieldNode[value], value);
                    } else {
                        Object.values(maybeFieldNode).forEach(f => this._setFieldAttrAndVal(f, value));
                    }
                } else {
                    this._setFieldAttrAndVal(maybeFieldNode, value);
                }
            } else {
                let nodes = [];

                if (!is(Node, maybeFieldNode) && is(Object, maybeFieldNode)) {
                    nodes = Object.values(maybeFieldNode);
                }

                if (!isNil(maybeFieldNode) && !isNil(maybeFieldNode.value)) {
                    nodes.push(maybeFieldNode);
                }

                nodes.forEach(f => this._setFieldAttrAndVal(f, value));
            }

            //console.log('= end of _onSetFormState');
        } catch (err) {
            console.error(err);
        }

        // re-enable observer/events for fields
        if (!is(Node, maybeFieldNode) && is(Object, maybeFieldNode)) {
            Object.keys(maybeFieldNode).forEach(subname => this._registerField(maybeFieldNode[subname], subname));
        } else {
            this._registerField(maybeFieldNode);
        }
    }

    // Field type handlers map for better organization
    _getFieldTypeHandlers() {
        return {
            'smart-field': (node, value) => {
                const maybeSmartField = node.closest(`[data-name="${node.getAttribute('name')}"]`);
                if (maybeSmartField && !isNil(maybeSmartField.setValue)) {
                    maybeSmartField.setValue(value);
                    return true;
                }
                return false;
            },
            'custom-element': (node, value) => {
                if (node && !isNil(node.setValue) && !isNil(node.getValue)) {
                    const fieldVal = node.getValue();
                    if (!equals(String(value), String(fieldVal))) {
                        node.setValue(value);
                    }
                    return true;
                }
                return false;
            },
            'file': (node, value) => {
                if (isEmpty(value)) {
                    node.value = '';
                }
                return true;
            },
            'radio': (node, value) => {
                const nodeValue = String(node.value);
                const stringValue = String(value);
                if (!node.checked && node.value && equals(stringValue, nodeValue)) {
                    node.setAttribute('checked', true);
                    // The attribute alone doesn't check an option the visitor clicked before.
                    node.checked = true;
                } else if (node.checked && !equals(stringValue, nodeValue)) {
                    node.removeAttribute('checked');
                    node.checked = false;
                }
                return true;
            },
            'checkbox': (node, value) => {
                if (is(Array, value)) {
                    const stringValue = value.map(v => String(v));
                    if (!node.checked && node.value && stringValue.includes(node.value)) {
                        node.setAttribute('checked', true);
                    }
                } else {
                    const stringValue = String(value);
                    const nodeValue = String(node.value);
                    if (!node.checked && node.value && equals(stringValue, nodeValue)) {
                        node.setAttribute('checked', true);
                    } else if (node.checked && !equals(stringValue, nodeValue)) {
                        node.removeAttribute('checked');
                        node.checked = false;
                    }
                }
                return true;
            },
            'select-one': (node, value) => {
                if (!isNil(node.value) && !equals(String(value), String(node.value))) {
                    node.setAttribute('value', value);
                    node.value = value;
                }
                return true;
            },
            'select-multiple': (node, value) => {
                const exact = is(Array, value);
                const arrayValue = exact ? value.map(v => String(v)) : [String(value)];
                // A list selects exactly its options; a single value (one item of a list
                // being set) adds to the selection. Either way the "— Select —"
                // placeholder ('') goes, or it was sent along with the real choices.
                for (const option of node.options) {
                    const on = arrayValue.includes(option.value) || (!exact && option.value !== '' && option.selected);
                    if (on) {
                        option.setAttribute('selected', true);
                    } else {
                        option.removeAttribute('selected');
                    }
                    option.selected = on;
                }
                return true;
            },
            'default': (node, value) => {
                if (!isNil(node.value) && !equals(String(value), String(node.value))) {
                    node.value = value;
                }
                return true;
            }
        };
    }

    _setFieldAttrAndVal(node, value) {
        const handlers = this._getFieldTypeHandlers();

        // Try handlers in order of priority
        if (handlers['smart-field'](node, value)) return this._dispatchSetValueEvent(node);
        if (handlers['custom-element'](node, value)) return this._dispatchSetValueEvent(node);

        if (node && node.type) {
            const typeHandler = handlers[node.type];
            if (typeHandler && typeHandler(node, value)) {
                return this._dispatchSetValueEvent(node);
            }
        }

        // Default handler
        handlers['default'](node, value);
        this._dispatchSetValueEvent(node);
    }

    _dispatchSetValueEvent(node) {
        const event = new CustomEvent(`${EVENT_PREFIX}-set-value`, {
            bubbles: false,
            cancelable: true,
            detail: {}
        });
        node.dispatchEvent(event);
    }

    /** Adds the server's field errors whose field still holds the value it refused. */
    _withServerFieldErrors(errors) {
        const out = { ...(errors || {}) };
        Object.entries(this.serverFieldErrors || {}).forEach(([name, { msg, value }]) => {
            if (String(this.formState?.[name] ?? '') !== value) {
                delete this.serverFieldErrors[name];
            } else if (!out[name]) {
                out[name] = msg;
            }
        });
        return out;
    }

    _getFormErrors(path = []) {
        return pathOr(isEmpty(path) ? {} : '', path, this.formErrors);
    }

    _getFormErrorsArr() {
        return this.formErrorsArr;
    }

    _getTransformationsState(path = []) {
        return pathOr(isEmpty(path) ? null : {}, path, this.transformationsState);
    }

    _performValidationStateUpdate() {
        const oldErrorKeys = Object.keys(this.formErrors);
        this.formErrors = this._withServerFieldErrors(this._initiateValidation());
        const newErrorKeys = Object.keys(this.formErrors);

        // Apply custom validity to integrate with HTML5 validation API
        this._applyCustomValidityToFields(this.formErrors);

        if (!isNil(this.formErrors)) {
            this.formErrorsArr = newErrorKeys.map(k => ({name: k, msg: this.formErrors[k]}));
            const diff1 = difference(oldErrorKeys, newErrorKeys);
            const diff2 = difference(newErrorKeys, oldErrorKeys);
            const diff = uniq([...diff1], [...diff2]);
            this.changedErrorKeys = [...newErrorKeys, ...diff];
        }

        // Disabling on error is handled explicitly at submit-attempt time
        // (see _formElSubmit) so the button isn't re-disabled the instant the
        // user edits a field — see _onFieldValueChanged(). A field becoming
        // fully valid can still re-enable it immediately though.
        if (isEmpty(this.formErrors)) {
            this._setSubmitBtnDisableState(false);
        }

        if (!isEmpty(this.changedErrorKeys)) {
            this._performUiUpdate(this.changedErrorKeys);
            this.changedErrorKeys = [];
        }
    }

    /**
     * The visitor left a field holding a value the form refuses (a number above its
     * maximum, a malformed email): show that field's message now, as the browser already
     * marks it red. Only that field; an empty field and every other field still wait for
     * the submit, and nothing shows while typing.
     */
    _revealOnLeave(input, name) {
        if (!name || !input || !this.formEl || !this._isValidatedSilently()) {
            return;
        }
        const type = String(input.type || '').toLowerCase();
        if (['checkbox', 'radio', 'file', 'hidden', 'submit', 'button'].includes(type)) {
            return;
        }
        const value = typeof input.getValue === 'function' ? input.getValue() : input.value;
        if (value === '' || value === null || value === undefined) {
            return;
        }
        this._performValidationStateUpdate();
        if (!this._getFormErrors()[name]) {
            return;
        }
        this.revealedErrors.add(name);
        this._performUiUpdate([name]);
        this._dispatchEvent('oninput', {
            data: this._getDataForEvent(),
            uid: this.uid
        });
    }

    /**
     * Number fields holding a value outside their minimum / maximum (the browser's own
     * check, so a min / max set by a condition counts too). Calculations read them as
     * empty until corrected, so a total or InfoBlock never shows a price for an amount
     * the form refuses (2.5.3).
     */
    _outOfRangeNames() {
        if (!this.formEl) return [];
        return [...this.formEl.querySelectorAll('input[type="number"], input[type="range"]')]
            .filter(el => el.name && el.value !== '' && el.validity && (el.validity.rangeOverflow || el.validity.rangeUnderflow))
            .map(el => this._getElName(el));
    }

    /** Sets the out-of-range numbers (see _outOfRangeNames()) to '' in a data pool. */
    _blankOutOfRange(pool) {
        for (const name of this._outOfRangeNames()) blankField(pool, name);
        return pool;
    }

    // Validation messages/invalid styling stay hidden until the user actually
    // attempts to submit — mirrors native HTML5 constraint validation, which
    // only reports invalid fields on submit (or reportValidity()), never on
    // mere focus/blur of an untouched field.
    _isValidatedSilently() {
        const {shouldValidateSilently} = this.formConfig;
        return shouldValidateSilently && !this.isSubmissionAttempted;
    }

    // Reaction to any field's value actually changing (input/change — not
    // focus/blur). If a submit attempt is currently being reported (messages
    // shown / submit button blocked on error), editing ANY field drops back
    // to silent: all messages hide and the button re-enables immediately, so
    // the user isn't stuck behind full-form validity to try again. The next
    // submit click re-attempts and re-reports whatever is still invalid.
    _onFieldValueChanged() {
        if (!this.isSubmissionAttempted) {
            return;
        }

        this.isSubmissionAttempted = false;
        this._setSubmitBtnDisableState(false);
        this._performUiUpdate();
        // The error-message infoblock listens for 'oninput'/'onsubmit' and
        // reads event.detail.data.error — refresh it now instead of waiting
        // on the debounce so the message disappears immediately.
        this._dispatchEvent('oninput', {
            data: this._getDataForEvent(),
            uid: this.uid
        });
    }

    _onFormStateUpdated() {
        const {shouldDebug} = this.formConfig;

        if (this.hasAttribute('data-craftforms-pending')) {
            requestAnimationFrame(() => this.removeAttribute('data-craftforms-pending'));
        }

        this._resolveDataStore();
        this._applyDynamicAttrs();
        this._applyDateBounds();
        this._applyDOMVisibility();
        this._applyDOMDisability();
        this._applyDOMOptionVisibility();
        this._applySubmitBlockRules();
        this.formSteps?.refresh();

        this._dispatchDisableState();

        this._performCalculation();
        this.debouncedValidation();

        if (!isEmpty(this.changedErrorKeys)) {
            this.debouncedUIUpdate(this.changedErrorKeys);
        }

        this.changedErrorKeys = [];

        this._checkWatchedResourceBindings();

        if (shouldDebug) {
            this._emitDebug('state-update', {
                formData: this._getDataForEvent(),
                resolvedDataPool: { ...this.resolvedDataPool },
                transformationsState: { ...this.transformationsState },
                hiddenFields: [...this.hiddenFields],
                disabledFields: [...this.disabledFields],
            });
        }
    }

    _setsEqual(a, b) {
        if (a.size !== b.size) return false;
        for (const v of a) {
            if (!b.has(v)) return false;
        }
        return true;
    }

    _injectExternalMeta(key, value, triggerUpdate = true) {
        if (value !== null && value !== undefined) {
            this._externalMeta[key] = value;
        } else {
            delete this._externalMeta[key];
        }
        // Before the form has parsed its elements, just keep the value — the initial
        // _resolveDataStore() pass reads _externalMeta.
        if (triggerUpdate && this.formEl) {
            this._resolveDataStore();
            // Use debouncedValidation (dispatches 'oninput') rather than the raw
            // validation/UI calls — infoblocks/dynamic labels bound to {{field.*}} only
            // re-render off that event, so a bare external-meta injection (e.g. the
            // image-cropper's stripe/panel count) would otherwise never reach the page.
            this.debouncedValidation();
        }
    }

    /**
     * Date, time, date and time inputs: Earliest / Latest written as "today", "today+N"
     * or another field's name arrive as data-cf-date-min/max. Resolve them to native
     * min/max on every state update, so "To" follows "From" and a page served from
     * cache still starts at today. Mirrors Date_Field::resolve_bound() on the server.
     */
    _applyDateBounds() {
        if (!this.formEl) return;
        const inputs = this.formEl.querySelectorAll('input[data-cf-date-min], input[data-cf-date-max]');
        if (!inputs.length) return;

        const pad = (n) => String(n).padStart(2, '0');
        const coerce = (value, type) => {
            const v = String(value ?? '').trim();
            const date = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
            const dt = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(v);
            const time = /^\d{2}:\d{2}/.test(v) ? v.slice(0, 5) : null;
            if (type === 'date') return date || (dt ? dt[1] : null);
            if (type === 'datetime-local') return dt ? `${dt[1]}T${dt[2]}` : (date ? `${date}T00:00` : null);
            if (type === 'time') return time || (dt ? dt[2] : null);
            return null;
        };
        const resolve = (token, type) => {
            const t = String(token).trim();
            const today = /^today\s*(?:([+-])\s*(\d{1,4}))?$/i.exec(t);
            if (today) {
                if (type === 'time') return null;
                const d = new Date();
                d.setDate(d.getDate() + (today[1] === '-' ? -1 : 1) * Number(today[2] || 0));
                const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
                return type === 'date' ? iso : `${iso}T00:00`;
            }
            const other = this.formEl.querySelector(`[name="${CSS.escape(t)}"]`);
            const raw = this.resolvedDataPool?.[t] ?? (other ? other.value : null);
            return raw ? coerce(raw, type) : null;
        };

        inputs.forEach((input) => {
            ['min', 'max'].forEach((bound) => {
                const token = input.getAttribute(`data-cf-date-${bound}`);
                if (!token) return;
                const value = resolve(token, input.type);
                if (value) input.setAttribute(bound, value);
                else input.removeAttribute(bound);
            });
        });
    }

    /**
     * The data pool expressions and templates read: the form's values (numbers typed the
     * site's way read as numbers, as Formula_Evaluator::localized_number() reads them on
     * submit), values other components injected (_externalMeta) and the form's constants,
     * minus hidden and disabled fields. "form" namespace: injected values without their
     * leading underscore ({{form.booking_capacity}}); never submitted.
     */
    _buildFinalPool(hiddenFields, disabledFields) {
        const rawState = this._getterFormState();
        const fmt = this.dataset.numberFormat || 'dot_comma';
        const typed = Object.fromEntries(Object.entries(rawState).map(([k, v]) => [k, localizedNumber(v, fmt)]));
        const pool = Object.assign({}, typed, this._externalMeta, this.formConstants);
        pool.form = Object.fromEntries(
            Object.entries(this._externalMeta).map(([k, v]) => [k.startsWith('_') ? k.slice(1) : k, v])
        );
        for (const f of hiddenFields) omitField(pool, f);
        for (const f of disabledFields) omitField(pool, f);
        return this._blankOutOfRange(pool);
    }

    /** Rebuilds the data pool. The full version adds smart variables and Field Conditions. */
    _resolveDataStore() {
        this.hiddenFields = new Set();
        this.conditionHiddenFields = new Set();
        this.disabledFields = new Set();
        this.resolvedDataPool = this._buildFinalPool(this.hiddenFields, this.disabledFields);
        this.transformationsState = {};
    }

    _renderOptionAnnotations(eventData) {
        const { mustache, expressionLanguage } = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
        if (!mustache) return;
        // Mirror the full infoblock context so annotations resolve the same token
        // namespaces a dynamic label does (field / form / formatted / error /
        // transformations / price), not just a reduced subset.
        const context = {
            ...this.resolvedDataPool,
            form:            eventData?.form            ?? {},
            field:           eventData?.field           ?? {},
            transformations: eventData?.transformations ?? {},
            formatted:       eventData?.formatted       ?? {},
            error:           eventData?.error           ?? {},
            errors:          eventData?.errors          ?? [],
            price:           eventData?.price           ?? 0,
        };
        // A text with {{#if}} or {{tag|fallback}} waits for the conditional-text file
        // (it keeps its server-rendered wording meanwhile), then everything renders again.
        let waitForLogic = false;
        const withLogic = (tpl) => {
            if (!needsTemplateLogic(tpl)) return tpl;
            const logic = loadedTemplateLogic();
            if (!logic) {
                waitForLogic = true;
                return null;
            }
            return logic.renderTemplateLogic(tpl, context, expressionLanguage);
        };
        this.querySelectorAll('.cf-option-annotation[data-cf-template]').forEach(el => {
            try {
                const tpl = withLogic(el.dataset.cfTemplate);
                if (tpl === null) return;
                el.innerHTML = sanitizeBasicHtml(mustache.render(tpl, context));
            } catch (err) {
                if (process.env.NODE_ENV !== 'production') {
                    console.warn('[CraftForms] option annotation render failed:', el.dataset.cfTemplate, err);
                }
            }
        });

        // Templates of other blocks (PRO: Value Presets badges) in the same pass.
        this._renderExtraTemplates(context, withLogic);
        if (waitForLogic) {
            loadTemplateLogic().then(() => this.isConnected && this._renderOptionAnnotations(eventData), () => {});
        }
    }

    _performUiUpdate(keys = null) {
        // Clear stale invalid markers first, unconditionally — going silent
        // (e.g. the user just edited a field) must not leave last-known
        // invalid styling stuck on screen with nothing left to refresh it.
        (this.cachedFieldKeys.length ? this.cachedFieldKeys : Object.keys(this.fieldEls))
            .forEach((k) => {
                this._setValidationClass(this.fieldEls[k], '');
            });

        if (this._isValidatedSilently()) {
            // Before a submit attempt only the fields the visitor left with a wrong value.
            const errors = this._getFormErrors();
            this.revealedErrors.forEach((k) => {
                if (errors[k]) this._setValidationClass(this.fieldEls[k], errors[k]);
            });
            return;
        }

        const errors = this._getFormErrors();
        const scope = this.formSteps?.errorScope() || null;
        const errorKeys = Object.keys(errors).filter(k => !scope || scope.has(k));
        const affected = !isNil(keys) && is(Array, keys) ? keys : errorKeys;

        affected
            .filter(k => errorKeys.includes(k))
            .map((k) => {
                const el = this.fieldEls[k];
                const msg = errors[k];

                this._setValidationClass(el, msg);
            });
    }

    _setValidationClass(el, msg) {
        if (is(Node, el)) {
            const closesElToAttachError = el.closest('[data-attach-error-class]');
            const maybeSmartField = el.closest(`[data-name="${el.getAttribute('name')}"]`);
            const properEl = !isNil(closesElToAttachError)
                ? closesElToAttachError
                : !isNil(maybeSmartField) ? maybeSmartField : el;
            const action = isEmpty(msg) ? 'remove' : 'add';

            properEl.classList[action]('invalid');
        } else if (is(Object, el)) {
            Object.values(el).forEach(elem => this._setValidationClass(elem, msg));
        }
    }


    _performFormSubmit() {
        const {shouldSubmitAsFormData, submitMethod, requestCfg, shouldDebug} = this.formConfig;

        // Check spam score before proceeding
        const spamResult = this._calculateSpamScore();
        const SPAM_THRESHOLD = 50; // Block if score >= 50

        if (spamResult.score >= SPAM_THRESHOLD) {
            if (shouldDebug) {
                this._emitDebug('spam-blocked', { score: spamResult.score, threshold: SPAM_THRESHOLD, breakdown: spamResult.breakdown });
            }

            // Show error notification or alert fallback
            const spamMessage = 'Spam submission detected.';
            if (this.notifications.length > 0) {
                this._showNotification(this.notifications[0], spamMessage, 'alert');
            } else {
                alert(spamMessage);
            }

            // Dispatch spam-detected event for custom handling
            this._dispatchEvent('spam-detected', {
                score: spamResult.score,
                breakdown: spamResult.breakdown,
                signals: spamResult.signals,
                uid: this.uid
            });

            return false; // Block submission
        }

        let data = this.getFormData();
        const shouldDisable = this._maybeSubmissionIsDisabled(data);

        if (shouldDisable) {
            return;
        }

        this._syncRepeaterFiles();
        const hasFiles = Object.values(this.pendingFiles).some(
            v => v instanceof File || (Array.isArray(v) && v.length > 0)
        );

        if (hasFiles || shouldSubmitAsFormData) {
            const formData = this._buildMultipartBody(data, this.pendingFiles);
            data = formData;
        }

        data = this._attachEssentials(data);

        if (shouldDebug) {
            this._emitDebug('submit-data', {
                alreadySubmitting: this.isSubmitting,
                data: data instanceof FormData ? [...data.entries()] : data,
            });
        }

        if (this.sfAction && this.sfName && !this.isSubmitting) {
            this._setSubmitBtnProcessingState();
            let method = 'post';

            if (['post', 'get', 'delete', 'put', 'request', 'head', 'options', 'patch'].includes(submitMethod)) {
                method = submitMethod;
            }

            const cfg = this._withRestNonce(requestCfg);

            // An old token is refused once with code cf_form_token (12 hours, or a
            // site whose salts changed), an expired page nonce with cf_nonce (a tab left
            // open for a day): fetch a new token, which brings a new nonce, and send again.
            const send = (retried) => this._withSpamChecks(data)
                .then(body => this._withTurnstile(body))
                .then(body => this._callApi(this.sfAction, method, body, cfg))
                .catch((err) => {
                    const code = err?.response?.data?.data?.code;
                    if (!retried && (code === 'cf_form_token' || code === 'cf_nonce')) {
                        this._formTokenPromise = null;
                        return send(true);
                    }
                    throw err;
                });

            const sent = send(false);
            // A Turnstile token is good for one submission, whatever the answer was.
            sent.then(() => this._resetTurnstile(), () => this._resetTurnstile());
            // So is the form token once a submission is accepted: get the next one now,
            // so a second submission (another booking, "send another") doesn't wait.
            sent.then((r) => {
                if (!r?.data?.success) return;
                this._formTokenPromise = null;
                if (this.isConnected) this._fetchFormToken();
            }, () => {});
            sent
                .then((r) => { // fulfillment callback
                        const status = pathOr(0, ['status'], r);
                        const data = pathOr({}, ['data'], r);

                        if (shouldDebug) {
                            this._emitDebug('response', { status, data });
                        }

                        const resp = this._formatResponseData({status: status, ...data});

                        // Abandoned-form capture: this visit converted, so stop
                        // beaconing drafts for it. The server has already dropped the
                        // draft row saved under this session token (promoted in place
                        // by Save Submission, or purged) — without this the pending
                        // idle timer, or the post-submit reset, would immediately
                        // re-create one for a lead that just submitted.
                        if (this.dataset.abandonedAction && pathOr(false, ['success'], resp)) {
                            this._abandonedSubmitted = true;
                            clearTimeout(this._abandonedIdleTimer);
                        }

                        // data-enable-reset-after-submit
                        const shouldReset = this.formConfig.shouldResetAfterSubmit;
                        // Skip reset when the response will immediately navigate the user away
                        // (Stripe checkout, post-submit redirect) — avoids visible field flicker
                        const willRedirect = this._isRedirectResponse(resp);

                        // A redirecting response keeps the payment lock on: the page is
                        // leaving, and an unlocked button would start a new payment in
                        // the meantime. The spent payment reference goes either way.
                        if (willRedirect) {
                            this._dropPaymentData();
                        } else {
                            this._releasePaymentLock(pathOr(false, ['success'], resp));
                        }

                        if (shouldReset && !willRedirect && this.fieldEls) {
                            this._resetFieldsAfterSubmit();
                        }
                        this._processResponse(resp);
                    },
                    (r) => { // rejection callback
                        const code = pathOr('', ['code'], r);
                        const status = pathOr(0, ['response', 'status'], r);
                        const data = pathOr({}, ['response', 'data'], r);

                        if (shouldDebug) {
                            this._emitDebug('response-error', { code: code || null, status, data });
                        }

                        // Rejected (hold voided server-side): keep the buyer's card for a retry.
                        this._releasePaymentLock(false);

                        const resp = this._formatResponseData({status: status, ...data});
                        this._processResponse(resp);
                    })
                .catch((err) => {
                    console.error(err);
                });
        }
    }

    _calculateSpamScore() {
        const timeSpent = Date.now() - this.spamSignals.formStartTime;
        let score = 0;
        const breakdown = {};

        // No mouse movement: +20 points (bots don't move mouse)
        if (!this.spamSignals.mouseMovement) {
            score += 20;
            breakdown.noMouseMovement = 20;
        }

        // Hover over the submit button or a touch tap proves intentional human interaction.
        // When confirmed, skip the focus/keystroke penalties — a default-value form is a
        // legitimate case where a user reads pre-filled data and clicks submit without typing.
        const humanInteraction = this.spamSignals.submitButtonHovered || this.spamSignals.touchInteraction;

        // No focus events: +25 points (bots don't focus fields naturally)
        if (this.spamSignals.focusEvents === 0 && !humanInteraction) {
            score += 25;
            breakdown.noFocusEvents = 25;
        }

        // No keystrokes and no paste: +20 points (data injected programmatically)
        if (this.spamSignals.keystrokes === 0 && !this.spamSignals.pasteDetected && !humanInteraction) {
            score += 20;
            breakdown.noKeystrokes = 20;
        }

        // Submitted before the form was rendered (< 150ms): +30 points
        if (!this.spamSignals.formRendered) {
            score += 30;
            breakdown.preRenderSubmit = 30;
        }

        // Very fast submission (< 3 seconds): +15 points
        if (timeSpent < 3000) {
            score += 15;
            breakdown.tooFast = 15;
        } else if (timeSpent < 5000) {
            // Moderately fast (< 5 seconds): +8 points
            score += 8;
            breakdown.moderatelyFast = 8;
        }

        // Autofill suspected (many input changes with few keystrokes): +10 points
        const inputChangesCount = this.spamSignals.inputChanges.size;
        if (inputChangesCount > 2 && this.spamSignals.keystrokes < inputChangesCount) {
            score += 10;
            breakdown.autofillSuspected = 10;
        }

        // All fields were pasted: +10 points
        const totalFields = Object.keys(this.fieldEls).length;
        if (this.spamSignals.pasteDetected && this.spamSignals.keystrokes === 0 && totalFields > 0) {
            score += 10;
            breakdown.pasteOnly = 10;
        }

        return {
            score: Math.min(score, 100),
            breakdown,
            signals: {
                mouseMovement: this.spamSignals.mouseMovement,
                submitButtonHovered: this.spamSignals.submitButtonHovered,
                touchInteraction: this.spamSignals.touchInteraction,
                focusEvents: this.spamSignals.focusEvents,
                keystrokes: this.spamSignals.keystrokes,
                timeSpent: timeSpent,
                inputChanges: inputChangesCount,
                pasteDetected: this.spamSignals.pasteDetected,
                formRendered: this.spamSignals.formRendered,
            }
        };
    }

    _attachEssentials(data) {
        const spamResult = this._calculateSpamScore();

        if (this.formConfig.shouldDebug) {
            this._emitDebug('spam-score', { score: spamResult.score, breakdown: spamResult.breakdown, signals: spamResult.signals });
        }

        // Attach nonce: read from data-nonce attribute (set by PHP) with fallback
        // to a hidden input [name="_nonce"] inside the form element.
        const nonce = this.dataset?.nonce
            || this.querySelector?.('[name="_nonce"]')?.value
            || '';

        if (nonce) {
            if (data instanceof FormData) {
                data.append('_nonce', nonce);
            } else {
                data = { ...data, _nonce: nonce };
            }
        }

        // The language the form was shown in (data-locale, set by Form_Block):
        // stored with the submission and used by emails set to "Submitter's language".
        const locale = this.dataset?.locale || '';
        if (locale) {
            if (data instanceof FormData) {
                data.append('_locale', locale);
            } else {
                data = { ...data, _locale: locale };
            }
        }

        // Where the visitor came from: UTM tags, an ad click id and the referrer of the
        // page they are on, read now; nothing is kept in the browser (Submission_Origin).
        const origin = this._originPayload();
        if (origin) {
            if (data instanceof FormData) {
                data.append('_cf_origin', origin);
            } else {
                data = { ...data, _cf_origin: origin };
            }
        }

        // Abandoned-form capture: carry the same session token used for draft
        // beacons so Save_Submission_Action can promote the matching draft in
        // place instead of creating a second row for this lead journey.
        if (this.dataset.abandonedAction) {
            const sessionToken = this._getOrCreateSessionToken();
            if (sessionToken) {
                if (data instanceof FormData) {
                    data.append('_cf_session_token', sessionToken);
                } else {
                    data = { ...data, _cf_session_token: sessionToken };
                }
            }
        }

        return data;
    }

    _formatResponseData(data) {
        const {formatResponseData} = this.formConfig;

        if (!isEmpty(formatResponseData) && !isNil(formatResponseData)) {
            const {expressionLanguage} = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);

            return Object.keys(formatResponseData).reduce((acc, cur) => {
                const rule = formatResponseData[cur];

                try {
                    const scope = this._prepareForExpr(data, rule, null);
                    acc[cur] = expressionLanguage.evaluate(rule, scope);
                } catch (e) {
                    console.log(`${COMPONENT_NAME} @ Error in formatting response data`);
                    acc[cur] = '';
                }
                return acc;
            }, {});
        } else {
            return data;
        }
    }

    _isRedirectResponse(resp) {
        const redirectUrl = pathOr(null, ['redirect'], resp);
        return !isNil(redirectUrl) && !isEmpty(redirectUrl);
    }

    // Resolves {{fieldName}} / {{field.fieldName}} / {{form.someVar}} tokens in the
    // configured Redirect URL against resolvedDataPool (same pool used for validation
    // messages and infoblocks), URL-encoding each resolved value so submitted data can't
    // break the URL structure or redirect off-origin.
    _resolveRedirectUrl(template) {
        const { mustache } = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
        if (!mustache) return template;
        try {
            return mustache.render(template, {
                ...this.resolvedDataPool,
                field: this.resolvedDataPool,
            }, undefined, { escape: encodeURIComponent });
        } catch (e) {
            return template;
        }
    }

    /**
     * A Deliver File action's file ({ url, name } in the response): start the
     * download. Same-origin files honour `download`; elsewhere the browser opens
     * the file, which is still the file. Dispatches `file-delivered` (window: `craftforms-form-file-delivered`).
     */
    _startDownload(download) {
        const url = pathOr('', ['url'], download);
        if (!is(String, url) || isEmpty(url)) return;
        try {
            const target = new URL(url, window.location.href);
            if (!['http:', 'https:'].includes(target.protocol)) return;
            const link = document.createElement('a');
            link.href = target.href;
            link.download = pathOr('', ['name'], download) || '';
            link.rel = 'noopener';
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            link.remove();
            this._dispatchEvent('file-delivered', { url: target.href, uid: this.uid });
        } catch (e) {
            // A malformed address: the confirmation's {{file.url}} link still works.
        }
    }

    _processResponse(resp) {
        // Handle all redirects (payment gateway and form-level) — must be checked first
        const redirectUrl = pathOr(null, ['redirect'], resp);
        if (!isNil(redirectUrl) && !isEmpty(redirectUrl)) {
            const orderToken = pathOr(null, ['order_token'], resp);
            // Stripe Checkout URLs are opaque and not user-configured — only the
            // form-level redirect (from the Redirect URL setting) may contain merge tags.
            const resolvedRedirectUrl = isNil(orderToken)
                ? this._resolveRedirectUrl(redirectUrl)
                : redirectUrl;

            if (!isNil(orderToken)) {
                // Payment redirect (Stripe Checkout) — dispatch payment-specific events
                this._dispatchEvent('craftforms-payment-initiated', {
                    url: resolvedRedirectUrl,
                    uid: this.uid,
                    data: resp,
                });
                this._dispatchEvent('craftforms-order-created', {
                    order_token: orderToken,
                    uid: this.uid,
                });
            } else {
                // Generic form redirect (post-submit redirect setting)
                this._dispatchEvent('craftforms-redirect', {
                    url: resolvedRedirectUrl,
                    uid: this.uid,
                    data: resp,
                });
            }

            // Show a brief in-page message if a notification block is present
            const notiEl = pathOr(null, [0], this.notifications);
            const defaultMsg = !isNil(orderToken) ? 'Redirecting to payment…' : 'Redirecting…';
            const redirectMsg = pathOr(defaultMsg, ['message'], resp);
            if (!isNil(notiEl)) {
                this._showNotification(notiEl, redirectMsg, 'success');
            }

            // Before navigating away — the page (and its tags) won't be around afterwards.
            this._pushAnalytics(true, resp);

            // Navigate after a brief pause so the notification renders
            setTimeout(() => { window.location.href = resolvedRedirectUrl; }, 600);
            return; // Do not continue response processing
        }

        const {statusMessages, shouldDebug} = this.formConfig;
        const successMsgCoded = pathOr(null, ['success'], statusMessages);
        const errorMsgCoded = pathOr(null, ['error'], statusMessages);
        const noti = pathOr(null, [0], this.notifications);
        const keyData = pathOr(null, ['data'], resp);
        const successMsg = !isNil(keyData)
            ? pathOr(successMsgCoded, ['data', 'successMsg'], resp)
            : pathOr(successMsgCoded, ['successMsg'], resp);
        const errorMsg = !isNil(keyData) ?
            pathOr(errorMsgCoded, ['data', 'errorMsg'], resp) :
            pathOr(errorMsgCoded, ['errorMsg'], resp);
        const success = pathOr(false, ['success'], resp);
        let event = '';

        // Custom messages set directly on the notification block element
        const customSuccessMsg = noti?.dataset?.successMessage || null;
        const customFailMsg    = noti?.dataset?.failMessage    || null;

        // Specific error types (booking unavailability, stock) bypass the custom fail message
        const errorType = pathOr(null, ['data', 'errorType'], resp) || pathOr(null, ['errorType'], resp);
        const isSpecificError = !isNil(errorType) && ['booking_unavailable', 'out_of_stock', 'account_exists', 'field_check'].includes(errorType);

        // Closed, full or already sent (2.6.3): the form gives way to the message.
        if (!success && AVAILABILITY_ERRORS.includes(errorType)) {
            clearTimeout(this._availabilityTimer);
            this._showAvailabilityNotice(isEmpty(errorMsg) ? 'Error' : String(errorMsg), errorType.replace('form_', ''));
            this._pushAnalytics(false, resp);
            this._dispatchEvent('onfail', { data: resp, uid: this.uid });
            this._dispatchEvent('response', { data: resp, uid: this.uid });
            this._setSubmitBtnProcessingState(false);
            return;
        }

        // Errors the server found on a field (an account that already exists): shown on
        // that field like the browser's own, until its value changes.
        const fieldErrors = pathOr(null, ['data', 'fieldErrors'], resp);
        if (!success && fieldErrors && typeof fieldErrors === 'object') {
            this.serverFieldErrors = {};
            Object.keys(fieldErrors).forEach((name) => {
                this.serverFieldErrors[name] = { msg: String(fieldErrors[name]), value: String(this.formState?.[name] ?? '') };
            });
            this.isSubmissionAttempted = true;
            this._performValidationStateUpdate();
            this._performUiUpdate(Object.keys(fieldErrors));
            this._dispatchEvent('onsubmit', { data: this._getDataForEvent(), uid: this.uid });
        }

        if (shouldDebug) {
            this._emitDebug('response-processed', {
                success,
                errorType,
                successMsg,
                errorMsg,
                customSuccessMsg,
                customFailMsg,
                notificationCount: this.notifications.length,
            });
        }

        const confirmationHtml = pathOr(null, ['data', 'confirmation'], resp);
        let confirmationEl = this.formEl?.querySelector('[data-cf-confirmation]');
        // A message the server wrote for a form without a Confirmation block (how to
        // pay an order paid offline): give it a place to show.
        if (success && is(String, confirmationHtml) && !confirmationEl && this.formEl) {
            confirmationEl = document.createElement('div');
            confirmationEl.setAttribute('data-cf-confirmation', '');
            confirmationEl.setAttribute('tabindex', '-1');
            confirmationEl.setAttribute('role', 'status');
            confirmationEl.className = 'cf-confirmation';
            confirmationEl.hidden = true;
            this.formEl.appendChild(confirmationEl);
        }

        this._showFallbackError('');
        if (success) {
            this._startDownload(pathOr(null, ['data', 'download'], resp));
            if (is(String, confirmationHtml) && confirmationEl) {
                // The message replaces the form, so no success toast on top of it.
                this._showConfirmation(confirmationEl, confirmationHtml);
            } else if (!isNil(noti)) {
                const sMsg = customSuccessMsg || (isEmpty(successMsg) ? 'Success!' : successMsg);
                this._showNotification(noti, sMsg, 'success');
            }
            event = 'onsuccess';
        } else {
            if (!isNil(noti)) {
                const errMsg = isSpecificError
                    ? (isEmpty(errorMsg) ? 'Error' : errorMsg)
                    : (customFailMsg || (isEmpty(errorMsg) ? 'Error' : errorMsg));
                this._showNotification(noti, errMsg, 'alert');
            } else {
                this._showFallbackError(isEmpty(errorMsg) ? (customFailMsg || 'Error') : errorMsg);
            }
            event = 'onfail';
        }

        if (shouldDebug) {
            this._emitDebug('response-final', { event, resp });
        }

        this._pushAnalytics(success, resp);

        this._dispatchEvent(`${event}`, {
            data: resp,
            uid: this.uid
        });
        this._dispatchEvent('response', {
            data: resp,
            uid: this.uid
        });

        this._setSubmitBtnProcessingState(false);
    }

    /**
     * Analytics on submit (free, on by default — Settings in the form's Analytics panel):
     *  - pushes `{ event: '<name>', form_id, form_name, submission_id, value, currency }`
     *    to window.dataLayer, for a Google Tag Manager "Custom Event" trigger;
     *  - when gtag.js is on the page (GA4 tag, Site Kit) also sends the GA4 event
     *    directly with the same parameters, so no GTM is needed.
     * Failures push `<name>_error` to the dataLayer only. Field values are included
     * only if the author opted in (they are personal data).
     */
    _pushAnalytics(success, resp) {
        const eventName = this.dataset.analyticsEvent;
        if (!eventName) return;
        try {
            const submissionId = parseInt(pathOr(pathOr(0, ['submission_id'], resp), ['data', 'submission_id'], resp), 10) || undefined;
            const price = parseFloat(this.formPriceCalc);
            const params = {
                form_id: parseInt(this.dataset.formId, 10) || undefined,
                form_name: this.dataset.formName || undefined,
                form_key: this.sfName || undefined,
                submission_id: submissionId,
            };
            if (price > 0) {
                params.value = Math.round(price * 100) / 100;
                if (this.dataset.currency) params.currency = this.dataset.currency;
            }
            if (this.dataset.analyticsFields === '1') {
                params.fields = this._analyticsFieldValues();
            }
            Object.keys(params).forEach(k => params[k] === undefined && delete params[k]);

            window.dataLayer = window.dataLayer || [];
            if (!success) {
                window.dataLayer.push({ event: `${eventName}_error`, ...params });
                return;
            }
            window.dataLayer.push({ event: eventName, ...params });
            if (this.dataset.analyticsGtag === '1' && typeof window.gtag === 'function') {
                const { fields, ...gaParams } = params; // GA4 params are flat
                window.gtag('event', eventName, gaParams);
            }
        } catch (e) {
            // Analytics must never break a submission.
            if (this.formConfig?.shouldDebug) console.warn('CraftForms analytics:', e);
        }
    }

    /** Submitted values by field name (only when the author opted in to sharing them). */
    _analyticsFieldValues() {
        const out = {};
        Object.entries(this.formState || {}).forEach(([name, value]) => {
            if (!name || name.startsWith('_')) return;
            out[name] = Array.isArray(value) ? value.join(', ') : (value && typeof value === 'object' ? JSON.stringify(value) : value);
        });
        return out;
    }

    _setSubmitBtnProcessingState(state = true) {
        if (state) {
            this.submitBtn.forEach(el => el.classList.add('processing'));
            this.isSubmitting = true;
        } else {
            this.submitBtn.forEach(el => el.classList.remove('processing'));
            this.isSubmitting = false;
        }
    }

    /**
     * A refused submission on a form without a Notification block (2.5.6): the server's
     * message goes just above the submit button. Before, nothing showed and the button
     * looked dead ("I click and nothing happens"), e.g. a booking refused as no longer
     * available. An empty message removes it.
     */
    _showFallbackError(message) {
        if (!this.formEl) return;
        let el = this.formEl.querySelector(':scope .cf-submit-error');
        if (!message) {
            if (el) el.remove();
            return;
        }
        if (!el) {
            el = document.createElement('p');
            el.className = 'cf-submit-error';
            el.setAttribute('role', 'alert');
            el.style.cssText = 'color:#cc1818;margin:0 0 .75em;';
            const btn = (this.submitBtn || []).find(b => b && b.isConnected && !b.hidden) || (this.submitBtn || [])[0];
            // Before the button's own block, so a row of buttons keeps its layout.
            let anchor = btn || null;
            while (anchor && anchor.parentElement && anchor.parentElement !== this.formEl
                && anchor.parentElement.children.length === 1) {
                anchor = anchor.parentElement;
            }
            if (anchor && anchor.parentNode) {
                anchor.parentNode.insertBefore(el, anchor);
            } else {
                this.formEl.appendChild(el);
            }
        }
        el.textContent = message;
    }

    _showNotification(noti, message, type) {
        if (!noti || !message) {
            console.error(`${COMPONENT_NAME}: no notification element or message to show`);
            return;
        }

        if (typeof noti.show === 'function') {
            noti.show(message, type);
        } else {
            console.warn(`${COMPONENT_NAME}: Notification element does not have a show method`);
        }
    }

    _setSubmitBtnDisableState(state = true) {
        // An extension may hold the button disabled (PRO: a payment in flight, a block rule).
        if (!state && this._submitBtnHeld()) return;

        state ?
            this.submitBtn.forEach(el => el.setAttribute('disabled', state)) :
            this.submitBtn.forEach(el => el.removeAttribute('disabled'));
    }

    /** Empty the form after a successful submit (also used by "Submit another response"). */
    _resetFieldsAfterSubmit() {
        this.isSubmissionAttempted = false;

        // The submit attempt flagged every control as user-interacted, so
        // once emptied below the required ones matched :user-invalid and
        // their labels turned red under the success message. Only a real
        // form reset clears that flag (and fires our 'reset' listener,
        // which drops [data-cf-touched]); the loop then writes the
        // initial values back over the reset's attribute defaults.
        const formEl = this.querySelector('form');
        if (formEl) {
            formEl.reset();
        }

        Object.keys(this.fieldEls)
            .filter(k => !k.startsWith('_'))
            .map(k => {
                // Restore to initial DOM-rendered value so static fields
                // (e.g. PHP-injected hidden inputs) keep their server value
                const initial = pathOr(undefined, [k], this.initialFieldValues);
                this._setterFormState(k, initial !== undefined ? initial : '');
            });

        this.pendingFiles = {};
        this.formSteps?.reset();
        // Repeaters back to their starting rows; each re-scan then drops the old rows.
        this.querySelectorAll(`${TAG_PREFIX.toLowerCase()}-repeater`).forEach(rep => rep.reset?.());
        this.querySelectorAll('.craftforms-file-preview-list').forEach(list => {
            list.innerHTML = '';
            list.setAttribute('hidden', '');
        });
    }

    /**
     * Confirmation block: the server renders the message after the submit and
     * sends it in the response. Shown in place of the form's contents (they're
     * hidden, not removed), focused for screen readers.
     */
    _showConfirmation(el, html) {
        el.innerHTML = html;
        // Not formEl.children: a form exposes each named field as a property,
        // so a field named "children" (a booking form's guests) replaces it.
        this._hiddenByConfirmation = Array.from(this.formEl.querySelectorAll(':scope > *')).filter(child => child !== el && !child.hidden);
        this._hiddenByConfirmation.forEach((child) => { child.hidden = true; });
        el.hidden = false;
        el.querySelector('[data-cf-again]')?.addEventListener('click', () => this._hideConfirmation(el), { once: true });
        const top = el.getBoundingClientRect().top;
        if (top < 0 || top > window.innerHeight) {
            const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
        }
        el.focus({ preventScroll: true });
        this._dispatchEvent('confirmation', { uid: this.uid });
    }

    /**
     * Back from a hosted payment on this page: the server already put the stored
     * confirmation in place (After_Submit::returned_confirmation()). Show it the
     * same way as after a plain submit, and drop ?cf_order from the address so a
     * reload brings the form back.
     */
    _initReturnedConfirmation() {
        if (!this.hasAttribute('data-cf-confirmed') || !this.formEl) return;
        this.removeAttribute('data-cf-confirmed');
        const el = this.formEl.querySelector('[data-cf-confirmation]');
        if (!el) return;
        this._showConfirmation(el, el.innerHTML);
        try {
            const url = new URL(window.location.href);
            if (url.searchParams.has('cf_order')) {
                url.searchParams.delete('cf_order');
                window.history.replaceState(window.history.state, '', url.toString());
            }
        } catch (e) {
            // Old browser without URL(): the address keeps the token, nothing else changes.
        }
    }

    /** "Submit another response": the form back, empty, at its first step. */
    _hideConfirmation(el) {
        (this._hiddenByConfirmation || []).forEach((child) => { child.hidden = false; });
        this._hiddenByConfirmation = [];
        el.hidden = true;
        el.innerHTML = '';
        this._resetFieldsAfterSubmit();
        this.formSteps?.reset();
        const first = [...this.formEl.querySelectorAll('input, textarea, select')]
            .find(input => input.type !== 'hidden' && !input.disabled && !input.closest('[hidden]'));
        first?.focus();
    }

    /**
     * Multi-step forms: a craftforms/steps block inside the form switches the
     * form to one step at a time (see shared/form-steps.js). In the block editor
     * the steps render without [data-cf-steps], so they all stay visible there.
     */
    _initSteps() {
        if (this.formSteps) {
            this.formSteps.destroy();
            this.formSteps = null;
        }
        const rootEl = this.formEl ? this.formEl.querySelector('[data-cf-steps]') : null;
        if (!rootEl) {
            this._stepsLoading = false;
            return;
        }
        if (this._formStepsClass()) {
            this._startSteps(rootEl);
            return;
        }
        // Until the step code arrives, steps 2+ stay hidden (the PHP render hides
        // them) and Enter must not submit the whole form (see _formElSubmit).
        this._stepsLoading = true;
        this._loadFormSteps().then(() => {
            if (!this.isConnected || this.formSteps || !this.formEl?.contains(rootEl)) return;
            this._stepsLoading = false;
            this._startSteps(rootEl);
            // Formulas and visibility leave out fields on steps the answers skip.
            this._onFormStateUpdated();
        }, (e) => {
            this._stepsLoading = false;
            console.error(`${COMPONENT_NAME}: could not load the multi-step script.`, e);
        });
    }

    _startSteps(rootEl) {
        const Steps = this._formStepsClass();
        this.formSteps = new Steps(this, rootEl);
        // Funnel start: the first step is shown without a step change.
        const path = this.formSteps.path();
        const first = this.formSteps.steps[0];
        this._pushStepAnalytics({
            index: 0,
            previous: null,
            stepId: first?.dataset.cfStep || '',
            label: first?.dataset.stepLabel || '',
            position: 1,
            total: path.length,
        });
    }

    /**
     * Analytics for multi-step forms, when the form's Google Analytics / GTM
     * tracking is on: `craftforms_step_view` on every step shown (funnel
     * reports: where visitors stop), with the step's id, label, number and the
     * total for the visitor's path.
     */
    _pushStepAnalytics(detail) {
        if (!this.dataset.analyticsEvent) return;
        try {
            const params = {
                form_id: parseInt(this.dataset.formId, 10) || undefined,
                form_name: this.dataset.formName || undefined,
                form_key: this.sfName || undefined,
                step_id: detail.stepId || undefined,
                step_label: detail.label || undefined,
                step_number: detail.position,
                step_total: detail.total,
            };
            Object.keys(params).forEach(k => params[k] === undefined && delete params[k]);
            const event = `${EVENT_PREFIX}_step_view`;
            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push({ event, ...params });
            if (this.dataset.analyticsGtag === '1' && typeof window.gtag === 'function') {
                window.gtag('event', event, params);
            }
        } catch (e) {
            if (this.formConfig?.shouldDebug) console.warn('CraftForms analytics:', e);
        }
    }

    /** Next was blocked by errors on the current step: show them, focus the first. */
    _reportStepErrors(errorKeys) {
        this.isSubmissionAttempted = true;
        this._performUiUpdate();
        this._dispatchEvent('oninput', {
            data: this._getDataForEvent(),
            uid: this.uid
        });
        this._revealFirstInvalidField(errorKeys);
    }

    _onStepChange(detail) {
        // Messages from the step just left shouldn't follow the visitor.
        // A failed submit moving to its first error keeps reporting, though.
        if (detail.previous !== detail.index && !this.formSteps?.attemptAll) {
            this.isSubmissionAttempted = false;
            this._performUiUpdate();
        }
        this._dispatchEvent('stepchange', { ...detail, uid: this.uid });
        if (detail.previous !== detail.index) {
            this._pushStepAnalytics(detail);
        }
        if (this.formConfig?.shouldDebug) {
            this._emitDebug('step', detail);
        }
    }

    /**
     * Server-side spam checks (see Submission_Controller::check_spam_signals()):
     *
     * - a honeypot field, kept out of sight and out of the form's data; people
     *   never fill it, form-filling bots often do;
     * - a signed token from form-token/<key>, fetched once the form is in view (or
     *   gets the focus), so pages nobody scrolls to cost no request. The server
     *   wants it a few seconds old; _withSpamChecks() waits out what's left.
     * - a proof-of-work puzzle that comes with the token, solved in a Web Worker
     *   while the visitor types (shared/proof-of-work.js), sent as `_cf_pow`.
     *   A token is good for one accepted submission; the next one gets a new one.
     *
     * For a form posting to this site, and for an embed on another website (the
     * embed marks the form with data-embed-key): it fetches its token from the form's
     * site. A form posting cross-origin without an embed (a hand-made page) sends
     * none; the form's external-submission settings decide for it.
     */
    _initSpamChecks() {
        if (!this.formEl || this._honeypotEl) return;
        const trap = document.createElement('div');
        trap.setAttribute('aria-hidden', 'true');
        trap.style.cssText = 'position:absolute!important;left:-10000px!important;width:1px!important;height:1px!important;overflow:hidden!important';
        const input = document.createElement('input');
        input.type = 'text';
        input.tabIndex = -1;
        input.autocomplete = 'off';
        input.setAttribute('aria-label', 'Leave empty');
        trap.appendChild(input);
        this.formEl.appendChild(trap);
        this._honeypotEl = input;

        if (!this._formTokenUrl()) return;
        const start = () => {
            this._formTokenObserver?.disconnect();
            this._fetchFormToken();
        };
        if ('IntersectionObserver' in window) {
            this._formTokenObserver = new IntersectionObserver((entries) => {
                if (entries.some(e => e.isIntersecting)) start();
            });
            this._formTokenObserver.observe(this);
        } else {
            start();
        }
        this.addEventListener('focusin', start, { once: true });
    }

    /** form-token/<key> next to the form's submit URL: on this site, or for our embed. */
    _formTokenUrl() {
        const action = this.sfAction || '';
        if (!/(\/|%2F)submit(\/|%2F)/i.test(action)) return '';
        try {
            const url = new URL(action.replace(/(\/|%2F)submit(\/|%2F)/i, '$1form-token$2'), window.location.href);
            return url.origin === window.location.origin || this.dataset.embedKey ? url.toString() : '';
        } catch (e) {
            return '';
        }
    }

    _fetchFormToken() {
        if (this._formTokenPromise) return this._formTokenPromise;
        const url = this._formTokenUrl();
        if (!url) return Promise.resolve(null);
        // On this site the REST nonce signs a logged-in visitor in, so the page nonce
        // that comes back is minted for them (as the one in the HTML was). Not for an
        // embed on another website: a custom header there would need a CORS preflight.
        let sameOrigin = false;
        try { sameOrigin = new URL(url).origin === window.location.origin; } catch (e) { /* bad URL */ }
        const opts = { credentials: 'same-origin', cache: 'no-store' };
        const promise = fetchWithRestFallback(url, sameOrigin ? this._withRestNonce(opts) : opts)
            .then(r => (r.ok ? r.json() : null))
            .then(d => (d && d.token ? {
                token: d.token,
                // A fresh page nonce: the one in the HTML may come from a cached page
                // older than the nonce's 12–24 hours (FlyingPress, WP Rocket, a CDN…).
                // Kept on data-nonce, so drafts (abandoned-form capture) use it as well.
                nonce: (typeof d.nonce === 'string' && d.nonce && this.dataset)
                    ? (this.dataset.nonce = d.nonce)
                    : '',
                wait: Number(d.wait) || 0,
                at: Date.now(),
                // Starts now, so the answer is usually ready long before the visitor is.
                pow: d.pow ? solvePow(d.pow) : null,
            } : null))
            .catch(() => null);
        this._formTokenPromise = promise;
        // A failed fetch is tried again at submit.
        promise.then((t) => { if (!t && this._formTokenPromise === promise) this._formTokenPromise = null; });
        return promise;
    }

    /** The request body with the honeypot and the token, once the token is old enough. */
    _withSpamChecks(data) {
        const set = (body, key, value) => {
            if (body instanceof FormData) {
                body.set(key, value);
                return body;
            }
            return { ...body, [key]: value };
        };
        const trapped = this._honeypotEl?.value || '';
        let body = trapped ? set(data, '_cf_hp', trapped) : data;
        if (!this._formTokenUrl()) return Promise.resolve(body);
        return this._fetchFormToken().then((t) => {
            if (!t) return body;
            body = set(body, '_cf_token', t.token);
            if (t.nonce) body = set(body, '_nonce', t.nonce);
            return Promise.resolve(t.pow).then((answer) => {
                if (answer !== null && answer !== undefined) body = set(body, '_cf_pow', String(answer));
                const left = t.at + t.wait * 1000 + 250 - Date.now();
                return left > 0 ? new Promise(resolve => setTimeout(() => resolve(body), left)) : body;
            });
        });
    }

    /**
     * Cloudflare Turnstile (data-turnstile = the site key; see includes/class-turnstile.php).
     * The widget goes just above the submit button and loads when it comes into view,
     * so a long page or a later step costs nothing until the visitor gets there. Its
     * token is sent as `_cf_turnstile`; the server asks Cloudflare about it.
     */
    _initTurnstile() {
        const siteKey = this.dataset.turnstile;
        if (!siteKey || !this.formEl || this._turnstileBox) return;
        const box = document.createElement('div');
        box.className = 'cf-turnstile';
        let anchor = (this.submitBtn || [])[0] || null;
        // Out of a row of buttons (Back + Send), so the widget gets a line of its own.
        while (anchor && anchor.parentElement && anchor.parentElement !== this.formEl) {
            const cs = window.getComputedStyle(anchor.parentElement);
            const row = (cs.display.includes('flex') && !cs.flexDirection.startsWith('column')) || cs.display.includes('grid');
            if (!row) break;
            anchor = anchor.parentElement;
        }
        if (anchor && anchor.parentNode) {
            anchor.parentNode.insertBefore(box, anchor);
        } else {
            this.formEl.appendChild(box);
        }
        this._turnstileBox = box;
        this._turnstileToken = '';
        this._turnstileWaiters = [];
        if ('IntersectionObserver' in window) {
            this._turnstileObserver = new IntersectionObserver((entries) => {
                if (entries.some(e => e.isIntersecting)) {
                    this._turnstileObserver.disconnect();
                    this._renderTurnstile();
                }
            }, { rootMargin: '200px' });
            this._turnstileObserver.observe(box);
        } else {
            this._renderTurnstile();
        }
    }

    /** Cloudflare's script, once per page. */
    static loadTurnstile() {
        if (window.turnstile) return Promise.resolve(window.turnstile);
        if (!CraftFormsFormBase._turnstileScript) {
            CraftFormsFormBase._turnstileScript = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
                script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
                script.onerror = () => {
                    CraftFormsFormBase._turnstileScript = null;
                    reject(new Error('turnstile'));
                };
                document.head.appendChild(script);
            });
        }
        return CraftFormsFormBase._turnstileScript;
    }

    _renderTurnstile() {
        if (!this._turnstileBox || this._turnstileId !== undefined || this._turnstileLoading) return;
        this._turnstileLoading = true;
        CraftFormsFormBase.loadTurnstile()
            .then((turnstile) => {
                if (!this._turnstileBox.isConnected) return;
                this._turnstileId = turnstile.render(this._turnstileBox, {
                    sitekey: this.dataset.turnstile,
                    action: 'craftforms',
                    size: 'flexible',
                    'response-field': false,
                    callback: (token) => {
                        this._turnstileToken = token;
                        this._turnstileFailed = false;
                        this._turnstileWaiters.splice(0).forEach(fn => fn(token));
                    },
                    'expired-callback': () => { this._turnstileToken = ''; },
                    // Failed (Cloudflare retries on its own): a submit waiting for a token
                    // goes now, and the server's message asks the visitor to try again.
                    'error-callback': () => {
                        this._turnstileToken = '';
                        this._turnstileFailed = true;
                        this._turnstileWaiters.splice(0).forEach(fn => fn(''));
                    },
                });
            })
            .catch(() => {
                // Blocked or offline: the server's answer tells the visitor.
                this._turnstileFailed = true;
                this._turnstileWaiters.splice(0).forEach(fn => fn(''));
            })
            .finally(() => { this._turnstileLoading = false; });
    }

    /**
     * The body with the Turnstile token. A token still on its way is waited for up to
     * 10 seconds (not when the widget has failed); without one the submission goes
     * anyway and the server's message asks the visitor to complete the check.
     */
    _withTurnstile(body) {
        if (!this._turnstileBox) return Promise.resolve(body);
        const add = (token) => {
            if (!token) return body;
            if (body instanceof FormData) {
                body.set('_cf_turnstile', token);
                return body;
            }
            return { ...body, _cf_turnstile: token };
        };
        if (this._turnstileToken) return Promise.resolve(add(this._turnstileToken));
        if (this._turnstileFailed) return Promise.resolve(body);
        this._renderTurnstile();
        return new Promise((resolve) => {
            let timer = null;
            const waiter = (token) => {
                clearTimeout(timer);
                resolve(add(token));
            };
            timer = setTimeout(() => {
                this._turnstileWaiters = this._turnstileWaiters.filter(fn => fn !== waiter);
                resolve(body);
            }, 10000);
            this._turnstileWaiters.push(waiter);
        });
    }

    _resetTurnstile() {
        if (!this._turnstileBox) return;
        this._turnstileToken = '';
        if (this._turnstileId !== undefined && window.turnstile) {
            try { window.turnstile.reset(this._turnstileId); } catch (e) { /* widget gone */ }
        }
    }

    /**
     * Add WordPress' REST nonce, which signs the request in as the visitor
     * (cookie auth). The form's own `craftforms_submit` nonce is minted for the
     * logged-in user, so without it a logged-in visitor's request arrives as a
     * guest and that nonce fails ("Invalid security token").
     */
    _withRestNonce(cfg = {}) {
        const wpRestNonce = window.craftformsData?.restNonce || window.wpApiSettings?.nonce || '';
        return wpRestNonce
            ? { ...cfg, headers: { ...(cfg.headers || {}), 'X-WP-Nonce': wpRestNonce } }
            : cfg;
    }

    _callApi(apiUrl, method, data = {}, cfg = {}) {
        const { headers: cfgHeaders = {}, withCredentials, ...restCfg } = cfg;

        const fetchOptions = {
            method: (method === 'request' ? 'post' : method).toUpperCase(),
            headers: { ...cfgHeaders },
            ...restCfg
        };

        if (withCredentials) {
            fetchOptions.credentials = 'include';
        }

        if (method !== 'delete' && method !== 'head') {
            if (data instanceof FormData) {
                fetchOptions.body = data;
                // Don't set Content-Type — browser sets multipart/form-data + boundary automatically
            } else if (Object.keys(data).length > 0) {
                fetchOptions.body = JSON.stringify(data);
                fetchOptions.headers['Content-Type'] = 'application/json';
            }
        }

        return fetchWithRestFallback(apiUrl, fetchOptions).then(async (r) => {
            const status = r.status;
            let responseData = {};
            try { responseData = await r.json(); } catch (_e) {}

            if (!r.ok) {
                // Replicate axios rejection shape so existing error callback works unchanged.
                // fetch resolves on 4xx/5xx — we must manually reject to preserve the contract.
                return Promise.reject({ response: { status, data: responseData } });
            }
            // Replicate axios success shape: { status, data }
            return { status, data: responseData };
        });
    }

    _prepareForExpr(data, expr, fill = null) {
        try {
            const {getTokens} = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
            let prep = getTokens(expr)
                .filter(v => !['false', 'null', 'true'].includes(v))
                .reduce((acc, cur) => {
                    acc[cur] = isNil(data[cur]) ? fill : data[cur];
                    return acc;
                }, {});

            prep = this._enhancedMerge(data, prep);

            return prep;
        } catch (e) {
            return {};
        }
    }

    _evalFn(state, formula = '') {
        try {
            if (!isEmpty(formula)) {
                const {expressionLanguage} = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
                const scope = this._prepareForExpr(state, formula, null);
                return expressionLanguage.evaluate(formula, scope);
            } else {
                return null;
            }
        } catch (err) {
            if (process.env.NODE_ENV !== 'production') {
                console.warn('[CraftForms] _evalFn failed:', formula, err);
            }
            return null;
        }
    }

    _castValue(name, value) {
        const type = pathOr(null, [name, 'type'], this.formConfig.validationScheme || {});

        if (!isNil(type)) {
            if ('number' === type) {
                const num = parseFloat(value);
                return isNaN(num) ? 0 : num;
            } else if ('integer' === type) {
                const num = parseFloat(value);
                return Math.trunc(isNaN(num) ? 0 : num);
            } else if ('boolean' === type) {
                return true === value;
            } else {
                return value;
            }
        } else {
            return value;
        }
    }

    _validate(values) {
        this._dispatchEvent('beforevalidate', {
            data: this._getDataForEvent(),
            uid: this.uid
        });

        let validationResults = {};

        // Step 1: HTML5 native validation
        if (this.formEl) {
            const radioGroups = {};
            const checkboxGroups = {};

            Array.from(this.formEl.elements).forEach(field => {
                if (field.name && !isNil(field.checkValidity)) {
                    if (this.hiddenFields.has(field.name) || this.disabledFields.has(field.name)) return;
                    // For radio buttons and checkboxes, track groups
                    if (field.type === 'radio') {
                        if (!radioGroups[field.name]) {
                            radioGroups[field.name] = [];
                        }
                        radioGroups[field.name].push(field);
                    } else if (field.type === 'checkbox') {
                        if (!checkboxGroups[field.name]) {
                            checkboxGroups[field.name] = [];
                        }
                        checkboxGroups[field.name].push(field);
                    } else {
                        // For non-radio/checkbox fields, check validity normally
                        const isValid = field.checkValidity();

                        if (!isValid) {
                            const fieldLabel = this._getFieldLabel(field);
                            validationResults[field.name] = this._getValidationMessage(field, fieldLabel);
                        }
                    }
                }
            });

            // Validate radio groups: check if ANY radio in the group is checked
            Object.keys(radioGroups).forEach(groupName => {
                if (this.hiddenFields.has(groupName) || this.disabledFields.has(groupName)) return;
                const radios = radioGroups[groupName];
                const hasChecked = radios.some(radio => radio.checked);
                const isRequired = radios.some(radio => radio.required);

                if (isRequired && !hasChecked) {
                    // None checked but required - add error
                    const fieldLabel = this._getGroupLabel(groupName, radios[0]);
                    validationResults[groupName] = this._renderValidationTemplate(
                        this._getDefaultTemplate('required_choice'), radios[0], fieldLabel);
                } else if (hasChecked) {
                    // At least one checked - valid, remove any existing error
                    delete validationResults[groupName];
                }
            });

            // Validate checkbox groups: check if at least one is checked (if required)
            Object.keys(checkboxGroups).forEach(groupName => {
                if (this.hiddenFields.has(groupName) || this.disabledFields.has(groupName)) return;
                const checkboxes = checkboxGroups[groupName];
                const checkedCount = checkboxes.filter(cb => cb.checked).length;
                const isRequired = checkboxes.some(cb => cb.required);

                if (isRequired && checkedCount === 0) {
                    // None checked but required - add error
                    const fieldLabel = this._getGroupLabel(groupName, checkboxes[0]);
                    validationResults[groupName] = this._renderValidationTemplate(
                        this._getDefaultTemplate('required_choice'), checkboxes[0], fieldLabel);
                } else if (checkedCount > 0) {
                    // At least one checked - valid, remove any existing error
                    delete validationResults[groupName];
                }
            });
        }

        // Stage 2a: Data-attribute validation
        const dataAttrErrors = this._validateDataAttributes(values);
        validationResults = {...validationResults, ...dataAttrErrors};

        // Stage 2b: Custom validation schemes
        const hasCustomValidation = this._hasValidationSchemes();
        if (hasCustomValidation) {
            const customErrors = this._validateAgainstSchemes(values, validationResults);
            validationResults = {...validationResults, ...customErrors};
        }

        return validationResults;
    }

    _validateDataAttributes(values) {
        const {mustache} = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);

        if (isNil(mustache)) {
            return {};
        }

        const errors = {};

        Object.keys(this.dataAttributeValidators).forEach(fieldName => {
            if (this.hiddenFields.has(fieldName) || this.disabledFields.has(fieldName)) return;
            const {validators, messages} = this.dataAttributeValidators[fieldName];
            const fieldValue = values[fieldName];

            const sampleEl = is(Node, this.fieldEls[fieldName])
                ? this.fieldEls[fieldName]
                : Object.values(this.fieldEls[fieldName] || {})[0];
            const fieldLabel = this._getGroupLabel(fieldName, sampleEl);

            validators.forEach(validator => {
                const {name, value, element} = validator;
                let isValid = true;
                let errorMessage = messages[name] || this._getDefaultValidatorMessage(name, value, sampleEl || element);

                switch(name) {
                    case 'minselected':
                        const minSelected = parseInt(value, 10);
                        const checkedCount = this._getCheckedCount(fieldName);
                        isValid = checkedCount >= minSelected;
                        errorMessage = this._renderMessage(errorMessage, {
                            ...values,
                            fieldLabel,
                            min: minSelected,
                            checked: checkedCount,
                            field: values
                        });
                        break;

                    case 'maxselected':
                        const maxSelected = parseInt(value, 10);
                        const checkedCountMax = this._getCheckedCount(fieldName);
                        isValid = checkedCountMax <= maxSelected;
                        errorMessage = this._renderMessage(errorMessage, {
                            ...values,
                            fieldLabel,
                            max: maxSelected,
                            checked: checkedCountMax,
                            field: values
                        });
                        break;

                    case 'required':
                        // Custom required message (overrides HTML5).
                        // isNil guard handles the case where removeEmpty stripped the empty value
                        // from valuesForValidation (leaving undefined instead of '').
                        isValid = (!isNil(fieldValue) && !isEmpty(fieldValue))
                            // A chosen file lives in pendingFiles until submit, never in the
                            // form state, so a required upload has to be checked there.
                            || this._hasPendingFiles(fieldName)
                            // A file kept from the cart line being edited satisfies "required".
                            || this._keptFiles(fieldName).length > 0;
                        errorMessage = this._renderMessage(errorMessage, {
                            ...values,
                            fieldLabel,
                            field: values
                        });
                        break;

                    case 'match': {
                        // "Must match field" (Confirm email → email). Empty is left to "required";
                        // emails compare without case or surrounding spaces.
                        const other = values[value];
                        let a = isNil(fieldValue) ? '' : String(fieldValue);
                        let b = isNil(other) ? '' : String(other);
                        const el = sampleEl || element;
                        if (el && el.type === 'email') {
                            a = a.trim().toLowerCase();
                            b = b.trim().toLowerCase();
                        }
                        isValid = a === '' || a === b;
                        const otherEl = is(Node, this.fieldEls[value])
                            ? this.fieldEls[value]
                            : Object.values(this.fieldEls[value] || {})[0];
                        errorMessage = this._renderMessage(errorMessage, {
                            ...values,
                            fieldLabel,
                            matchLabel: otherEl ? this._getGroupLabel(value, otherEl) : value,
                            field: values
                        });
                        break;
                    }

                    case 'maxsize': {
                        const maxBytes = parseFloat(value) * 1024 * 1024;
                        const fileInput = this.fieldEls[fieldName];
                        if (fileInput && fileInput.files) {
                            for (const f of fileInput.files) {
                                if (f.size > maxBytes) { isValid = false; break; }
                            }
                        }
                        errorMessage = errorMessage.replace('{{max}}', value).replace('{{fieldLabel}}', fieldLabel);
                        break;
                    }

                    case 'filetypes': {
                        const allowed = value.split(',').map(t => t.trim());
                        const fileInput = this.fieldEls[fieldName];
                        if (fileInput && fileInput.files) {
                            for (const f of fileInput.files) {
                                if (!allowed.includes(f.type)) { isValid = false; break; }
                            }
                        }
                        errorMessage = errorMessage.replace('{{fieldLabel}}', fieldLabel);
                        break;
                    }

                    case 'maxfiles': {
                        const max = parseInt(value, 10);
                        // The files chosen are in pendingFiles; the field's state holds only the
                        // input's value (the first file's name), so three files counted as one.
                        const pending = this.pendingFiles?.[fieldName];
                        const chosen = pending !== undefined
                            ? (Array.isArray(pending) ? pending.length : (pending ? 1 : 0))
                            : (Array.isArray(fieldValue) ? fieldValue.length : (fieldValue ? 1 : 0));
                        const count = chosen + this._keptFiles(fieldName).length;
                        if (count > max) isValid = false;
                        errorMessage = errorMessage.replace('{{max}}', max).replace('{{fieldLabel}}', fieldLabel);
                        break;
                    }

                    case 'max': {
                        // Supports literal numbers, pool variable names, mustache syntax, and dot-path (e.g. form.booking_capacity).
                        const rawMax   = mustache.render(String(value), this.resolvedDataPool);
                        const resolvedMax = isNaN(parseFloat(rawMax))
                            ? (this.resolvedDataPool[rawMax]
                                ?? rawMax.split('.').reduce((o, k) => o?.[k], this.resolvedDataPool)
                                ?? Infinity)
                            : parseFloat(rawMax);

                        const numVal = parseFloat(fieldValue);
                        isValid = isNaN(numVal) || numVal <= resolvedMax;
                        errorMessage = this._renderMessage(
                            messages[name] || this._getDefaultTemplate('max'),
                            { ...values, fieldLabel, max: resolvedMax }
                        );
                        break;
                    }

                    case 'min': {
                        // Same dynamic resolution for min — supports literal numbers, pool keys, mustache, and dot-path.
                        const rawMin      = mustache.render(String(value), this.resolvedDataPool);
                        const resolvedMin = isNaN(parseFloat(rawMin))
                            ? (this.resolvedDataPool[rawMin]
                                ?? rawMin.split('.').reduce((o, k) => o?.[k], this.resolvedDataPool)
                                ?? 0)
                            : parseFloat(rawMin);
                        const numVal = parseFloat(fieldValue);
                        isValid = isNaN(numVal) || numVal >= resolvedMin;
                        errorMessage = this._renderMessage(
                            messages[name] || this._getDefaultTemplate('min'),
                            { ...values, fieldLabel, min: resolvedMin }
                        );
                        break;
                    }
                }

                if (!isValid && !errors[fieldName]) {
                    errors[fieldName] = errorMessage;
                }
            });
        });

        return errors;
    }

    _applyCustomValidityToFields(validationResults) {
        // First, clear all custom validity messages
        Object.keys(this.fieldEls).forEach((fieldName) => {
            const el = this.fieldEls[fieldName];

            if (is(Node, el) && typeof el.setCustomValidity === 'function') {
                el.setCustomValidity('');
            } else if (is(Object, el)) {
                Object.values(el).forEach(elem => {
                    if (is(Node, elem) && typeof elem.setCustomValidity === 'function') {
                        elem.setCustomValidity('');
                    }
                });
            }
        });

        // Then, apply custom validity for fields with errors
        Object.keys(validationResults).forEach((fieldName) => {
            const el = this.fieldEls[fieldName];
            const errorMessage = validationResults[fieldName];

            if (is(Node, el) && typeof el.setCustomValidity === 'function') {
                el.setCustomValidity(errorMessage);
            } else if (is(Object, el)) {
                // For radio/checkbox groups, apply to all elements
                Object.values(el).forEach(elem => {
                    if (is(Node, elem) && typeof elem.setCustomValidity === 'function') {
                        elem.setCustomValidity(errorMessage);
                    }
                });
            }
        });
    }

    _initiateValidation() {
        const {removeEmpty} = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);

        if (isNil(removeEmpty)) {
            return {};
        }

        let errors = {};
        let valuesForValidation = removeEmpty(this.resolvedDataPool);

        try {
            const res = this._validate(valuesForValidation);
            return isNil(res) ? {} : res;
        } catch (err) {
            if (isNil(err.inner)) {
                console.error(`${COMPONENT_NAME}: invalid validation scheme`, this.formConfig.validationScheme, err);
            } else {
                err.inner.reduce((acc, cur) => {
                    errors[cur.path] = cur.message;
                }, {});
            }

            return errors;
        }
    }

    _getElName(node) {
        const properNode = isNil(node.nodeName) && node.stateNode ? node.stateNode : node;

        if (properNode.nodeName) {
            const isCustomEl = startsWith(TAG_PREFIX, properNode.nodeName);
            let name;

            if (isCustomEl) {
                const {fieldName} = {...properNode.dataset};
                name = !isNil(fieldName) ? htmlUnescape(fieldName) : fieldName;
            } else {
                // Strip PHP array-notation suffix so "rubber[]" → "rubber",
                // matching the field name used in block attributes and transformations.
                name = properNode.name?.replace(/\[\]$/, '') ?? '';
            }

            return name;
        } else {

            return properNode.name ?? '';
        }
    }

    _dispatchEvent(name, data = null) {
        const args = {
            bubbles: false,
            cancelable: true,
            detail: data
        };
        const event = new CustomEvent(name, args);
        const eventGlobal = new CustomEvent(`${EVENT_PREFIX}-form-${name}`, args);

        this.dispatchEvent(event);
        window.dispatchEvent(eventGlobal);
    }

    _getFormattedValues() {
        const {expressionLanguage} = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
        const values = {
            ...this.resolvedDataPool,
            price: parseFloat(this.formPriceCalc),
            priceRaw: this.formPriceCalc
        };
        let formatted = {};

        if (!isEmpty(this.formConfig.formatSubmitData)) {
            const dataSchema = this.formConfig.formatSubmitData;
            formatted = [...Object.keys(dataSchema)]
                .reduce((acc, cur) => {
                    let expr;
                    let req = false;

                    if (is(String, dataSchema[cur])) {
                        expr = pathOr(null, [cur], dataSchema);
                    } else if (is(Object, dataSchema[cur])) {
                        expr = pathOr(null, [cur, 'value'], dataSchema);
                        req = pathOr(false, [cur, 'required'], dataSchema);
                    }

                    if (!isNil(expr) && 'null' !== expr && !isEmpty(expr)) {
                        const scope = this._prepareForExpr(values, expr);
                        const val = expressionLanguage.evaluate(expr, scope);

                        if (req || !isNil(val)) {
                            acc[cur] = val;
                        }
                    } else if (!isNil(values[cur])) {
                        acc[cur] = values[cur];
                    }

                    return acc;
                }, {});
        }

        return formatted;
    }

    _getFieldLabel(field) {
        const labelEl = field.labels && field.labels[0];
        if (labelEl) {
            const clone = labelEl.cloneNode(true);
            clone.querySelectorAll('[aria-hidden]').forEach(el => el.remove());
            const text = clone.textContent.trim();
            if (text) return text;
        }
        // Fallback: format field.name — capitalize first letter, replace _/- with spaces
        const name = field.name || '';
        return name.charAt(0).toUpperCase() + name.slice(1).replace(/[_-]/g, ' ');
    }

    // Last-resort templates for markup rendered before this form ever attached a
    // data-validation-defaults table (stale cached HTML from before this feature
    // shipped). Normal forms always carry a (possibly-translated) defaults table
    // via Form_Block::render(), so this is not the common path.
    static FALLBACK_VALIDATION_TEMPLATES = {
        required: 'Please fill out the {{fieldLabel}} field.',
        email: 'Please enter a valid email address for {{fieldLabel}}.',
        url: 'Please enter a valid URL for {{fieldLabel}}.',
        minlength: 'The {{fieldLabel}} field must be at least {{minlength}} characters.',
        maxlength: 'The {{fieldLabel}} field must be no more than {{maxlength}} characters.',
        pattern: 'Please match the requested format for {{fieldLabel}}.',
        match: 'The {{fieldLabel}} field must match {{matchLabel}}.',
        min: 'The {{fieldLabel}} value must be {{min}} or more.',
        max: 'The {{fieldLabel}} value must be {{max}} or less.',
        date_min: 'The {{fieldLabel}} must be {{min}} or later.',
        date_max: 'The {{fieldLabel}} must be {{max}} or earlier.',
        required_choice: 'This field is required',
        minselected: 'Please select at least {{min}} option(s)',
        maxselected: 'Please select at most {{max}} option(s)',
        filetypes: 'File type not allowed.',
        maxsize: 'Max file size is {{max}}MB.',
        maxfiles: 'Maximum {{max}} file(s) allowed.',
        phone: 'Please enter a valid phone number for {{fieldLabel}}.',
    };

    // Site-wide default template for a rule: the form's translated/overridden table
    // (data-validation-defaults), else the English fallback above.
    _getDefaultTemplate(rule) {
        return (this.formConfig?.validationDefaults || {})[rule]
            || CraftFormsFormBase.FALLBACK_VALIDATION_TEMPLATES[rule]
            || '';
    }

    // Visible label of a radio/checkbox group (or any wrapper-validated field): the
    // wrapper's aria-labelledby target, not an individual option's <label>.
    _getGroupLabel(fieldName, sampleEl) {
        const baseName = String(fieldName).replace(/\[\]$/, '');
        const wrapper = Array.from(this.formEl?.querySelectorAll('[data-fieldname]') || [])
            .find(el => el.getAttribute('data-fieldname') === baseName);
        const labelId = wrapper?.getAttribute('aria-labelledby');
        const labelEl = labelId ? document.getElementById(labelId) : null;
        if (labelEl) {
            const clone = labelEl.cloneNode(true);
            clone.querySelectorAll('[aria-hidden]').forEach(el => el.remove());
            const text = clone.textContent.trim();
            if (text) return text;
        }
        if (sampleEl && !['radio', 'checkbox'].includes(sampleEl.type)) return this._getFieldLabel(sampleEl);
        return baseName.charAt(0).toUpperCase() + baseName.slice(1).replace(/[_-]/g, ' ');
    }

    // Validation messages are plain text: they go to setCustomValidity() and into the
    // form-error infoblock, which escapes on output. Mustache's default HTML escaping
    // here showed labels like "Kulör detaljer & övrigt" as "&amp;".
    _renderMessage(template, view) {
        const { mustache } = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
        return mustache ? mustache.render(template, view, undefined, { escape: String }) : template;
    }

    _renderValidationTemplate(template, field, fieldLabel) {
        const { mustache } = pathOr({}, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
        if (!mustache) return template;
        try {
            const isDate = ['date', 'time', 'datetime-local'].includes(field.type);
            return this._renderMessage(template, {
                ...this.resolvedDataPool,
                field: this.resolvedDataPool,
                fieldLabel,
                min: isDate ? this._formatDateBound(field.min, field.type) : field.min,
                max: isDate ? this._formatDateBound(field.max, field.type) : field.max,
                minlength: field.minLength,
                maxlength: field.maxLength,
            });
        } catch (e) {
            return template;
        }
    }

    // An ISO date/time bound in the page's language ("5 November 2026").
    _formatDateBound(value, type) {
        if (!value) return value;
        try {
            const lang = document.documentElement.lang || undefined;
            if (type === 'time') {
                const [h, m] = value.split(':').map(Number);
                return new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit' })
                    .format(new Date(2000, 0, 1, h, m));
            }
            const [y, mo, d] = value.slice(0, 10).split('-').map(Number);
            const hasTime = type === 'datetime-local' && value.length > 10;
            const [h, m] = hasTime ? value.slice(11, 16).split(':').map(Number) : [0, 0];
            return new Intl.DateTimeFormat(lang, hasTime
                ? { dateStyle: 'long', timeStyle: 'short' }
                : { dateStyle: 'long' }).format(new Date(y, mo - 1, d, h, m));
        } catch (e) {
            return value;
        }
    }

    _getValidationMessage(field, fieldLabel) {
        const v = field.validity;

        // Determine which constraint failed → the rule name used for custom messages.
        let rule = null;
        if (v.valueMissing) rule = 'required';
        else if (v.typeMismatch && field.type === 'email') rule = 'email';
        else if (v.typeMismatch && field.type === 'url') rule = 'url';
        else if (v.tooShort) rule = 'minlength';
        else if (v.tooLong) rule = 'maxlength';
        else if (v.patternMismatch) rule = 'pattern';
        else if (v.rangeUnderflow) rule = 'min';
        else if (v.rangeOverflow) rule = 'max';
        // <craftforms-phone> reports an invalid number as a custom error on its input.
        else if (v.customError && field.hasAttribute('data-cf-phone')) rule = 'phone';

        if (!rule) return field.validationMessage;

        // Date inputs say "on or after a date", not "value must be N or more". The
        // author's own min/max message still wins below; only the defaults differ.
        const isDate = ['date', 'time', 'datetime-local'].includes(field.type);
        const defaultRule = isDate && (rule === 'min' || rule === 'max') ? `date_${rule}` : rule;

        // 1. Author-set message on this field (data-validate-<rule>-message, from the
        //    "Validation Messages" panel) — always wins when present.
        const custom = field.getAttribute(`data-validate-${rule}-message`);
        if (custom) return this._renderValidationTemplate(custom, field, fieldLabel);

        // 2. Shared, form-level table of translated default messages (data-validation-defaults
        //    on the form element) — resolved server-side via WordPress/.po or WPML/Polylang
        //    string translation, one table per form regardless of field count.
        const sharedDefault = (this.formConfig?.validationDefaults || {})[defaultRule];
        if (sharedDefault) return this._renderValidationTemplate(sharedDefault, field, fieldLabel);

        // 3. Hardcoded English fallback for pre-upgrade cached markup with no table at all.
        return this._renderValidationTemplate(CraftFormsFormBase.FALLBACK_VALIDATION_TEMPLATES[defaultRule], field, fieldLabel);
    }

    _getDataForEvent() {
        const shouldValidateSilently = this._isValidatedSilently();
        // Fields hidden or disabled by Field Conditions are left out, as they are from the
        // data pool (formulas, smart variables) and the submission: an InfoBlock or dynamic
        // label must not show a value the form is ignoring. Their state is kept, so the
        // value is back when the field is shown again.
        const fieldState = { ...this._getterFormState() };
        for (const f of (this.hiddenFields || [])) omitField(fieldState, f);
        for (const f of (this.disabledFields || [])) omitField(fieldState, f);

        const exposedVars = this._exposedVars();
        const { rawPrice, form: priceForm } = this._priceData();

        // Multi-step: errors on steps the visitor hasn't reached yet stay quiet.
        const scope = this.formSteps?.errorScope() || null;
        const inScope = name => !scope || scope.has(name);
        const visibleErrors = Object.fromEntries(Object.entries(this._getFormErrors()).filter(([k]) => inScope(k)));

        const revealed = name => !shouldValidateSilently || this.revealedErrors.has(name);
        return {
            error: Object.fromEntries(Object.entries(visibleErrors).filter(([k]) => revealed(k))),
            errors: (this._getFormErrorsArr() || []).filter(e => inScope(e.name) && revealed(e.name)),
            field: { ...fieldState, ...exposedVars },
            formatted: this._getFormattedValues(),
            transformations: this._getTransformationsState(),
            price: rawPrice,
            form: {
                ...priceForm,
                // Underscore-prefixed _externalMeta keys (e.g. _booking_capacity) are stripped
                // of their leading underscore here, matching _buildFinalPool's pool.form — so
                // {{form.booking_capacity}} resolves the same way in live dynamic labels/InfoBlock
                // as it does in Price Formula/Field Conditions/Dynamic Validation.
                ...Object.fromEntries(
                    Object.entries(this._externalMeta).map(([k, v]) => [k.startsWith('_') ? k.slice(1) : k, v])
                ),
            },
        };
    }

    _formatPrice(price) {
        const format = this.dataset.numberFormat || 'dot_comma';
        const n = parseFloat(price);
        if (isNaN(n)) return '0.00';
        const [intPart, decPart] = n.toFixed(2).split('.');
        const thousands = (s, sep) => s.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
        switch (format) {
            case 'comma_dot':   return thousands(intPart, '.') + ',' + decPart;
            case 'comma_space': return thousands(intPart, '\u00a0') + ',' + decPart;
            case 'dot_space':   return thousands(intPart, '\u00a0') + '.' + decPart;
            default:            return thousands(intPart, ',') + '.' + decPart;
        }
    }

    _resetScript(resetFields = true) {
        if (!isNil(this.formEl)) {
            this._off(this.formEl, 'submit', `event-submit-${this.formElId}`);
        }
        if (this.formSteps) {
            this.formSteps.destroy();
            this.formSteps = null;
        }

        if (resetFields) {
            Object.keys(this.fieldEls).forEach((v) => {
                if (is(Array, this.fieldEls[v])) {
                    this.fieldEls[v].forEach(f => this._unRegisterField(f, v));
                } else if (!is(Node, this.fieldEls[v]) && is(Object, this.fieldEls[v])) {
                    Object.values(this.fieldEls[v]).forEach(elem => this._unRegisterField(elem, v));
                } else if (is(Node, this.fieldEls[v])) {
                    this._unRegisterField(this.fieldEls[v], v);
                }
            });
            this._removeListeners();
        }

        this.formEl = null;
        if (resetFields) {
            this.fieldEls = {};
            this.fieldObservers = {};
        }
        this.isSubmitting = false;

        this.formState = observable({});
        this.hiddenFields = new Set();
        this.conditionHiddenFields = null;
        this.disabledFields = new Set();
        this.resolvedDataPool = {};
        this.pendingFiles = {};
        this.formErrors = {};
        this.formErrorsArr = [];
        this.revealedErrors = new Set();
        this.formPriceCalc = 0;
        this.formPaymentData = {};

        this.collections = [];
        this.notifications = [];
        this.payments = [];
        this.paymentWrapperEl = null;
        this.paymentGateway = null;
        this.validationScheme = {};
        this.submitBtn = [];
    }

    _removeListeners() {
        this.collections.forEach((el) => {
            const namePart = toLower(replace(`${TAG_PREFIX}-`, '', el.nodeName));
            this._off(el, 'appended-html', `event-${namePart}-appended-html-${this.formElId}`);
            this._off(
                el,
                'appended-html-ui-interaction', `event-${namePart}-appended-html-ui-interaction-${this.formElId}`
            );
            //this._off(el, `equal-data`, `event-${namePart}-equal-data-${this.formElId}`);
        });

        this._removeExtraListeners();
    }

    getFormState() {
        const state = this._getterFormState();
        return {
            ...state,
            ...this._getTransformationsState(),
            ...this.formConstants,
            price: parseFloat(this.formPriceCalc) || 0,
            priceRaw: this.formPriceCalc
        };
    }

    getFormData() {
        const {helpers} = pathOr({}, [GLOBAL_NAMESPACE, 'API'], window);
        const {shouldSubmitOnlyFormattedData, shouldDebug} = this.formConfig;
        let data = {};

        if (shouldSubmitOnlyFormattedData) {
            data = this._getFormattedValues();
        } else {
            const formData = helpers.removeEmpty(this.resolvedDataPool);

            if (this.formConfig.shouldSubmitFormattedData) {
                const formattedData = this._getFormattedValues();
                data = {
                    formData,
                    formattedData
                };
            } else {
                data = formData;
            }
        }

        // "form" namespace is presentation-only (infoblocks, validation expressions) and must not be submitted.
        delete data.form;

        const formData = {
            ...data,
            // What extensions add to a submission (PRO: price, payment, catalog item, product, cart line…).
            ...this._submitExtras(),
        };

        if (shouldDebug) {
            this._emitDebug('form-data', { formData });
        }

        return formData;
    }

    getFormFields() {
        return this.fieldEls;
    }

    reInit() {
        // TODO page context initialization
        /*const initInteractivity = pathOr(null, ['CraftForms', 'initiateInteractivity'], window);
        if (initInteractivity) {
          initInteractivity();
        }*/

        this.maybeInitiate();
    }

    testComponent() {
        return this.maybeInitiate();
    }

    _isOneOfParents(el, tags = []) {
        try {
            if (isNil(el) || !is(Node, el)) {
                return false;
            }

            while (el.parentNode) {
                el = el.parentNode;
                if (isNil(el) || tags.includes(el.tagName)) {
                    return true;
                }
            }
            return false;
        } catch (err) {
            console.error(err);
        }
    }

    static fromJson(str) {
        let data = {};
        if (is(String, str)) {
            try {
                data = JSON.parse(htmlUnescape(str));
            } catch (e) {
                return str;
            }
        }
        return data;
    }

    static isApiReady() {
        // prefix whitelabel: rename to {yourbrand}ApiHelpers
        const apiHelpers = pathOr(null, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
        return !isNil(apiHelpers) && !isEmpty(apiHelpers);
    }

    // =========================================================================
    // Extension points. The free form does nothing here; the full version
    // (PRO packages) overrides them with its features.
    // =========================================================================

    /** Listeners set up first when the element connects. */
    _connectEarly() {}

    /** Listeners on the form's fields, set up after the touched-field listener. */
    _connectFieldListeners(form) {} // eslint-disable-line no-unused-vars

    /** Listeners for other components' events. */
    _connectExtraListeners() {}

    /** Called once the data has been read from the element (before the first parse). */
    _initAlaSqlTables() {}

    _initSwatchTooltips() {}

    _initChoiceFilters() {}

    _initResourceBindings() {}

    _checkWatchedResourceBindings() {}

    /**
     * A node the element walk met with a data-has value the free form doesn't know.
     * @return {boolean} true when it was taken.
     */
    _collectExtraNode(node, has, elements) { // eslint-disable-line no-unused-vars
        return false;
    }

    /** Values put into the collected state before the reset snapshot is taken. */
    _beforeStateSnapshot(elements, queryParams) {} // eslint-disable-line no-unused-vars

    /** Components wired up once the elements are collected. */
    _setupExtraElements() {}

    /** After the elements are collected and the state is set. */
    _afterSetElements() {}

    /** An input of type file being registered. */
    _registerFileInput(input) {} // eslint-disable-line no-unused-vars

    /** Expression attributes (data-cf-min, …) of a field being registered. */
    _parseDynamicAttrs(element, validationElement, fieldName) {} // eslint-disable-line no-unused-vars

    /** A value written to the state at `path` (after the update ran). */
    _afterStateCommitted(path) {} // eslint-disable-line no-unused-vars

    _applyDynamicAttrs() {}

    _applyDOMVisibility() {}

    _applyDOMDisability() {}

    _applyDOMOptionVisibility() {}

    _applySubmitBlockRules() {}

    /** @return {boolean} true when a rule blocks this submission (it explains itself). */
    _maybeSubmissionIsDisabled(data) { // eslint-disable-line no-unused-vars
        return false;
    }

    _dispatchDisableState() {}

    _performCalculation() {}

    _syncPaymentPrice() {}

    /** @return {boolean} true when a component takes the submission over. */
    _submitViaPayment() {
        return false;
    }

    _releasePaymentLock(cleared) {} // eslint-disable-line no-unused-vars

    _dropPaymentData() {}

    /** @return {boolean} true while the submit button must stay disabled. */
    _submitBtnHeld() {
        return false;
    }

    _removeExtraListeners() {}

    _syncRepeaterFiles() {}

    /** Files kept from an earlier submission for a field. */
    _keptFiles(fieldName) { // eslint-disable-line no-unused-vars
        return [];
    }

    _hasValidationSchemes() {
        return false;
    }

    _validateAgainstSchemes(values, existingErrors) { // eslint-disable-line no-unused-vars
        return {};
    }

    /** Templates of other blocks rendered with the option annotations. */
    _renderExtraTemplates(context, withLogic) {} // eslint-disable-line no-unused-vars

    /** Whether a key of parsed data keeps its raw value (not JSON-parsed further). */
    _isRawTableData(key, data) { // eslint-disable-line no-unused-vars
        return false;
    }

    /** Smart variables shown in the field namespace of templates. */
    _exposedVars() {
        return {};
    }

    /** The price for templates: the raw number and the form.* price values. */
    _priceData() {
        return { rawPrice: parseFloat(this.formPriceCalc) || 0, form: {} };
    }

    /** Values added to the submitted data. */
    _submitExtras() {
        return {};
    }

    /** The multi-step runtime class, once loaded. */
    _formStepsClass() {
        return FormSteps;
    }

    /** Loads the multi-step runtime. */
    _loadFormSteps() {
        return loadFormSteps();
    }
}

export {
    COMPONENT_NAME,
    GLOBAL_NAMESPACE,
    EVENT_PREFIX,
    TAG_PREFIX,
    ELEMENT_NAME,
    FIELD_DATA_ATTR,
    BRAND_PREFIX,
};
