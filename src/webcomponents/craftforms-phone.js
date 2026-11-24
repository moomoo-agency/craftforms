/**
 * <craftforms-phone> — country flag + dial-code picker around a tel input.
 *
 * Light DOM, so skins and theme styles reach it. The server renders:
 *
 *   <craftforms-phone data-default-country="auto" data-preferred="UA,FR" data-only=""
 *                     data-flags-url="…/static/flags/" data-flags-ver="…" data-locale="uk"
 *                     data-label-country="Country" data-label-search="Search" data-label-empty="No country found"
 *                     data-label-invalid="Please enter a valid phone number.">
 *     <input type="tel" name="phone" data-cf-phone …>
 *   </craftforms-phone>
 *
 * The input stays the real field: it holds the number in international form
 * ("+380 671234567"), so the form's validation, conditions and submit treat it like
 * any text input. The server stores it as E.164 (Phone_Field::normalize()).
 */
import {
    getCountry, getCountries, parsePhone, isValidPhone, formatInternational, countryFromLocales, fixNationalPrefix,
} from './shared/phone';
import { WEBP_FLAGS } from './shared/phone-data';

const WEBP = new Set(WEBP_FLAGS);
let uid = 0;

const csv = value => String(value || '')
    .split(',')
    .map(s => s.trim().toUpperCase())
    .filter(iso => getCountry(iso));

class CraftFormsPhone extends HTMLElement {
    connectedCallback() {
        if (this._ready) return;
        this.input = this.querySelector('input');
        if (!this.input) return;
        this._ready = true;
        this._id = 'cf-phone-' + (++uid);

        this.only = csv(this.dataset.only);
        this.preferred = csv(this.dataset.preferred).filter(iso => !this.only.length || this.only.includes(iso));
        this.locale = this.dataset.locale || document.documentElement.lang || 'en';
        try {
            this.names = new Intl.DisplayNames([this.locale, 'en'], { type: 'region' });
        } catch (e) {
            this.names = null;
        }
        // Search also matches names in the visitor's own language ("укр" on an English site).
        try {
            const own = (navigator.languages || [navigator.language])[0];
            this.ownNames = own && own.split('-')[0] !== this.locale.split('-')[0]
                ? new Intl.DisplayNames([own], { type: 'region' })
                : null;
        } catch (e) {
            this.ownNames = null;
        }

        this._buildButton();
        this._onDocPointer = this._onDocPointer.bind(this);

        const initial = this.input.value ? parsePhone(this.input.value, this._defaultCountry()).iso : null;
        this.setCountry(this._allowed(initial) ? initial : this._defaultCountry());

        this.input.addEventListener('input', () => this._onInput());
        this.input.addEventListener('focus', () => this._onFocus());
        this.input.addEventListener('blur', () => this._onBlur());
        this.input.addEventListener('change', () => this._validate());
        this._validate();
    }

    disconnectedCallback() {
        document.removeEventListener('pointerdown', this._onDocPointer, true);
    }

    /** ISO code of the selected country. */
    get country() {
        return this._country || '';
    }

    setCountry(iso) {
        const country = getCountry(iso);
        if (!country) return;
        this._country = country.iso;
        this.dataset.country = country.iso;
        this.flag.src = this._flagUrl(country.iso);
        this.srLabel.textContent = `${this.dataset.labelCountry || 'Country'}: ${this._name(country.iso)} (+${country.dial})`;
        if (this.list) {
            this.list.querySelectorAll('[aria-selected="true"]').forEach(li => li.setAttribute('aria-selected', 'false'));
            const li = this.list.querySelector(`[data-iso="${country.iso}"]`);
            if (li) li.setAttribute('aria-selected', 'true');
        }
    }

    // ------------------------------------------------------------------ setup

