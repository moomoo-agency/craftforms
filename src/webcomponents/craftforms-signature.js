/**
 * <craftforms-signature> — draw-to-sign pad for the Signature Field.
 *
 * Mouse, touch and stylus via Pointer Events. Strokes are kept as points normalised
 * to the pad size, so a resize (rotating a phone) redraws the same signature crisply
 * instead of stretching or losing it. After each stroke the pad is exported as a PNG
 * data URL into the hidden input the form reads (input/change events, like any
 * field); Clear empties it. The server stores the PNG as a protected file.
 */
const BRAND_PREFIX = 'craftforms';

class CraftFormsSignature extends HTMLElement {
    connectedCallback() {
        if (this._ready) return;
        this._ready = true;

        this._canvas = this.querySelector('canvas');
        this._input  = this.querySelector('input[data-cf-signature-state]');
        this._clearBtn = this.querySelector('[data-cf-signature-clear]');
        if (!this._canvas || !this._input) return;

        this._ctx     = this._canvas.getContext('2d');
        this._pen     = this.dataset.penColor || '#1e1e1e';
        this._strokes = [];
        this._current = null;

        this._onDown = this._onDown.bind(this);
        this._onMove = this._onMove.bind(this);
        this._onUp   = this._onUp.bind(this);
        this._canvas.addEventListener('pointerdown', this._onDown);
        this._canvas.addEventListener('pointermove', this._onMove);
        this._canvas.addEventListener('pointerup', this._onUp);
        this._canvas.addEventListener('pointercancel', this._onUp);
        this._canvas.addEventListener('lostpointercapture', this._onUp);
        this._clearBtn?.addEventListener('click', () => this.clear());

        // The form's own reset (and CraftForms' "reset after success") clears the pad.
        this._form = this.closest('form');
        this._onReset = () => setTimeout(() => this.clear(false), 0);
        this._form?.addEventListener('reset', this._onReset);

        this._ro = new ResizeObserver(() => this._resize());
        this._ro.observe(this._canvas);
        this._resize();
    }

    disconnectedCallback() {
        this._ro?.disconnect();
        this._form?.removeEventListener('reset', this._onReset);
        this._ready = false;
    }

    /** True when something has been drawn. */
    isEmpty() {
        return this._strokes.length === 0;
    }

    getValue() {
        return this._input ? this._input.value : '';
    }

    clear(notify = true) {
        this._strokes = [];
        this._current = null;
        this._redraw();
        this._commit(notify);
    }

    // ── drawing ────────────────────────────────────────────────────────────────

    _point(e) {
        const r = this._canvas.getBoundingClientRect();
        return [
            Math.min(1, Math.max(0, (e.clientX - r.left) / (r.width || 1))),
            Math.min(1, Math.max(0, (e.clientY - r.top) / (r.height || 1))),
        ];
    }

    _onDown(e) {
        if (e.button !== undefined && e.button > 0) return;
        e.preventDefault();
        try { this._canvas.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ }
        this._current = [this._point(e)];
        this._strokes.push(this._current);
        this.classList.add('has-signature');
        this._drawDot(this._current[0]);
    }

    _onMove(e) {
        if (!this._current) return;
        e.preventDefault();
        const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
        events.forEach((ev) => {
            const p = this._point(ev);
            const prev = this._current[this._current.length - 1];
            this._current.push(p);
            this._drawSegment(prev, p);
        });
    }

    _onUp() {
        if (!this._current) return;
        this._current = null;
        this._commit(true);
    }

    _lineWidth() {
        return Math.max(1.5, Math.min(3.5, (this._canvas.width / (this._dpr || 1)) / 200)) * (this._dpr || 1);
    }

    _setupPen() {
        const ctx = this._ctx;
        ctx.strokeStyle = this._pen;
        ctx.fillStyle = this._pen;
        ctx.lineWidth = this._lineWidth();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
    }

    _toPx([x, y]) {
        return [x * this._canvas.width, y * this._canvas.height];
    }

    _drawDot(p) {
        this._setupPen();
        const [x, y] = this._toPx(p);
        this._ctx.beginPath();
        this._ctx.arc(x, y, this._ctx.lineWidth / 2, 0, Math.PI * 2);
        this._ctx.fill();
    }

    _drawSegment(a, b) {
        this._setupPen();
        const [x1, y1] = this._toPx(a);
        const [x2, y2] = this._toPx(b);
        this._ctx.beginPath();
        this._ctx.moveTo(x1, y1);
        this._ctx.lineTo(x2, y2);
        this._ctx.stroke();
    }

    _redraw() {
        this._ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
        this._strokes.forEach((stroke) => {
            if (stroke.length === 1) {
                this._drawDot(stroke[0]);
                return;
            }
            for (let i = 1; i < stroke.length; i++) this._drawSegment(stroke[i - 1], stroke[i]);
        });
        this.classList.toggle('has-signature', !this.isEmpty());
    }

    _resize() {
        const rect = this._canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        // Cap the pixel ratio: 2× is plenty for a signature and keeps the PNG small.
        this._dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.round(rect.width * this._dpr);
        const h = Math.round(rect.height * this._dpr);
        if (this._canvas.width === w && this._canvas.height === h) return;
        this._canvas.width = w;
        this._canvas.height = h;
        this._redraw();
    }

    /** Export to the hidden input and tell the form. */
    _commit(notify) {
        const value = this.isEmpty() ? '' : this._canvas.toDataURL('image/png');
        if (this._input.value === value) return;
        this._input.value = value;
        if (!notify) return;
        this._input.dispatchEvent(new Event('input', { bubbles: true }));
        this._input.dispatchEvent(new Event('change', { bubbles: true }));
    }
}

if (!customElements.get(`${BRAND_PREFIX}-signature`)) {
    customElements.define(`${BRAND_PREFIX}-signature`, CraftFormsSignature);
}
