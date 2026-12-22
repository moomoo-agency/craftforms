import { hasIn, isNil, isEmpty, is, equals, last, pathOr, replace } from 'ramda';
import { htmlUnescape, htmlEscape } from 'escape-goat';
import { isValidURL, fromJson, parseJson, isVoidHtmlTag } from '../shared/utilities.js';
import { needsTemplateLogic, loadedTemplateLogic, loadTemplateLogic } from '../shared/template-logic-loader';
import { sanitizeRichHtml } from '../shared/sanitize-html';

export class InfoblockBehavior {
    // Observed attributes that trigger attributeChangedCallback
    static observedAttributes = [];

    // Wait for custom elements to be defined if they use this behavior
    static awaitElementDefined = true;

    // Behavior name for element reference pattern
    static behaviorName = 'infoblock';

    constructor(element) {
        this.element = element;

        // Initialize all properties
        this._initializeProperties();

        // Set up behavior-specific methods
        this._setupBehaviorSpecificMethods();

        // Set up the ready callback
        this._setupCollectionReadyCallback();

        // If the API is already ready when the behavior is attached, manually trigger initialization
        if (InfoblockBehavior.isApiReady()) {
            setTimeout(() => {
                if (this.onReadyCb) {
                    this.onReadyCb();
                }
            }, 50);
        }
    }

    _initializeProperties() {
        this.template = '';
        this.partials = {};
        this.specs = {};
        this.createdItems = [];
        this._boundReadyCallback = null;
        this.isDebugging = false;
        this.isError = null;

        // Form connection properties
        this._connectedForm = null;
        this._formDataContent = null;
        this._boundFormInputHandler = null;
        this._boundFormSubmitHandler = null;

        // Popover repositioning
        this._repositionHandler = null;
    }

    _connectToFormcraftForm() {
        // Priority 1: DOM ancestry — if inside a craftforms-form, bind to it directly.
        // This correctly handles multiple instances of the same form on a page.
        let formElement = this.element.closest('craftforms-form');

        // Priority 2: UUID/key lookup — only used when infoblock is outside any form.
        if (!formElement) {
            const formKey = this._fromDataset('craftformsForm', this.element, null);
            if (formKey) {
                formElement = document.querySelector(
                    `craftforms-form[data-craftforms-key="${formKey}"]`
                );
                if (!formElement) {
                    console.warn(`InfoblockBehavior: craftforms-form with key "${formKey}" not found`);
                }
            }
        }

        if (!formElement) {
            return;
        }

        this._connectedForm = formElement;
        this._boundFormInputHandler = (event) => {
            this._handleFormInput(event);
        };

        formElement.addEventListener('oninput', this._boundFormInputHandler);

        this._boundFormSubmitHandler = (event) => {
            this._handleFormInput(event);
        };
        formElement.addEventListener('onsubmit', this._boundFormSubmitHandler);

        // Get initial form data if form is already initialized
        if (typeof formElement.getFormState === 'function') {
            this._formDataContent = {
                error: {},
                errors: [],
                field: formElement.getFormState(),
                formatted: typeof formElement._getFormattedValues === 'function'
                    ? formElement._getFormattedValues() : {},
                transformations: {}
            };
        }
    }

    _handleFormInput(event) {
        const { data } = event.detail || {};
        if (data) {
            // Use full event data (includes error, errors, field, formatted, transformations)
            this._formDataContent = data;
            this._initiateScript();
        }
    }

    _disconnectFromFormcraftForm() {
        if (this._connectedForm && this._boundFormInputHandler) {
            this._connectedForm.removeEventListener('oninput', this._boundFormInputHandler);
        }
        if (this._connectedForm && this._boundFormSubmitHandler) {
            this._connectedForm.removeEventListener('onsubmit', this._boundFormSubmitHandler);
        }
        this._connectedForm = null;
        this._formDataContent = null;
        this._boundFormInputHandler = null;
        this._boundFormSubmitHandler = null;
    }

    get dataContent() {
        // Priority 1: Connected form data
        if (this._formDataContent !== null) {
            return this._formDataContent;
        }

        // Priority 2: data-content attribute
        const content = this._fromDataset('content', this.element, null);
        if (content) {
            return this._parseJson(content);
        }

        return [];
    }

    _setupCollectionReadyCallback() {
        // Collection-specific setup ready callback
        this.onReadyCb = () => {
            if (InfoblockBehavior.isApiReady()) {
                if (isEmpty(this.template)) {
                    this._setTemplates();
                }
                this._connectToFormcraftForm();
                this._initiateScript();
            }
        };

        // Store the event handler function as a property so it can be removed properly
        this._boundReadyCallback = () => {
            this.onReadyCb();
        };

        // Add event listener
        document.addEventListener(
            'craftforms.frontend.api.ready',
            this._boundReadyCallback,
            false
        );
    }

