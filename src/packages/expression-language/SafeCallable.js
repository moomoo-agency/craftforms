'use strict';

/* eslint-disable */

Object.defineProperty(exports, '__esModule', {
    value: true
});
exports.default = void 0;


function _defineProperty(obj, key, value) {
    if (key in obj) {
        Object.defineProperty(obj, key, { value: value, enumerable: true, configurable: true, writable: true });
    } else {
        obj[key] = value;
    }
    return obj;
} // eslint-disable-line max-len

class SafeCallable {
    constructor(callback) {
        _defineProperty(this, 'call', (...args) => {
            return this.callback.apply(this, args);
        });
        this.callback = callback;
    }
}

exports.default = SafeCallable;