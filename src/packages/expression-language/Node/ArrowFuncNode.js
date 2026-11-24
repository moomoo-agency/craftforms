'use strict';
/* eslint-disable */

Object.defineProperty(exports, '__esModule', {
    value: true
});
exports.default = void 0;

var _Node = _interopRequireDefault(require('expression-language/lib/Node/Node'));
var _SafeCallable = _interopRequireDefault(require('../SafeCallable'));

function _interopRequireDefault(obj) {
    return obj && obj.__esModule ? obj : { default: obj };
}

function _defineProperty(obj, key, value) {
    if (key in obj) {
        Object.defineProperty(obj, key, { value: value, enumerable: true, configurable: true, writable: true });
    } else {
        obj[key] = value;
    }
    return obj;
} // eslint-disable-line max-len

function array_combine(keys, values) {
    var new_array = {}, keycount = keys.length, i;

    if (!keys || !values) {
        return new_array;
    }
    //if(keycount !== values.length){
    //    return false;
    //}

    for (i = 0; i < keycount; i++) {
        new_array[keys[i]] = values[i];
    }

    return new_array;
}

class ArrowFuncNode extends _Node.default {
    constructor(parameters = {}, node) {
        super(
            {
                parameters: parameters,
                body:       node
            });

        _defineProperty(this, 'compile', compiler => {
            let _arguments = [];

            for (let parameterNode of Object.values(this.nodes.parameters)) {
                _arguments.push(compiler.subcompile(parameterNode));
            }

            compiler.raw('function (' + _arguments.join(', ') + ') { return ' + this.nodes.body !== undefined ? compiler.subcompile(this.nodes.body) : 'null' + '; }'); // eslint-disable-line max-len
        });

        _defineProperty(this, 'evaluate', (functions, values) => {
            let bodyNode = this.nodes.body;
            if (bodyNode === undefined) {
                return new _SafeCallable.default(function () {
                });
            }

            let paramNames = [];

            for (let parameterNode of Object.values(this.nodes.parameters)) {
                let nodeData = parameterNode.toArray();
                paramNames.push(nodeData[0]);
            }

            return new _SafeCallable.default(function (...args) {
                let passedValues = array_combine(paramNames, args);
                for (const [key, value] of Object.entries(passedValues)) {
                    values[key] = value;
                }

                return bodyNode.evaluate(functions, values);
            });
        });

        this.name = 'ArrowFuncNode';
    }

    toArray() {
        let array = [];

        for (let node of Object.values(this.nodes.parameters)) {
            array.push(', ');
            array.push(node);
        }

        array[0] = '(';
        array.push(') -> {');
        if (this.nodes.body !== undefined) {
            array.push(this.nodes.body);
        }
        array.push('}');

        return array;
    }

}

exports.default = ArrowFuncNode;