    _setupBehaviorSpecificMethods() {
        // Override dataset access to use the element
        this.dataset = this.element.dataset;

        // Override DOM methods to work with the behavior's element
        this.querySelector = this.element.querySelector.bind(this.element);
        this.querySelectorAll = this.element.querySelectorAll.bind(this.element);
        this.hasAttribute = this.element.hasAttribute.bind(this.element);
        this.getAttribute = this.element.getAttribute.bind(this.element);
        this.setAttribute = this.element.setAttribute.bind(this.element);
        this.removeAttribute = this.element.removeAttribute.bind(this.element);
        this.appendChild = this.element.appendChild.bind(this.element);

        // Define element property proxies
        const proxyProps = ['innerHTML', 'children', 'childNodes', 'classList', 'attributes'];
        proxyProps.forEach(prop => {
            if (!this.hasOwnProperty(prop)) {
                Object.defineProperty(this, prop, {
                    get: () => this.element[prop],
                    ...(prop === 'innerHTML' && {
                        set: (value) => { this.element.innerHTML = value; }
                    }),
                    configurable: true
                });
            }
        });

        // Override dispatchEvent to use the element
        this.dispatchEvent = this.element.dispatchEvent.bind(this.element);

        // Make nodeName and isSameNode work
        this.nodeName = this.element.nodeName;
        this.isSameNode = this.element.isSameNode.bind(this.element);

        // Expose critical methods on element for backward compatibility
        this._exposeCriticalMethods();
    }

    _exposeCriticalMethods() {
        // Define methods that external code expects to call directly on elements
        this._criticalMethods = [
            'reInit',
            '_getProperDataContent',
            '_getGlobalsData',
            'testComponent'
        ];

        // Expose each method on the element
        this._criticalMethods.forEach(methodName => {
            if (typeof this[methodName] === 'function') {
                this.element[methodName] = (...args) => {
                    return this[methodName](...args);
                };
            }
        });

        // Store behavior reference on element using pattern: _${behaviorName}Behavior
        this.element[`_${this.constructor.behaviorName}Behavior`] = this;
    }

    _cleanupCriticalMethods() {
        // Clean up exposed methods to prevent memory leaks
        if (this.element && this._criticalMethods) {
            this._criticalMethods.forEach(methodName => {
                delete this.element[methodName];
            });

            // Clean up behavior reference
            delete this.element[`_${this.constructor.behaviorName}Behavior`];
        }
    }

    connectedCallback(element) {
        this.element = element;
        this._setupBehaviorSpecificMethods();

        this._removeItems();

        if (InfoblockBehavior.isBuilderMode()) {
            this.onReadyCb();
        }
    }

    disconnectedCallback() {
        this._stopPopoverRepositionListener();
        this._disconnectFromFormcraftForm();
        this._removeItems();

        // Properly remove the event listener using the stored reference
        if (this._boundReadyCallback) {
            document.removeEventListener(
                'craftforms.frontend.api.ready',
                this._boundReadyCallback,
                false
            );
        }

        // Clean up exposed methods to prevent memory leaks
        this._cleanupCriticalMethods();
    }

    attributeChangedCallback(name, oldValue, newValue) {
    }

    _initiateScript() {
        try {
            this._removeItems();

            if (isEmpty(this.template)) {
                this._setTemplates();

                if (isEmpty(this.template)) {
                    throw new Error('CraftForms: no template yet');
                }
            }

            const renderRes = this._render();

            if (!isNil(renderRes)) {
                throw new Error(renderRes);
            }

            this._dispatchEvent(
                'ready',
                { el: this.element }
            );
        } catch (err) {
            console.error(err);
            return err;
        }
    }

    _upgradeProperty(prop) {
        const camelized = prop.toLowerCase()
            .replace(/[^a-zA-Z0-9]+(.)/g, (m, chr) => chr.toUpperCase());

        if (hasIn(camelized, this)) {
            let value = this[camelized];
            delete this[camelized];
            this[camelized] = value;
        }
    }

    _fromDataset(name, el = null, fallback = null) {
        const dataset = !isNil(el) ? { ...el.dataset } : { ...this.dataset };
        return !isNil(dataset[name]) ? dataset[name] : fallback;
    }

    _inDataset(name, el = null) {
        const dataset = !isNil(el) ? { ...el.dataset } : { ...this.dataset };
        return name in dataset;
    }

    _parseJson(data) {
        return parseJson(data);
    }

    _tryParseJson(str) {
        if (!is(String, str) || str.trim() === '') {
            return null;
        }

        try {
            const parsed = JSON.parse(htmlUnescape(str));
            return parsed;
        } catch (err) {
            if (this.isDebugging) {
                this.isError = err;
            }
            return null;
        }
    }

