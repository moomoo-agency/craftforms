import { useState, useMemo, useEffect, useRef } from '@wordpress/element';
import { Icon, envelope, calendar, tag, box, postExcerpt, pencil, people, tool, home, megaphone, image, postAuthor, chartBar, starFilled, bug, store, check } from '@wordpress/icons';
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import ProIcon from '../../../icons/ProIcon';
import PagePicker from './PagePicker';
import UsesStep from './UsesStep';
import { OtherPagesSteps } from './PagesProgress';
import { cfApiFetch } from './api';
import { AdminExtensionSlot, applyAdminFilters } from '../../extensions';
import submitActionsScreenshot from './images/cf-gs-submit-actions.jpg';

const { __, sprintf } = wp.i18n;

// wp_localize_script() casts top-level PHP booleans to "1"/"" — read with truthiness.
const adminData = window.craftformsAdmin || {};
const wizard = adminData.wizard || {};
const canEditPages = !!adminData.canEditPages;
const upgradeUrl = adminData.upgradeUrl || 'https://craftformswp.com/#pricing';

/**
 * Step 1 cards. Keys and labels come from Business_Profile::goals(); the one-liners and
 * icons are presentation only.
 */
const GOAL_DETAILS = {
    leads:      { icon: envelope,    description: __('Contact, quote request and signup forms that land in your inbox.', 'craftforms') },
    bookings:   { icon: calendar,    description: __('Rooms, rentals, tours and appointments, with real availability.', 'craftforms') },
    events:     { icon: tag,         description: __('Event tickets and RSVPs with capacity limits.', 'craftforms') },
    calculator: { icon: box,         description: __('Live price calculators for made-to-measure products and quotes.', 'craftforms') },
    collect:    { icon: postExcerpt, description: __('Applications, feedback, surveys and support requests.', 'craftforms') },
};

// Dashicon names used in starter headers → @wordpress/icons.
const STARTER_ICONS = {
    email: envelope, envelope, 'calendar-alt': calendar, calendar, 'tickets-alt': tag, 'admin-home': home,
    'chart-bar': chartBar, groups: people, 'star-filled': starFilled, flag: bug, 'id-alt': postAuthor,
    'admin-tools': tool, megaphone, image, store,
};

function StepIndicator({ step, skipDelivery, asksUses }) {
    const labels = [
        asksUses && __('Day to day', 'craftforms'),
        __('What it does', 'craftforms'),
        !skipDelivery && __('Where it runs', 'craftforms'),
        __('Starter', 'craftforms'),
    ].filter(Boolean);
    const keys = [asksUses && 'uses', 'goal', !skipDelivery && 'delivery', 'starter'].filter(Boolean);
    const current = step === 'done' ? keys.length : keys.indexOf(step);

    return (
        <ol className="cf-wizard-steps" aria-label={__('Setup progress', 'craftforms')}>
            {labels.map((label, i) => (
                <li
                    key={label}
                    className={`cf-wizard-steps__item${i === current ? ' is-current' : ''}${i < current ? ' is-done' : ''}`}
                    aria-current={i === current ? 'step' : undefined}
                >
                    <span className="cf-wizard-steps__num">{i < current ? <Icon icon={check} size={16} /> : i + 1}</span>
                    {label}
                </li>
            ))}
        </ol>
    );
}

function ChoiceCard({ selected, locked, proLocked = locked, onClick, icon, title, description, children }) {
    return (
        <button
            type="button"
            className={`cf-wizard-choice${selected ? ' is-selected' : ''}${locked ? ' is-locked' : ''}`}
            aria-pressed={selected}
            onClick={onClick}
        >
            {icon && <span className="cf-wizard-choice__icon"><Icon icon={icon} size={24} /></span>}
            <span className="cf-wizard-choice__body">
                <span className="cf-wizard-choice__title">
                    {title}
                    {proLocked && (
                        <span className="cf-wizard-choice__pro">
                            <ProIcon width={14} height={14} />
                            {__('PRO', 'craftforms')}
                        </span>
                    )}
                </span>
                {description && <span className="cf-wizard-choice__desc">{description}</span>}
                {children}
            </span>
        </button>
    );
}

function ProNotice({ text }) {
    return (
        <div className="cf-wizard-pro">
            <ProIcon width={16} height={16} />
            <span>{text}</span>
            <a href={upgradeUrl} className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm">
                {__('See pricing', 'craftforms')}
            </a>
        </div>
    );
}

/**
 * A starter or step the current PLAN can't use (a host withholds file uploads or
 * payments per plan) — not a PRO upsell, so no PRO badge and plan wording.
 */
function PlanNotice({ text }) {
    return (
        <div className="cf-wizard-pro">
            <span>{text}</span>
            <a href={upgradeUrl} className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm">
                {__('See plans', 'craftforms')}
            </a>
        </div>
    );
}

