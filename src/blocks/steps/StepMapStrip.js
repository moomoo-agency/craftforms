import { Button } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';

const NODE_H = 34;
const GAP = 20;
const NODE_W = 150;
const LANE = 9;

/**
 * Narrow, always-visible map docked beside the steps in the editor: the steps
 * top to bottom, the plain "next" flow as short arrows between them, and every
 * jump as an arc on the right — so the shape of the form stays in view while
 * the steps themselves are edited. Light SVG, no graph library (the full map
 * is the separate panel).
 */
export default function StepMapStrip({ graph, selectedIndex, onSelect, onOpenMap, endLabel }) {
    const { nodes, edges } = graph;
    const rows = nodes.length + 1; // + Submit
    const y = i => i * (NODE_H + GAP);
    const mid = i => y(i) + NODE_H / 2;
    const rowOf = to => (to === 'submit' ? nodes.length : to);

    // Straight arrows for "go on to the next row"; arcs on lanes for everything else.
    const straight = edges.filter(e => e.kind !== 'rule' && rowOf(e.to) === e.from + 1);
    const arcs = edges
        .filter(e => !straight.includes(e))
        .map(e => ({ ...e, span: Math.abs(rowOf(e.to) - e.from) }))
        .sort((a, b) => a.span - b.span);
    const lanes = [];
    arcs.forEach((arc) => {
        const lo = Math.min(arc.from, rowOf(arc.to));
        const hi = Math.max(arc.from, rowOf(arc.to));
        let lane = 0;
        while ((lanes[lane] || []).some(([a, b]) => lo <= b && a <= hi)) lane++;
        (lanes[lane] = lanes[lane] || []).push([lo, hi]);
        arc.lane = lane;
    });
    const width = NODE_W + 14 + lanes.length * LANE;
    const height = rows * (NODE_H + GAP) - GAP;

    return (
        <aside className="cf-step-strip" aria-label={__('Step map', 'craftforms')}>
            <div className="cf-step-strip__head">
                <span>{__('Step map', 'craftforms')}</span>
                <Button size="small" variant="link" onClick={onOpenMap}>
                    {__('Open', 'craftforms')}
                </Button>
            </div>
            <div className="cf-step-strip__canvas" style={{ width, height }}>
                <svg width={width} height={height} className="cf-step-strip__edges" aria-hidden="true">
                    <defs>
                        <marker id="cf-strip-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M0 0 L8 4 L0 8 z" fill="context-stroke" />
                        </marker>
                    </defs>
                    {straight.map(e => (
                        <line
                            key={`s${e.from}`}
                            className={`cf-step-strip__edge is-${e.kind}`}
                            x1={NODE_W / 2} y1={y(e.from) + NODE_H}
                            x2={NODE_W / 2} y2={y(e.from + 1) - 2}
                            markerEnd="url(#cf-strip-arrow)"
                        />
                    ))}
                    {arcs.map((e) => {
                        const x = NODE_W + 10 + e.lane * LANE;
                        const y1 = mid(e.from);
                        const y2 = mid(rowOf(e.to));
                        return (
                            <path
                                key={`a${e.from}-${e.kind}-${e.ruleIndex ?? ''}`}
                                className={`cf-step-strip__edge is-${e.kind}`}
                                d={`M ${NODE_W} ${y1} C ${x} ${y1}, ${x} ${y2}, ${NODE_W + 2} ${y2}`}
                                markerEnd="url(#cf-strip-arrow)"
                            >
                                {e.label && <title>{e.label}</title>}
                            </path>
                        );
                    })}
                </svg>
                {nodes.map(n => (
                    <button
                        key={n.clientId}
                        type="button"
                        className={'cf-step-strip__node'
                            + (n.index === selectedIndex ? ' is-selected' : '')
                            + (n.reachable ? '' : ' is-unreachable')}
                        style={{ top: y(n.index), width: NODE_W, height: NODE_H }}
                        onClick={() => onSelect(n.index)}
                        title={n.reachable ? n.title : sprintf(
                            /* translators: %s: step title */
                            __('%s — no step leads here', 'craftforms'),
                            n.title
                        )}
                    >
                        <span className="cf-step-strip__num">{n.index + 1}</span>
                        <span className="cf-step-strip__title">{n.title}</span>
                    </button>
                ))}
                <span className="cf-step-strip__node is-end" style={{ top: y(nodes.length), width: NODE_W, height: NODE_H }}>
                    {endLabel || __('Submit', 'craftforms')}
                </span>
            </div>
        </aside>
    );
}