    _setTemplates() {
        const originalTmpls = this.querySelectorAll(':scope > template, :scope > [has~="subcollection"]');
        const virtualTmpl = document.createElement('template');
        virtualTmpl.classList.add('uniParentTmpl');
        if ([...originalTmpls].length) {
            [...originalTmpls].forEach((tmpl) => {
                virtualTmpl.content.appendChild(tmpl.cloneNode(true));
            });
        }

        if (!InfoblockBehavior.isBuilderMode() && [...originalTmpls].length > 0) {
            this.innerHTML = '';
        }

        //console.log('HTML structure for debugging:', this.getVirtualTemplateHTML(virtualTmpl))

        let partials = {};

        const traversed = this._traverseTmpl(virtualTmpl, partials);
        partials = Object.keys(partials)
            .reduce((acc, cur) => {
                if (is(Array, partials[cur])) {
                    acc[cur] = partials[cur].join('');
                } else {
                    acc[cur] = partials[cur];
                }
                return acc;
            }, {});
        this.partials = partials;
        this.template = htmlUnescape(traversed);
        //console.log('Template/partials:', this.template, this.partials)
        const regexp = new RegExp(/(data-expression+(-+[a-z]+)*="{{(.*?)}}"|data-expression+(-+[a-z]+)*="{{{(.*?)}}}")/g); // eslint-disable-line max-len

        if (!isEmpty(this.partials)) {
            Object.keys(this.partials).map((v) => {
                const matched = this.partials[v].match(regexp);
                if (!isNil(matched)) {
                    matched.map((s) => {
                        let submatched = s.match(/[^{]{{[^{].*?[^}]}}[^}]|[^{]{{{[^{].*?[^}]}}}[^}]/);
                        if (!isNil(submatched)) {
                            submatched = submatched[0];
                            if ('{' !== submatched.substring(0, 1)) {
                                submatched = submatched.slice(1);
                            }
                            if ('}' !== submatched.substring(0, -1)) {
                                submatched = submatched.slice(0, -1);
                            }
                            this.partials[v] = replace(s, htmlUnescape(submatched), this.partials[v]);
                        }
                    });
                }
            });
        }

        const matched2 = this.template.match(regexp);
        if (!isNil(matched2)) {
            matched2.map((s) => {
                let submatched2 = s.match(/[^{]{{[^{].*?[^}]}}[^}]|[^{]{{{[^{].*?[^}]}}}[^}]/);
                if (!isNil(submatched2)) {
                    submatched2 = submatched2[0];
                    if ('{' !== submatched2.substring(0, 1)) {
                        submatched2 = submatched2.slice(1);
                    }
                    if ('}' !== submatched2.substring(0, -1)) {
                        submatched2 = submatched2.slice(0, -1);
                    }
                    this.template = replace(s, htmlUnescape(submatched2), this.template);
                }
            });
        }
    }

    _uniqid() {
        return 'e' + Math.random().toString(16).substring(2, 8);
    }

    // use for debugging purposes
    /*getVirtualTemplateHTML(virtualTmpl) {
        if (!virtualTmpl || !virtualTmpl.content) {
            return '';
        }

        return this._traverseAndGetHTML(virtualTmpl.content);
    }

    _traverseAndGetHTML(node) {
        let html = '';

        if (node.nodeType === Node.ELEMENT_NODE) {
            const tagName = node.tagName.toLowerCase();
            html += `<${tagName}`;

            if (node.attributes && node.attributes.length > 0) {
                for (const attr of node.attributes) {
                    html += ` ${attr.name}="${attr.value}"`;
                }
            }

            // Get children nodes, handling template elements specially
            let children = [];
            if (tagName === 'template') {
                // For template elements, get content from template.content instead of direct children
                if (node.childNodes.length === 0 && node.content) {
                    children = [...node.content.childNodes];
                } else {
                    children = [...node.childNodes];
                }
            } else {
                children = [...node.childNodes];
            }

            if (children.length === 0 && voidTags.includes(tagName)) {
                html += ' />';
            } else {
                html += '>';

                for (const child of children) {
                    html += this._traverseAndGetHTML(child);
                }

                html += `</${tagName}>`;
            }
        } else if (node.nodeType === Node.TEXT_NODE) {
            html += node.textContent;
        } else if (node.nodeType === Node.COMMENT_NODE) {
            html += `<!--${node.textContent}-->`;
        } else if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
            for (const child of node.childNodes) {
                html += this._traverseAndGetHTML(child);
            }
        }

        return html;
    }*/

