"use strict";
/* eslint-disable */

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.default = void 0;

var _UnaryNode = _interopRequireDefault(require('expression-language/lib/Node/UnaryNode'));

function _interopRequireDefault(obj) { return obj && obj.__esModule ? obj : { default: obj }; }

/**
 * The library's UnaryNode, with "not" reading an empty list as empty, as PHP does.
 *
 * Field Conditions compile "is empty" / "is not empty" to !field / !!field. A Checkboxes
 * field, a multi-select or a Repeater with nothing chosen holds [], and in JavaScript
 * ![] is false, so "is not empty" was true in the browser while the server
 * (Condition_Compiler, PHP: ![] === true) said empty. Arrays only: strings and numbers
 * keep JavaScript's rules, which already match for '' and 0.
 */
class UnaryNode extends _UnaryNode.default {
  constructor(operator, node) {
    super(operator, node);
    const evaluate = this.evaluate;
    this.evaluate = (functions, values) => {
      const op = this.attributes.operator;
      if (op === '!' || op === 'not') {
        const value = this.nodes.node.evaluate(functions, values);
        return Array.isArray(value) ? value.length === 0 : !value;
      }
      return evaluate(functions, values);
    };
  }
}

exports.default = UnaryNode;
