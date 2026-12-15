import { Modal, Button, Icon, Notice } from '@wordpress/components';
import { useState, useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { useSelect, useDispatch } from '@wordpress/data';
import { pencil, envelope, upload } from '@wordpress/icons';
import StarterLibrary from '../shared/starter-library';
import apiFetch from '@wordpress/api-fetch';
import { withContent, isCloudOnly } from '../shared/cloud-starter';

/**
 * Email Template Variation Picker
 *
 * Two modes:
 *  1. Auto-show (no props): renders as a registered plugin, shows when the post
 *     has no blocks and has not been dismissed (tracked in localStorage).
 *  2. Controlled (isOpen + onClose props): opened externally, e.g. sidebar button.
 *     Dismissal is NOT persisted to localStorage so the user can re-open anytime.
 */
export function EmailTemplateVariationPicker({ isOpen: isOpenProp, onClose } = {}) {
    const controlled = isOpenProp !== undefined;

    const { postType, postId, blockCount } = useSelect((select) => ({
        postType:   select('core/editor').getCurrentPostType(),
        postId:     select('core/editor').getCurrentPostId(),
        blockCount: select('core/block-editor').getBlockCount(),
    }), []);

    const storageKey = postId ? `craftforms_email_starter_dismissed_${postId}` : null;

    const [dismissed, setDismissed] = useState(() => {
        if (!storageKey) return false;
        return localStorage.getItem(storageKey) === '1';
    });

    const [isLoading, setIsLoading] = useState(false);

    // Errors show in the picker, not as a browser alert that blocks the page.

    const [notice, setNotice] = useState('');
    const fileInputRef = useRef(null);

    const { resetBlocks }  = useDispatch('core/block-editor');
    const { editPost }     = useDispatch('core/editor');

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

    // Auto-show mode: only show for craftforms_email posts with no blocks, once per post
    const shouldAutoShow =
        !controlled                       &&
        postType   === 'craftforms_email' &&
        blockCount === 0                  &&
        !dismissed;

    const shouldShow = controlled ? isOpenProp : shouldAutoShow;

    if (!shouldShow) {
        return null;
    }

    if (postType !== 'craftforms_email') {
        return null;
    }

    const allStarters      = window.craftformsEmailStarters?.starters || [];
    const blankStarter     = allStarters.find(s => s.slug === 'blank');
    const templateStarters = allStarters.filter(s => s.slug !== 'blank');

    const canUsePremium = window.craftformsBlocksData?.features;
    const upgradeUrl    = window.craftformsBlocksData?.upgradeUrl;

    const getIconComponent = (iconName) => {
        const iconMap = {
            'envelope':     envelope,
            'email':        envelope,
            'pencil':       pencil,
            'calendar-alt': envelope,
        };
        return iconMap[iconName] || envelope;
    };

    /**
     * Fix attributes that wp.blocks.parse() may return incorrectly.
     *
     * For core/paragraph, the `content` attribute (source: "rich-text",
     * selector: "p") should be the innerHTML of the <p> element. However
     * in certain WordPress/Gutenberg versions the parser returns the full
     * outerHTML of the <p> element instead.
     */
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

    /**
     * Recreate blocks using createBlock so they carry no originalContent.
     */
    const recreateBlocks = (blocks) =>
        blocks.map((block) =>
            wp.blocks.createBlock(
                block.name,
                sanitizeBlockAttributes(block.name, block.attributes),
                recreateBlocks(block.innerBlocks || [])
            )
        );

    const handleSelect = (starter) => {
        // "From scratch" in controlled mode: just close, don't touch content
        if (controlled && (!starter.content || starter.content.trim() === '') && !starter.emailMeta) {
            closeModal();
            return;
        }

        setIsLoading(true);
        try {
            if (starter.content && starter.content.trim() !== '') {
                const parsed = wp.blocks.parse(starter.content);
                resetBlocks(recreateBlocks(parsed));
            }

            if (starter.emailMeta) {
                editPost({
                    meta: {
                        _craftforms_template_subject:     starter.emailMeta.subject     || '',
                        _craftforms_template_recipient:   starter.emailMeta.recipient   || '',
                        _craftforms_template_reply_to:    starter.emailMeta.replyTo     || '',
                        _craftforms_template_bg_color:    starter.emailMeta.bgColor     || '#ffffff',
                        _craftforms_template_description: starter.emailMeta.description || '',
                        // Space between blocks; a starter without it keeps the theme's.
                        _craftforms_block_gap:            undefined === starter.emailMeta.blockGap ? '' : String(starter.emailMeta.blockGap),
                    }
                });
            }
        } catch (error) {
            console.error('CraftForms: Error loading email starter template', error);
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

                // Block PRO file import on free installs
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

                let parsedEmailMeta = null;
                const metaMatch = rawContent.match(/<!--craftforms-email-meta\s*([\s\S]*?)-->/);
                if (metaMatch) {
                    try {
                        parsedEmailMeta = JSON.parse(metaMatch[1].trim());
                    } catch (err) {
                        console.warn('CraftForms: Could not parse email meta from file', err);
                    }
                }

                let cleanedContent = rawContent
                    .replace(/^\s*<!--(?!craftforms-email-meta)[\s\S]*?-->\s*/, '')
                    .replace(/<!--craftforms-email-meta[\s\S]*?-->\s*/, '');

                cleanedContent = cleanedContent.trim();

                handleSelect({
                    slug:      'imported',
                    content:   cleanedContent,
                    emailMeta: parsedEmailMeta,
                });
            } catch (err) {
                console.error('CraftForms: Error reading email template import file', err);
                setNotice(__('Error reading the file. Please make sure it is a valid CraftForms email template export.', 'craftforms'));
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

    const starterData  = window.craftformsEmailStarters || {};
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
        if (!isCloudOnly(starter) && !starter?.hasAssets) {
            handleSelect(starter);
            return;
        }
        // A PRO starter from our server: fetched once for this site, then as any other.
        // A starter with images: the site copies them into the media library first.
        setIsLoading(true);
        withContent('email-templates', starter)
            .then((full) => (full?.hasAssets
                ? apiFetch({
                    path: `/craftforms/v1/starters/email-templates/${encodeURIComponent(full.slug || starter.slug)}/media`,
                    method: 'POST',
                }).then((res) => ({ ...full, content: res.content }))
                : full))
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
            title={__('Choose an email template starter', 'craftforms')}
            onRequestClose={closeModal}
            className="craftforms-email-starter-modal cf-starter-modal"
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
                    onClick={() => handleSelect(blankStarter || { slug: 'blank', content: '', emailMeta: null })}
                    disabled={isLoading}
                >
                    {blankStarter?.name || __('Start from scratch', 'craftforms')}
                </Button>
                {importButton}
            </StarterLibrary>
        </Modal>
    );
}
