/**
 * Step map canvas (React Flow). Loaded on demand from StepMapModal so the
 * library stays out of the block editor bundle until someone opens the map.
 * Its base CSS is build/css/step-map.css, enqueued with the form editor.
 *
 * Layout: the steps in one row, in their order, so "go on to the next step" is
 * always a straight arrow. Every other connection is an arc: jumps forward above
 * the row, jumps back below it, each on its own lane (the docked strip's model,
 * turned sideways), so arcs never lie on top of each other. Steps can be dragged
 * to look at something; the positions are not saved and "Tidy" puts them back.
 */
import { useMemo, useState, useEffect, useCallback } from '@wordpress/element';
import {
    ReactFlow, ReactFlowProvider, Background, Controls, ControlButton, MarkerType, Handle, Position,
    BaseEdge, EdgeLabelRenderer, useNodesState, useReactFlow,
} from '@xyflow/react';
import { __, _n, sprintf } from '@wordpress/i18n';

const COL = 280;
const LANE = 40;     // vertical room per arc lane: label chip + gap
const ARC_GAP = 28;  // first lane's distance from the row
const RADIUS = 10;   // rounded corners of the arcs
const SPREAD = 12;   // horizontal step between arc ends on one node edge

function StepNode({ data }) {
    return (
        <div className={'cf-map-node' + (data.reachable ? '' : ' is-unreachable')}>
            <Handle type="target" position={Position.Left} id="in" />
            <Handle type="target" position={Position.Top} id="in-top" />
            <Handle type="target" position={Position.Bottom} id="in-bottom" />
            <div className="cf-map-node__head">
                <span className="cf-map-node__num">{data.index + 1}</span>
                <span className="cf-map-node__title">{data.title}</span>
            </div>
            <div className="cf-map-node__meta">
                {sprintf(
                    /* translators: %d: number of fields */
                    _n('%d field', '%d fields', data.fieldCount, 'craftforms'),
                    data.fieldCount
                )}
                {data.ruleCount > 0 && ` · ${sprintf(
                    /* translators: %d: number of jump rules */
                    _n('%d rule', '%d rules', data.ruleCount, 'craftforms'),
                    data.ruleCount
                )}`}
            </div>
            {!data.reachable && <div className="cf-map-node__warning">{__('No step leads here', 'craftforms')}</div>}
            <Handle type="source" position={Position.Right} id="out" />
            <Handle type="source" position={Position.Top} id="out-top" />
            <Handle type="source" position={Position.Bottom} id="out-bottom" />
        </div>
    );
}

function EndNode({ data }) {
    return (
        <div className="cf-map-node is-end">
            <Handle type="target" position={Position.Left} id="in" />
            <Handle type="target" position={Position.Top} id="in-top" />
            <Handle type="target" position={Position.Bottom} id="in-bottom" />
            {data.label || __('Submit', 'craftforms')}
        </div>
    );
}