    _buildButton() {
        this.classList.add('cf-phone');
        this.button = document.createElement('button');
        this.button.type = 'button';
        this.button.className = 'cf-phone__country';
        this.button.setAttribute('aria-haspopup', 'listbox');
        this.button.setAttribute('aria-expanded', 'false');
        this.button.setAttribute('aria-controls', this._id + '-dropdown');

        this.flag = document.createElement('img');
        this.flag.className = 'cf-phone__flag';
        this.flag.alt = '';
        this.flag.width = 20;
        this.flag.height = 15;
        const arrow = document.createElement('span');
        arrow.className = 'cf-phone__arrow';
        arrow.setAttribute('aria-hidden', 'true');
        this.srLabel = document.createElement('span');
        this.srLabel.className = 'cf-phone__sr';
        this.button.append(this.flag, arrow, this.srLabel);
        this.insertBefore(this.button, this.input);
        // The button's width and the input's start padding are both in em: measure them on
        // the same text size, or a theme whose body text is bigger than its inputs (20px vs
        // 16px) makes the button wider than the gap and the placeholder sits under it.
        const inputSize = getComputedStyle(this.input).fontSize;
        if (inputSize) this.button.style.fontSize = inputSize;

        this.button.addEventListener('click', () => (this._open ? this._close(true) : this._openList()));
        this.button.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                this._openList();
            }
        });
    }

    _buildDropdown() {
        const dd = document.createElement('div');
        dd.className = 'cf-phone__dropdown';
        dd.id = this._id + '-dropdown';
        dd.hidden = true;

        this.search = document.createElement('input');
        this.search.type = 'text';
        this.search.className = 'cf-phone__search';
        this.search.setAttribute('role', 'combobox');
        this.search.setAttribute('aria-expanded', 'true');
        this.search.setAttribute('aria-autocomplete', 'list');
        this.search.setAttribute('aria-controls', this._id + '-list');
        this.search.setAttribute('aria-label', this.dataset.labelSearch || 'Search');
        this.search.placeholder = this.dataset.labelSearch || 'Search';
        this.search.autocomplete = 'off';

        this.list = document.createElement('ul');
        this.list.className = 'cf-phone__list';
        this.list.id = this._id + '-list';
        this.list.setAttribute('role', 'listbox');
        this.list.setAttribute('aria-label', this.dataset.labelCountry || 'Country');

        this.empty = document.createElement('p');
        this.empty.className = 'cf-phone__empty';
        this.empty.textContent = this.dataset.labelEmpty || 'No country found';
        this.empty.hidden = true;

        const countries = getCountries()
            .filter(c => !this.only.length || this.only.includes(c.iso))
            .map(c => ({ ...c, name: this._name(c.iso) }));
        const collator = new Intl.Collator(this.locale);
        countries.sort((a, b) => collator.compare(a.name, b.name));
        const preferred = this.preferred.map(iso => countries.find(c => c.iso === iso)).filter(Boolean);

        const frag = document.createDocumentFragment();
        preferred.forEach(c => frag.append(this._option(c, 'p')));
        if (preferred.length) {
            const sep = document.createElement('li');
            sep.className = 'cf-phone__divider';
            sep.setAttribute('role', 'separator');
            frag.append(sep);
        }
        countries.forEach(c => frag.append(this._option(c, '')));
        this.list.append(frag);

        dd.append(this.search, this.list, this.empty);
        this.append(dd);
        this.dropdown = dd;

        this.search.addEventListener('input', () => this._filter());
        this.search.addEventListener('keydown', e => this._onSearchKey(e));
        this.list.addEventListener('click', (e) => {
            const li = e.target.closest('[role="option"]');
            if (li) this._choose(li.dataset.iso);
        });
        this.list.addEventListener('pointermove', (e) => {
            const li = e.target.closest('[role="option"]');
            if (li && li !== this._active) this._setActive(li, false);
        });
    }

    _option(country, prefix) {
        const li = document.createElement('li');
        li.id = `${this._id}-${prefix}${country.iso}`;
        li.className = 'cf-phone__option';
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', country.iso === this._country ? 'true' : 'false');
        li.dataset.iso = country.iso;
        if (prefix) li.dataset.preferred = '1';
        let own = '';
        try {
            own = this.ownNames ? this.ownNames.of(country.iso) || '' : '';
        } catch (e) {
            // unknown region for Intl
        }
        li.dataset.search = `${country.name} ${own} ${country.iso} +${country.dial}`.toLowerCase();
        const img = document.createElement('img');
        img.className = 'cf-phone__flag';
        img.alt = '';
        img.width = 20;
        img.height = 15;
        img.loading = 'lazy';
        img.src = this._flagUrl(country.iso);
        const name = document.createElement('span');
        name.className = 'cf-phone__name';
        name.textContent = country.name;
        const dial = document.createElement('span');
        dial.className = 'cf-phone__dial';
        dial.textContent = '+' + country.dial;
        li.append(img, name, dial);
        return li;
    }

    // ---------------------------------------------------------------- dropdown

    _openList() {
        if (this.input.disabled || this.input.readOnly) return;
        if (!this.dropdown) this._buildDropdown();
        this.dropdown.hidden = false;
        this._open = true;
        this.button.setAttribute('aria-expanded', 'true');
        this.search.value = '';
        this._filter();
        const selected = this.list.querySelector('[aria-selected="true"]');
        if (selected) {
            this._setActive(selected, true);
        }
        this.search.focus();
        document.addEventListener('pointerdown', this._onDocPointer, true);
    }

    _close(focusButton) {
        if (!this._open) return;
        this._open = false;
        this.dropdown.hidden = true;
        this.button.setAttribute('aria-expanded', 'false');
        this.search.removeAttribute('aria-activedescendant');
        document.removeEventListener('pointerdown', this._onDocPointer, true);
        if (focusButton) this.button.focus();
    }

    _onDocPointer(e) {
        if (!this.contains(e.target)) this._close(false);
    }

    _filter() {
        const q = this.search.value.trim().toLowerCase().replace(/^\+/, '+');
        let first = null;
        let visible = 0;
        this.list.querySelectorAll('[role="option"]').forEach((li) => {
            // While searching, the "at the top" copies would only repeat a match.
            const show = !q ? true : !li.dataset.preferred && li.dataset.search.includes(q);
            li.hidden = !show;
            if (show) {
                visible++;
                if (!first) first = li;
            }
        });
        this.list.querySelectorAll('.cf-phone__divider').forEach(sep => { sep.hidden = !!q; });
        this.empty.hidden = visible > 0;
        if (q) this._setActive(first, true);
    }

    _visibleOptions() {
        return [...this.list.querySelectorAll('[role="option"]')].filter(li => !li.hidden);
    }

    _setActive(li, scroll) {
        if (this._active) this._active.classList.remove('is-active');
        this._active = li || null;
        if (!li) {
            this.search.removeAttribute('aria-activedescendant');
            return;
        }
        li.classList.add('is-active');
        this.search.setAttribute('aria-activedescendant', li.id);
        if (scroll) li.scrollIntoView({ block: 'nearest' });
    }

    _onSearchKey(e) {
        const items = this._visibleOptions();
        const at = items.indexOf(this._active);
        switch (e.key) {
            case 'ArrowDown':
                e.preventDefault();
                this._setActive(items[Math.min(items.length - 1, at + 1)] || items[0], true);
                break;
            case 'ArrowUp':
                e.preventDefault();
                this._setActive(items[Math.max(0, at - 1)] || items[0], true);
                break;
            case 'Home':
            case 'End':
                if (!e.shiftKey) {
                    e.preventDefault();
                    this._setActive(e.key === 'Home' ? items[0] : items[items.length - 1], true);
                }
                break;
            case 'Enter':
                e.preventDefault(); // never submit the form from the country search
                if (this._active) this._choose(this._active.dataset.iso);
                break;
            case 'Escape':
                e.preventDefault();
                this._close(true);
                break;
            case 'Tab':
                this._close(false);
                break;
            default:
        }
    }

    _choose(iso) {
        const country = getCountry(iso);
        if (!country) return;
        const current = parsePhone(this.input.value, this._country);
        this.setCountry(iso);
        const national = current.national || '';
        this._setValue('+' + country.dial + ' ' + national);
        this._close(false);
        this.input.focus();
        const end = this.input.value.length;
        this.input.setSelectionRange(end, end);
    }

    // ------------------------------------------------------------------ input

    _onInput() {
        this._prefilled = false; // typed: the form's state now has this value
        // A "+" typed or pasted after the shown dial code starts a new number:
        // "+380 +33 6…" → "+33 6…".
        const value = this.input.value;
        const lastPlus = value.lastIndexOf('+');
        if (lastPlus > 0) {
            this._setValue(value.slice(lastPlus)); // dispatches input again → back here once
            return;
        }
        const parsed = parsePhone(this.input.value, this._country);
        if (parsed.iso && parsed.iso !== this._country && this._allowed(parsed.iso)) {
            this.setCountry(parsed.iso);
        }
        // The form clears custom validity in its own input listener; set ours after it.
        queueMicrotask(() => this._validate());
    }

    _onFocus() {
        const country = getCountry(this._country);
        if (!this.input.value && country && !this.input.readOnly) {
            // Shown only; the form's state is untouched until the visitor types.
            this.input.value = '+' + country.dial + ' ';
            this._prefilled = true;
        }
    }

    _onBlur() {
        const raw = this.input.value;
        const parsed = parsePhone(raw, this._country);
        if (!parsed.national) {
            if (this._prefilled) {
                this.input.value = ''; // only the dial code we showed on focus
            } else if (raw) {
                this._setValue('');
            }
        } else {
            const fixed = fixNationalPrefix(parsed);
            if (fixed !== parsed || !raw.trim().startsWith('+')) {
                this._setValue(formatInternational(fixed));
            }
        }
        this._prefilled = false;
        this._validate();
    }

    _setValue(value) {
        if (this.input.value === value) return;
        this.input.value = value;
        this.input.dispatchEvent(new Event('input', { bubbles: true }));
        this.input.dispatchEvent(new Event('change', { bubbles: true }));
    }

    _validate() {
        const parsed = parsePhone(this.input.value, this._country);
        const empty = !parsed.national;
        const ok = empty
            ? !this.input.required || !this.input.value.trim() // "+380 " alone counts as empty
            : isValidPhone(parsed) && this._allowed(parsed.iso);
        this.input.setCustomValidity(ok ? '' : (this.dataset.labelInvalid || 'Please enter a valid phone number.'));
        return ok;
    }

    // ---------------------------------------------------------------- helpers

    _allowed(iso) {
        return !!iso && !!getCountry(iso) && (!this.only.length || this.only.includes(iso));
    }

    _defaultCountry() {
        const set = String(this.dataset.defaultCountry || 'auto').toUpperCase();
        if (set !== 'AUTO' && this._allowed(set)) return set;
        return countryFromLocales(navigator.languages || [navigator.language], this.only)
            || countryFromLocales([this.locale], this.only)
            || this.only[0]
            || this.preferred[0]
            || 'US';
    }

    _name(iso) {
        try {
            return (this.names && this.names.of(iso)) || iso;
        } catch (e) {
            return iso;
        }
    }

    _flagUrl(iso) {
        const base = this.dataset.flagsUrl || '';
        const file = iso.toLowerCase() + (WEBP.has(iso.toLowerCase()) ? '.webp' : '.svg');
        return base + file + (this.dataset.flagsVer ? '?ver=' + encodeURIComponent(this.dataset.flagsVer) : '');
    }
}

if (!customElements.get('craftforms-phone')) {
    customElements.define('craftforms-phone', CraftFormsPhone);
}

export default CraftFormsPhone;
