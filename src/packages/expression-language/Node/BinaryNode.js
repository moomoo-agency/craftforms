"use strict";
/* eslint-disable */

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.default = void 0;

var _Node = _interopRequireDefault(require('expression-language/lib/Node/Node'));

var _range = require("expression-language/lib/lib/range");

function _interopRequireDefault(obj) { return obj && obj.__esModule ? obj : { default: obj }; }

// PHP's is_numeric(): digits with an optional sign, decimal point and exponent, and
// whitespace around them ("0.75", " 12", "1e3", ".5"). Hex and "" are not numeric.
const NUMERIC_TEXT = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?\s*$/i;

/**
 * "+" as the server works it out (Symfony BinaryNode, vendor-prefixed): text that is not
 * a number on either side joins the two, otherwise both are added as numbers. A select
 * or radio value is text ("0.75"), so plain JS turned `inches + fraction` into "620.75"
 * where the server got 62.75, and the order was refused as a price mismatch.
 */
function plus(left, right) {
  if (Array.isArray(left) || Array.isArray(right) || (left !== null && typeof left === 'object') || (right !== null && typeof right === 'object')) {
    return left + right;
  }
  const isText = v => typeof v === 'string' && !NUMERIC_TEXT.test(v);
  if (isText(left) || isText(right)) {
    return (left == null ? '' : String(left)) + (right == null ? '' : String(right));
  }
  return Number(left ?? 0) + Number(right ?? 0);
}

function _defineProperty(obj, key, value) { if (key in obj) { Object.defineProperty(obj, key, { value: value, enumerable: true, configurable: true, writable: true }); } else { obj[key] = value; } return obj; }

class BinaryNode extends _Node.default {
  constructor(_operator, _left, _right) {
    super({
      left: _left,
      right: _right
    }, {
      operator: _operator
    });

    _defineProperty(this, "compile", compiler => {
      let operator = this.attributes.operator;

      if ('matches' === operator) {
        compiler.compile(this.nodes.right).raw(".test(").compile(this.nodes.left).raw(")");
        return;
      }

      if (BinaryNode.functions[operator] !== undefined) {
        compiler.raw(`${BinaryNode.functions[operator]}(`).compile(this.nodes.left).raw(", ").compile(this.nodes.right).raw(")");
        return;
      }

      if (BinaryNode.operators[operator] !== undefined) {
        operator = BinaryNode.operators[operator];
      }

      compiler.raw("(").compile(this.nodes.left).raw(' ').raw(operator).raw(' ').compile(this.nodes.right).raw(")");
    });

    _defineProperty(this, "evaluate", (functions, values) => {
      let operator = this.attributes.operator,
          left = this.nodes.left.evaluate(functions, values); //console.log("Evaluating: ", left, operator, right);

      if (BinaryNode.functions[operator] !== undefined) {
        let right = this.nodes.right.evaluate(functions, values);

        switch (operator) {
          case 'not in':
            return right.indexOf(left) === -1;

          case 'in':
            return right.indexOf(left) >= 0;

          case '..':
            return (0, _range.range)(left, right);

          case '**':
            return Math.pow(left, right);
        }
      }

      let right = null;

      switch (operator) {
        case 'or':
        case '||':
          if (!left) {
            right = this.nodes.right.evaluate(functions, values);
          }

          return left || right;

        case 'and':
        case '&&':
          if (left) {
            right = this.nodes.right.evaluate(functions, values);
          }

          return left && right;
      }

      right = this.nodes.right.evaluate(functions, values);

      switch (operator) {
        case '|':
          return left | right;

        case '^':
          return left ^ right;

        case '&':
          return left & right;

        case '==':
          return left == right;

        case '===':
          return left === right;

        case '!=':
          return left != right;

        case '!==':
          return left !== right;

        case '<':
          return left < right;

        case '>':
          return left > right;

        case '>=':
          return left >= right;

        case '<=':
          return left <= right;

        case 'not in':
          return right.indexOf(left) === -1;

        case 'in':
          return right.indexOf(left) >= 0;

        case '+':
          return plus(left, right);

        case '-':
          return left - right;

        case '~':

          return (left?.toString() || '') + (right?.toString() || '');

        case '*':
          return left * right;

        case '/':
          return left / right;

        case '%':
          return left % right;

        case 'matches':
          let res = right.match(BinaryNode.regex_expression);
          let regexp = new RegExp(res[1], res[2]);
          return regexp.test(left);
      }
    });

    this.name = "BinaryNode";
  }

  toArray() {
    return ["(", this.nodes.left, ' ' + this.attributes.operator + ' ', this.nodes.right, ")"];
  }

}

exports.default = BinaryNode;

_defineProperty(BinaryNode, "regex_expression", /\/(.+)\/(.*)/);

_defineProperty(BinaryNode, "operators", {
  '~': '.',
  'and': '&&',
  'or': '||'
});

_defineProperty(BinaryNode, "functions", {
  '**': 'Math.pow',
  '..': 'range',
  'in': 'includes',
  'not in': '!includes'
});