/** A straight arrow, or an arc on its lane with a rounded square path. */
function MapEdge({ id, sourceX: sx, sourceY, targetX: tx, targetY, markerEnd, data, selected }) {
    // Arcs leave from the right half of a step's edge and arrive on the left half,
    // each lane a little further out, so arcs meeting at one step stay apart.
    // A step that jumps back to itself gets a small loop under it.
    const spread = data.side === 'row' ? 0 : Math.min(70, SPREAD + data.lane * SPREAD);
    const loop = Math.abs(tx - sx) < 1 && data.lo === data.hi;
    const sourceX = loop ? sx + 24 : sx + spread;
    const targetX = loop ? tx - 24 : tx - spread;
    let path;
    let labelX;
    let labelY;
    if (data.side === 'row') {
        path = `M ${sourceX},${sourceY} L ${targetX},${targetY}`;
        labelX = (sourceX + targetX) / 2;
        labelY = (sourceY + targetY) / 2;
    } else {
        const up = data.side === 'above';
        const y = up
            ? Math.min(sourceY, targetY) - ARC_GAP - data.lane * LANE
            : Math.max(sourceY, targetY) + ARC_GAP + data.lane * LANE;
        const dir = up ? -1 : 1;
        const hx = targetX >= sourceX ? 1 : -1;
        const r = Math.min(RADIUS, Math.abs(targetX - sourceX) / 2 || RADIUS);
        path = [
            `M ${sourceX},${sourceY}`,
            `L ${sourceX},${y - dir * r}`,
            `Q ${sourceX},${y} ${sourceX + hx * r},${y}`,
            `L ${targetX - hx * r},${y}`,
            `Q ${targetX},${y} ${targetX},${y - dir * r}`,
            `L ${targetX},${targetY}`,
        ].join(' ');
        labelX = (sourceX + targetX) / 2;
        labelY = y;
    }
    return (
        <>
            <BaseEdge id={id} path={path} markerEnd={markerEnd} className={selected ? 'is-selected' : ''} />
            {data.chip && (
                <EdgeLabelRenderer>
                    <button
                        type="button"
                        className={`cf-map-chip is-${data.kind}` + (selected ? ' is-selected' : '')}
                        style={{
                            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
                            maxWidth: Math.max(90, data.span * COL - 40),
                        }}
                        title={data.chipTitle}
                        aria-label={data.ariaLabel}
                        onClick={data.onActivate}
                    >
                        {data.chip}
                    </button>
                </EdgeLabelRenderer>
            )}
        </>
    );
}

const nodeTypes = { step: StepNode, end: EndNode };
const edgeTypes = { map: MapEdge };

/** One row, in order; the end node last. */
function rowPositions(count) {
    return {
        steps: Array.from({ length: count }, (_, i) => ({ x: i * COL, y: 0 })),
        end: { x: count * COL, y: 6 },
    };
}

/**
 * Which side and lane each connection takes. Interval lanes per side: an arc
 * gets the lowest lane where no arc on that side spans an overlapping range.
 */
function routeEdges(graph) {
    const count = graph.nodes.length;
    const pos = to => (to === 'submit' ? count : to);
    const lanes = { above: [], below: [] };
    const routed = graph.edges.map((e) => {
        const from = e.from;
        const to = pos(e.to);
        if (to === from + 1) return { ...e, side: 'row', lane: 0, lo: from, hi: to };
        const side = to > from ? 'above' : 'below';
        return { ...e, side, lo: Math.min(from, to), hi: Math.max(from, to) };
    });
    // Short arcs first, so they hug the row and longer ones go around them.
    [...routed].filter(e => e.side !== 'row').sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo)).forEach((e) => {
        const used = lanes[e.side];
        let lane = 0;
        while ((used[lane] || []).some(([a, b]) => e.lo <= b && a <= e.hi)) lane++;
        (used[lane] = used[lane] || []).push([e.lo, e.hi]);
        e.lane = lane;
    });
    return routed;
}

function stepName(graph, to, endLabel) {
    if (to === 'submit') return endLabel || __('Submit', 'craftforms');
    const n = graph.nodes[to];
    return n ? `${n.index + 1}. ${n.title}` : '';
}

