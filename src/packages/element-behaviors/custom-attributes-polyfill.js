/**
 * Minimal Custom Attributes API polyfill
 * 
 * This provides the basic functionality needed by element-behaviors
 * without requiring the full @lume/custom-attributes package.
 */

class CustomAttributeRegistry {
    constructor() {
        this.definitions = new Map();
        this.observers = new Map();
    }

    define(name, constructor) {
        if (this.definitions.has(name)) {
            throw new Error(`Custom attribute "${name}" is already defined`);
        }

        this.definitions.set(name, constructor);

        // Find existing elements with this attribute and upgrade them
        this._upgradeExistingElements(name, constructor);

        // Set up mutation observer for future elements
        this._setupMutationObserver(name, constructor);
    }

    _upgradeExistingElements(name, constructor) {
        const selector = `[${name}]`;
        const elements = document.querySelectorAll(selector);
        
        elements.forEach(element => {
            this._createAttributeInstance(element, name, constructor);
        });
    }

    _setupMutationObserver(name, constructor) {
        if (!this.observers.has('global')) {
            const observer = new MutationObserver(mutations => {
                mutations.forEach(mutation => {
                    // Handle added nodes
                    if (mutation.type === 'childList') {
                        mutation.addedNodes.forEach(node => {
                            if (node.nodeType === Node.ELEMENT_NODE) {
                                this._checkElementForAttributes(node);
                                // Also check descendants
                                const descendants = node.querySelectorAll('*');
                                descendants.forEach(desc => this._checkElementForAttributes(desc));
                            }
                        });
                    }
                    
                    // Handle attribute changes
                    if (mutation.type === 'attributes') {
                        const element = mutation.target;
                        const attributeName = mutation.attributeName;
                        
                        if (this.definitions.has(attributeName)) {
                            console.log('case definition', element)
                            const instance = element._customAttributeInstances?.get(attributeName);
                            const newValue = element.getAttribute(attributeName);
                            const oldValue = mutation.oldValue;
                            
                            if (instance && instance.changedCallback) {
                                instance.value = newValue;
                                instance.changedCallback(oldValue || '', newValue || '');
                            } else if (newValue !== null) {
                                // Create new instance if attribute was added
                                this._createAttributeInstance(element, attributeName, this.definitions.get(attributeName));
                            }
                        }
                    }
                });
            });

            observer.observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeOldValue: true
            });

            this.observers.set('global', observer);
        }
    }

    _checkElementForAttributes(element) {
        this.definitions.forEach((constructor, name) => {
            if (element.hasAttribute(name)) {
                this._createAttributeInstance(element, name, constructor);
            }
        });
    }

    _createAttributeInstance(element, attributeName, constructor) {
        // Initialize the custom attribute instances map if it doesn't exist
        if (!element._customAttributeInstances) {
            element._customAttributeInstances = new Map();
        }

        // Don't create duplicate instances
        if (element._customAttributeInstances.has(attributeName)) {
            return;
        }

        try {
            const instance = new constructor();
            
            // Set required properties
            instance.ownerElement = element;
            instance.name = attributeName;
            instance.value = element.getAttribute(attributeName) || '';

            // Store the instance
            element._customAttributeInstances.set(attributeName, instance);

            // Call connected callback
            if (instance.connectedCallback) {
                instance.connectedCallback();
            }

            // Set up disconnection observer
            this._setupDisconnectionObserver(element, instance, attributeName);

        } catch (error) {
            console.error(`Error creating custom attribute instance for "${attributeName}":`, error);
        }
    }

    _setupDisconnectionObserver(element, instance, attributeName) {
        // Use a separate observer to detect when elements are removed
        if (!element._disconnectionObserver) {
            const observer = new MutationObserver(mutations => {
                mutations.forEach(mutation => {
                    if (mutation.type === 'childList') {
                        mutation.removedNodes.forEach(node => {
                            if (node === element || node.contains?.(element)) {
                                // Element was removed, call disconnectedCallback
                                if (instance.disconnectedCallback) {
                                    instance.disconnectedCallback();
                                }
                                
                                // Clean up
                                if (element._customAttributeInstances) {
                                    element._customAttributeInstances.delete(attributeName);
                                }
                                
                                observer.disconnect();
                                element._disconnectionObserver = null;
                            }
                        });
                    }
                });
            });

            observer.observe(document.body, {
                childList: true,
                subtree: true
            });

            element._disconnectionObserver = observer;
        }
    }

    get(name) {
        return this.definitions.get(name);
    }

    has(name) {
        return this.definitions.has(name);
    }
}

// Polyfill the global customAttributes API if it doesn't exist
if (!globalThis.customAttributes) {
    globalThis.customAttributes = new CustomAttributeRegistry();
    
    // Also add support for shadow roots
    const originalAttachShadow = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function(options) {
        const shadowRoot = originalAttachShadow.call(this, options);
        
        // Give shadow roots their own custom attributes registry
        if (!shadowRoot.customAttributes) {
            shadowRoot.customAttributes = new CustomAttributeRegistry();
        }
        
        return shadowRoot;
    };
}

export { CustomAttributeRegistry };