    /**
     * Determines if a node should be treated as a collection source
     * Matches both <template> elements and elements with has="subcollection"
     */
    _isCollectionSourceNode(node) {
        if (!node || node.nodeType !== 1) return false;

        // <template> elements are always collection sources
        if (node.nodeName === 'TEMPLATE') return true;

        // Check for has="subcollection" (supports multiple space-separated behaviors)
        if (node.hasAttribute && node.hasAttribute('has')) {
            const hasValue = node.getAttribute('has');
            const behaviors = hasValue.split(/\s+/);
            return behaviors.includes('subcollection');
        }

        return false;
    }

    _traverseTmpl(targetNode, partials) {
        const onlyTagRegexp = new RegExp('<[a-zA-Z]+[a-zA-Z-_:0-9]*( [a-zA-Z-_:0-9]+=".+")*\\/? *>');
        const curlyReplaceReg = new RegExp('^\{\{+|\}+\}$', 'g')
        const { nodeType, nodeName } = targetNode;
        const isTheSameEl = this.nodeName === nodeName && this.isSameNode(targetNode);

        // Determine if this is a collection source node
        const isCollectionSource = this._isCollectionSourceNode(targetNode);
        const isTemplate = 'TEMPLATE' === nodeName;

        // Extract attributes based on element type:
        // - data-condition: any element (existing behavior)
        // - data-source: only <template> or has="subcollection" elements
        // - data-recursive-name: only <template> elements
        const dataset = { ...targetNode.dataset };
        let { source, condition, recursiveName } = dataset;

        // Apply attribute restrictions
        if (!isCollectionSource) {
            source = undefined; // data-source only on templates or subcollections
        }
        if (!isTemplate) {
            recursiveName = undefined; // data-recursive-name only on templates
        }

        // Initialize processing variables
        let data = [];
        let conditionVar = null;
        let cloned = null;
        let openingTag = '';

        // Clean curly braces from attribute values
        source = source ? source.replace(curlyReplaceReg, '') : source;
        condition = condition ? condition.replace(curlyReplaceReg, '') : condition;
        recursiveName = recursiveName ? recursiveName.replace(curlyReplaceReg, '') : recursiveName;

        if (!isNil(targetNode.hasAttributes) && targetNode.hasAttributes()) {
            for (const attr of targetNode.attributes) {
                targetNode.setAttribute(attr.name, htmlEscape(htmlUnescape(attr.value)));
            }
        }

        if (1 === nodeType) {
            if (!isTemplate && !isTheSameEl) {
                cloned = targetNode.cloneNode(true);
            }

            let children = [];
            if ('TEMPLATE' === nodeName) {
                if (isEmpty([...targetNode.children]) && !isNil(targetNode.content)) {
                    children = [...targetNode.content.childNodes];
                } else {
                    children = [...targetNode.childNodes];
                }
            } else {
                children = [...targetNode.childNodes];
            }

            // Determine if we need to create a partial:
            // - For conditional rendering (when 'condition' is set)
            // - For recursive templates (when 'recursiveName' is set, allowing self-reference)
            const shouldCreatePartial = !isNil(condition) || !isNil(recursiveName);

            // before
            if (isTheSameEl) {
                const attr = targetNode.getAttribute('data-content');
                if (!isNil(attr)) {
                    conditionVar = [...attr]
                        .filter(v => !equals(v, '{') && !equals(v, '}'))
                        .join('');
                    data.push(`{{> ${conditionVar}}}`);
                }
            } else if (isTemplate) {
                if (targetNode.classList.contains('uniParentTmpl')) {
                    // Root template wrapper
                    data.push('{{#.}}');
                } else if (shouldCreatePartial) {
                    // Create a partial for:
                    // 1. Conditional rendering - shows/hides content based on condition
                    // 2. Recursive templates - allows template to reference itself via recursiveName
                    // Note: recursiveName is only valid for templates (filtered in dataset extraction)
                    conditionVar = !isNil(recursiveName) ? recursiveName : this._uniqid();

                    if (!isNil(condition)) {
                        // Conditional partial: render named partial only if condition is true
                        data.push(`{{> ${condition} ? "${conditionVar}" : ""}}`);
                    } else {
                        // Unconditional partial: always render (used for recursion)
                        data.push(`{{> "${conditionVar}"}}`);
                    }
                } else if (!isNil(source)) {
                    // Simple loop over source array
                    data.push(`{{#${source}}}`);
                }
            } else if (isCollectionSource) {
                // Handle has="subcollection" elements
                if (!isNil(source)) {
                    // Check if we need to create a conditional partial wrapper
                    if (!isNil(condition)) {
                        // SubCollection with condition: create a conditional partial
                        conditionVar = this._uniqid();
                        data.push(`{{> ${condition} ? "${conditionVar}" : ""}}`);

                        // Prepare the subcollection content for the partial
                        if (!isNil(cloned)) {
                            cloned.removeAttribute('data-condition'); // Remove condition from cloned element
                            cloned.innerHTML = '';
                            const matched = cloned.outerHTML.match(onlyTagRegexp);
                            openingTag = !isNil(matched) && !isEmpty(matched) ? matched[0] : '';
                        }
                        // DON'T push loop start here - it will be part of the partial content
                    } else {
                        // SubCollection without condition: output tag directly
                        // This makes the element wrap the loop: <ul>{{#items}}...{{/items}}</ul>
                        if (!isNil(cloned)) {
                            cloned.innerHTML = '';
                            const matched = cloned.outerHTML.match(onlyTagRegexp);
                            openingTag = !isNil(matched) && !isEmpty(matched) ? matched[0] : '';
                            data.push(openingTag);
                        }
                        // Push loop start only when there's NO condition
                        data.push(`{{#${source}}}`);
                    }
                }
            } else {
                // Handle partials and conditionals for non-template elements
                if (shouldCreatePartial) {
                    // Generate or use provided partial name
                    conditionVar = !isNil(recursiveName) ? recursiveName : this._uniqid();

                    if (!isNil(condition)) {
                        // Conditional: show element only if condition is true
                        data.push(`{{> ${condition} ? "${conditionVar}" : ""}}`);
                    } else {
                        // Unconditional partial: for recursive structures
                        data.push(`{{> "${conditionVar}"}}`);
                    }

                    // Store opening tag for wrapping partial content later
                    if (!isNil(cloned)) {
                        cloned.innerHTML = '';
                        const matched = cloned.outerHTML.match(onlyTagRegexp);
                        openingTag = !isNil(matched) && !isEmpty(matched) ? matched[0] : '';
                    }
                } else if (!isEmpty(children) && !isNil(children) && !isNil(cloned)) {
                    // Element with children: output opening tag, children will be processed recursively
                    cloned.innerHTML = '';
                    const matched = cloned.outerHTML.match(onlyTagRegexp);
                    openingTag = !isNil(matched) && !isEmpty(matched) ? matched[0] : '';
                    data.push(openingTag);
                } else {
                    // Leaf element: output complete HTML
                    data.push(targetNode.outerHTML);
                }
            }

            children.reduce((acc, node) => {
                let childData = this._traverseTmpl(node, partials);

                // If both source (loop) and condition exist, child content goes into a partial
                // and needs to be wrapped in the loop iterator
                if (!isNil(source) && !isNil(condition) && !isNil(conditionVar)) {
                    childData = `{{#${source}}}${childData}{{/${source}}}`;
                }

                if (!isNil(conditionVar)) {
                    // Content goes into a partial (for conditions or recursive templates)
                    if (isNil(partials[conditionVar])) {
                        partials[conditionVar] = [];
                    }
                    partials[conditionVar].push(childData);
                } else {
                    // Content goes directly into the template
                    data.push(childData);
                }
            }, {});

            // after - closing tags and cleanup
            if (isTemplate) {
                if (targetNode.classList.contains('uniParentTmpl')) {
                    data.push('{{/.}}');
                } else if (!isNil(source) && isNil(condition)) {
                    data.push(`{{/${source}}}`);
                }
            } else if (isCollectionSource && !isNil(source)) {
                if (isNil(condition)) {
                    // SubCollection without condition: close loop and add closing tag normally
                    data.push(`{{/${source}}}`);

                    if (!isNil(cloned) && !isEmpty(openingTag)) {
                        cloned.innerHTML = '';
                        const closingTag = last(cloned.outerHTML.split(openingTag).filter(v => v));
                        data.push(closingTag);
                    }
                } else {
                    // SubCollection with condition: wrap the partial content with opening tag, loop, and closing tag
                    if (!isNil(conditionVar) && !isNil(cloned) && !isEmpty(openingTag)) {
                        if (isNil(partials[conditionVar])) {
                            partials[conditionVar] = [];
                        }
                        cloned.innerHTML = '';
                        const closingTag = last(cloned.outerHTML.split(openingTag).filter(v => v));
                        // Wrap: <ul> + loop structure with content + </ul>
                        const wrappedContent = openingTag + partials[conditionVar].join('') + closingTag;
                        partials[conditionVar] = [wrappedContent];
                    }
                }
            } else if (!shouldCreatePartial && !isEmpty(children) && !isNil(children) && !isNil(cloned)) {
                cloned.innerHTML = '';
                const closingTag = last(cloned.outerHTML.split(openingTag).filter(v => v));
                data.push(closingTag);
            } else if (shouldCreatePartial && !isNil(conditionVar) && !isNil(cloned) && !isEmpty(openingTag)) {
                // For conditional non-template elements (including subcollections), wrap the partial content with element tags
                // Initialize partial if not already set (for empty conditional elements)
                if (isNil(partials[conditionVar])) {
                    partials[conditionVar] = [];
                }
                cloned.innerHTML = '';
                const closingTag = last(cloned.outerHTML.split(openingTag).filter(v => v));
                const wrappedContent = openingTag + partials[conditionVar].join('') + closingTag;
                partials[conditionVar] = [wrappedContent];
            }
        } else if (3 === nodeType) {
            data.push(targetNode.nodeValue);
        }

        return data.join('');
    }

