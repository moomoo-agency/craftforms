import { registerPlugin } from '@wordpress/plugins';
import { PluginDocumentSettingPanel } from '@wordpress/editor';
import { SelectControl, Spinner, ToolbarGroup, ToolbarButton, Popover } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useState, useEffect, useRef, Fragment } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { BlockControls } from '@wordpress/block-editor';

// ─── Per-instance catalog panel ───────────────────────────────────────────────
//
// Shown in the Post/Document sidebar only when the user has selected a core/block
// (synced pattern) that contains a CraftForms form.  Saves the linked catalog
// item in post meta `_craftforms_catalog_items` — a JSON map of
// { craftformsInstanceId: resourceId } — so that different placements of the same
// pattern on the same page can each link to a different catalog item.
//
// craftformsInstanceId is a stable per-placement UUID stored in the block comment
// delimiter (e.g. <!-- wp:block {"ref":106,"craftformsInstanceId":"abc"} /-->).
// It is registered on the core/block block type via PHP register_block_type_args
// and auto-assigned on first selection via updateBlockAttributes + useEffect.
// Using a UUID (rather than a positional index) means the key survives block
// reordering and deletion/re-insertion without reassigning catalog items.
//
// API response shape from /craftforms/v1/catalog: { success: true, data: [...] }
// Detection: _craftforms_source_form_id meta (show_in_rest:true) on the wp_block
// post is the primary signal; content.raw containing 'wp:craftforms/form' is the
// fallback when meta is unavailable.

// Module-level cache — fetch catalog items at most once per editor session.
let _catalogCache = null;
let _catalogFetch = null;

function loadCatalogItems() {
    if (_catalogCache !== null) return Promise.resolve(_catalogCache);
    if (_catalogFetch)          return _catalogFetch;
    _catalogFetch = apiFetch({ path: '/craftforms/v1/catalog?status=active&per_page=100' })
        .then(resp => {
            // Response is wrapped: { success: true, data: [...] }
            const items = Array.isArray(resp?.data) ? resp.data
                        : Array.isArray(resp)        ? resp
                        : [];
            _catalogCache = items;
            _catalogFetch = null;
            return items;
        })
        .catch(() => {
            _catalogFetch = null;
            return [];
        });
    return _catalogFetch;
}

function detectCraftFormsPattern(patternPost) {
    if (!patternPost) return false;
    if ((patternPost?.meta?._craftforms_source_form_id ?? 0) > 0) return true;
    return typeof patternPost?.content?.raw === 'string'
        && patternPost.content.raw.includes('wp:craftforms/form');
}

