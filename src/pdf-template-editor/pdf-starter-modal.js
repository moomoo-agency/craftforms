import { Modal, Button, Icon, Notice } from '@wordpress/components';
import { useState, useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { useSelect, useDispatch } from '@wordpress/data';
import { pencil, media, upload } from '@wordpress/icons';
import StarterLibrary from '../shared/starter-library';
import { withContent, isCloudOnly } from '../shared/cloud-starter';

/**
 * PDF Template Starter Picker
 *
 * Mirror of the email template variation picker:
 *  1. Auto-show when a craftforms_pdf post has no blocks (once per post).
 *  2. Controlled mode via the sidebar "Starter Templates" button.
 *
 * On select, parses the starter's block markup into the editor and applies the
 * starter's pdfMeta (page size / orientation / margins) to post meta.
 */
export function PdfStarterModal({ isOpen: isOpenProp, onClose } = {}) {
    const controlled = isOpenProp !== undefined;

    const { postType, postId, blockCount } = useSelect((select) => ({
        postType:   select('core/editor').getCurrentPostType(),
        postId:     select('core/editor').getCurrentPostId(),
        blockCount: select('core/block-editor').getBlockCount(),
    }), []);

    const storageKey = postId ? `craftforms_pdf_starter_dismissed_${postId}` : null;

    const [dismissed, setDismissed] = useState(() => {
        if (!storageKey) return false;
        return localStorage.getItem(storageKey) === '1';
    });

    const [isLoading, setIsLoading] = useState(false);

    // Errors show in the picker, not as a browser alert that blocks the page.

    const [notice, setNotice] = useState('');
    const fileInputRef = useRef(null);

    const { resetBlocks } = useDispatch('core/block-editor');
    const { editPost }    = useDispatch('core/editor');

    const dismiss = () => {
        setDismissed(true);
        if (storageKey) {
            localStorage.setItem(storageKey, '1');
        }
    };

    const closeModal = () => {
        if (controlled && onClose) {
            onClose();
        } else {
            dismiss();
        }
    };

    const shouldAutoShow =
        !controlled                     &&
        postType   === 'craftforms_pdf' &&
        blockCount === 0                &&
        !dismissed;

    const shouldShow = controlled ? isOpenProp : shouldAutoShow;

    if (!shouldShow || postType !== 'craftforms_pdf') {
        return null;
    }

    const allStarters      = window.craftformsPdfStarters?.starters || [];
    const blankStarter     = allStarters.find((s) => s.slug === 'blank');
    const templateStarters = allStarters.filter((s) => s.slug !== 'blank');

    const canUsePremium = window.craftformsBlocksData?.features;
    const upgradeUrl    = window.craftformsBlocksData?.upgradeUrl;

    const sanitizeBlockAttributes = (name, attrs) => {
        if (name === 'core/paragraph' && typeof attrs.content === 'string') {
            const content = attrs.content.trim();
            if (/^<p[\s>]/i.test(content)) {
                const dummy = document.createElement('div');
                dummy.innerHTML = content;
                const p = dummy.querySelector('p');
                if (p) {
                    return { ...attrs, content: p.innerHTML };
                }
            }
        }
        return attrs;
    };

    const recreateBlocks = (blocks) =>
        blocks.map((block) =>
            wp.blocks.createBlock(
                block.name,
                sanitizeBlockAttributes(block.name, block.attributes),
                recreateBlocks(block.innerBlocks || [])
            )
        );

    // Map the starter's pdfMeta keys onto the real post meta keys.
    const applyPdfMeta = (pdfMeta) => {
        if (!pdfMeta) return;
        const meta = {};
        if (pdfMeta.pageSize    !== undefined) meta._craftforms_pdf_page_size     = pdfMeta.pageSize;
        if (pdfMeta.orientation !== undefined) meta._craftforms_pdf_orientation   = pdfMeta.orientation;
        if (pdfMeta.customW     !== undefined) meta._craftforms_pdf_custom_w       = pdfMeta.customW;
        if (pdfMeta.customH     !== undefined) meta._craftforms_pdf_custom_h       = pdfMeta.customH;
        if (pdfMeta.marginTop    !== undefined) meta._craftforms_pdf_margin_top    = pdfMeta.marginTop;
        if (pdfMeta.marginRight  !== undefined) meta._craftforms_pdf_margin_right  = pdfMeta.marginRight;
        if (pdfMeta.marginBottom !== undefined) meta._craftforms_pdf_margin_bottom = pdfMeta.marginBottom;
        if (pdfMeta.marginLeft   !== undefined) meta._craftforms_pdf_margin_left   = pdfMeta.marginLeft;
        if (pdfMeta.description !== undefined) meta._craftforms_pdf_description     = pdfMeta.description;
        if (Object.keys(meta).length) {
            editPost({ meta });
        }
    };

    const handleSelect = (starter) => {
        if (controlled && (!starter.content || starter.content.trim() === '') && !starter.pdfMeta) {
            closeModal();
            return;
        }

        setIsLoading(true);
        try {
            if (starter.content && starter.content.trim() !== '') {
                const parsed = wp.blocks.parse(starter.content);
                resetBlocks(recreateBlocks(parsed));
            }
            applyPdfMeta(starter.pdfMeta);
        } catch (error) {
            console.error('CraftForms: Error loading PDF starter template', error);
            setNotice(__('Error loading starter template. Please try again.', 'craftforms'));
        } finally {
            setIsLoading(false);
            closeModal();
        }
    };

    const handleFileImport = (e) => {
        const importedFile = e.target.files[0];
        if (!importedFile) return;
        e.target.value = '';

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const rawContent = event.target.result;

                let fileVersion = 'free';
                const headerMatch = rawContent.match(/^<!--\s*([\s\S]*?)-->/);
                if (headerMatch) {
                    const verMatch = headerMatch[1].match(/Version:\s*(.+?)(?:\n|$)/i);
                    if (verMatch) fileVersion = verMatch[1].trim().toLowerCase();
                }
                if (fileVersion === 'pro' && !canUsePremium) {
                    setNotice(__('This template requires CraftForms PRO. Please upgrade to import it.', 'craftforms'));
                    return;
                }

                let parsedPdfMeta = null;
                const metaMatch = rawContent.match(/<!--craftforms-pdf-meta\s*([\s\S]*?)-->/);
                if (metaMatch) {
                    try {
                        parsedPdfMeta = JSON.parse(metaMatch[1].trim());
                    } catch (err) {
                        console.warn('CraftForms: Could not parse pdf meta from file', err);
                    }
                }

                let cleanedContent = rawContent
                    .replace(/^\s*<!--(?!craftforms-pdf-meta)[\s\S]*?-->\s*/, '')
                    .replace(/<!--craftforms-pdf-meta[\s\S]*?-->\s*/, '');
                cleanedContent = cleanedContent.trim();

                handleSelect({ slug: 'imported', content: cleanedContent, pdfMeta: parsedPdfMeta });
            } catch (err) {
                console.error('CraftForms: Error reading PDF template import file', err);
                setNotice(__('Error reading the file. Please make sure it is a valid CraftForms PDF template export.', 'craftforms'));
            }
        };
        reader.readAsText(importedFile);
    };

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

    const starterData  = window.craftformsPdfStarters || {};
    const libraryItems = templateStarters.map((starter) => ({
        ...starter,
        id: starter.slug,
        locked: !!starter.locked || (starter.isPro && !canUsePremium),
        icon: <Icon icon={media} size={20} />,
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
        withContent('pdf-templates', starter)
            .then((full) => {
                setIsLoading(false);
                handleSelect(full);
            })
            .catch((error) => {
                setIsLoading(false);
                setNotice(error?.message || __('The starter could not be loaded. Please try again.', 'craftforms'));
            });
    };

    return (
        <Modal
            title={__('Choose a PDF template starter', 'craftforms')}
            onRequestClose={closeModal}
            className="craftforms-pdf-starter-modal cf-starter-modal"
            shouldCloseOnClickOutside={false}
        >
            {notice && <Notice status="error" onRemove={() => setNotice('')} className="cf-starter-notice">{notice}</Notice>}
            <StarterLibrary
                starters={libraryItems}
                onSelect={chooseStarter}
                goals={starterData.goals}
                industries={starterData.industries}
                profile={starterData.profile || {}}
                disabled={isLoading}
            >
                <Button
                    variant="secondary"
                    icon={pencil}
                    onClick={() => handleSelect(blankStarter || { slug: 'blank', content: '', pdfMeta: null })}
                    disabled={isLoading}
                >
                    {blankStarter?.name || __('Start from scratch', 'craftforms')}
                </Button>
                {importButton}
            </StarterLibrary>
        </Modal>
    );
}
