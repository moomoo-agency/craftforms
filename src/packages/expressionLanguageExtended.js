// tools
import ExpressionLanguage from './expression-language/ExpressionLanguage';
import fns from './ee-functions';

let expressionLanguage = new ExpressionLanguage();

Object.keys(fns).reduce((acc, cur) => {
    expressionLanguage.register(cur, function(val) {
            return val;
        },
        fns[cur]);
}, {});

export default expressionLanguage;