const CatalogInstancePanel = () => {
    const [catalogItems, setCatalogItems] = useState(_catalogCache ?? []);
    const [loading, setLoading]           = useState(_catalogCache === null);

    const selectedBlock = useSelect(
        select => select('core/block-editor').getSelectedBlock(),
        []
    );

    const patternRef = selectedBlock?.name === 'core/block'
        ? (selectedBlock?.attributes?.ref ?? null)
        : null;

    // Stable per-placement key written into the block comment by the useEffect below.
    // Falls back to null while the attribute hasn't been assigned yet (panel stays hidden).
    const instanceKey = selectedBlock?.name === 'core/block'
        ? (selectedBlock?.attributes?.craftformsInstanceId || null)
        : null;

    const patternPost = useSelect(
        select => patternRef
            ? select('core').getEntityRecord('postType', 'wp_block', patternRef)
            : null,
        [patternRef]
    );

    const isCraftForms = detectCraftFormsPattern(patternPost);

    // Read resourceId from post meta (_craftforms_catalog_items JSON map keyed by instanceKey).
    const { postId, postType, resourceId, catalogItemsMap } = useSelect(
        select => {
            const editor = select('core/editor');
            const pId    = editor.getCurrentPostId();
            const pType  = editor.getCurrentPostType();

            const edited = select('core').getEditedEntityRecord('postType', pType, pId);
            const raw    = edited?.meta?._craftforms_catalog_items ?? '{}';
            let map = {};
            try { map = JSON.parse(raw); } catch (e) {}

            return {
                postId: pId,
                postType: pType,
                // Prefer instanceKey (UUID); fall back to bare ref for backward compat
                // with pages saved before craftformsInstanceId was introduced.
                resourceId: instanceKey != null
                    ? (map[instanceKey] ?? map[String(patternRef)] ?? 0)
                    : 0,
                catalogItemsMap: map,
            };
        },
        [instanceKey, patternRef]
    );

    const { editEntityRecord } = useDispatch('core');
    const { updateBlockAttributes } = useDispatch('core/block-editor');

    useEffect(() => {
        if (!isCraftForms) return;
        if (_catalogCache !== null) {
            setCatalogItems(_catalogCache);
            setLoading(false);
            return;
        }
        setLoading(true);
        loadCatalogItems().then(items => {
            setCatalogItems(items);
            setLoading(false);
        });
    }, [isCraftForms]);

    // Auto-assign a stable craftformsInstanceId the first time a CraftForms pattern
    // block is selected. The value (clientId) is ephemeral, but once written into
    // the block comment and saved it persists across editor sessions as a stable UUID.
    useEffect(() => {
        if (!isCraftForms || !selectedBlock || selectedBlock.attributes.craftformsInstanceId) {
            return;
        }
        updateBlockAttributes(selectedBlock.clientId, {
            craftformsInstanceId: selectedBlock.clientId,
        });
    }, [isCraftForms, selectedBlock?.clientId]);

    // Show panel only when a CraftForms pattern block is selected and its
    // instanceKey has been assigned. patternPost === undefined means still loading.
    if (patternPost === undefined || !isCraftForms || instanceKey == null) {
        return null;
    }

    const options = [
        { value: '', label: __('— None —', 'craftforms') },
        ...catalogItems.map(item => ({ value: String(item.id), label: item.label })),
    ];

    const onChange = (val) => {
        if (instanceKey == null) return;
        const updated = { ...catalogItemsMap };
        if (val) {
            updated[instanceKey] = parseInt(val, 10);
        } else {
            delete updated[instanceKey];
            delete updated[String(patternRef)]; // also clear legacy patternRef-keyed entry
        }
        editEntityRecord('postType', postType, postId, {
            meta: { _craftforms_catalog_items: JSON.stringify(updated) },
        });
    };

    return (
        <PluginDocumentSettingPanel
            name="craftforms-instance-settings"
            title={__('CraftForms Catalog', 'craftforms')}
            className="craftforms-instance-panel"
            initialOpen={true}
        >
            {loading ? (
                <Spinner />
            ) : (
                <SelectControl
                    label={__('Linked Catalog Item', 'craftforms')}
                    value={resourceId ? String(resourceId) : ''}
                    options={options}
                    onChange={onChange}
                    help={__('Select a catalog item to extend this form with its pricing, options, and smart variables.', 'craftforms')}
                />
            )}
        </PluginDocumentSettingPanel>
    );
};

// ─── Inline toolbar catalog selector ─────────────────────────────────────────
//
// Mounted by withCatalogToolbar for every core/block block. Shows the currently
// linked catalog item name in the block toolbar and opens a Popover with a
// SelectControl on click — so users don't need to open the sidebar to see or
// change the linked item.

