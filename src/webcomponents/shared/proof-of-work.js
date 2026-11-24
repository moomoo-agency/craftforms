/**
 * Proof-of-work for the form token (includes/class-spam-protection.php).
 *
 * The server sends { salt, challenge, max }: challenge = SHA-256(salt + n) for a
 * secret n in 0..max. We try numbers until the hash matches and send n back as
 * `_cf_pow`. Runs in a Web Worker while the visitor fills the form in; where a
 * worker can't start (a strict CSP without blob: workers, an old browser) the same
 * loop runs on the main thread in short slices so typing never stutters.
 *
 * Plain synchronous SHA-256 instead of crypto.subtle: subtle is async per hash (much
 * slower for a million tiny inputs) and missing on http:// sites.
 */

/**
 * Self-contained on purpose: its source is turned into the worker's script with
 * toString(), so it must not use anything from outside its own body (and stays
 * ES5 so the build adds no helpers to it).
 */
function powSolver() {
    var K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var W = new Int32Array(64);
    var H = new Int32Array(8);

    /** SHA-256 of an ASCII string into H (8 words). */
    function hash(msg) {
        var l = msg.length;
        var n = (((l + 8) >> 6) + 1) * 16;
        var words = new Int32Array(n);
        var i, t;
        for (i = 0; i < l; i++) words[i >> 2] |= (msg.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
        words[l >> 2] |= 0x80 << (24 - (l % 4) * 8);
        words[n - 1] = l * 8;
        var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
        var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
        for (var b = 0; b < n; b += 16) {
            for (t = 0; t < 16; t++) W[t] = words[b + t];
            for (t = 16; t < 64; t++) {
                var x = W[t - 15], y = W[t - 2];
                var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
                var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
                W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
            }
            var a = h0, c1 = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
            for (t = 0; t < 64; t++) {
                var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
                var t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
                var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
                var t2 = (S0 + ((a & c1) ^ (a & c) ^ (c1 & c))) | 0;
                h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = c1; c1 = a; a = (t1 + t2) | 0;
            }
            h0 = (h0 + a) | 0; h1 = (h1 + c1) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
            h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
        }
        H[0] = h0; H[1] = h1; H[2] = h2; H[3] = h3; H[4] = h4; H[5] = h5; H[6] = h6; H[7] = h7;
        return H;
    }

    function hex(msg) {
        var out = '', w = hash(msg);
        for (var i = 0; i < 8; i++) out += ('00000000' + (w[i] >>> 0).toString(16)).slice(-8);
        return out;
    }

    /** The first number in from..to whose hash is `challenge` (hex), or -1. */
    function search(salt, challenge, from, to) {
        var target = new Int32Array(8);
        for (var i = 0; i < 8; i++) target[i] = parseInt(challenge.substr(i * 8, 8), 16) | 0;
        for (var num = from; num <= to; num++) {
            var w = hash(salt + num);
            if (w[0] === target[0] && w[1] === target[1] && w[2] === target[2] && w[3] === target[3]
                && w[4] === target[4] && w[5] === target[5] && w[6] === target[6] && w[7] === target[7]) {
                return num;
            }
        }
        return -1;
    }

    return { hex: hex, search: search };
}

const solver = powSolver();

/** SHA-256 hex of an ASCII string (exported for tests). */
export const sha256Hex = solver.hex;

let workerUrl = null;
function startWorker() {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
        return null;
    }
    try {
        if (!workerUrl) {
            const src = 'var s=(' + powSolver.toString() + ')();'
                + 'onmessage=function(e){var d=e.data;postMessage(s.search(d.salt,d.challenge,0,d.max));};';
            workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        }
        return new Worker(workerUrl);
    } catch (e) {
        return null;
    }
}

/** The same search on the main thread, 2 000 hashes at a time. */
function solveInSlices(pow) {
    return new Promise((resolve) => {
        let from = 0;
        const step = () => {
            const to = Math.min(from + 1999, pow.max);
            const found = solver.search(pow.salt, pow.challenge, from, to);
            if (found >= 0 || to >= pow.max) {
                resolve(found >= 0 ? found : null);
                return;
            }
            from = to + 1;
            setTimeout(step, 0);
        };
        step();
    });
}

/**
 * Solve a puzzle from the form-token response.
 *
 * @param {{alg?:string, salt:string, challenge:string, max:number}} pow
 * @return {Promise<number|null>} The number, or null (bad puzzle: the server decides).
 */
export function solvePow(pow) {
    if (!pow || typeof pow.salt !== 'string' || !/^[0-9a-f]{64}$/.test(pow.challenge || '')
        || !(pow.max > 0) || (pow.alg && pow.alg !== 'SHA-256')) {
        return Promise.resolve(null);
    }
    const max = Math.floor(pow.max);
    const worker = startWorker();
    if (!worker) return solveInSlices({ ...pow, max });
    return new Promise((resolve) => {
        let done = false;
        const fallback = () => {
            if (done) return;
            done = true;
            worker.terminate();
            solveInSlices({ ...pow, max }).then(resolve);
        };
        worker.onmessage = (e) => {
            if (done) return;
            done = true;
            worker.terminate();
            resolve(typeof e.data === 'number' && e.data >= 0 ? e.data : null);
        };
        // A CSP that forbids blob: workers fails here, not at new Worker().
        worker.onerror = fallback;
        worker.postMessage({ salt: pow.salt, challenge: pow.challenge, max });
    });
}
