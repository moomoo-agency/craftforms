import { hasIn, isNil, isEmpty, is, pathOr } from 'ramda';
import { htmlUnescape } from 'escape-goat';
import { deepmerge } from 'deepmerge-ts';

// === WHITELABEL CONFIG ===
const GLOBAL_NAMESPACE = 'CraftForms'; // whitelabel: window.{namespace}.API
const BRAND_PREFIX = 'craftforms'; // whitelabel: CSS class prefix (craftforms-notification)
// =========================

class CraftFormsNotification extends HTMLElement {
    static get observedAttributes() {
        return [
            'data-mode',
            'data-position',
            'data-duration',
            'data-stop-on-focus',
            'data-close'
        ];
    }

    constructor() {
        super();

        this.activeNotifications = [];

        this.defaults = {
            text:            '',
            duration:        8000,
            newWindow:       true,
            close:           true,
            gravity:         'top',
            position:        'right',
            stopOnFocus:     true,
            mode:            'classic',
            className:       '',
            offset:          { x: 0, y: 0 }
        };
    }

    connectedCallback() {
        // Component ready
    }

    disconnectedCallback() {
        // Cleanup
    }

    attributeChangedCallback(name) {
        this._upgradeProperty(name);
    }

    _upgradeProperty(prop) {
        const camelized = this._camalize(prop);

        if (hasIn(camelized, this)) {
            let value = this[camelized];
            delete this[camelized];
            this[camelized] = value;
        }
    }

    _fromDataset(name) {
        const dataset = { ...this.dataset };
        return !isNil(dataset[name]) ?
            htmlUnescape(dataset[name]) :
            dataset[name];
    }

    _initiateScript(text = '', type = '') {
        try {
            const opts = deepmerge(
                this.getOptions(),
                { text: text },
                { type: type }
            );

            if (!isEmpty(opts.text)) {
                return this._showNotification(opts);
            }
        } catch (err) {
            return err;
        }
    }

    _camalize(str) {
        return str
            .toLowerCase()
            .replace(/[^a-zA-Z0-9]+(.)/g, (m, chr) => chr.toUpperCase());
    }

    show(text, type) {
        this._initiateScript(text, type);
    }

    testComponent() {
        return this._initiateScript('Some test text');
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

    // Parse position like "top-right" into gravity and position
    _parsePosition(positionString) {
        const parts = positionString.split('-');
        return {
            gravity: parts[0] || 'top', // top or bottom
            position: parts[1] || 'right' // left, center, right
        };
    }

    // Build notification element
    _buildNotification(options) {
        const notificationElement = document.createElement('div');

        // Create content container
        const content = document.createElement('p');
        content.className = `${BRAND_PREFIX}-notification-text`;
        content.style.margin = '0';
        content.innerText = options.text || '';

        notificationElement.appendChild(content);

        // Add close button if enabled
        if (options.close) {
            const closeBtn = document.createElement('button');
            closeBtn.className = `${BRAND_PREFIX}-notification-close`;
            closeBtn.setAttribute('aria-label', 'Close');
            closeBtn.innerHTML = '×';
            notificationElement.appendChild(closeBtn);
        }

        // Add base classes
        notificationElement.classList.add(`${BRAND_PREFIX}-notification`);
        if (options.type) {
            notificationElement.classList.add(`${BRAND_PREFIX}-notification-${options.type}`);
        }
        if (options.className) {
            notificationElement.classList.add(options.className);
        }

        return notificationElement;
    }

    // Show notification
    _showNotification(options) {
        const notificationElement = this._buildNotification(options);
        const mode = options.mode || this._fromDataset('mode') || this.defaults.mode;

        let container;
      
        if (mode === 'inline') {
            // Inline mode - display in component location
            container = this;
            notificationElement.classList.add(`${BRAND_PREFIX}-notification-inline`);
            // Make the component visible
            this.style.display = 'block';
        } else {
            // Classic mode - overlay positioning
            container = this._getOrCreateOverlayContainer(options);
        }
        
        // Add close button functionality
        if (options.close !== false) {
            const closeBtn = notificationElement.querySelector(`.${BRAND_PREFIX}-notification-close`);
            if (closeBtn) {
                closeBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this._removeNotification(notificationElement);
                });
            }
        }
        