const CatalogToolbar = ({ clientId, attributes }) => {
    const [isOpen, setIsOpen]            = useState(false);
    const [catalogItems, setCatalogItems] = useState(_catalogCache ?? []);
    const [loading, setLoading]           = useState(_catalogCache === null);
    const buttonRef                        = useRef(null);

    const patternRef  = attributes?.ref ?? null;
    const instanceKey = attributes?.craftformsInstanceId || null;

    // instanceKey is only ever written by our code for CraftForms patterns, so its
    // presence is a reliable fast-path signal. For brand-new patterns that have never
    // been through our editor code, fall back to the entity record's source_form_id meta.
    const isCraftForms = useSelect(
        select => {
            if (instanceKey) return true;
            if (!patternRef) return false;
            const post = select('core').getEntityRecord('postType', 'wp_block', patternRef);
            return (post?.meta?._craftforms_source_form_id ?? 0) > 0;
        },
        [instanceKey, patternRef]
    );

    const { updateBlockAttributes } = useDispatch('core/block-editor');

    // Auto-assign a stable craftformsInstanceId so the toolbar can show without
    // requiring the sidebar panel to be opened first.
    useEffect(() => {
        if (!isCraftForms || !clientId || instanceKey) return;
        updateBlockAttributes(clientId, { craftformsInstanceId: clientId });
    }, [isCraftForms, clientId, instanceKey]);

    const { postId, postType, resourceId, catalogItemsMap } = useSelect(
        select => {
            const editor = select('core/editor');
            const pId    = editor.getCurrentPostId();
            const pType  = editor.getCurrentPostType();
            const edited = select('core').getEditedEntityRecord('postType', pType, pId);
            const raw    = edited?.meta?._craftforms_catalog_items ?? '{}';
            let map = {};
            try { map = JSON.parse(raw); } catch (e) {}
            return {
                postId: pId,
                postType: pType,
                resourceId: instanceKey != null
                    ? (map[instanceKey] ?? map[String(patternRef)] ?? 0)
                    : 0,
                catalogItemsMap: map,
            };
        },
        [instanceKey, patternRef]
    );

    const { editEntityRecord } = useDispatch('core');

    useEffect(() => {
        if (!isCraftForms) return;
        if (_catalogCache !== null) {
            setCatalogItems(_catalogCache);
            setLoading(false);
            return;
        }
        setLoading(true);
        loadCatalogItems().then(items => {
            setCatalogItems(items);
            setLoading(false);
        });
    }, [isCraftForms]);

    if (!isCraftForms || instanceKey == null) {
        return null;
    }

    const options = [
        { value: '', label: __('— None —', 'craftforms') },
        ...catalogItems.map(item => ({ value: String(item.id), label: item.label })),
    ];

    const currentLabel = resourceId
        ? (catalogItems.find(item => item.id === resourceId)?.label ?? __('— None —', 'craftforms'))
        : __('— None —', 'craftforms');

    const onToolbarChange = (val) => {
        if (instanceKey == null) return;
        const updated = { ...catalogItemsMap };
        if (val) {
            updated[instanceKey] = parseInt(val, 10);
        } else {
            delete updated[instanceKey];
            delete updated[String(patternRef)];
        }
        editEntityRecord('postType', postType, postId, {
            meta: { _craftforms_catalog_items: JSON.stringify(updated) },
        });
        setIsOpen(false);
    };

    return (
        <BlockControls group="other">
            <ToolbarGroup>
                <div ref={buttonRef}>
                    <ToolbarButton
                        label={__('Catalog Item', 'craftforms')}
                        showTooltip
                        onClick={() => setIsOpen(open => !open)}
                        isPressed={isOpen}
                    >
                        {currentLabel}
                    </ToolbarButton>
                </div>
                {isOpen && (
                    <Popover
                        anchor={buttonRef.current}
                        placement="bottom-start"
                        onClose={() => setIsOpen(false)}
                        focusOnMount="firstElement"
                    >
                        <div style={{ padding: '12px', minWidth: '240px' }}>
                            {loading ? (
                                <Spinner />
                            ) : (
                                <SelectControl
                                    label={__('Linked Catalog Item', 'craftforms')}
                                    value={resourceId ? String(resourceId) : ''}
                                    options={options}
                                    onChange={onToolbarChange}
                                />
                            )}
                        </div>
                    </Popover>
                )}
            </ToolbarGroup>
        </BlockControls>
    );
};

const withCatalogToolbar = createHigherOrderComponent(
    (BlockEdit) => (props) => (
        <Fragment>
            <BlockEdit {...props} />
            {props.name === 'core/block' && (
                <CatalogToolbar clientId={props.clientId} attributes={props.attributes} />
            )}
        </Fragment>
    ),
    'withCatalogToolbar'
);

addFilter('editor.BlockEdit', 'craftforms/catalog-toolbar', withCatalogToolbar);

registerPlugin('craftforms-instance-settings', { render: CatalogInstancePanel });