function LockedNotice({ reason }) {
    if (reason === 'file_upload') {
        return <PlanNotice text={__('This starter has a file upload field, which your plan doesn\'t include. Pick another starter, or upgrade.', 'craftforms')} />;
    }
    if (reason === 'generated_images') {
        return <PlanNotice text={__('This starter saves a picture with each submission (a signature or a product preview), which your plan doesn\'t include. Pick another starter, or upgrade.', 'craftforms')} />;
    }
    if (reason === 'payments') {
        return <PlanNotice text={__('This starter takes payments, which your plan doesn\'t include. Pick another starter, or upgrade.', 'craftforms')} />;
    }
    return <ProNotice text={__('This starter is part of CraftForms PRO.', 'craftforms')} />;
}

function includesLine(starter) {
    if (starter.kind === 'wc-product') {
        return [__('WooCommerce product', 'craftforms'), __('Configurator form', 'craftforms')];
    }
    const parts = [__('Form', 'craftforms')];
    if (starter.catalogItem) parts.push(__('Catalog item', 'craftforms'));
    if (starter.emailTemplate) parts.push(__('Notification email', 'craftforms'));
    if (starter.pdfTemplate) parts.push(__('PDF document', 'craftforms'));
    return parts;
}

/**
 * Industry chips only when they would actually narrow the list: enough matches, and
 * matches aimed at at least two different industries.
 */
function industryChips(starters, industries) {
    if (starters.length <= 4) return [];
    const used = new Set();
    starters.forEach((s) => (s.industries || []).forEach((i) => i !== 'any' && used.add(i)));
    if (used.size < 2) return [];
    return Object.entries(industries).filter(([key]) => used.has(key));
}

