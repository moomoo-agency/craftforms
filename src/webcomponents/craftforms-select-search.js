/**
 * <craftforms-select-search> — a search box on top of a long select's options.
 *
 * Light DOM, so skins and theme styles reach it. The server renders (Select Field,
 * "Search box in the list" on, single choice only):
 *
 *   <craftforms-select-search class="cf-select-search"
 *                             data-label-search="Search" data-label-empty="No match">
 *     <select name="country" …>…</select>
 *   </craftforms-select-search>
 *
 * The <select> stays the real field and stays on screen: it shows the choice, takes
 * the skin's look, the form's validation, conditions, Field Links and submit read it
 * as before. A click, Space, Enter, Alt+Down or a typed letter on it opens our list
 * instead of the browser's; picking an option sets the select's value and fires
 * input + change. The list is built from the select's options each time it opens,
 * so options that change later (catalog, field choices) are always current.
 */
let uid = 0;

// Case and accents don't matter ("osterreich" finds "Österreich").
const fold = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

class CraftFormsSelectSearch extends HTMLElement {
    connectedCallback() {
        if (this._ready) return;
        this.select = this.querySelector(':scope > select');
        if (!this.select || this.select.multiple) return;
        this._ready = true;
        this._id = 'cf-select-search-' + (++uid);
        // A Repeater row is a copy of the template: drop a list copied with it.
        this.querySelectorAll(':scope > .cf-select-search__dropdown').forEach(el => el.remove());

        this._onDocPointer = this._onDocPointer.bind(this);
        this.select.setAttribute('aria-haspopup', 'listbox');
        this.select.setAttribute('aria-expanded', 'false');

        // mousedown is where the browser opens its own list; stop it there.
        this.select.addEventListener('mousedown', (e) => {
            if (e.button !== 0 || this._locked()) return;
            e.preventDefault();
            this.select.focus();
            if (this._open) this._close(true); else this._openList('');
        });
        // On a phone the picker opens on touch, before any mousedown: a cancelled
        // touchend keeps it shut (and stops the mouse events that follow it).
        this.select.addEventListener('touchend', (e) => {
            if (this._locked() || e.touches.length) return;
            e.preventDefault();
            if (this._open) this._close(false); else this._openList('');
        });
        this.select.addEventListener('keydown', e => this._onSelectKey(e));
    }

    disconnectedCallback() {
        document.removeEventListener('pointerdown', this._onDocPointer, true);
    }

    _locked() {
        return this.select.disabled || this.select.matches(':disabled');
    }

