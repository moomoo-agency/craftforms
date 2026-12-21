/**
 * "Form language" setting on the block a page places a form with (2.6.5, Form_Language):
 *  - the Form block itself (`language`), when the form sits on the page directly;
 *  - the pattern block (`core/block`, `craftformsLanguage`), when the form is placed as a
 *    synced pattern: the Form block inside is shared by every page, so the language is
 *    set on the page's own pattern block.
 * Not offered in the form editor: there it would change the form on every page.
 * The pattern block gets a toolbar menu ("Language: …"): WordPress shows no block
 * sidebar controls for a synced pattern, only "Edit original".
 */
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { InspectorControls, BlockControls } from '@wordpress/block-editor';
import { PanelBody, SelectControl, ToolbarGroup, ToolbarButton, Dropdown, MenuGroup, MenuItemsChoice } from '@wordpress/components';
import { useSelect } from '@wordpress/data';
import { __, sprintf } from '@wordpress/i18n';
import { languageOptions, patternHasForm } from './utils/form-language-options';

const FORM_ATTR = 'language';
const PATTERN_ATTR = 'craftformsLanguage';

addFilter('blocks.registerBlockType', 'craftforms/pattern-language-attribute', (settings, name) => {
    if (name !== 'core/block') {
        return settings;
    }
    return {
        ...settings,
        attributes: {
            ...settings.attributes,
            [PATTERN_ATTR]: { type: 'string', default: '' },
        },
    };
});

const LanguagePanel = ({ value, onChange }) => {
    const languages = window.craftformsBlocksData?.formLanguages || [];
    return (
        <InspectorControls>
            <PanelBody title={__('Form language', 'craftforms')} initialOpen={!!value}>
                <SelectControl
                    __nextHasNoMarginBottom
                    __next40pxDefaultSize
                    label={__('Show the form in', 'craftforms')}
                    value={value || ''}
                    options={languageOptions(languages, value, __('Page language (default)', 'craftforms'))}
                    onChange={onChange}
                    help={__('Uses the form’s translations for this language on this page. Page language follows WPML or Polylang, else your site language. ?lang= in the page address wins over this setting.', 'craftforms')}
                />
            </PanelBody>
        </InspectorControls>
    );
};

const PatternToolbar = ({ value, onChange }) => {
    const languages = window.craftformsBlocksData?.formLanguages || [];
    const options = languageOptions(languages, value, __('Page language (default)', 'craftforms'));
    const current = options.find((o) => o.value === (value || ''));
    const text = value
        /* translators: %s: a language code, e.g. fr_FR */
        ? sprintf(__('Language: %s', 'craftforms'), value)
        : __('Language', 'craftforms');
    return (
        <BlockControls group="other">
            <ToolbarGroup>
                <Dropdown
                    popoverProps={{ placement: 'bottom-start' }}
                    renderToggle={({ isOpen, onToggle }) => (
                        <ToolbarButton
                            onClick={onToggle}
                            aria-expanded={isOpen}
                            label={__('Form language on this page', 'craftforms')}
                            showTooltip
                        >
                            {text}
                        </ToolbarButton>
                    )}
                    renderContent={({ onClose }) => (
                        <div style={{ minWidth: 260 }}>
                            <MenuGroup label={__('Show the form on this page in', 'craftforms')}>
                                <MenuItemsChoice
                                    choices={options}
                                    value={current ? current.value : ''}
                                    onSelect={(v) => { onChange(v); onClose(); }}
                                />
                            </MenuGroup>
                            <p style={{ padding: '0 12px 8px', margin: 0, fontSize: 12, color: '#757575' }}>
                                {__('?lang= in the page address wins over this setting.', 'craftforms')}
                            </p>
                        </div>
                    )}
                />
            </ToolbarGroup>
        </BlockControls>
    );
};

const PatternLanguage = ({ attributes, setAttributes }) => {
    const ref = attributes.ref;
    const hasForm = useSelect((select) => {
        if (!ref) {
            return false;
        }
        const record = select('core').getEntityRecord('postType', 'wp_block', ref);
        if ((record?.meta?._craftforms_source_form_id ?? 0) > 0) {
            return true;
        }
        const content = record?.content;
        return patternHasForm(typeof content === 'string' ? content : content?.raw);
    }, [ref]);
    if (!hasForm && !attributes[PATTERN_ATTR]) {
        return null;
    }
    return <PatternToolbar value={attributes[PATTERN_ATTR]} onChange={(v) => setAttributes({ [PATTERN_ATTR]: v })} />;
};

const FormLanguage = ({ attributes, setAttributes }) => {
    const postType = useSelect((select) => select('core/editor')?.getCurrentPostType?.(), []);
    if (postType === 'craftforms_form' && !attributes[FORM_ATTR]) {
        return null;
    }
    return <LanguagePanel value={attributes[FORM_ATTR]} onChange={(v) => setAttributes({ [FORM_ATTR]: v })} />;
};

addFilter('editor.BlockEdit', 'craftforms/form-language', createHigherOrderComponent((BlockEdit) => (props) => {
    if (props.name !== 'core/block' && props.name !== 'craftforms/form') {
        return <BlockEdit {...props} />;
    }
    return (
        <>
            <BlockEdit {...props} />
            {props.isSelected && (props.name === 'core/block' ? <PatternLanguage {...props} /> : <FormLanguage {...props} />)}
        </>
    );
}, 'withCraftFormsFormLanguage'));