    _getProperDataContent() {
        try {
            const rawData = this.dataContent;

            // Handle different data types
            if (is(Array, rawData) || is(Object, rawData)) {
                return rawData;
            }

            if (is(String, rawData) && !isEmpty(rawData)) {
                const trimmedData = rawData.trim();

                // Try to parse as JSON
                const parsedJson = this._tryParseJson(trimmedData);
                if (parsedJson !== null) {
                    return this._parseJson(parsedJson);
                }

                // Return as string if it's not a URL and not parseable JSON
                return trimmedData;
            }

            // Return empty array for null/undefined/other types
            return [];
        } catch (err) {
            if (this.isDebugging) {
                this.isError = err;
            }
            return [];
        }
    }

    _dispatchEvent(name, data = null) {
        const args = {
            bubbles: false,
            cancelable: true,
            detail: data
        };
        const event = new CustomEvent(name, args);
        const eventGlobal = new CustomEvent(`craftforms-infoblock-${name}`, args);

        this.element.dispatchEvent(event);
        window.dispatchEvent(eventGlobal);
    }

    /**
     * Sanitizes a Mustache template by removing orphaned opening braces
     * that don't have matching closing braces.
     * Handles: {{, {{{, some{{text, {{{{
     */
    _sanitizeTemplate(template) {
        if (!template) return template;

        let result = template;
        let changed = true;

        // Iterate until no more changes (handles nested cases)
        while (changed) {
            const before = result;

            // Remove orphaned {{{ that don't have matching }}}
            // Match {{{ not followed by valid content and }}}
            result = result.replace(/\{\{\{(?![^{}]*?\}\}\})/g, '');

            // Remove orphaned {{ that don't have matching }}
            // Match {{ (not followed by {) that doesn't have matching }}
            result = result.replace(/\{\{(?!\{)(?![^{}]*?\}\})/g, '');

            changed = (before !== result);
        }

        return result;
    }

    /**
     * Safe render wrapper with recursion depth limiting
     * Prevents infinite recursion by tracking partial rendering depth
     */
    _safeRenderWithDepthLimit(mustache, template, data, partials, config, maxDepth = 50) {
        // Store original partials for modification tracking
        const originalPartials = partials || {};
        let renderDepth = 0;
        const maxRenderDepth = maxDepth;

        // Create a custom Writer to intercept renderPartial calls
        const CustomWriter = function() {
            mustache.Writer.call(this);
        };
        CustomWriter.prototype = Object.create(mustache.Writer.prototype);

        // Override renderPartial to track depth
        const originalRenderPartial = mustache.Writer.prototype.renderPartial;
        CustomWriter.prototype.renderPartial = function(token, context, partials, config) {
            renderDepth++;

            if (renderDepth > maxRenderDepth) {
                renderDepth--;
                return '<!-- Recursion limit reached -->';
            }

            try {
                const result = originalRenderPartial.call(this, token, context, partials, config);
                renderDepth--;
                return result;
            } catch (err) {
                renderDepth--;
                throw err;
            }
        };

        // Create custom writer instance
        const writer = new CustomWriter();

        try {
            return writer.render(template, data, originalPartials, config);
        } catch (err) {
            // Reset depth on error
            renderDepth = 0;
            throw err;
        }
    }

    /**
     * Inside a Repeater row, {{error.player_name}} and {{field.player_name}} mean that
     * row's field: the form keys them "players.2.player_name", and the row's blocks are
     * copies of one template that can't know their index (it also changes when a row
     * above is removed). Overlay the row's own values under their short names.
     */
    _withRowScope(content) {
        const item = this.element?.closest?.('.cf-repeater-item');
        const repeater = item?.closest('craftforms-repeater');
        if (!item || !repeater || !item.parentElement) return content;

        const idx = Array.prototype.indexOf.call(item.parentElement.children, item);
        const group = repeater.dataset.name || 'items';
        const prefix = `${group}.${idx}.`;

        const scoped = { ...content };
        ['error', 'field'].forEach(ns => {
            const src = content[ns];
            if (!src || typeof src !== 'object') return;
            const own = {};
            Object.keys(src).forEach(k => {
                if (k.startsWith(prefix)) own[k.slice(prefix.length)] = src[k];
            });
            const nested = src[group]?.[idx];
            if (nested && typeof nested === 'object') Object.assign(own, nested);
            if (Object.keys(own).length || ns === 'error') {
                // Errors: a row shows only its own, never a same-named field outside it.
                scoped[ns] = ns === 'error' ? { ...src, ...this._blankShortNames(item), ...own } : { ...src, ...own };
            }
        });
        return scoped;
    }

    /** Short names of the fields in a row, as empty strings (a row with no error shows none). */
    _blankShortNames(item) {
        const out = {};
        item.querySelectorAll('[name]').forEach(el => {
            const m = /^[^.]+\.\d+\.(.+)$/.exec(el.getAttribute('name') || '');
            if (m) out[m[1]] = '';
        });
        return out;
    }

    _render() {
        try {
            const dataContent = this._getProperDataContent();

            if (!isNil(dataContent) && !isEmpty(dataContent)) {
                const mustache = pathOr(null, ['CraftForms', 'API', 'helpers', 'mustache'], window);
                let content = dataContent;

                if (!isNil(mustache)) {
                    content = is(Array, content)
                        ? content.map(v => is(String, v) ? v : ({ ...v, ...this.specs }))
                        : this._withRowScope({ ...content, ...this.specs });
                    const config = {};

                    // {{#if …}} sections and {{tag|fallback}} first (shared/template-logic.js),
                    // then sanitize template and partials before rendering.
                    const expressionLanguage = pathOr(null, ['CraftForms', 'API', 'helpers', 'expressionLanguage'], window);
                    // That code is a separate file, fetched only when a template uses it;
                    // until it's here the block keeps what it shows and renders again after.
                    const logic = loadedTemplateLogic();
                    if (!logic && !is(Array, content)
                        && [this.template, ...Object.values(this.partials || {})].some(needsTemplateLogic)) {
                        loadTemplateLogic().then(() => this.isConnected && this._render(), () => {});
                        return;
                    }
                    const withLogic = tpl => (is(Array, content) || !logic ? tpl : logic.renderTemplateLogic(tpl, content, expressionLanguage));
                    const sanitizedTemplate = this._sanitizeTemplate(withLogic(this.template));
                    const sanitizedPartials = {};
                    for (const [name, partial] of Object.entries(this.partials || {})) {
                        sanitizedPartials[name] = this._sanitizeTemplate(withLogic(partial));
                    }

                    // Use safe render wrapper to prevent infinite recursion
                    const rendered = this._safeRenderWithDepthLimit(
                        mustache,
                        sanitizedTemplate,
                        content,
                        sanitizedPartials,
                        config
                    );
                    this._appendHtml(rendered);
                    this._updateHideWhenEmpty(rendered);

                    this._dispatchEvent(
                        'rendered',
                        { el: this, content: dataContent }
                    );
                }
            } else {
                this._removeItems();
                this._updateHideWhenEmpty('');
            }
        } catch (err) {
            console.log(err)
            return err;
        }
    }

    _appendHtml(str) {
        const dataContent = this._getProperDataContent();
        let targetEl = this;
        const tag = ['TBODY', 'TABLE', 'TR', 'TD', 'TH', 'TFOOT', 'THEAD'].includes(this.nodeName) ? this.nodeName : 'div';

        let el = document.createElement(tag);
        // Templates are unescaped from editor text, so kses never saw them as HTML.
        el.insertAdjacentHTML('afterbegin', sanitizeRichHtml(str));

        this._removeItems();

        // If there are element children, clear and append them with the text between them.
        // Text that sits beside elements is kept: a dynamic label renders as
        // "Finish: {{field.x}}<span>*</span>", and appending only the elements lost the words.
        // Whitespace-only text with a line break is template formatting and stays out, as before.
        if (el.children.length > 0) {
            el = this._clearItem(el);
            [...el.childNodes].forEach((child) => {
                if (child.nodeType === 3 && !child.nodeValue.trim() && /[\r\n]/.test(child.nodeValue)) {
                    return;
                }
                if (child.nodeType !== 1 && child.nodeType !== 3) {
                    return;
                }
                this._addItem(child);
                targetEl.appendChild(child);
            });
        } else {
            // Fallback: handle text-only content (no element children, only text nodes)
            [...el.childNodes].forEach((child) => {
                this._addItem(child);
                targetEl.appendChild(child);
            });
        }

        this._dispatchEvent(
            'appended-html',
            { el: this, content: dataContent }
        );
    }

    _updateHideWhenEmpty(rendered) {
        if (!this.element.hasAttribute('data-hide-empty')) return;

        const hasContent = rendered && rendered.trim().length > 0;

        if (this.element.hasAttribute('data-cf-error-popover')) {
            if (hasContent) {
                this._positionPopoverError();
                this.element.style.display = 'block';
                // Promote to the top layer so positioning stays viewport-relative even under a
                // transformed/filtered ancestor (see _positionPopoverError()). Falls back to plain
                // `position: absolute` in-flow-ish display in browsers without Popover API support.
                if (typeof this.element.showPopover === 'function' && !this.element.matches(':popover-open')) {
                    try { this.element.showPopover(); } catch (e) {}
                }
                this._startPopoverRepositionListener();
            } else {
                this.element.style.display = '';
                if (typeof this.element.hidePopover === 'function' && this.element.matches(':popover-open')) {
                    try { this.element.hidePopover(); } catch (e) {}
                }
                this._stopPopoverRepositionListener();
            }
        } else {
            this.element.style.display = hasContent ? '' : 'none';
        }
    }

    _positionPopoverError() {
        const fieldWrapper = this.element.parentElement?.closest(
            '[data-craftforms-field], .wp-block-craftforms-text-input-field, ' +
            '.wp-block-craftforms-radio-field, .wp-block-craftforms-checkboxes-field, ' +
            '.wp-block-craftforms-select-field, .wp-block-craftforms-textarea-field, ' +
            '.wp-block-craftforms-file-field, .wp-block-craftforms-booking-datepicker-field'
        ) || this.element.parentElement;
        if (!fieldWrapper) return;

        const rect = fieldWrapper.getBoundingClientRect();
        const el = this.element;
        el.style.insetInlineStart = rect.left + 'px';
        el.style.insetBlockStart  = rect.bottom + 'px';
        el.style.maxWidth = rect.width + 'px';
    }

    _startPopoverRepositionListener() {
        if (this._repositionHandler) return;
        this._repositionHandler = () => this._positionPopoverError();
        window.addEventListener('scroll', this._repositionHandler, { passive: true, capture: true });
        window.addEventListener('resize', this._repositionHandler, { passive: true });
    }

    _stopPopoverRepositionListener() {
        if (!this._repositionHandler) return;
        window.removeEventListener('scroll', this._repositionHandler, { capture: true });
        window.removeEventListener('resize', this._repositionHandler);
        this._repositionHandler = null;
    }

    _clearItem(node) {
        // attrs to clear
        const attrs = ['id'];

        attrs.forEach(i =>
            node.removeAttribute(i)
        );

        [...node.classList].forEach((classname) => {
            if (!isNil(classname.match(/craftforms/))) {
                node.classList.remove(classname);
            }
        });

        if (isEmpty(node.classList)) {
            node.removeAttribute('class');
        }

        if (!isNil(node.hasAttributes) && node.hasAttributes()) {
            for (const attr of node.attributes) {
                if (!isNil(attr.value)) {
                    node.setAttribute(attr.name, htmlUnescape(attr.value));
                }
            }
        }

        const children = [...node.children];

        if (!isEmpty(children)) {
            children.map((child) => {
                const newChild = this._clearItem(child);
                node.replaceChild(newChild, child);
            });
        }

        return node;
    }

    _addItem(node) {
        // Marked in the markup too: a builder canvas (Divi's) copies the rendered infoblock into a
        // new element, whose createdItems doesn't know the copied output, so it rendered twice.
        if (node && node.nodeType === 1 && node.tagName !== 'TEMPLATE') {
            node.setAttribute('data-cf-rendered', '');
        }
        this.createdItems.push(node);
    }

    _removeItems() {
        this.createdItems.forEach(child => {
            if (child && child.tagName !== 'TEMPLATE' && child.remove) {
                child.remove();
            }
        });
        this.createdItems = [];
        // Output an earlier instance left behind (copied markup): only nodes we rendered ourselves.
        const host = this.element || null;
        if (host && host.querySelectorAll) {
            host.querySelectorAll(':scope > [data-cf-rendered]').forEach((child) => child.remove());
        }
    }

    reInit() {
        this._removeItems();
        if (InfoblockBehavior.isBuilderMode()) {
            this.template = '';
            this.partials = {};
        }
        this._initiateScript();
    }

    testComponent() {
        this.isDebugging = true;
        this.isError = null;

        this.template = '';
        this.partials = {};
        this._initiateScript();

        this.isDebugging = false;
        return this.isError;
    }

    // Static methods
    static isApiReady() {
        const craftformsApiHelpers = pathOr(null, ['CraftForms', 'API', 'helpers'], window);
        return !isNil(craftformsApiHelpers) && !isEmpty(craftformsApiHelpers);
    }

    static isBuilderMode() {
        //console.log(window.document)
        // TODO
        /*const craftformsInner = pathOr(false, ['CraftFormsInner'], window);
        return false !== craftformsInner;*/
        return true;
    }

    static getBaseObservedAttributes() {
        return InfoblockBehavior.observedAttributes;
    }
}