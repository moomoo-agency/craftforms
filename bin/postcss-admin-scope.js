/**
 * Admin CSS: hold our text sizes against admin "skins".
 *
 * Admin skins and agency kits restyle every heading and paragraph in wp-admin,
 * e.g. `.wp-admin :is(h1…h6) { font-size: 24px }` (0,1,1), which beats our
 * single-class rules (0,1,0): on davybida.com (a uCss snippet, 2026-11-04) our
 * settings nav titles came out at 24px instead of 12px.
 *
 * For every rule that sets text size, weight or line height, this adds a copy of
 * just those declarations that applies only when the element is a heading or a
 * paragraph: `.wp-admin <selector>:is(h1,h2,h3,h4,h5,h6,p)`. Everything else keeps
 * its specificity, so the balance with WordPress core styles (selects, buttons,
 * inputs) is untouched. Admin bundles only, never form CSS.
 */
const PROPS = new Set(['font-size', 'font-weight', 'line-height', 'font']);
const TEXT = ':is(h1,h2,h3,h4,h5,h6,p)';

module.exports = () => ({
    postcssPlugin: 'craftforms-admin-scope',
    Rule(rule) {
        if (rule.__cfScoped) return;
        rule.__cfScoped = true;
        for (let p = rule.parent; p; p = p.parent) {
            if (p.type === 'atrule' && /keyframes$/i.test(p.name)) return;
            if (p.type === 'rule') return;
        }
        const decls = rule.nodes.filter((n) => n.type === 'decl' && PROPS.has(n.prop.toLowerCase()));
        if (!decls.length) return;
        const selectors = rule.selectors
            .map((s) => s.trim())
            // A pseudo-element can't take a following :is(); html/body/:root aren't text.
            .filter((s) => !s.includes('::') && !/:(before|after)\b/.test(s) && !/^(html|body|:root)\b/.test(s));
        if (!selectors.length) return;
        const copy = rule.clone({ nodes: [] });
        copy.__cfScoped = true;
        copy.selectors = selectors.map((s) => (/^\.wp-admin\b/.test(s) ? s : `.wp-admin ${s}`) + TEXT);
        decls.forEach((d) => copy.append(d.clone()));
        rule.after(copy);
    },
});
module.exports.postcss = true;
