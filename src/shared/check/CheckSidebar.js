import { registerPlugin, getPlugin } from '@wordpress/plugins';
import { PluginSidebar, PluginSidebarMoreMenuItem } from '@wordpress/editor';
import { useSelect, useDispatch, select as wpSelect } from '@wordpress/data';
import { useState, useEffect, useRef, useCallback } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import CheckResults, { countLevels } from './CheckResults';
import CheckIcon from './CheckIcon';
import { runServerCheck, fixTemplateTag } from './api';

const SIDEBAR = 'check';
const ORDER = { problem: 0, check: 1, tip: 2 };

/** Which complementary area is open (WP 6.6+: core/interface; older: core/edit-post). */
function useActiveSidebar() {
    return useSelect((select) => {
        const iface = select('core/interface');
        const area = iface?.getActiveComplementaryArea?.('core');
        if (area !== undefined) return area;
        return select('core/edit-post')?.getActiveGeneralSidebar?.() || null;
    }, []);
}

/**
 * Check form (2.6.1): an icon in the editor's top bar that opens a sidebar with the
 * check's results. The check runs when the sidebar opens, on "Check again", and
 * silently after each manual save; a problem then shows as a dot on the icon. No
 * notices: the results are there when the user asks.
 *
 * @param {Object}   cfg
 * @param {string}   cfg.name        Plugin name (unique per editor).
 * @param {string}   cfg.scope       form | email | pdf
 * @param {string}   cfg.postType    The editor's post type: elsewhere the sidebar stays out.
 * @param {Function} cfg.title       () => sidebar title.
 * @param {Function} cfg.collectLive () => what the editor has open, for the server.
 * @param {Function} [cfg.localChecks] () => results the editor works out itself.
 * @param {Function} [cfg.fixLocal]  (fix, helpers) => bool: apply a fix to the open document.
 */
export function registerCheckSidebar(cfg) {
    if (getPlugin(cfg.name)) return;

    function CheckSidebar() {
        const { postType, postId, isSaving, isAutosaving } = useSelect((select) => {
            const editor = select('core/editor');
            return {
                postType: editor.getCurrentPostType(),
                postId: editor.getCurrentPostId(),
                isSaving: editor.isSavingPost(),
                isAutosaving: editor.isAutosavingPost(),
            };
        }, []);
        const active = useActiveSidebar();
        const isOpen = active === `${cfg.name}/${SIDEBAR}`;
        const { createSuccessNotice, createErrorNotice } = useDispatch('core/notices');
        const { selectBlock } = useDispatch('core/block-editor');

        const [state, setState] = useState({ results: [], checkedAt: '', running: false, error: '' });
        const [busy, setBusy] = useState('');
        const runId = useRef(0);
        const wasSaving = useRef(false);

        const run = useCallback(async () => {
            const id = ++runId.current;
            setState((s) => ({ ...s, running: true, error: '' }));
            let local = [];
            try {
                local = cfg.localChecks ? cfg.localChecks() : [];
            } catch (e) {
                local = [];
            }
            let server = { results: [], checked_at: new Date().toISOString() };
            let error = '';
            try {
                server = await runServerCheck({ scope: cfg.scope, id: wpSelect('core/editor').getCurrentPostId(), live: cfg.collectLive() });
            } catch (e) {
                error = e?.message || __('The check couldn’t reach the server. Try again.', 'craftforms');
            }
            if (id !== runId.current) return;
            const results = [...local, ...(server.results || [])]
                .sort((a, b) => (ORDER[a.level] ?? 2) - (ORDER[b.level] ?? 2));
            setState({ results, checkedAt: server.checked_at || new Date().toISOString(), running: false, error });
        }, []);

        // Opening the sidebar is the "click": check then.
        useEffect(() => {
            if (isOpen && postType === cfg.postType) run();
        }, [isOpen, postType]); // eslint-disable-line react-hooks/exhaustive-deps

        // After a manual save: check quietly, so the dot is right.
        useEffect(() => {
            if (postType !== cfg.postType) return;
            if (wasSaving.current && !isSaving) run();
            wasSaving.current = isSaving && !isAutosaving;
        }, [isSaving, isAutosaving, postType]); // eslint-disable-line react-hooks/exhaustive-deps

        // "Rename everywhere" changed settings: check again if results are shown.
        useEffect(() => {
            const again = () => { if (state.checkedAt) run(); };
            window.addEventListener('craftforms:form-check', again);
            return () => window.removeEventListener('craftforms:form-check', again);
        }, [state.checkedAt, run]);

        if (postType !== cfg.postType) return null;

        const onAction = async (result) => {
            const action = result.action || {};
            if (action.type === 'select' && result.clientId) {
                selectBlock(result.clientId);
                return;
            }
            if (action.type === 'open' && action.url) {
                window.open(action.url, '_blank', 'noopener');
                return;
            }
            if (action.type !== 'fix' || !action.fix) return;
            const fix = action.fix;
            setBusy(result.id);
            try {
                const isOpenDoc = fix.where === 'template' ? Number(fix.post_id) === Number(postId) : ['action', 'formula'].includes(fix.where);
                if (isOpenDoc) {
                    if (!cfg.fixLocal || !cfg.fixLocal(fix)) throw new Error(__('This can’t be changed here. Change it by hand.', 'craftforms'));
                    createSuccessNotice(__('Changed. Save to keep it.', 'craftforms'), { type: 'snackbar' });
                } else {
                    await fixTemplateTag({ postId: fix.post_id, from: fix.from, to: fix.to });
                    createSuccessNotice(__('Changed and saved in the template.', 'craftforms'), { type: 'snackbar' });
                }
                await run();
            } catch (e) {
                createErrorNotice(e?.message || __('The change failed.', 'craftforms'), { type: 'snackbar' });
            } finally {
                setBusy('');
            }
        };

        const dot = countLevels(state.results).problem > 0;
        const icon = <CheckIcon dot={dot} />;

        return (
            <>
                <PluginSidebarMoreMenuItem target={SIDEBAR} icon={icon}>
                    {cfg.title()}
                </PluginSidebarMoreMenuItem>
                <PluginSidebar name={SIDEBAR} title={cfg.title()} icon={icon} className="cf-check-sidebar">
                    <CheckResults
                        {...state}
                        busy={busy}
                        onRecheck={run}
                        onAction={onAction}
                    />
                </PluginSidebar>
            </>
        );
    }

    registerPlugin(cfg.name, { render: CheckSidebar, icon: null });
}
