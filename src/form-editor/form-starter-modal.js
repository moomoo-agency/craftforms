import { Modal, Button, Icon, Notice } from '@wordpress/components';
import { useState, useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { useDispatch } from '@wordpress/data';
import apiFetch from '@wordpress/api-fetch';
import { withContent, isCloudOnly } from '../shared/cloud-starter';
import StarterLibrary from '../shared/starter-library';
import { file, pencil, postExcerpt, envelope, people, shipping, calendar, upload, tool, tag, layout, store, box, category, chartBar, starFilled, bug, home, megaphone, image, postAuthor } from '@wordpress/icons';

/**
 * Detect whether block markup references option/field images that need to be
 * sideloaded server-side (cross-site portable import). Matches every image
 * shape `Form_Importer::walk_attr_images()` recognizes server-side: keys named
 * `image`/`background`/`texture`/`maskImage` (a single image object) plus
 * `images` (a plain array of image objects, no per-item wrapper key) — the
 * Layered Image / Picture Frame gallery attribute.
 */
/** A new submit action id. */
const freshId = () => (window.crypto?.randomUUID ? window.crypto.randomUUID() : `action-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

function contentHasImages( content ) {
    if ( typeof content !== 'string' ) return false;
    return /"(?:image|background|texture|maskImage)"\s*:\s*\{[^}]*"(?:id|url)"/.test( content )
        || /"images"\s*:\s*\[\s*\{[^}]*"(?:id|url)"/.test( content );
}

/**
 * Form Starter Modal
 * Shown when user picks "Choose form starter" from the sidebar, or auto-shown
 * when the form block has no inner blocks (managed by form-editor.js).
 */
export function FormStarterModal({ clientId, isOpen, onClose }) {
    const { replaceInnerBlocks, updateBlockAttributes, selectBlock } = useDispatch('core/block-editor');
    const { editPost } = useDispatch('core/editor');

    const saveImportedTranslations = (translations) => {
        const postId = wp.data.select('core/editor').getCurrentPostId();
        if (!postId || !translations || typeof translations !== 'object') return;
        Object.entries(translations).forEach(([locale, table]) => {
            const texts = {};
            const originals = {};
            Object.entries(table || {}).forEach(([hash, entry]) => {
                if (!entry?.t) return;
                texts[hash] = entry.t;
                originals[hash] = { o: entry.o || '', ctx: entry.ctx || '' };
            });
            if (!Object.keys(texts).length) return;
            apiFetch({
                path: `/craftforms/v1/forms/${postId}/translations`,
                method: 'POST',
                data: { locale, texts, originals },
            }).catch((error) => console.error('CraftForms: Error importing translations', error));
        });
    };
    const [isLoading, setIsLoading] = useState(false);
    // Errors show in the picker, not as a browser alert that blocks the page.
    const [notice, setNotice] = useState('');
    const fileInputRef = useRef(null);

    const startersData   = window.craftformsStarters || {};
    const allStarters    = startersData.starters || [];
    const blankStarter   = allStarters.find(s => s.slug === 'blank');
    const templateStarters = allStarters.filter(s => s.slug !== 'blank');
    const goals          = startersData.goals || {};
    const industries     = startersData.industries || {};

    // The library's filters start from the answers given in the Getting Started setup
    // wizard; the question itself lives there now, so this is a plain browse.

    const canUsePremium = window.craftformsBlocksData?.features;
    const upgradeUrl    = window.craftformsBlocksData?.upgradeUrl;

    const getIconComponent = (iconName) => {
        const iconMap = {
            'file':         file,
            'pencil':       pencil,
            'edit':         pencil,
            'post-excerpt': postExcerpt,
            'envelope':     envelope,
            'envelop':      envelope,
            'people':       people,
            'shipping':     shipping,
            'calendar':     calendar,
            'calendar-alt': calendar,
            'tool':         tool,
            'hammer':       tool,
            'tag':          tag,
            'layout':       layout,
            'store':        store,
            'box':          box,
            'category':     category,
            // Dashicon names used by the bundled starters' Icon: headers.
            'email':        envelope,
            'chart-bar':    chartBar,
            'groups':       people,
            'star-filled':  starFilled,
            'flag':         bug,
            'id-alt':       postAuthor,
            'admin-tools':  tool,
            'admin-home':   home,
            'megaphone':    megaphone,
            'tickets-alt':  tag,
            'image':        image,
        };
        return iconMap[iconName] || pencil;
    };

    /**
     * Inject already-processed block content into the currently-edited form,
     * replacing its blocks (and meta/title when provided) in place.
     */
    const applyContent = (content, formMeta, title) => {
        const { parse } = wp.blocks;
        const blocks = parse(content);

        let innerBlocks    = [];
        let formAttributes = {};

        if (blocks.length > 0 && blocks[0].name === 'craftforms/form') {
            innerBlocks = blocks[0].innerBlocks || [];
            const { ref, ...restAttributes } = blocks[0].attributes || {};
            formAttributes = restAttributes;
        } else {
            innerBlocks = blocks;
        }

        if (Object.keys(formAttributes).length > 0) {
            updateBlockAttributes(clientId, formAttributes);
        }

        replaceInnerBlocks(clientId, innerBlocks, false);

        if (formMeta) {
            // Translations travel inside the exported meta (Form_Importer::TRANSLATIONS_KEY)
            // but are stored apart from it, one language per save.
            const { _translations: translations, ...meta } = formMeta;
            // This form's own action ids: a starter carries fixed ones, shared by every form
            // made from it (Form_Importer::fresh_action_ids() does the same on the server).
            if (Array.isArray(meta.submitActions)) {
                meta.submitActions = meta.submitActions.map((a) => (a && typeof a === 'object' ? { ...a, id: freshId() } : a));
            }
            editPost({ meta: { _craftforms_form_meta: meta } });
            saveImportedTranslations(translations);
        }

        // Imported files carry the source form's name in their header.
        if (title) {
            editPost({ title });
        }

        onClose();
    };

    const handleSelect = (starter) => {
        if (!starter.content || starter.content.trim() === '') {
            // "From scratch": close and focus the empty form block
            onClose();
            if (clientId) {
                setTimeout(() => selectBlock(clientId), 100);
            }
            return;
        }

        // Image-bearing starters/imports go through the server so their media is
        // sideloaded into this site's library and the markup is rewritten. The raw
        // payload (with header/meta/assets comments) is required for that.
        const needsServer = (starter.rawContent || starter.hasAssets) && contentHasImages(starter.content);

        if (!needsServer) {
            setIsLoading(true);
            try {
                applyContent(starter.content, starter.formMeta, starter.title);
            } catch (error) {
                console.error('CraftForms: Error loading form starter template', error);
                setNotice(__('Error loading starter template. Please try again.', 'craftforms'));
            } finally {
                setIsLoading(false);
            }
            return;
        }

        setIsLoading(true);
        // The editor gets the cards without rawContent (it can be hundreds of KB of
        // inline images); a starter card read from disk has it.
        const raw = starter.rawContent
            ? Promise.resolve(starter.rawContent)
            : apiFetch({ path: `/craftforms/v1/starters/forms/${encodeURIComponent(starter.slug)}` })
                .then((full) => full?.rawContent || '');
        raw
            .then((rawContent) => {
                if (!rawContent) throw new Error('missing_raw_content');
                return apiFetch({
                    path: '/craftforms/v1/import/form-process',
                    method: 'POST',
                    data: { content: rawContent },
                });
            })
            .then((res) => {
                const data = res && res.data ? res.data : res;
                applyContent(data.content, data.formMeta || starter.formMeta, starter.title);
            })
            .catch((error) => {
                console.error('CraftForms: Error importing form with images', error);
                setNotice(__('Error importing the form. Please try again.', 'craftforms'));
            })
            .finally(() => setIsLoading(false));
    };

    const handleFileImport = (e) => {
        const importedFile = e.target.files[0];
        if (!importedFile) return;

        e.target.value = '';

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const rawContent = event.target.result;

                // Block PRO file import on free installs
                let fileVersion = 'free';
                let fileName    = '';
                const headerMatch = rawContent.match(/^<!--\s*([\s\S]*?)-->/);
                if (headerMatch) {
                    const verMatch = headerMatch[1].match(/Version:\s*(.+?)(?:\n|$)/i);
                    if (verMatch) fileVersion = verMatch[1].trim().toLowerCase();
                    const nameMatch = headerMatch[1].match(/^\s*Name:\s*(.+?)\s*$/im);
                    if (nameMatch) fileName = nameMatch[1];
                }
                if (fileVersion === 'pro' && !canUsePremium) {
                    setNotice(__('This form requires CraftForms PRO. Please upgrade to import it.', 'craftforms'));
                    return;
                }

                let parsedMeta = null;
                const metaMatch = rawContent.match(/<!--craftforms-meta\s*([\s\S]*?)-->/);
                if (metaMatch) {
                    try {
                        parsedMeta = JSON.parse(metaMatch[1].trim());
                    } catch (err) {
                        console.warn('CraftForms: Could not parse form meta from file', err);
                    }
                }

                let cleanedContent = rawContent
                    .replace(/^\s*<!--(?!craftforms-meta)(?!craftforms-assets)[\s\S]*?-->\s*/, '')
                    .replace(/<!--craftforms-meta[\s\S]*?-->\s*/, '')
                    .replace(/<!--craftforms-assets[\s\S]*?-->\s*/, '');

                cleanedContent = cleanedContent.trim();

                handleSelect({
                    slug:       'imported',
                    title:      fileName,
                    content:    cleanedContent,
                    rawContent: rawContent,
                    formMeta:   parsedMeta,
                });
            } catch (err) {
                console.error('CraftForms: Error reading form import file', err);
                setNotice(__('Error reading the file. Please make sure it is a valid CraftForms export.', 'craftforms'));
            }
        };
        reader.readAsText(importedFile);
    };

    if (!isOpen) {
        return null;
    }

    const importButton = (
        <>
            <input
                ref={fileInputRef}
                type="file"
                accept=".html"
                style={{ display: 'none' }}
                onChange={handleFileImport}
            />
            <Button
                variant="tertiary"
                icon={upload}
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
            >
                {__('Import from file', 'craftforms')}
            </Button>
        </>
    );

    const libraryItems = templateStarters.map((starter) => ({
        ...starter,
        id: starter.slug,
        locked: !!starter.locked || (starter.isPro && !canUsePremium),
        icon: <Icon icon={getIconComponent(starter.icon)} size={20} />,
    }));

    const chooseStarter = (item) => {
        if (item.locked) {
            window.open(upgradeUrl, '_blank');
            return;
        }
        const starter = templateStarters.find((s) => s.slug === item.slug);
        if (!isCloudOnly(starter)) {
            handleSelect(starter);
            return;
        }
        // A PRO starter from our server: fetched once for this site, then as any other.
        setIsLoading(true);
        withContent('forms', starter)
            .then((full) => {
                setIsLoading(false);
                handleSelect({ ...full, title: starter.title });
            })
            .catch((error) => {
                setIsLoading(false);
                setNotice(error?.message || __('The starter could not be loaded. Please try again.', 'craftforms'));
            });
    };

    return (
        <Modal
            title={__('Choose a starter', 'craftforms')}
            onRequestClose={onClose}
            className="craftforms-form-starter-modal cf-starter-modal"
            shouldCloseOnClickOutside={false}
        >
            {notice && <Notice status="error" onRemove={() => setNotice('')} className="cf-starter-notice">{notice}</Notice>}
            <StarterLibrary
                starters={libraryItems}
                onSelect={chooseStarter}
                goals={goals}
                industries={industries}
                profile={startersData.profile || {}}
                disabled={isLoading}
            >
                <Button
                    variant="secondary"
                    icon={pencil}
                    onClick={() => handleSelect(blankStarter || { slug: 'blank', content: '', formMeta: null })}
                    disabled={isLoading}
                >
                    {blankStarter?.name || __('Start from scratch', 'craftforms')}
                </Button>
                {importButton}
                {startersData.setupGuideUrl && (
                    <a className="cf-starter-footer__guide" href={startersData.setupGuideUrl}>
                        {__('Not sure where to start? Use the setup guide', 'craftforms')}
                    </a>
                )}
            </StarterLibrary>
        </Modal>
    );
}
