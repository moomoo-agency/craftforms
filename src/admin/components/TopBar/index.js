import { useState } from '@wordpress/element';
import { CraftFormsLogoFull, LightbulbIcon } from '../Icons';
import FeatureRequestModal from '../FeatureRequestModal';
import CraftBotPanel, { CraftBotButton } from '../CraftBot';
import RecordsTabs from '../RecordsTabs';

// lang
const { __ } = wp.i18n;

const TopBar = () => {
    const docsUrl = 'https://kb.craftformswp.com';
    const fbGroupUrl = 'https://www.facebook.com/groups/craftforms';
    // CraftBot in the block editors links here with ?craftforms_feature_request=1.
    const [isFeatureModalOpen, setIsFeatureModalOpen] = useState(() => new URLSearchParams(window.location.search).get('craftforms_feature_request') === '1');
    const [isCraftBotOpen, setIsCraftBotOpen] = useState(false);
    /*const supportUrl = 'https://craftformswp.com/support/';
    const upgradeUrl = 'https://craftformswp.com/pro/';*/

    // Keyboard users otherwise tab through the whole WP admin menu and this
    // bar before reaching the page. Moves focus to the page's first heading.
    const skipToContent = (event) => {
        event.preventDefault();
        const root = event.currentTarget.closest('.craftforms-admin-topbar')?.parentElement;
        const target = root?.querySelector('h1, h2, main, [role="main"]');
        if (!target) {
            return;
        }
        if (!target.hasAttribute('tabindex')) {
            target.setAttribute('tabindex', '-1');
        }
        target.focus();
    };

    return (
        <>
        <div className="craftforms-admin-topbar">
            <a href="#craftforms-content" className="craftforms-admin-skip-link" onClick={skipToContent}>
                {__('Skip to CraftForms content', 'craftforms')}
            </a>
            <div className="craftforms-admin-topbar__logo">
                <CraftFormsLogoFull />
                {/*<span className="craftforms-admin-topbar__title">{__('CraftForms', 'craftforms')}</span>*/}
            </div>
            <div className="craftforms-admin-topbar__actions">
                <a href={fbGroupUrl} target="_blank" rel="noopener noreferrer" className="craftforms-admin-topbar__link">
                    {__('CraftForms FB Group', 'craftforms')}
                </a>
                <a href={docsUrl} target="_blank" rel="noopener noreferrer" className="craftforms-admin-topbar__link">
                    {__('Documentation', 'craftforms')}
                </a>
                <CraftBotButton onClick={() => setIsCraftBotOpen(true)} />
                <button
                    className="craftforms-admin-topbar__btn--feature"
                    onClick={() => setIsFeatureModalOpen(true)}
                >
                    <LightbulbIcon width={15} height={15} />
                    {__('Request a Feature', 'craftforms')}
                </button>
                {/*<a href={supportUrl} target="_blank" rel="noopener noreferrer" className="craftforms-admin-topbar__link craftforms-admin-topbar__link--outlined">
                    {__('Support', 'craftforms')}
                </a>
                <a href={upgradeUrl} target="_blank" rel="noopener noreferrer" className="craftforms-admin-topbar__link craftforms-admin-topbar__link--primary">
                    {__('Get Pro', 'craftforms')}
                </a>*/}
            </div>
            <CraftBotPanel
                isOpen={isCraftBotOpen}
                onClose={() => setIsCraftBotOpen(false)}
                onRequestFeature={() => {
                    setIsCraftBotOpen(false);
                    setIsFeatureModalOpen(true);
                }}
            />
            <FeatureRequestModal
                isOpen={isFeatureModalOpen}
                onClose={() => setIsFeatureModalOpen(false)}
            />
        </div>
        <RecordsTabs />
        </>
    );
};

export default TopBar;
