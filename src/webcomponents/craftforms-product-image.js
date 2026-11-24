/**
 * craftforms-product-image — product image viewer web component.
 *
 * Features:
 * - Main large image + thumbnail strip
 * - Click thumbnail → switch main image
 * - Click main image → lightbox (zoom)
 * - Image conditional logic: listens to connected craftforms-form and switches
 *   the displayed image based on field values matching configured rules.
 *
 * Form connection (same two-priority model as InfoBlock):
 *   1. DOM ancestry: closest('craftforms-form')
 *   2. data-craftforms-form="<key>" → craftforms-form[data-craftforms-key="<key>"]
 */

function parseJson(str) {
    if (!str) return null;
    try {
        return JSON.parse(str);
    } catch (e) {
        return null;
    }
}

function generateId() {
    return '_' + Math.random().toString(36).substring(2, 9);
}

class CraftFormsProductImage extends HTMLElement {
    connectedCallback() {
        // Prevent double-init if moved in DOM
        if (this._initialized) {
            return;
        }
        this._initialized = true;

        this._images       = parseJson(this.dataset.images)   || [];
        this._imageLogic   = parseJson(this.dataset.imageLogic) || [];
        this._zoomEnabled  = this.dataset.zoomEnabled !== 'false';
        this._currentIndex = 0;
        this._connectedForm = null;
        this._onInput = this._handleInput.bind(this);
        this._uid = generateId();

        this._buildDOM();
        this._bindEvents();
        this._connectToForm();

        // Show first image by default
        this._showImageAtIndex(0);
    }

    disconnectedCallback() {
        this._disconnectFromForm();
        this._destroyLightbox();
    }

    // ── DOM ────────────────────────────────────────────────────────────────────

    _buildDOM() {
        this.innerHTML = '';

        // Main image area
        this._mainWrap = document.createElement('div');
        this._mainWrap.className = 'cfpi-main';

        this._mainImg = document.createElement('img');
        this._mainImg.className = 'cfpi-main-img';
        this._mainImg.alt = '';
        this._mainImg.loading = 'eager';

        this._mainWrap.appendChild(this._mainImg);

        if (this._zoomEnabled) {
            this._zoomBtn = document.createElement('button');
            this._zoomBtn.className = 'cfpi-zoom-btn';
            this._zoomBtn.type = 'button';
            this._zoomBtn.setAttribute('aria-label', 'Zoom image');
            this._zoomBtn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>';
            this._mainWrap.appendChild(this._zoomBtn);
        }

        this.appendChild(this._mainWrap);

        // Thumbnails
        this._thumbsWrap = document.createElement('div');
        this._thumbsWrap.className = 'cfpi-thumbs';
        this._buildThumbs();
        this.appendChild(this._thumbsWrap);

        // Lightbox (created lazily on first open)
        this._lightbox = null;
    }