function Canvas({ graph, canEdit, onSelectStep, onEditRule, onConnectSteps, onRetarget, endLabel }) {
    const { fitView } = useReactFlow();

    const initialNodes = useMemo(() => {
        const { steps, end } = rowPositions(graph.nodes.length);
        return [
            ...graph.nodes.map(n => ({
                id: String(n.index),
                type: 'step',
                position: steps[n.index],
                data: n,
                ariaLabel: sprintf(
                    /* translators: 1: step number, 2: step title */
                    __('Step %1$d: %2$s. Press Enter to open it.', 'craftforms'),
                    n.index + 1,
                    n.title
                ),
            })),
            { id: 'submit', type: 'end', position: end, data: { label: endLabel }, selectable: false, draggable: false },
        ];
    }, [graph, endLabel]);

    const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);
    const [moved, setMoved] = useState(false);
    useEffect(() => {
        setNodes(initialNodes);
        setMoved(false);
    }, [initialNodes]);

    const tidy = useCallback(() => {
        setNodes(initialNodes);
        setMoved(false);
        window.requestAnimationFrame(() => fitView({ padding: 0.2, maxZoom: 1, duration: 200 }));
    }, [initialNodes, fitView]);

    const edges = useMemo(() => routeEdges(graph).map((e) => {
        const isRule = e.kind === 'rule';
        const editable = canEdit && (isRule || e.kind === 'otherwise' || e.kind === 'next');
        const target = stepName(graph, e.to, endLabel);
        const chip = isRule ? e.label : (e.kind === 'otherwise' ? __('otherwise', 'craftforms') : null);
        return {
            id: `${e.from}-${e.kind}-${e.ruleIndex ?? ''}`,
            source: String(e.from),
            target: String(e.to),
            sourceHandle: e.side === 'row' ? 'out' : (e.side === 'above' ? 'out-top' : 'out-bottom'),
            targetHandle: e.side === 'row' ? 'in' : (e.side === 'above' ? 'in-top' : 'in-bottom'),
            type: 'map',
            className: `cf-map-edge is-${e.kind}`,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
            focusable: false,
            reconnectable: editable ? 'target' : false,
            data: {
                ...e,
                span: Math.max(1, e.hi - e.lo),
                chip,
                chipTitle: isRule ? `${e.label} → ${target}` : undefined,
                ariaLabel: isRule
                    ? sprintf(
                        /* translators: 1: step number, 2: conditions, 3: target step */
                        __('Jump from step %1$d when %2$s, to %3$s. Press Enter to change it.', 'craftforms'),
                        e.from + 1, e.label, target
                    )
                    : sprintf(
                        /* translators: 1: step number, 2: target step */
                        __('Otherwise from step %1$d to %2$s', 'craftforms'),
                        e.from + 1, target
                    ),
                onActivate: (event) => {
                    event.stopPropagation();
                    if (isRule && canEdit) onEditRule(e.from, e.ruleIndex);
                    else onSelectStep(e.from);
                },
            },
        };
    }), [graph, canEdit, endLabel]);

    // Enter on a focused step opens it (React Flow nodes take the focus but don't act on keys).
    const onKeyDown = (event) => {
        if (event.key !== 'Enter') return;
        const node = event.target.closest?.('.react-flow__node');
        if (!node || node.dataset.id === 'submit') return;
        event.preventDefault();
        onSelectStep(Number(node.dataset.id));
    };

    return (
        <div className="cf-step-map__flow" onKeyDown={onKeyDown}>
            <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={onNodesChange}
                nodesDraggable
                onNodeDragStop={() => setMoved(true)}
                nodesConnectable={canEdit}
                edgesReconnectable={canEdit}
                elementsSelectable
                onNodeClick={(_, node) => { if (node.type === 'step') onSelectStep(Number(node.id)); }}
                onEdgeClick={(_, edge) => edge.data.onActivate({ stopPropagation() {} })}
                onConnect={({ source, target }) => {
                    if (source === target || source === 'submit') return;
                    onConnectSteps(Number(source), target === 'submit' ? 'submit' : Number(target));
                }}
                // Dragging an arrow's end onto another step points it there.
                onReconnect={(edge, connection) => {
                    if (!connection.target || connection.target === edge.target) return;
                    onRetarget(edge.data, connection.target === 'submit' ? 'submit' : Number(connection.target));
                }}
                fitView
                fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
                minZoom={0.2}
                maxZoom={1.5}
                // Dropping an arrow near a step is enough; its anchor needn't be hit exactly.
                connectionRadius={60}
                proOptions={{ hideAttribution: true }}
            >
                <Background gap={20} size={1} />
                <Controls showInteractive={false}>
                    {moved && (
                        <ControlButton onClick={tidy} title={__('Tidy: put the steps back in order', 'craftforms')} aria-label={__('Tidy', 'craftforms')}>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 6h16v2H4zm0 5h10v2H4zm0 5h16v2H4z" /></svg>
                        </ControlButton>
                    )}
                </Controls>
            </ReactFlow>
        </div>
    );
}

export default function StepMapCanvas(props) {
    return (
        <ReactFlowProvider>
            <Canvas {...props} />
        </ReactFlowProvider>
    );
}
