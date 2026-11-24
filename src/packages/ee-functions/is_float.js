export default function(context, mixedVar) {
    return +mixedVar === mixedVar && (!isFinite(mixedVar) || !!(mixedVar % 1))
}