    _buildThumbs() {
        this._thumbsWrap.innerHTML = '';
        this._thumbEls = [];

        if (this._images.length <= 1) {
            this._thumbsWrap.hidden = true;
            return;
        }

        this._thumbsWrap.hidden = false;

        this._images.forEach((img, i) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'cfpi-thumb';
            btn.dataset.index = i;
            btn.setAttribute('aria-label', img.alt || `Image ${i + 1}`);

            const imgEl = document.createElement('img');
            imgEl.src = img.thumbUrl || img.url;
            imgEl.alt = img.alt || '';
            imgEl.loading = 'lazy';

            btn.appendChild(imgEl);
            this._thumbsWrap.appendChild(btn);
            this._thumbEls.push(btn);
        });
    }

    _ensureLightbox() {
        if (this._lightbox) return;

        this._lightbox = document.createElement('div');
        this._lightbox.className = 'cfpi-lightbox';
        this._lightbox.setAttribute('role', 'dialog');
        this._lightbox.setAttribute('aria-modal', 'true');
        this._lightbox.hidden = true;

        this._lbClose = document.createElement('button');
        this._lbClose.type = 'button';
        this._lbClose.className = 'cfpi-lb-close';
        this._lbClose.setAttribute('aria-label', 'Close');
        this._lbClose.innerHTML = '&times;';

        this._lbImg = document.createElement('img');
        this._lbImg.className = 'cfpi-lb-img';
        this._lbImg.alt = '';

        this._lightbox.appendChild(this._lbClose);
        this._lightbox.appendChild(this._lbImg);
        document.body.appendChild(this._lightbox);

        this._lbClose.addEventListener('click', () => this._closeLightbox());
        this._lightbox.addEventListener('click', (e) => {
            if (e.target === this._lightbox) this._closeLightbox();
        });

        this._lbKeyHandler = (e) => {
            if (e.key === 'Escape') this._closeLightbox();
        };
    }

    _destroyLightbox() {
        if (this._lightbox) {
            this._lightbox.remove();
            this._lightbox = null;
        }
        if (this._lbKeyHandler) {
            document.removeEventListener('keydown', this._lbKeyHandler);
        }
    }

    // ── Events ────────────────────────────────────────────────────────────────

    _bindEvents() {
        // Thumbnail clicks
        this._thumbsWrap.addEventListener('click', (e) => {
            const btn = e.target.closest('.cfpi-thumb');
            if (!btn) return;
            const idx = parseInt(btn.dataset.index, 10);
            if (!isNaN(idx)) this._showImageAtIndex(idx);
        });

        // Main image click → lightbox
        if (this._zoomEnabled) {
            this._mainWrap.addEventListener('click', () => this._openLightbox());
        }
    }

    _openLightbox() {
        const url = this._mainImg.src;
        if (!url) return;

        this._ensureLightbox();
        this._lbImg.src = url;
        this._lbImg.alt = this._mainImg.alt;
        this._lightbox.hidden = false;
        document.addEventListener('keydown', this._lbKeyHandler);
        document.body.style.overflow = 'hidden';
    }

    _closeLightbox() {
        if (!this._lightbox) return;
        this._lightbox.hidden = true;
        document.removeEventListener('keydown', this._lbKeyHandler);
        document.body.style.overflow = '';
    }

    // ── Image switching ────────────────────────────────────────────────────────

    _showImageAtIndex(index) {
        const img = this._images[index];
        if (!img) return;

        this._currentIndex = index;
        this._mainImg.src = img.url;
        this._mainImg.alt = img.alt || '';

        // Update thumbnail active state
        this._thumbEls && this._thumbEls.forEach((btn, i) => {
            btn.classList.toggle('is-active', i === index);
            btn.setAttribute('aria-pressed', String(i === index));
        });
    }

    _showImageByUrl(url, alt) {
        // Used by conditional logic when rule image isn't in the _images array
        this._mainImg.src = url;
        this._mainImg.alt = alt || '';

        // Deactivate all thumbs
        this._thumbEls && this._thumbEls.forEach(btn => {
            btn.classList.remove('is-active');
            btn.setAttribute('aria-pressed', 'false');
        });
    }

    // ── Form connection ───────────────────────────────────────────────────────

    _connectToForm() {
        // Priority 1: DOM ancestry
        let formEl = this.closest('craftforms-form');

        // Priority 2: key lookup
        if (!formEl) {
            const formKey = this.dataset.craftformsForm;
            if (formKey) {
                formEl = document.querySelector(
                    `craftforms-form[data-craftforms-key="${formKey}"]`
                );
            }
        }

        if (!formEl) return;

        this._connectedForm = formEl;
        formEl.addEventListener('oninput', this._onInput);

        // Apply current state immediately if form is already initialized
        if (typeof formEl.getFormState === 'function') {
            const state = formEl.getFormState();
            this._applyImageLogic(state);
        }
    }

    _disconnectFromForm() {
        if (this._connectedForm) {
            this._connectedForm.removeEventListener('oninput', this._onInput);
            this._connectedForm = null;
        }
    }

    _handleInput(event) {
        const fieldValues = event.detail?.data?.field;
        if (!fieldValues) return;
        this._applyImageLogic(fieldValues);
    }

    // ── Conditional logic ─────────────────────────────────────────────────────

    _applyImageLogic(fieldValues) {
        if (!this._imageLogic || !this._imageLogic.length) return;

        const matchedImage = this._findMatchingImage(fieldValues);
        if (matchedImage) {
            // If the matched image is also in the images array, use index-based switch
            const idx = this._images.findIndex(img => img.url === matchedImage.url);
            if (idx >= 0) {
                this._showImageAtIndex(idx);
            } else {
                this._showImageByUrl(matchedImage.url, matchedImage.alt);
            }
        } else {
            // No rule matched — revert to first image
            this._showImageAtIndex(0);
        }
    }

    _findMatchingImage(fieldValues) {
        for (const rule of this._imageLogic) {
            if (!rule.image || !rule.image.url) continue;

            const conditions = rule.conditions || [];
            if (!conditions.length) continue;

            const logic = rule.conditionLogic || 'and';
            const results = conditions.map(c => this._evalCondition(c, fieldValues));

            const matches = logic === 'or'
                ? results.some(Boolean)
                : results.every(Boolean);

            if (matches) return rule.image;
        }
        return null;
    }

    _evalCondition(condition, fieldValues) {
        const { field, operator, value = '', values = [] } = condition;
        const raw = fieldValues[field];

        switch (operator) {
            case 'equals':
                return String(raw ?? '') === String(value);
            case 'not-equals':
                return String(raw ?? '') !== String(value);
            case 'is-empty':
                return !raw;
            case 'is-not-empty':
                return !!raw;
            case 'one-of':
                return values.includes(String(raw ?? ''));
            case 'any-of':
                if (Array.isArray(raw)) return values.some(v => raw.includes(v));
                return values.includes(String(raw ?? ''));
            case 'all-of':
                if (Array.isArray(raw)) return values.every(v => raw.includes(v));
                return false;
            case 'none-of':
                if (Array.isArray(raw)) return !values.some(v => raw.includes(v));
                return !values.includes(String(raw ?? ''));
            default:
                return false;
        }
    }
}

if (!customElements.get('craftforms-product-image')) {
    customElements.define('craftforms-product-image', CraftFormsProductImage);
}
