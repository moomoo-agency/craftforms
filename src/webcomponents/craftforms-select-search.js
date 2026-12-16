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
 *
 * Search starts at the first letter; the best matches come first (see rank()). A
 * polite live region tells screen readers how many options match.
 */
let uid = 0;

// Case and accents don't matter ("osterreich" finds "Österreich").
const fold = text => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * How well an option's label matches the typed text, best first: 0 the label starts
 * with it ("n" → Namibia, Netherlands), 1 a word in it does ("k" → United Kingdom),
 * 2 it is anywhere in the label, 3 only in its group's name; -1 no match. Results
 * show best first, so one letter is enough to find an option.
 */
const rank = (label, group, q) => {
    if (label.startsWith(q)) return 0;
    const at = label.indexOf(q);
    if (at > 0) {
        for (let i = at; i !== -1; i = label.indexOf(q, i + 1)) {
            if (/[^a-z0-9]/.test(label[i - 1])) return 1;
        }
        return 2;
    }
    return group && group.includes(q) ? 3 : -1;
};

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

        // Screen readers hear how many options match as the visitor types.
        this.status = document.createElement('div');
        this.status.className = 'cf-select-search__status';
        this.status.setAttribute('role', 'status');
        this.status.setAttribute('aria-live', 'polite');

        dd.append(this.search, this.list, this.empty, this.status);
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
                    head.dataset.head = '1';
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
            li.dataset.label = fold(opt.textContent);
            li.dataset.group = parent ? fold(parent.label) : '';
            li.dataset.n = String(n);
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
        clearTimeout(this._announceTimer);
        this.status.textContent = '';
        document.removeEventListener('pointerdown', this._onDocPointer, true);
        if (focusSelect) this.select.focus();
    }

    _onDocPointer(e) {
        if (!this.contains(e.target)) this._close(false);
    }

    _filter() {
        const q = fold(this.search.value.trim());
        let visible = 0;
        // Sort within each run of options (a group, or the whole list without groups):
        // best match first, then the select's own order. No text: the select's order.
        let run = [];
        const place = () => {
            if (!run.length) return;
            const anchor = run[0].prev;
            run.sort((a, b) => a.score - b.score || a.n - b.n);
            const frag = document.createDocumentFragment();
            run.forEach(r => frag.append(r.li));
            if (anchor) anchor.after(frag); else this.list.prepend(frag);
            run = [];
        };
        let prev = null;
        [...this.list.children].forEach((el) => {
            if (el.dataset.head) {
                place();
                prev = el;
                return;
            }
            // The "— Select —" row is not a choice to search for.
            const score = !q ? 0 : el.classList.contains('is-placeholder') ? -1 : rank(el.dataset.label, el.dataset.group, q);
            el.hidden = score < 0;
            if (score >= 0) visible++;
            run.push({ li: el, score: score < 0 ? 9 : score, n: Number(el.dataset.n), prev });
            prev = el;
        });
        place();
        // A group heading shows when one of its options does.
        this.list.querySelectorAll('[data-head]').forEach((head) => {
            let el = head.nextElementSibling;
            let any = false;
            while (el && !el.dataset.head) {
                if (!el.hidden) { any = true; break; }
                el = el.nextElementSibling;
            }
            head.hidden = !any;
        });
        this.empty.hidden = visible > 0;
        if (q) this._setActive(this._visibleOptions()[0], true);
        this._announce(q ? visible : -1);
    }

    /** Tell screen readers the number of matches, once the visitor pauses typing. */
    _announce(count) {
        clearTimeout(this._announceTimer);
        if (count < 0) {
            this.status.textContent = '';
            return;
        }
        this._announceTimer = setTimeout(() => {
            this.status.textContent = count === 0
                ? (this.dataset.labelEmpty || 'No match')
                : count === 1
                    ? (this.dataset.labelResult || '1 result')
                    : (this.dataset.labelResults || '%d results').replace('%d', String(count));
        }, 500);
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
