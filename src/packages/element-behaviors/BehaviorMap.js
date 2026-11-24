/**
 * A map of behavior names to their defined classes.
 * 
 * This version works without solid-js dependencies for broader compatibility.
 * If you need reactivity, you can enhance this with your preferred reactive library.
 */

export class BehaviorMap extends Map {
    find(predicate) {
        let result = void undefined

        for (const [name, behavior] of this) {
            if (!predicate(name, behavior)) continue
            result = behavior
            break
        }

        return result
    }

    get(key) {
        return super.get(key)
    }

    set(key, value) {
        super.set(key, value)
        return this
    }

    delete(key) {
        return super.delete(key)
    }

    clear() {
        super.clear()
    }

    has(key) {
        return super.has(key)
    }

    entries() {
        return super.entries()
    }

    [Symbol.iterator]() {
        return super[Symbol.iterator]()
    }

    forEach(callbackfn, thisArg) {
        super.forEach(callbackfn, thisArg)
    }

    keys() {
        return super.keys()
    }

    get size() {
        return super.size
    }
    
    set size(n) {
        // readonly property according to TS, but in JS it is
        // assignable though nothing happens. We need this so that the property
        // behaves the same after we override it.
        super.size = n
    }
}