export default function DashboardApp() {
    const goals = wizard.goals || {};
    const industries = wizard.industries || {};
    const allStarters = wizard.starters || [];
    const profile = wizard.profile || {};
    const adminEmail = wizard.adminEmail || '';

    const question = wizard.uses;
    const [step, setStep] = useState(question ? 'uses' : 'goal');
    const [workPages, setWorkPages] = useState([]);
    const [goal, setGoal] = useState(profile.goal || '');
    const [delivery, setDelivery] = useState(profile.delivery || '');
    // Start from the industry the site owner already gave (signup / business profile).
    const defaultIndustry = profile.industry && industries[profile.industry] ? profile.industry : 'all';
    const [industry, setIndustry] = useState(defaultIndustry);
    // Nested in `wizard`, so wp_localize_script keeps it a real boolean.
    const [canCreate, setCanCreate] = useState(wizard.canCreateForm !== false);
    const [selected, setSelected] = useState(null);
    const [useEmail, setUseEmail] = useState(true);
    const [usePdf, setUsePdf] = useState(false);
    const [placementMode, setPlacementMode] = useState(canEditPages ? 'new' : 'none');
    const [pageTitle, setPageTitle] = useState('');
    const [existingPage, setExistingPage] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState(null);

    // Delivery options for the chosen goal (the WooCommerce one only fits calculators).
    const deliveries = useMemo(
        () => (wizard.deliveries || []).filter((d) => !d.goals || d.goals.includes(goal)),
        [goal]
    );
    const skipDelivery = deliveries.length <= 1;
    const effectiveDelivery = skipDelivery ? (deliveries[0]?.key || 'wordpress') : delivery;
    const deliveryOption = deliveries.find((d) => d.key === effectiveDelivery);

    const matches = useMemo(
        () => allStarters.filter((s) => (s.goals || []).includes(goal) && (s.delivery || []).includes(effectiveDelivery)),
        [goal, effectiveDelivery]
    );
    const chips = industryChips(matches, industries);
    // A remembered industry with no chip for this goal shows everything.
    const activeIndustry = chips.some(([key]) => key === industry) ? industry : 'all';
    const visible = activeIndustry === 'all'
        ? matches
        : matches.filter((s) => (s.industries || []).some((i) => i === activeIndustry || i === 'any'));

    const reset = () => {
        setStep('goal');
        setSelected(null);
        setResult(null);
        setError('');
        setExistingPage(null);
        setIndustry(defaultIndustry);
    };

    const pickGoal = (key) => {
        setGoal(key);
        setSelected(null);
        setIndustry(defaultIndustry);
        // A remembered delivery that doesn't fit the new goal (e.g. WooCommerce) is dropped.
        const fits = (wizard.deliveries || []).filter((d) => !d.goals || d.goals.includes(key));
        if (!fits.some((d) => d.key === delivery)) setDelivery('');
    };

    const pickStarter = (starter) => {
        setSelected(starter);
        setError('');
        setUseEmail(!!starter.emailTemplate);
        setUsePdf(false);
        setPageTitle(starter.name);
    };

    const goNext = () => {
        if (step === 'goal') setStep(skipDelivery ? 'starter' : 'delivery');
        else if (step === 'delivery') setStep('starter');
    };
    const goBack = () => {
        if (step === 'starter') setStep(skipDelivery ? 'goal' : 'delivery');
        else if (step === 'delivery') setStep('goal');
    };

    const create = () => {
        if (!selected) return;
        setBusy(true);
        setError('');

        if (selected.kind === 'wc-product') {
            // The product bundle carries its form: the existing one-click path does it all.
            cfApiFetch('/business-profile', { method: 'POST', body: JSON.stringify({ goal, delivery: 'woocommerce' }) }).catch(() => {});
            cfApiFetch('/wc-starters/create-and-apply', { method: 'POST', body: JSON.stringify({ starter_id: selected.slug }) })
                .then((res) => {
                    setResult({
                        starter: selected.name,
                        delivery: 'woocommerce',
                        created: [{ type: 'product', label: __('WooCommerce product', 'craftforms'), title: selected.name, editUrl: res?.editUrl || adminData.wcProductsUrl }],
                        productUrl: res?.editUrl || adminData.wcProductsUrl,
                        warnings: [],
                    });
                    setStep('done');
                })
                .catch((err) => setError(err.message))
                .finally(() => setBusy(false));
            return;
        }

        const placement = effectiveDelivery !== 'wordpress'
            ? { mode: 'none' }
            : placementMode === 'existing'
                ? { mode: 'existing', pageId: existingPage?.id || 0 }
                : placementMode === 'new'
                    ? { mode: 'new', title: pageTitle }
                    : { mode: 'none' };

        cfApiFetch('/setup-wizard/apply', {
            method: 'POST',
            body: JSON.stringify({
                starter: selected.slug,
                goal,
                delivery: effectiveDelivery,
                email: !!(selected.emailTemplate && useEmail),
                pdf: !!(selected.pdfTemplate && useEmail && usePdf),
                placement,
            }),
        })
            .then((res) => {
                setResult(res);
                if (res && res.canCreateForm === false) setCanCreate(false);
                setStep('done');
            })
            .catch((err) => setError(err.message))
            .finally(() => setBusy(false));
    };

    // A goal whose every starter needs PRO is marked on step 1, so a Free site
    // doesn't walk two steps into a list it can't use.
    const isProOnly = (starters) => starters.length > 0
        && starters.every((s) => s.locked && (s.lockedReason || 'pro') === 'pro');
    const goalProOnly = (key) => isProOnly(allStarters.filter((s) => (s.goals || []).includes(key)));
    const visibleProOnly = isProOnly(visible);

    const createDisabled = busy || !selected || selected.locked
        || (effectiveDelivery === 'wordpress' && placementMode === 'existing' && !existingPage);

    return (
        <>
            <TopBar />
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading title={__('Getting Started', 'craftforms')} />
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                    <div className="cf-wizard">
                        {/* Notices other parts of CraftForms add above the steps (slot 'setup.notices'). */}
                        <AdminExtensionSlot slot="setup.notices" step={step} />
                        <StepIndicator step={step} skipDelivery={skipDelivery} asksUses={!!question} />

                        {step === 'uses' && (
                            <UsesStep
                                question={question}
                                onDone={(on, firstGoal, firstIndustry) => {
                                    setWorkPages(on);
                                    // "Stays" means accommodation: the starters open on those,
                                    // not on every trade (persona videos, 2026-11-05).
                                    if (firstIndustry && industries[firstIndustry] && industry === 'all') {
                                        setIndustry(firstIndustry);
                                    }
                                    // The answer already says what the form is for: no second
                                    // question about it (new-user test, 2026-11-04). Back still reaches it.
                                    // A goal no longer offered (hidden locked goals) means "ask".
                                    const next = goal || (goals[firstGoal] ? firstGoal : '');
                                    if (!next) {
                                        setStep('goal');
                                        return;
                                    }
                                    setGoal(next);
                                    const fits = (wizard.deliveries || []).filter((d) => !d.goals || d.goals.includes(next));
                                    setStep(fits.length <= 1 ? 'starter' : 'delivery');
                                }}
                            />
                        )}

                        {step === 'goal' && (
                            <section className="cf-wizard__panel">
                                <h2 className="cf-wizard__title">{__('What do you want your form to do?', 'craftforms')}</h2>
                                <p className="cf-wizard__lead">{__('Pick the closest match. You can change everything later.', 'craftforms')}</p>
                                {!canCreate && (
                                    <div className="cf-wizard-notice" role="status">
                                        <span>{__('Your plan\'s form limit is reached, so a setup can\'t create a new form. Delete a form you no longer use, or upgrade to add more.', 'craftforms')}</span>
                                        <a href={upgradeUrl} className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm">
                                            {__('See plans', 'craftforms')}
                                        </a>
                                        <a href={adminData.formsUrl} className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm">
                                            {__('Go to all forms', 'craftforms')}
                                        </a>
                                    </div>
                                )}
                                <div className="cf-wizard-choices cf-wizard-choices--goals">
                                    {Object.entries(goals).map(([key, label]) => (
                                        <ChoiceCard
                                            key={key}
                                            selected={goal === key}
                                            onClick={() => pickGoal(key)}
                                            icon={GOAL_DETAILS[key]?.icon || pencil}
                                            title={label}
                                            description={GOAL_DETAILS[key]?.description}
                                            proLocked={goalProOnly(key)}
                                        >
                                            {goalProOnly(key) && (
                                                <span className="cf-wizard-choice__includes">
                                                    {__('Its starters are part of PRO. You can still build this form yourself from a blank form.', 'craftforms')}
                                                </span>
                                            )}
                                        </ChoiceCard>
                                    ))}
                                </div>
                                <div className="cf-wizard__nav">
                                    {canCreate ? (
                                        <a href={adminData.newFormUrl} className="cf-wizard__skip">
                                            {__('Skip, I\'ll start from a blank form', 'craftforms')}
                                        </a>
                                    ) : <span />}
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={!goal || !canCreate} onClick={goNext}>
                                        {__('Continue', 'craftforms')}
                                    </button>
                                </div>
                            </section>
                        )}

                        {step === 'delivery' && (
                            <section className="cf-wizard__panel">
                                <h2 className="cf-wizard__title">{__('Where will people fill it in?', 'craftforms')}</h2>
                                <div className="cf-wizard-choices cf-wizard-choices--list">
                                    {deliveries.map((d) => (
                                        <ChoiceCard
                                            key={d.key}
                                            selected={delivery === d.key}
                                            locked={d.locked}
                                            onClick={() => setDelivery(d.key)}
                                            title={d.label}
                                            description={d.description}
                                        />
                                    ))}
                                </div>
                                {deliveryOption?.locked && (
                                    <ProNotice text={__('Running forms outside WordPress is part of CraftForms PRO.', 'craftforms')} />
                                )}
                                <div className="cf-wizard__nav">
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={goBack}>
                                        {__('Back', 'craftforms')}
                                    </button>
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={!delivery || deliveryOption?.locked} onClick={goNext}>
                                        {__('Continue', 'craftforms')}
                                    </button>
                                </div>
                            </section>
                        )}

                        {step === 'starter' && (
                            <section className="cf-wizard__panel">
                                <h2 className="cf-wizard__title">
                                    {effectiveDelivery === 'woocommerce'
                                        ? __('Pick a product starter', 'craftforms')
                                        : __('Pick a starting form', 'craftforms')}
                                </h2>
                                <p className="cf-wizard__lead">
                                    {effectiveDelivery === 'woocommerce'
                                        ? __('Each one creates a WooCommerce product with its configurator form attached.', 'craftforms')
                                        : sprintf(
                                            /* translators: %d: number of matching starters */
                                            __('%d starters match. Each one is a working form you can edit.', 'craftforms'),
                                            visible.length
                                        )}
                                </p>

                                {chips.length > 0 && (
                                    <div className="cf-wizard-chips" role="group" aria-label={__('Show starters for', 'craftforms')}>
                                        <span className="cf-wizard-chips__label">{__('Show starters for:', 'craftforms')}</span>
                                        {[['all', __('All', 'craftforms')], ...chips].map(([key, label]) => (
                                            <button
                                                key={key}
                                                type="button"
                                                className={`cf-wizard-chip${activeIndustry === key ? ' is-selected' : ''}`}
                                                aria-pressed={activeIndustry === key}
                                                onClick={() => setIndustry(key)}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {visible.length === 0 ? (
                                    <p className="cf-wizard__empty">
                                        {__('No starter fits this combination yet.', 'craftforms')}{' '}
                                        <a href={adminData.newFormUrl}>{__('Start from a blank form', 'craftforms')}</a>
                                    </p>
                                ) : (
                                    <>
                                    {visibleProOnly && (
                                        <ProNotice text={__('These starters are part of CraftForms PRO. On the Free version, start from a blank form and add the fields you need.', 'craftforms')} />
                                    )}
                                    <div className="cf-wizard-choices cf-wizard-choices--starters">
                                        {visible.map((s) => (
                                            <ChoiceCard
                                                key={`${s.kind}:${s.slug}`}
                                                selected={selected?.slug === s.slug && selected?.kind === s.kind}
                                                locked={s.locked}
                                                proLocked={s.locked && (s.lockedReason || 'pro') === 'pro'}
                                                onClick={() => pickStarter(s)}
                                                icon={s.thumbnail ? null : (STARTER_ICONS[s.icon] || pencil)}
                                                title={s.name}
                                                description={s.description}
                                            >
                                                {s.thumbnail && <img className="cf-wizard-choice__thumb" src={s.thumbnail} alt="" />}
                                                <span className="cf-wizard-choice__includes">
                                                    {__('Includes:', 'craftforms')} {includesLine(s).join(' · ')}
                                                </span>
                                            </ChoiceCard>
                                        ))}
                                    </div>
                                    </>
                                )}

                                {selected && !visibleProOnly && (
                                    <div className="cf-wizard-package">
                                        {selected.locked ? (
                                            <LockedNotice reason={selected.lockedReason} />
                                        ) : (
                                            <>
                                                <h3 className="cf-wizard-package__title">{__('What we\'ll create', 'craftforms')}</h3>
                                                <ul className="cf-wizard-package__list">
                                                    {selected.kind === 'wc-product' ? (
                                                        <>
                                                            <li><PackageCheck locked />{__('A draft WooCommerce product, priced at 1 until you set its price', 'craftforms')}</li>
                                                            <li><PackageCheck locked />{sprintf(__('%s configurator form, connected to the product', 'craftforms'), selected.name)}</li>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <li><PackageCheck locked /><strong>{/\bform$/i.test(selected.name) ? selected.name : sprintf(__('%s form', 'craftforms'), selected.name)}</strong></li>
                                                            {selected.catalogItem && (
                                                                <li>
                                                                    <PackageCheck locked />
                                                                    <span>
                                                                        <strong>{sprintf(__('"%s" catalog item', 'craftforms'), selected.catalogItem.name)}</strong>
                                                                        <span className="cf-wizard-package__hint">{goal === 'bookings' || goal === 'events'
                                                                            ? __('Holds your availability, prices and capacity. Booking forms need one.', 'craftforms')
                                                                            : __('Holds the product’s price and stock, and lists it in your catalog.', 'craftforms')}</span>
                                                                    </span>
                                                                </li>
                                                            )}
                                                            {selected.emailTemplate && (
                                                                <li>
                                                                    <label className="cf-wizard-package__option">
                                                                        <input type="checkbox" checked={useEmail} onChange={(e) => setUseEmail(e.target.checked)} />
                                                                        <span>
                                                                            <strong>{__('Branded notification email', 'craftforms')}</strong>
                                                                            <span className="cf-wizard-package__hint">
                                                                                {__('A designed HTML email instead of plain text. Edit its look any time under Email Templates.', 'craftforms')}
                                                                            </span>
                                                                        </span>
                                                                    </label>
                                                                </li>
                                                            )}
                                                            {selected.pdfTemplate && (
                                                                <li>
                                                                    <label className="cf-wizard-package__option">
                                                                        <input
                                                                            type="checkbox"
                                                                            checked={usePdf && useEmail}
                                                                            disabled={!useEmail}
                                                                            onChange={(e) => setUsePdf(e.target.checked)}
                                                                        />
                                                                        <span>
                                                                            <strong>{sprintf(__('%s attached to that email', 'craftforms'), selected.pdfTemplate.name)}</strong>
                                                                            <span className="cf-wizard-package__hint">
                                                                                {useEmail
                                                                                    ? __('Generated from the submission and attached as a PDF file.', 'craftforms')
                                                                                    : __('Needs the branded email above to attach it to.', 'craftforms')}
                                                                            </span>
                                                                        </span>
                                                                    </label>
                                                                </li>
                                                            )}
                                                        </>
                                                    )}
                                                </ul>
                                                {selected.kind !== 'wc-product' && (
                                                    <p className="cf-wizard-package__note">
                                                        {adminEmail
                                                            ? sprintf(
                                                                /* translators: %s: site admin email address */
                                                                __('Every form also saves submissions and emails you a copy at %s.', 'craftforms'),
                                                                adminEmail
                                                            )
                                                            : __('Every form also saves its submissions.', 'craftforms')}
                                                    </p>
                                                )}

                                                {effectiveDelivery === 'wordpress' && selected.kind !== 'wc-product' && (
                                                    <div className="cf-wizard-placement" role="radiogroup" aria-labelledby="cf-wizard-placement-title">
                                                        <h3 id="cf-wizard-placement-title" className="cf-wizard-package__title">{__('Where should the form appear?', 'craftforms')}</h3>
                                                        {canEditPages && (
                                                            <>
                                                                <label className="cf-wizard-placement__option">
                                                                    <input type="radio" name="cf-placement" checked={placementMode === 'new'} onChange={() => setPlacementMode('new')} />
                                                                    <span>
                                                                        <strong>{__('On a new page', 'craftforms')}</strong>
                                                                        <span className="cf-wizard-package__hint">{__('Created as a draft, so nothing goes live until you publish it.', 'craftforms')}</span>
                                                                        {placementMode === 'new' && (
                                                                            <input
                                                                                type="text"
                                                                                className="cf-wizard-placement__input"
                                                                                value={pageTitle}
                                                                                aria-label={__('Page title', 'craftforms')}
                                                                                onChange={(e) => setPageTitle(e.target.value)}
                                                                            />
                                                                        )}
                                                                    </span>
                                                                </label>
                                                                <label className="cf-wizard-placement__option">
                                                                    <input type="radio" name="cf-placement" checked={placementMode === 'existing'} onChange={() => setPlacementMode('existing')} />
                                                                    <span>
                                                                        <strong>{__('At the end of an existing page', 'craftforms')}</strong>
                                                                        {placementMode === 'existing' && (
                                                                            <PagePicker value={existingPage} onChange={setExistingPage} />
                                                                        )}
                                                                        {placementMode === 'existing' && existingPage?.status === 'publish' && (
                                                                            <span className="cf-wizard-package__hint cf-wizard-package__hint--warn">
                                                                                {__('This page is published, so the form appears on your site right away.', 'craftforms')}
                                                                            </span>
                                                                        )}
                                                                    </span>
                                                                </label>
                                                            </>
                                                        )}
                                                        <label className="cf-wizard-placement__option">
                                                            <input type="radio" name="cf-placement" checked={placementMode === 'none'} onChange={() => setPlacementMode('none')} />
                                                            <span>
                                                                <strong>{__('I\'ll add it myself', 'craftforms')}</strong>
                                                                <span className="cf-wizard-package__hint">
                                                                    {__('Use the CraftForms block or the [craftforms] shortcode.', 'craftforms')}{' '}
                                                                    <a href={adminData.useFormDocsUrl} target="_blank" rel="noopener noreferrer">
                                                                        {__('How to add a form to a page', 'craftforms')}
                                                                    </a>
                                                                </span>
                                                            </span>
                                                        </label>
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </div>
                                )}

                                {error && <p className="cf-wizard__error" role="alert">{error}</p>}

                                <div className="cf-wizard__nav">
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={goBack} disabled={busy}>
                                        {__('Back', 'craftforms')}
                                    </button>
                                    {visibleProOnly && canCreate ? (
                                        <a href={adminData.newFormUrl} className="craftforms-admin-btn craftforms-admin-btn--primary">
                                            {__('Start from a blank form', 'craftforms')}
                                        </a>
                                    ) : (
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={createDisabled} onClick={create}>
                                        {busy
                                            ? __('Creating…', 'craftforms')
                                            : selected?.kind === 'wc-product'
                                                ? __('Create product', 'craftforms')
                                                : selected?.catalogItem && (goal === 'bookings' || goal === 'events')
                                                    ? __('Create booking setup', 'craftforms')
                                                    : selected?.catalogItem
                                                    ? __('Create form and product', 'craftforms')
                                                    : __('Create form', 'craftforms')}
                                    </button>
                                    )}
                                </div>
                            </section>
                        )}

                        {step === 'done' && result && (
                            <DoneScreen workPages={workPages} result={result} goal={goal} onRestart={reset} />
                        )}
                    </div>
                </div>
            </div>
        </>
    );
}

/**
 * Finish a freshly created email or PDF template: their HTML can only be produced by
 * their own editor (each compiler reads the rendered canvas), so load that editor
 * off-screen with the auto-compile flag and wait for it to report back. Until it does —
 * or if it never does — the email still sends, rendered from its saved blocks.
 *
 * @param {Array} jobs [{ url, id, message }]
 */
function useTemplateCompile(jobs) {
    const pending = jobs.filter((j) => j.url);
    const [done, setDone] = useState({});
    const framesRef = useRef([]);
    const key = pending.map((j) => `${j.type}:${j.id}`).join(',');

    useEffect(() => {
        if (!pending.length) return undefined;

        const onMessage = (event) => {
            if (event.origin !== window.location.origin) return;
            const job = pending.find((j) => j.message === event.data?.type && Number(event.data.postId) === Number(j.id));
            if (job) setDone((d) => ({ ...d, [job.id]: true }));
        };
        window.addEventListener('message', onMessage);

        // Real size, just off-screen: the compilers read computed styles, and a collapsed
        // frame would bake a collapsed layout into the email or PDF.
        framesRef.current = pending.map((job) => {
            const frame = document.createElement('iframe');
            // The editors read this name to know they should compile: the block editor
            // rewrites its URL on load, so a query parameter would not survive.
            frame.name = 'craftforms-autocompile';
            frame.setAttribute('aria-hidden', 'true');
            frame.setAttribute('tabindex', '-1');
            frame.title = '';
            frame.style.cssText = 'position:absolute;left:-10000px;top:0;width:1200px;height:900px;border:0;';
            frame.src = `${job.url}${job.url.includes('?') ? '&' : '?'}craftforms-autocompile=1`;
            document.body.appendChild(frame);
            return frame;
        });

        const timeout = setTimeout(() => {
            setDone((d) => pending.reduce((acc, j) => ({ ...acc, [j.id]: true }), d));
        }, 60000);

        return () => {
            clearTimeout(timeout);
            window.removeEventListener('message', onMessage);
            framesRef.current.forEach((f) => f.remove());
            framesRef.current = [];
        };
    }, [key]);

    const working = pending.some((j) => !done[j.id]);

    // Keep the editors around a moment after they report, so their own requests finish.
    useEffect(() => {
        if (working || !framesRef.current.length) return undefined;
        const timer = setTimeout(() => {
            framesRef.current.forEach((f) => f.remove());
            framesRef.current = [];
        }, 1500);
        return () => clearTimeout(timer);
    }, [working]);

    return working;
}

/**
 * Which next steps are already done. Re-checked whenever the tab regains focus, so
 * finishing a step in another tab ticks it off here without a reload.
 *
 * @param {Object} result The apply result.
 * @return {Object} { catalogReady, embedKeyReady, paymentsReady, pageLive, formEdited }
 */
function useSetupStatus(result) {
    const [status, setStatus] = useState({});
    const formId = result.formId || 0;
    const itemId = result.itemId || 0;
    const pageId = result.placement?.pageId || 0;

    useEffect(() => {
        if (!formId) return undefined;
        let cancelled = false;

        const check = () => {
            cfApiFetch(`/setup-wizard/status?form_id=${formId}&item_id=${itemId}&page_id=${pageId}`, { method: 'GET' })
                .then((data) => !cancelled && setStatus(data || {}))
                .catch(() => {});
        };

        check();
        window.addEventListener('focus', check);
        return () => { cancelled = true; window.removeEventListener('focus', check); };
    }, [formId, itemId, pageId]);

    return status;
}

function PackageCheck({ locked }) {
    return (
        <span className={`cf-wizard-package__check${locked ? ' is-locked' : ''}`} aria-hidden="true">
            <Icon icon={check} size={16} />
        </span>
    );
}

/**
 * What to do after the wizard created the form. Each step has an id, so extensions
 * (slot 'setup.nextSteps': `( steps, { result, goal, status, wizard, adminData } ) => steps`)
 * can add theirs in place or replace one.
 */
function nextSteps(result, goal, status) {
    const form = (result.created || []).find((c) => c.type === 'form');
    const steps = [];

    // Before going live: send it once yourself. A new tab, so this screen ticks it off
    // when you come back (useSetupStatus re-checks on focus).
    if (result.tryUrl) {
        steps.push({
            id: 'try',
            done: !!status.formTried,
            title: __('Try it as a customer', 'craftforms'),
            text: __('Open the form as your visitors will see it and send it once. It is a real submission: you get the notification email, and it appears under Submissions.', 'craftforms'),
            action: { url: result.tryUrl, cta: __('Try the form', 'craftforms'), primary: true, external: true },
        });
    }

    if (result.placement) {
        steps.push({
            id: 'publish-page',
            done: !!status.pageLive,
            title: __('Publish the page', 'craftforms'),
            text: sprintf(__('"%s" is still a draft. Publish it when the form looks right.', 'craftforms'), result.placement.title),
            action: { url: result.placement.editUrl, cta: __('Open the page', 'craftforms'), primary: true },
        });
    } else {
        steps.push({
            id: 'add-to-page',
            title: __('Add it to a page', 'craftforms'),
            text: __('Add the CraftForms block to any page and choose this form, or paste its shortcode.', 'craftforms'),
            action: { url: adminData.useFormDocsUrl, cta: __('How to add a form to a page', 'craftforms'), external: true },
        });
    }

    if (form) {
        steps.push({
            id: 'edit-form',
            done: !!status.formEdited,
            title: __('Make the form yours', 'craftforms'),
            text: __('Change fields and wording in the form editor. Its Submit Actions panel holds the notification email and saved submissions.', 'craftforms'),
            image: submitActionsScreenshot,
            action: { url: form.editUrl, cta: __('Edit the form', 'craftforms') },
        });
    }

    return applyAdminFilters('setup.nextSteps', steps, { result, goal, status, wizard, adminData });
}

function DoneScreen({ result, goal, onRestart, workPages = [] }) {
    const placement = result.placement;
    const status = useSetupStatus(result);
    const steps = nextSteps(result, goal, status);
    const compiling = useTemplateCompile([
        { type: 'email', url: result.templateUrl, id: result.templateId, message: 'craftforms-email-compiled' },
        { type: 'pdf', url: result.pdfUrl, id: result.pdfId, message: 'craftforms-pdf-compiled' },
    ]);

    return (
        <section className="cf-wizard__panel cf-wizard-done">
            <h2 className="cf-wizard__title">
                <span className="cf-wizard-done__badge"><Icon icon={check} size={20} /></span>
                {sprintf(__('Your %s is ready', 'craftforms'), result.starter)}
            </h2>

            {workPages.length > 0 && (
                <p className="cf-wizard__lead">
                    {__('Your menu now has these pages for the day-to-day (they appear in the menu on the next screen you open). Forms and settings stay under CraftForms:', 'craftforms')}{' '}
                    {workPages.map((p, i) => (
                        <span key={p.label}>
                            {i > 0 && ', '}
                            {p.url ? <a href={p.url}>{p.label}</a> : p.label}
                        </span>
                    ))}
                </p>
            )}

            <ul className="cf-wizard-done__created">
                {(result.created || []).map((c) => (
                    <li key={`${c.type}-${c.title}`}>
                        <span className="cf-wizard-done__type">{c.label}</span>
                        <a href={c.editUrl}>{c.title}</a>
                    </li>
                ))}
            </ul>

            {placement && (
                <div className="cf-wizard-done__placement">
                    <span>
                        {placement.appended
                            ? sprintf(__('Added to the end of "%s". WordPress kept a revision, so you can undo it from the page history.', 'craftforms'), placement.title)
                            : sprintf(__('Added to a new draft page, "%s".', 'craftforms'), placement.title)}
                    </span>
                    <span className="cf-wizard-done__placement-actions">
                        <a href={placement.previewUrl} target="_blank" rel="noopener noreferrer" className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm">
                            {__('Preview', 'craftforms')}
                        </a>
                        <a href={placement.editUrl} className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm">
                            {__('Edit page', 'craftforms')}
                        </a>
                    </span>
                </div>
            )}

            {adminData.formStyles?.follows && (
                <p className="cf-wizard__lead cf-wizard-done__styles">
                    {sprintf(
                        /* translators: %s: theme or framework name */
                        __('Your forms match %s: its colours, fields and buttons, and they keep matching if you change theme.', 'craftforms'),
                        adminData.formStyles.follows
                    )}{' '}
                    <a href={adminData.formStyles.url}>{__('Adjust in Form styles', 'craftforms')}</a>
                </p>
            )}

            {compiling && (
                <p className="cf-wizard__status">{__('Preparing the designs…', 'craftforms')}</p>
            )}

            {(result.warnings || []).map((w) => (
                <p key={w} className="cf-wizard__warning">{w}</p>
            ))}

            {steps.length > 0 && (
                <>
                    <h3 className="cf-wizard-package__title">{__('Next steps', 'craftforms')}</h3>
                    <ol className="cf-wizard-next">
                        {steps.map((s) => (
                            <li key={s.title} className={`cf-wizard-next__item${s.done ? ' is-done' : ''}`}>
                                <div className="cf-wizard-next__text">
                                    <strong>
                                        <span className="cf-wizard-next__tick" aria-hidden="true">
                                            {s.done ? <Icon icon={check} size={14} /> : null}
                                        </span>
                                        {s.title}
                                        {s.done && <span className="screen-reader-text">{__('(done)', 'craftforms')}</span>}
                                    </strong>
                                    <span>{s.text}</span>
                                    {s.action && (
                                        <a
                                            href={s.action.url}
                                            className={`craftforms-admin-btn craftforms-admin-btn--${s.action.primary ? 'primary' : 'outlined'} craftforms-admin-btn--sm`}
                                            {...(s.action.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                                        >
                                            {s.action.cta}
                                        </a>
                                    )}
                                </div>
                                {s.image && <img className="cf-wizard-next__image" src={s.image} alt="" />}
                            </li>
                        ))}
                    </ol>
                </>
            )}

            <OtherPagesSteps ticked={workPages} formId={result.formId} />

            <div className="cf-wizard__nav">
                {result.canCreateForm !== false && (
                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={onRestart}>
                        {__('Start another setup', 'craftforms')}
                    </button>
                )}
                <a href={adminData.formsUrl} className="cf-wizard__skip">{__('Go to all forms', 'craftforms')}</a>
            </div>
        </section>
    );
}
