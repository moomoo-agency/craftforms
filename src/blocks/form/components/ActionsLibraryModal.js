import { Modal, SearchControl } from '@wordpress/components';
import { useState, useMemo } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import ProIcon from '../../../icons/ProIcon';
import { hideLocked } from '../../../shared/locked-features';

// Display order of the library's sections; an unknown category sorts last.
const CATEGORIES = [
    { key: 'core', label: __('Core', 'craftforms') },
    { key: 'email-marketing', label: __('Email marketing', 'craftforms') },
    { key: 'crm', label: __('CRM', 'craftforms') },
    { key: 'data', label: __('Data & spreadsheets', 'craftforms') },
    { key: 'chat', label: __('Chat & SMS', 'craftforms') },
    { key: 'calendar', label: __('Calendar', 'craftforms') },
];

const matches = (schema, query) => {
    if (!query) return true;
    const haystack = [schema.title, schema.description, ...(schema.aliases || [])]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return query.toLowerCase().split(/\s+/).every(word => haystack.includes(word));
};

const ActionsLibraryModal = ({ isOpen, onClose, actionsSchema, onSelectAction }) => {
    const [query, setQuery] = useState('');

    const sections = useMemo(() => {
        const bySection = {};
        Object.entries(actionsSchema || {}).forEach(([slug, schema]) => {
            if (!schema || !matches(schema, query.trim())) return;
            // Locked PRO actions are left out where locked features are hidden (WordPress.org).
            if (hideLocked(schema.settings_schema?.some(f => f.type === 'pro_upgrade'))) return;
            const key = schema.category || 'core';
            (bySection[key] = bySection[key] || []).push([slug, schema]);
        });
        const known = CATEGORIES.filter(c => bySection[c.key]).map(c => ({ ...c, items: bySection[c.key] }));
        const other = Object.keys(bySection)
            .filter(key => !CATEGORIES.some(c => c.key === key))
            .map(key => ({ key, label: key, items: bySection[key] }));
        return [...known, ...other];
    }, [actionsSchema, query]);

    if (!isOpen) return null;

    return (
        <Modal
            title={__('Select Action Type', 'craftforms')}
            onRequestClose={() => { setQuery(''); onClose(); }}
            className="craftforms-actions-library-modal"
        >
            <SearchControl
                value={query}
                onChange={setQuery}
                placeholder={__('Search actions, e.g. Mailchimp', 'craftforms')}
                __nextHasNoMarginBottom
            />

            {sections.length === 0 && (
                <p className="cf-library-empty">
                    {__('No action matches that search. The Send Webhook action can connect to most services through Zapier, Make or n8n.', 'craftforms')}
                </p>
            )}

            {sections.map(section => (
                <div key={section.key} className="cf-library-section">
                    {sections.length > 1 || section.key !== 'core' ? (
                        <h4 className="cf-library-section__title">{section.label}</h4>
                    ) : null}
                    <div className="cf-modal-actions-grid">
                        {section.items.map(([slug, schema]) => {
                            const isProLocked = schema.settings_schema?.some(f => f.type === 'pro_upgrade');
                            return (
                                <button
                                    key={slug}
                                    onClick={() => { setQuery(''); onSelectAction(slug); }}
                                    className={`cf-library-item${isProLocked ? ' is-pro' : ''}`}
                                >
                                    <div className="cf-library-item__header">
                                        <span className={`dashicons ${schema.icon || 'dashicons-admin-generic'} cf-library-item__icon`} />
                                        <strong className="cf-library-item__title">{schema.title}</strong>
                                        {isProLocked && (
                                            <span className="cf-library-item__pro-badge">
                                                <ProIcon />
                                                {__('PRO', 'craftforms')}
                                            </span>
                                        )}
                                    </div>
                                    <p className="cf-library-item__desc">{schema.description}</p>
                                </button>
                            );
                        })}
                    </div>
                </div>
            ))}
        </Modal>
    );
};

export default ActionsLibraryModal;