        // Add click handler if specified
        if (options.onClick && typeof options.onClick === 'function') {
            notificationElement.addEventListener('click', options.onClick);
        }
        
        // Add to container
        container.appendChild(notificationElement);
        this.activeNotifications.push(notificationElement);
        
        // Trigger show animation
        requestAnimationFrame(() => {
            notificationElement.classList.add(`${BRAND_PREFIX}-notification-show`);
        });
        
        // Auto-remove after duration
        if (options.duration > 0) {
            const timeout = setTimeout(() => {
                this._removeNotification(notificationElement);
            }, options.duration);
            
            notificationElement._timeout = timeout;
            
            // Pause on hover if stopOnFocus is true
            if (options.stopOnFocus) {
                notificationElement.addEventListener('mouseenter', () => {
                    clearTimeout(notificationElement._timeout);
                });
                
                notificationElement.addEventListener('mouseleave', () => {
                    notificationElement._timeout = setTimeout(() => {
                        this._removeNotification(notificationElement);
                    }, options.duration);
                });
            }
        }
        
        return notificationElement;
    }

    // Get or create overlay container
    _getOrCreateOverlayContainer(options) {
        // Parse the combined position (e.g., "top-right")
        const positionString = options.position || this._fromDataset('position') || 'top-right';
        const { gravity, position } = this._parsePosition(positionString);

        const containerClass = `${BRAND_PREFIX}-notification-container-${gravity}-${position}`;
        let container = document.querySelector(`.${containerClass}`);

        if (!container) {
            container = document.createElement('div');
            container.className = `${BRAND_PREFIX}-notification-overlay ${containerClass} ${BRAND_PREFIX}-notification-${gravity} ${BRAND_PREFIX}-notification-${position} ${BRAND_PREFIX}-notification-${gravity}-${position}`;
            document.body.appendChild(container);
        }

        return container;
    }

    // Remove notification
    _removeNotification(notificationElement) {
        if (notificationElement._timeout) {
            clearTimeout(notificationElement._timeout);
        }
        
        notificationElement.classList.remove(`${BRAND_PREFIX}-notification-show`);

        setTimeout(() => {
            if (notificationElement.parentNode) {
                notificationElement.parentNode.removeChild(notificationElement);
            }
            
            const index = this.activeNotifications.indexOf(notificationElement);
            if (index > -1) {
                this.activeNotifications.splice(index, 1);
            }
            
            // Clean up empty containers in classic mode
            this._cleanupEmptyContainers();
        }, 300); // Match CSS transition duration
    }

    // Clean up empty overlay containers
    _cleanupEmptyContainers() {
        const containers = document.querySelectorAll(`.${BRAND_PREFIX}-notification-overlay`);
        containers.forEach(container => {
            if (container.children.length === 0) {
                container.remove();
            }
        });
    }

    getOptions() {
        // Read individual data attributes
        const mode = this._fromDataset('mode');
        const position = this._fromDataset('position');
        const duration = this._fromDataset('duration');
        const stopOnFocus = this._fromDataset('stopOnFocus');
        const close = this._fromDataset('close');

        // Build options object from data attributes
        const dataOptions = {};

        if (mode) dataOptions.mode = mode;
        if (position) dataOptions.position = position;
        if (duration) dataOptions.duration = parseInt(duration, 10);
        if (stopOnFocus !== undefined) dataOptions.stopOnFocus = stopOnFocus === 'true';
        if (close !== undefined) dataOptions.close = close === 'true';

        // Merge with defaults
        return deepmerge(this.defaults, dataOptions);
    }

    // Hide all notifications
    hideAll() {
        this.activeNotifications.slice().forEach(notification => {
            this._removeNotification(notification);
        });
    }

    static isApiReady() {
        // prefix whitelabel: rename to {yourbrand}ApiHelpers
        const apiHelpers = pathOr(null, [GLOBAL_NAMESPACE, 'API', 'helpers'], window);
        return !isNil(apiHelpers) && !isEmpty(apiHelpers);
    }
}

if (!customElements.get('craftforms-notification')) {
    customElements.define('craftforms-notification', CraftFormsNotification);
}
