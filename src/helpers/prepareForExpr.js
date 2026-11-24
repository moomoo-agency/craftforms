import getTokens from '../packages/getTokens';
import { isNil } from 'ramda';
import { deepmerge as merge } from 'deepmerge-ts';
import isMergeableObject from 'is-mergeable-object';

const prepareForExpr = (data, expr) => {
    let prep = getTokens(expr)
        .filter(v => !['false', 'null', 'true'].includes(v))
        .reduce((acc, cur) => {
            acc[cur] = isNil(data[cur]) ? null : data[cur];
            return acc;
        }, {});
    prep = merge(data, prep, {
        arrayMerge: (destinationArray, sourceArray) => sourceArray,
        isMergeableObject: (value) => {
            if (value instanceof File || value instanceof FileList || value instanceof FormData) {
                return false;
            } else {
                return isMergeableObject(value);
            }
        }
    });
    return prep;
}

export default prepareForExpr