    _onSelectKey(e) {
        if (this._locked() || e.ctrlKey || e.metaKey) return;
        const opens = e.key === ' ' || e.key === 'Enter' || e.key === 'F4'
            || (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp'));
        // A letter typed on the closed select starts a search with it.
        const typed = !e.altKey && e.key.length === 1 && e.key !== ' ';
        if (!opens && !typed) return;
        e.preventDefault();
        this._openList(typed ? e.key : '');
    }

    // ------------------------------------------------------------------ list

    _build() {
        const dd = document.createElement('div');
        dd.className = 'cf-select-search__dropdown';
        dd.hidden = true;

        this.search = document.createElement('input');
        this.search.type = 'text';
        this.search.className = 'cf-select-search__search';
        this.search.setAttribute('role', 'combobox');
        this.search.setAttribute('aria-expanded', 'true');
        this.search.setAttribute('aria-autocomplete', 'list');
        this.search.setAttribute('aria-controls', this._id + '-list');
        this.search.setAttribute('aria-label', this.dataset.labelSearch || 'Search');
        this.search.placeholder = this.dataset.labelSearch || 'Search';
        this.search.autocomplete = 'off';
        this.search.spellcheck = false;

        this.list = document.createElement('ul');
        this.list.className = 'cf-select-search__list';
        this.list.id = this._id + '-list';
        this.list.setAttribute('role', 'listbox');
        const label = this.select.labels && this.select.labels[0] ? this.select.labels[0].textContent.trim() : '';
        if (label) this.list.setAttribute('aria-label', label);

        this.empty = document.createElement('p');
        this.empty.className = 'cf-select-search__empty';
        this.empty.textContent = this.dataset.labelEmpty || 'No match';
        this.empty.hidden = true;

        dd.append(this.search, this.list, this.empty);
        this.append(dd);
        this.dropdown = dd;

        this.search.addEventListener('input', () => this._filter());
        this.search.addEventListener('keydown', e => this._onSearchKey(e));
        this.list.addEventListener('click', (e) => {
            const li = e.target.closest('[role="option"]');
            if (li && li.getAttribute('aria-disabled') !== 'true') this._choose(li);
        });
        this.list.addEventListener('pointermove', (e) => {
            const li = e.target.closest('[role="option"]');
            if (li && li !== this._active && li.getAttribute('aria-disabled') !== 'true') this._setActive(li, false);
        });
    }

    /** One row per option of the select, with its <optgroup> as a heading. */
    _fill() {
        const frag = document.createDocumentFragment();
        let group = null;
        let n = 0;
        Array.from(this.select.options).forEach((opt, index) => {
            if (opt.hidden) return;
            // The "— Select —" placeholder of a required field isn't a choice.
            if (opt.value === '' && this.select.required) return;
            const parent = opt.parentElement && opt.parentElement.localName === 'optgroup' ? opt.parentElement : null;
            if (parent !== group) {
                group = parent;
                if (parent) {
                    const head = document.createElement('li');
                    head.className = 'cf-select-search__group';
                    head.setAttribute('role', 'presentation');
                    head.textContent = parent.label;
                    head.dataset.group = '1';
                    frag.append(head);
                }
            }
            const li = document.createElement('li');
            li.id = `${this._id}-o${++n}`;
            li.className = 'cf-select-search__option' + (opt.value === '' ? ' is-placeholder' : '') + (parent ? ' is-in-group' : '');
            li.setAttribute('role', 'option');
            li.setAttribute('aria-selected', opt.selected && opt.value !== '' ? 'true' : 'false');
            if (opt.disabled || (parent && parent.disabled)) li.setAttribute('aria-disabled', 'true');
            li.dataset.index = String(index);
            li.dataset.search = fold(opt.textContent + ' ' + (parent ? parent.label : ''));
            li.textContent = opt.textContent;
            frag.append(li);
        });
        this.list.replaceChildren(frag);
    }

    _openList(text) {
        if (!this.dropdown) this._build();
        this._fill();
        this.dropdown.hidden = false;
        this._open = true;
        this.select.setAttribute('aria-expanded', 'true');
        this.search.value = text;
        this._active = null;
        this._filter();
        if (!text) {
            const selected = this.list.querySelector('[aria-selected="true"]');
            this._setActive(selected || this._visibleOptions()[0], true);
        }
        this.search.focus();
        document.addEventListener('pointerdown', this._onDocPointer, true);
    }

    _close(focusSelect) {
        if (!this._open) return;
        this._open = false;
        this.dropdown.hidden = true;
        this.select.setAttribute('aria-expanded', 'false');
        this.search.removeAttribute('aria-activedescendant');
        document.removeEventListener('pointerdown', this._onDocPointer, true);
        if (focusSelect) this.select.focus();
    }

    _onDocPointer(e) {
        if (!this.contains(e.target)) this._close(false);
    }

    _filter() {
        const q = fold(this.search.value.trim());
        let visible = 0;
        this.list.querySelectorAll('[role="option"]').forEach((li) => {
            const show = !q || li.dataset.search.includes(q);
            li.hidden = !show;
            if (show) visible++;
        });
        // A group heading shows when one of its options does.
        this.list.querySelectorAll('[data-group]').forEach((head) => {
            let el = head.nextElementSibling;
            let any = false;
            while (el && !el.dataset.group) {
                if (!el.hidden) { any = true; break; }
                el = el.nextElementSibling;
            }
            head.hidden = !any;
        });
        this.empty.hidden = visible > 0;
        if (q) this._setActive(this._visibleOptions()[0], true);
    }

    _visibleOptions() {
        return [...this.list.querySelectorAll('[role="option"]')]
            .filter(li => !li.hidden && li.getAttribute('aria-disabled') !== 'true');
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
            case 'PageDown':
            case 'PageUp':
                e.preventDefault();
                this._setActive(items[Math.max(0, Math.min(items.length - 1, at + (e.key === 'PageDown' ? 10 : -10)))], true);
                break;
            case 'Enter':
                e.preventDefault(); // never submit the form from the search box
                if (this._active) this._choose(this._active);
                break;
            case 'Escape':
                e.preventDefault();
                e.stopPropagation();
                this._close(true);
                break;
            case 'Tab':
                this._close(false);
                break;
            default:
        }
    }

    _choose(li) {
        const opt = this.select.options[Number(li.dataset.index)];
        this._close(true);
        if (!opt || this.select.value === opt.value && opt.selected) return;
        this.select.value = opt.value;
        this.select.dispatchEvent(new Event('input', { bubbles: true }));
        this.select.dispatchEvent(new Event('change', { bubbles: true }));
    }
}

if (!customElements.get('craftforms-select-search')) {
    customElements.define('craftforms-select-search', CraftFormsSelectSearch);
}

export default CraftFormsSelectSearch;
