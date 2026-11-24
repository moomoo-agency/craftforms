import { Modal, Spinner } from '@wordpress/components';
import { useDispatch } from '@wordpress/data';
import { useState, useMemo, lazy, Suspense } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import { JumpRuleModal } from '../shared/pro-slots';
import { buildStepGraph } from './utils';
import { showLockedFeatures } from '../../shared/locked-features';

const StepMapCanvas = lazy(() => import(/* webpackChunkName: "step-map" */ './StepMapCanvas'));

/**
 * The full step map: every step and where it can lead. Clicking a step opens
 * it in the editor; with PRO, a jump can be clicked to edit it, or drawn by
 * dragging from one step's right edge to another step.
 */
export default function StepMapModal({ steps, fields, onClose, onSelectStep, endLabel }) {
    const canEdit = !!window.craftformsBlocksData?.features;
    const [editing, setEditing] = useState(null); // { from, ruleIndex, goTo }
    const { updateBlockAttributes } = useDispatch('core/block-editor');
    const fieldsKey = fields.map(f => `${f.name}:${f.label}`).join('|');
    const graph = useMemo(() => buildStepGraph(steps, fields), [steps, fieldsKey]);

    const editingStep = editing ? steps[editing.from] : null;
    const editingRules = editingStep?.attributes.rules || [];

    return (
        <Modal
            title={__('Step map', 'craftforms')}
            size="fill"
            onRequestClose={onClose}
            className="cf-step-map-modal"
        >
            <p className="cf-step-map__hint">
                {canEdit
                    ? __('Click a step to open it. Drag from the edge of a step to another step to add a jump; click a jump’s label to change it, or drag the end of an arrow to another step to point it there. You can move the steps to look at the map; Tidy puts them back.', 'craftforms')
                    : showLockedFeatures()
                        ? __('Click a step to open it. Jumping between steps by the answers is a PRO feature; without it the steps run in order.', 'craftforms')
                        : __('Click a step to open it.', 'craftforms')}
            </p>
            <div className="cf-step-map">
                <Suspense fallback={<Spinner />}>
                    <StepMapCanvas
                        graph={graph}
                        endLabel={endLabel}
                        canEdit={canEdit}
                        onSelectStep={onSelectStep}
                        onEditRule={(from, ruleIndex) => setEditing({ from, ruleIndex, goTo: steps[from].attributes.rules[ruleIndex]?.goTo })}
                        onRetarget={(edge, to) => {
                            const step = steps[edge.from];
                            if (!step || !canEdit) return;
                            const goTo = to === 'submit' ? 'submit' : steps[to]?.attributes.stepId;
                            if (!goTo) return;
                            if (edge.kind === 'rule') {
                                const rules = (step.attributes.rules || []).map((r, j) => (j === edge.ruleIndex ? { ...r, goTo } : r));
                                updateBlockAttributes(step.clientId, { rules });
                            } else {
                                // The plain "next" arrow pointed back at the next step clears "Otherwise go to".
                                const natural = to === (edge.from + 1 < steps.length ? edge.from + 1 : 'submit');
                                updateBlockAttributes(step.clientId, { defaultGoTo: natural ? '' : goTo });
                            }
                        }}
                        onConnectSteps={(from, to) => setEditing({
                            from,
                            ruleIndex: null,
                            goTo: to === 'submit' ? 'submit' : steps[to].attributes.stepId,
                        })}
                    />
                </Suspense>
            </div>
            {editing && editingStep && (
                <JumpRuleModal
                    steps={steps}
                    index={editing.from}
                    rule={editing.ruleIndex === null ? null : editingRules[editing.ruleIndex]}
                    goTo={editing.goTo}
                    fields={fields}
                    onSave={(rule) => {
                        updateBlockAttributes(editingStep.clientId, { rules: editing.ruleIndex === null ? [...editingRules, rule] : editingRules.map((r, j) => (j === editing.ruleIndex ? rule : r)) });
                        setEditing(null);
                    }}
                    onRemove={() => {
                        updateBlockAttributes(editingStep.clientId, { rules: editingRules.filter((r, j) => j !== editing.ruleIndex) });
                        setEditing(null);
                    }}
                    onClose={() => setEditing(null)}
                />
            )}
        </Modal>
    );
}
