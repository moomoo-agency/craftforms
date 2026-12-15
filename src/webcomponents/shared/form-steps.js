/**
 * Multi-step runtime for a craftforms/steps block.
 *
 * Every step is in the DOM (fields, formulas and conditions read across steps);
 * the PHP render already hides steps 2+, so this only switches which one shows.
 * The owning <craftforms-form> keeps doing validation and submission — this
 * class decides which step is current, which errors may be shown, and where a
 * failed submit should take the visitor.
 *
 * Navigation keeps a history of the steps actually visited, so Back returns to
 * where the visitor came from, not to the previous step in document order
 * (skipped steps are never revisited by Back).
 *
 * The steps run in order. The full version (PRO packages) extends this class
 * with jump rules and the conversational layout; the extension points are the
 * methods documented as such below.
 *
 * Step Progress blocks anywhere in the form ([data-cf-progress]) are filled in
 * here: they show the path — steps visited, the current one, and the steps the
 * current answers lead to — so skipped steps drop out of the count.
 *
 * Auto-advance (data-auto-advance): a single-choice step clicked with the
 * pointer moves on by itself.
 */
const AUTO_ADVANCE_DELAY = 350;

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default class FormSteps {
    /**
     * @param {HTMLElement} form    The craftforms-form element.
     * @param {HTMLElement} rootEl  The [data-cf-steps] element.
     */
    constructor(form, rootEl) {
        this.form = form;
        this.root = rootEl;
        this.conversational = this._isConversational(rootEl);
        this.requireValid = this.conversational || rootEl.dataset.requireValid !== '0';
        this.scrollToTop = rootEl.dataset.scrollToTop !== '0';
        this.autoAdvance = rootEl.dataset.autoAdvance === '1';
        this.steps = [...rootEl.querySelectorAll('[data-cf-step]')]
            .filter(el => el.parentElement?.closest('[data-cf-steps]') === rootEl);
        this.logic = this._readLogic();
        this.hasLogic = this.logic.some(l => l.rules.length || l.fallback);
        this._fieldStepCache = new Map();
        this.current = 0;
        this.history = [];
        // Steps whose Next was clicked: their errors may show.
        this.attempted = new Set();
        // A real submit was attempted: every error may show.
        this.attemptAll = false;
        // Steps shown at least once: the progress lets visitors click back to them.
        this.reached = new Set();

        this._onClick = this._onClick.bind(this);
        this._onProgressClick = this._onProgressClick.bind(this);
        this._onKeydown = this._onKeydown.bind(this);
        this._onChange = this._onChange.bind(this);
        this._onPointerDown = this._onPointerDown.bind(this);
        this.root.addEventListener('click', this._onClick);
        // Auto-advance only follows a pick made with the pointer (see _onChange).
        this.root.addEventListener('pointerdown', this._onPointerDown);
        // Conversational: keys also work before anything has the focus (on page load).
        this._keyTarget = this.conversational ? document : this.root;
        this._keyTarget.addEventListener('keydown', this._onKeydown);
        this.root.addEventListener('change', this._onChange);
        this.progressEls = [...form.querySelectorAll('[data-cf-progress]')];
        this._setupLayout();
        this.progressEls.forEach(el => el.addEventListener('click', this._onProgressClick));

        // Announces the new step to screen readers (focus alone reads the whole step).
        this.liveEl = document.createElement('div');
        this.liveEl.className = 'cf-sr-only';
        this.liveEl.setAttribute('aria-live', 'polite');
        this.root.appendChild(this.liveEl);

        this._show(0, { focus: false, scroll: false, silent: true });
    }

    destroy() {
        this._seatSubmit(null, null, false);
        this.root.removeEventListener('click', this._onClick);
        this._keyTarget.removeEventListener('keydown', this._onKeydown);
        this.root.removeEventListener('pointerdown', this._onPointerDown);
        this.root.removeEventListener('change', this._onChange);
        this._ownBar?.remove();
        clearTimeout(this._advanceTimer);
        this.progressEls.forEach(el => el.removeEventListener('click', this._onProgressClick));
        this.liveEl.remove();
    }

    get total() {
        return this.steps.length;
    }

    /** Back to step 1 with a clean slate (after a successful submit + reset). */
    reset() {
        this.history = [];
        this.attempted.clear();
        this.reached.clear();
        this.attemptAll = false;
        this._show(0, { focus: false, scroll: false });
    }

    _onClick(e) {
        const btn = e.target.closest('[data-cf-step-next], [data-cf-step-back]');
        if (!btn || !this.root.contains(btn)) return;
        e.preventDefault();
        if (btn.hasAttribute('data-cf-step-next')) {
            this.next();
        } else {
            this.back();
        }
    }

    /**
     * Classic: Enter moves on (submits on the last step), except in a textarea,
     * where it adds a line and Ctrl/⌘+Enter moves on, and on buttons, which click.
     * Conversational: Ctrl/⌘+Enter moves on from anywhere in the step, the same
     * in every field; plain Enter only clicks a focused button or adds a line in
     * a textarea (elsewhere it does nothing, so it never submits by accident).
     * A letter key picks that choice of the step's choice field.
     */
    _onKeydown(e) {
        const el = e.target;
        if (!el || e.isComposing || e.defaultPrevented) return;
        const stepEl = this.steps[this.current];
        const fromPage = el === document.body || el === document.documentElement;
        if (!stepEl || (!stepEl.contains(el) && !(fromPage && this._ownsPageKeys()))) return;

        if (this._onLayoutKey(e, el)) return;

        if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
            const isTextarea = el.tagName === 'TEXTAREA';
            if (el.tagName === 'BUTTON' || el.tagName === 'A' || (isTextarea && !(e.metaKey || e.ctrlKey))) return;
            if (!isTextarea && (e.metaKey || e.ctrlKey)) return;
            e.preventDefault();
            if (this.isOnTerminalStep()) {
                this.form.formEl?.requestSubmit();
            } else {
                this.next();
            }
            return;
        }
    }

    _onPointerDown(e) {
        this._pointerPick = { label: e.target.closest?.('label') || e.target, time: Date.now() };
    }

    /** Whether this change came from a click/tap on the input or its label just now. */
    _pickedWithPointer(input) {
        const pick = this._pointerPick;
        if (!pick || Date.now() - pick.time > 1500) return false;
        return pick.label === input || (pick.label.contains?.(input) ?? false)
            || (input.labels ? [...input.labels].includes(pick.label) : false);
    }

    /**
     * Auto-advance: picking a radio on a step whose only question it is moves on,
     * after a short pause so the visitor sees their pick. Not on the last step
     * (submitting stays a deliberate click). Only for a click or tap: arrow keys
     * and letter keys move through the choices, so they wait for Ctrl/⌘+Enter or OK.
     */
    _onChange(e) {
        // Prefill, cart-edit restore and option resets mark their events cfProgrammatic.
        if (!this.autoAdvance || e.target?.type !== 'radio' || e.cfProgrammatic) return;
        if (!this._pickedWithPointer(e.target)) return;
        const index = this.current;
        const stepEl = this.steps[index];
        if (!stepEl || !stepEl.contains(e.target) || this.isOnTerminalStep()) return;
        const visible = this._stepFieldNames(index).filter(n => !this._conditionHidden().has(n));
        if (visible.length !== 1 || visible[0] !== e.target.name) return;
        clearTimeout(this._advanceTimer);
        this._advanceTimer = setTimeout(() => {
            if (this.current === index) this.next();
        }, AUTO_ADVANCE_DELAY);
    }

    _stepFieldNames(index) {
        return Object.keys(this.form.fieldEls).filter(name => this.stepOfField(name) === index);
    }

    _onProgressClick(e) {
        const item = e.target.closest('[data-cf-goto]');
        if (!item) return;
        e.preventDefault();
        this.goTo(parseInt(item.dataset.cfGoto, 10));
    }

    /**
     * Steps in the order the visitor goes through them: the visited history, the
     * current step, then where Next leads from here with the current answers.
     */
    path(pool, hidden) {
        const path = [...this.history, this.current];
        for (let i = this._nextIndex(this.current, pool, hidden); i !== null && !path.includes(i); i = this._nextIndex(i, pool, hidden)) {
            path.push(i);
        }
        return path;
    }

    /**
     * Fields on steps the current answers don't lead through. Called by the form
     * while it resolves its data pool, with that pool and the fields Field
     * Conditions hide (jump rules only read answers from earlier steps).
     */
    offPathFields(pool, hidden) {
        const off = new Set();
        if (!this.hasLogic) return off;
        const onPath = new Set(this.path(pool, hidden));
        Object.keys(this.form.fieldEls).forEach((name) => {
            const step = this.stepOfField(name);
            if (step !== null && !onPath.has(step)) off.add(name);
        });
        return off;
    }

    /**
     * Back to where the visitor was, after the form was re-rendered for another
     * catalog item (item picker): same step, same way back, same reached steps.
     */
    restore({ current, history = [], reached = [] } = {}) {
        if (!this.steps[current] || current === this.current) return;
        this.history = history.filter(i => this.steps[i]);
        reached.forEach(i => this.steps[i] && this.reached.add(i));
        this._show(current);
    }

    /**
     * Jump to a step from the progress. Backwards is always allowed; forwards only
     * to steps already reached, and each step in between must still be valid —
     * the visitor stops at the first one that isn't, with its errors shown.
     */
    goTo(target) {
        if (target === this.current || !this.steps[target]) return false;

        const back = this.history.indexOf(target);
        if (back !== -1) {
            this.history = this.history.slice(0, back);
            this._show(target);
            return true;
        }

        if (!this.reached.has(target) || !this.path().includes(target)) return false;

        let at = this.current;
        while (at !== target && at !== null) {
            if (this.requireValid) {
                const errors = this._stepErrors(at);
                if (errors.length) {
                    if (at !== this.current) this._show(at);
                    this.attempted.add(at);
                    this.form._reportStepErrors(errors);
                    return false;
                }
            }
            this.history.push(at);
            at = this._nextIndex(at);
        }
        this._show(target);
        return true;
    }

    /** True when the current step is the last one the visitor will see. */
    isOnTerminalStep() {
        return this._nextIndex(this.current) === null;
    }

    next() {
        const target = this._nextIndex(this.current);
        if (target === null) return false;

        this.attemptAll = false;
        if (this.requireValid) {
            const errors = this._stepErrors(this.current);
            if (errors.length) {
                this.attempted.add(this.current);
                this.form._reportStepErrors(errors);
                return false;
            }
        }

        this.history.push(this.current);
        this._show(target);
        return true;
    }

    back() {
        let target = this.history.pop();
        if (target === undefined) {
            target = this._prevIndex(this.current);
        }
        if (target === null || target === undefined) return false;
        this._show(target);
        return true;
    }

    /**
     * Failed submit: switch to the step holding the first error (in page order),
     * so the form's own "reveal first invalid field" can find it visible.
     */
    revealError(errorKeys) {
        this.attemptAll = true;
        const first = errorKeys
            .map(name => this.stepOfField(name))
            .filter(i => i !== null)
            .sort((a, b) => a - b)[0];
        if (first === undefined || first === this.current) return;
        const at = this.history.indexOf(first);
        this.history = at === -1 ? this.history.filter(i => i < first) : this.history.slice(0, at);
        this._show(first, { focus: false });
    }

    /**
     * Field names whose errors may be shown right now, or null for all of them.
     * Errors on steps the visitor hasn't reached stay quiet.
     */
    errorScope() {
        if (this.attemptAll) return null;
        const open = new Set([...this.history, this.current, ...this.attempted]);
        const scope = new Set();
        Object.keys(this.form.fieldEls).forEach((name) => {
            const step = this.stepOfField(name);
            if (step === null || open.has(step)) scope.add(name);
        });
        return scope;
    }

    /** Index of the step that holds a field, or null for fields outside the steps. */
    stepOfField(name) {
        const node = this._fieldNode(name);
        if (!node) return null;
        // Path checks run on every state update; cache per node (repeater rows
        // and re-inits register new nodes, which simply miss the cache).
        const cached = this._fieldStepCache.get(name);
        if (cached && cached.node === node) return cached.step;
        const stepEl = node.closest('[data-cf-step]');
        const index = stepEl ? this.steps.indexOf(stepEl) : -1;
        const step = index === -1 ? null : index;
        this._fieldStepCache.set(name, { node, step });
        return step;
    }

    _fieldNode(name) {
        const el = this.form.fieldEls[name];
        if (el instanceof Node) return el;
        if (el && typeof el === 'object') {
            return Object.values(el).find(n => n instanceof Node) || null;
        }
        return null;
    }

    _stepErrors(index) {
        // Validation runs on a 100 ms debounce after input: an answer picked or
        // typed just before Next/Enter isn't in the error state yet, so the step
        // looked invalid and Next silently did nothing. Validate now.
        this.form._performValidationStateUpdate?.();
        const errors = this.form._getFormErrors();
        return Object.keys(errors).filter(name => this.stepOfField(name) === index);
    }

    /**
     * A step whose fields are all hidden by Field Conditions has nothing to ask,
     * so navigation passes over it (its own jump rules still apply). Same rule as
     * the server, which only knows fields. A step without fields is never empty.
     */
    _isEmpty(index, hidden = this._conditionHidden()) {
        let fields = 0;
        for (const name of Object.keys(this.form.fieldEls)) {
            if (this.stepOfField(name) !== index) continue;
            if (!hidden.has(name)) return false;
            fields++;
        }
        return fields > 0;
    }

    /**
     * The form opens on the first step that has something to ask. A link such as
     * ?service=design can hide every question of step 1 (Field Conditions), so the
     * visitor starts further on, with no empty step to click through and none to
     * come Back to. Only before the visitor has moved on (no history).
     */
    _skipEmptyStart() {
        if (this.history.length || !this._isEmpty(this.current)) return;
        const next = this._nextIndex(this.current);
        if (next === null) return;
        this.reached.delete(this.current);
        this._show(next, { focus: false, scroll: false, silent: true });
    }

    _conditionHidden() {
        return this.form.conditionHiddenFields || this.form.hiddenFields || new Set();
    }

    _nextIndex(from, pool, hidden = this._conditionHidden()) {
        const seen = new Set();
        let at = from;
        for (;;) {
            const target = this._jump(at, pool);
            if (target === 'submit') return null;
            const next = target === null ? at + 1 : target;
            if (next >= this.steps.length || seen.has(next)) return null;
            if (!this._isEmpty(next, hidden)) return next;
            seen.add(next);
            at = next;
        }
    }

    _prevIndex(from) {
        for (let i = from - 1; i >= 0; i--) {
            if (!this._isEmpty(i)) return i;
        }
        return null;
    }

    /** Re-sync after Field Conditions changed (a later step may now be empty). */
    refresh() {
        this._skipEmptyStart();
        this._refreshLayout();
        this._syncButtons();
        this._renderProgress();
    }

    _show(index, { focus = true, scroll = true, silent = false } = {}) {
        const previous = this.current;
        this.current = index;
        this.reached.add(index);

        this.steps.forEach((el, i) => {
            const active = i === index;
            el.hidden = !active;
            el.inert = !active;
            el.classList.toggle('is-active', active);
        });
        this._syncButtons();
        this._renderProgress();

        const stepEl = this.steps[index];
        if (!stepEl || silent) return;

        if (scroll && this.scrollToTop) {
            const top = this.form.getBoundingClientRect().top;
            if (top < 0 || top > window.innerHeight) {
                const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                this.form.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
            }
        }
        if (focus) {
            // Conversational: straight into the answer. Classic: the step itself, so
            // a screen reader starts at its title.
            (this._focusTarget(stepEl) || stepEl).focus({ preventScroll: true });
        }
        const path = this.path();
        this.liveEl.textContent = this._countText(this.root.dataset.announce || '{current} / {total}: {label}', path);

        // Components that measured themselves while hidden (charts, image
        // previews) render at zero width: give them a chance to re-layout.
        stepEl.dispatchEvent(new CustomEvent('craftforms-step-shown', { bubbles: true }));
        if (previous !== index) {
            window.dispatchEvent(new Event('resize'));
        }

        this.form._onStepChange({
            index,
            previous,
            stepId: stepEl.dataset.cfStep || '',
            label: stepEl.dataset.stepLabel || '',
            total: path.length,
            position: path.indexOf(index) + 1,
            history: [...this.history],
        });
    }

    _label(index) {
        return this.steps[index]?.dataset.stepLabel || String(index + 1);
    }

    _countText(template, path = this.path()) {
        return template
            .replace('{current}', path.indexOf(this.current) + 1)
            .replace('{total}', path.length)
            .replace('{label}', this._label(this.current));
    }

    _renderProgress() {
        if (!this.progressEls.length) return;
        const path = this.path();
        const position = path.indexOf(this.current);

        this.progressEls.forEach((el) => {
            const style = el.dataset.cfProgress || 'steps';
            const showLabels = el.dataset.showLabels !== '0';
            const clickable = el.dataset.clickable !== '0';
            const count = escapeHtml(this._countText(el.dataset.countText || '{current} / {total}', path));
            let html = '';

            if (style === 'steps' || style === 'labels') {
                const items = path.map((stepIndex, i) => {
                    const state = i < position ? 'is-done' : i === position ? 'is-current' : 'is-upcoming';
                    const label = escapeHtml(this._label(stepIndex));
                    const inner = (style === 'steps' ? `<span class="cf-progress__dot" aria-hidden="true">${i + 1}</span>` : '')
                        + (style === 'labels' || showLabels
                            ? `<span class="cf-progress__label">${label}</span>`
                            : `<span class="cf-sr-only">${label}</span>`);
                    const canGo = clickable && i !== position && this.reached.has(stepIndex);
                    const current = i === position ? ' aria-current="step"' : '';
                    const tag = canGo
                        ? `<button type="button" class="cf-progress__step" data-cf-goto="${stepIndex}"${current}>${inner}</button>`
                        : `<span class="cf-progress__step"${current}>${inner}</span>`;
                    return `<li class="cf-progress__item ${state}">${tag}</li>`;
                });
                html = `<ol class="cf-progress__list">${items.join('')}</ol>`;
            } else if (style === 'bar') {
                const percent = Math.round(((position + 1) / path.length) * 100);
                const meta = (el.dataset.showCount !== '0' ? `<span class="cf-progress__count">${count}</span>` : '')
                    + (showLabels ? `<span class="cf-progress__label">${escapeHtml(this._label(this.current))}</span>` : '');
                html = (meta ? `<div class="cf-progress__meta">${meta}</div>` : '')
                    + `<div class="cf-progress__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-valuetext="${count}">`
                    + `<span class="cf-progress__fill" style="width:${percent}%"></span></div>`;
            } else {
                html = `<p class="cf-progress__count">${count}</p>`;
            }

            if (el.innerHTML !== html) el.innerHTML = html;
        });
    }

    /**
     * A Submit button is a block among the step's fields, so on a last step it would sit a row
     * above Back. It takes Next's place in the buttons row instead, and goes back when the step
     * stops being the last one. A button wrapped in a group, or with blocks after it, stays put.
     */
    _seatSubmit(stepEl, nav, join) {
        const seated = this._seatedSubmit;
        if (seated && (seated.stepEl !== stepEl || !join)) {
            seated.btn.classList.remove('cf-step__next');
            seated.body.appendChild(seated.btn);
            this._seatedSubmit = null;
        }
        if (!join || this._seatedSubmit) return;

        const body = stepEl.querySelector(':scope > .cf-step__body');
        const btn = body?.lastElementChild;
        if (!btn?.matches('button.wp-block-craftforms-submit-button:not([type="button"])')) return;
        btn.classList.add('cf-step__next');
        nav.appendChild(btn);
        this._seatedSubmit = { btn, body, stepEl };
    }

    _syncButtons() {
        const stepEl = this.steps[this.current];
        if (!stepEl) return;
        const nav = stepEl.querySelector(':scope > .cf-step__nav');
        const terminal = this.isOnTerminalStep();
        const canGoBack = this.history.length > 0 || this._prevIndex(this.current) !== null;

        if (nav) {
            const backBtn = nav.querySelector('[data-cf-step-back]');
            const nextBtn = nav.querySelector('[data-cf-step-next]');
            if (backBtn) backBtn.hidden = !canGoBack;
            if (nextBtn) nextBtn.hidden = terminal;
            nav.hidden = !canGoBack && terminal;
            this._seatSubmit(stepEl, nav, terminal && canGoBack);
        }

        // A submit button placed outside the steps only belongs to the last step.
        (this.form.submitBtn || []).forEach((btn) => {
            if (!this.root.contains(btn)) {
                btn.hidden = !terminal;
            }
        });
    }

    // ---------------------------------------------------------------------
    // Extension points (the full version overrides them).
    // ---------------------------------------------------------------------

    /** Whether the steps use the conversational layout. */
    _isConversational(rootEl) { // eslint-disable-line no-unused-vars
        return false;
    }

    /** Per step: { rules, fallback } deciding where Next leads. */
    _readLogic() {
        return this.steps.map(() => ({ rules: [], fallback: '' }));
    }

    /** Where step `index` leads: a step index, 'submit', or null for "the next step in order". */
    _jump(index, pool) { // eslint-disable-line no-unused-vars
        return null;
    }

    /** Layout extras set up once the steps and progress blocks are known. */
    _setupLayout() {}

    /** Layout extras re-synced after Field Conditions changed. */
    _refreshLayout() {}

    /** Whether the layout handled a key press. */
    _onLayoutKey(e, el) { // eslint-disable-line no-unused-vars
        return false;
    }

    /** Whether key presses with nothing focused belong to these steps. */
    _ownsPageKeys() {
        return false;
    }

    /** What takes the focus when a step is shown (null: the step itself). */
    _focusTarget(stepEl) { // eslint-disable-line no-unused-vars
        return null;
    }
}
