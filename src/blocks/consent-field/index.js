import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls, RichText } from '@wordpress/block-editor';
import { Button, ComboboxControl, PanelBody, TextControl, TextareaControl, ToggleControl } from '@wordpress/components';
import { useSelect } from '@wordpress/data';
import { useEffect, useState } from '@wordpress/element';
import { decodeEntities } from '@wordpress/html-entities';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { freeConsentName } from './consent-name';
import { ReInitButton, translateBlockMetadata } from '../shared';
import sanitizeFieldName from '../../helpers/sanitizeFieldName';
import { linkWords } from './link-words';

/**
 * Consent: one checkbox and the wording the visitor agrees to (links allowed).
 * Rendered by PHP (Consent_Field_Block). On submit the server stores this wording
 * as saved here, never what the browser sent, with a version and the time.
 */
const ICON = <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M8 12.5l2.8 2.8L16.5 9" /></svg>;

/**
 * "Link a page": pick your terms or privacy page and the words to link; the link
 * goes into the wording (see linkWords), so it is stored and versioned with it.
 */
function PageLinkPicker({ text, onChange }) {
    const [search, setSearch] = useState('');
    const [pageId, setPageId] = useState(null);
    const [words, setWords] = useState('');
    const pages = useSelect((select) => select('core').getEntityRecords('postType', 'page', {
        per_page: 20,
        status: 'publish',
        search: search || undefined,
        orderby: search ? 'relevance' : 'title',
        order: search ? undefined : 'asc',
        _fields: 'id,title,link',
    }), [search]);
    const picked = (pages || []).find((page) => page.id === pageId);
    const title = (page) => decodeEntities(page?.title?.rendered || '') || __('(no title)', 'craftforms');

    return (
        <div className="cf-consent-link-picker" style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
            <ComboboxControl
                label={__('Link a page', 'craftforms')}
                value={pageId}
                options={(pages || []).map((page) => ({ value: page.id, label: title(page) }))}
                onFilterValueChange={setSearch}
                onChange={(id) => {
                    setPageId(id);
                    const page = (pages || []).find((p) => p.id === id);
                    if (page && !words) setWords(title(page));
                }}
                help={__('Your terms or privacy page, for example.', 'craftforms')}
                __nextHasNoMarginBottom
            />
            {picked && (
                <>
                    <TextControl
                        label={__('Words to link', 'craftforms')}
                        value={words}
                        onChange={setWords}
                        help={__('Their first appearance in the wording becomes the link (an existing link with these words moves to this page). Not in the wording: added at the end.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                    <Button
                        variant="secondary"
                        style={{ justifySelf: 'start' }}
                        disabled={!words.trim()}
                        onClick={() => {
                            onChange(linkWords(text || '', words, picked.link));
                            setPageId(null);
                            setWords('');
                        }}
                    >
                        {__('Add link', 'craftforms')}
                    </Button>
                </>
            )}
        </div>
    );
}

function ConsentFieldEdit({ attributes, setAttributes, clientId }) {
    const blockProps = useBlockProps({ className: 'wp-block-craftforms-field form-field cf-consent-field' });

    useEffect(() => {
        const name = freeConsentName(clientId, attributes.name);
        if (name !== attributes.name) {
            setAttributes({ name });
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <>
            <InspectorControls>
                <PanelBody title={__('General', 'craftforms')} initialOpen>
                    <TextareaControl
                        label={__('Wording', 'craftforms')}
                        value={attributes.text || ''}
                        onChange={(text) => setAttributes({ text })}
                        help={__('What the visitor agrees to, next to the checkbox. You can also type it in the form itself, where you can select words to link them. Links show here as HTML.', 'craftforms')}
                        rows={4}
                        __nextHasNoMarginBottom
                    />
                    <PageLinkPicker text={attributes.text} onChange={(text) => setAttributes({ text })} />
                    <TextControl
                        label={__('Label', 'craftforms')}
                        value={attributes.label || ''}
                        onChange={(label) => setAttributes({ label })}
                        help={__('Not shown on the form. Names the field in entries and emails.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                    <TextControl
                        label={__('Field Name', 'craftforms')}
                        value={attributes.name || ''}
                        onChange={(value) => setAttributes({ name: sanitizeFieldName(value, { typing: true }) })}
                        __nextHasNoMarginBottom
                    />
                    <ToggleControl
                        label={__('Required', 'craftforms')}
                        checked={!!attributes.required}
                        onChange={(required) => setAttributes({ required })}
                        help={__('Most consent boxes are required. Turn this off for an optional one, such as a newsletter.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                    {attributes.required && (
                        <TextControl
                            label={__('“Required” message', 'craftforms')}
                            value={attributes.requiredMessage || ''}
                            placeholder={__('This field is required', 'craftforms')}
                            onChange={(requiredMessage) => setAttributes({ requiredMessage })}
                            __nextHasNoMarginBottom
                        />
                    )}
                    <p className="components-base-control__help">
                        {__('Each submission keeps the wording shown here, a version of it and the time it was agreed. Changing the wording starts a new version; earlier submissions keep theirs. Page tags such as {{post.title}} or {{meta.duration}} are kept as the visitor saw them.', 'craftforms')}
                    </p>
                </PanelBody>
                <ReInitButton />
            </InspectorControls>
            <div {...blockProps}>
                <label className="wp-block-craftforms-checkbox-option cf-consent-option">
                    <input type="checkbox" disabled aria-hidden="true" />
                    <RichText
                        tagName="span"
                        className="cf-consent-text"
                        value={attributes.text}
                        onChange={(text) => setAttributes({ text })}
                        placeholder={__('I agree to the terms…', 'craftforms')}
                        allowedFormats={['core/bold', 'core/italic', 'core/link']}
                    />
                    {attributes.required && <span aria-hidden="true" style={{ color: '#d63638', marginLeft: 2 }}>*</span>}
                </label>
            </div>
        </>
    );
}

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: ICON },
    edit: ConsentFieldEdit,
    save() {
        return null; // rendered with PHP
    },
});
