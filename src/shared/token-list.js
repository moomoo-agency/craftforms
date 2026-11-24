/**
 * Shared {{token}} list for sidebar panels (email/PDF Dynamic Data, InfoBlock).
 *
 * Each row inserts its token at the canvas caret (primary) or copies it
 * (secondary). Searchable once the list grows past 12 tokens.
 */
import { Button, SearchControl } from '@wordpress/components';
import { useState, useRef } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { copy as copyIcon, check as checkIcon } from '@wordpress/icons';
import { insertIntoBlockSelection, copyText } from './insert-token';
import './token-list.css';

const SEARCH_THRESHOLD = 12;

/** Allow long tags to wrap after "." and "_" only — never mid-word. */
const breakable = (text) => text.split(/(?<=[._])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));

/**
 * @param {Object}   props
 * @param {Array<{key:string,label:string,note?:string,tokens:Array<{value:string,label:string,hint?:string,code?:string,insert?:() => boolean}>}>} props.groups
 *        A token with its own `insert` (e.g. one that adds a block) shows `code`
 *        instead of the value and has no Copy button — its value isn't meant to be pasted.
 * @param {(token:string) => boolean} [props.onInsert] Custom insert; defaults to the canvas caret.
 * @param {number}   [props.headingLevel] Heading level for group titles (default 4).
 */
const TokenList = ({ groups = [], onInsert = insertIntoBlockSelection, headingLevel = 4 }) => {
    const [search, setSearch] = useState('');
    const [copied, setCopied] = useState(null);
    const [status, setStatus] = useState('');
    const timer = useRef(null);

    const flash = (message, token = null) => {
        setStatus(message);
        setCopied(token);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => { setStatus(''); setCopied(null); }, 2500);
    };

    const total = groups.reduce((n, g) => n + g.tokens.length, 0);
    const q = search.trim().toLowerCase();
    const visible = q
        ? groups
            .map((g) => ({ ...g, tokens: g.tokens.filter((t) => `${t.label} ${t.value}`.toLowerCase().includes(q)) }))
            .filter((g) => g.tokens.length)
        : groups.filter((g) => g.tokens.length);

    const Heading = `h${headingLevel}`;

    const handleInsert = (t) => {
        const token = t.value;
        if (t.insert) {
            if (t.insert()) {
                flash(sprintf(__('Inserted %s.', 'craftforms'), t.code || t.label));
            }
            return;
        }
        if (onInsert(token)) {
            flash(sprintf(__('Inserted %s.', 'craftforms'), token));
        } else {
            flash(__('Click into text in the editor first, then choose Insert.', 'craftforms'));
        }
    };

    const handleCopy = (token) => {
        copyText(token).then((ok) => flash(
            ok ? sprintf(__('Copied %s.', 'craftforms'), token) : __('Copy failed. Select the tag and copy it manually.', 'craftforms'),
            ok ? token : null
        ));
    };

    return (
        <div className="cf-token-list">
            {total > SEARCH_THRESHOLD && (
                <SearchControl
                    __nextHasNoMarginBottom
                    value={search}
                    onChange={setSearch}
                    label={__('Search tags', 'craftforms')}
                    placeholder={__('Search tags', 'craftforms')}
                />
            )}

            {q && visible.length === 0 && (
                <p className="cf-token-list__empty">{__('No tags match your search.', 'craftforms')}</p>
            )}

            <div className="cf-token-list__scroll">
            {visible.map((group) => (
                <section key={group.key} className="cf-token-list__group">
                    <Heading className="cf-token-list__heading">{group.label}</Heading>
                    <ul className="cf-token-list__items">
                        {group.tokens.map((t) => (
                            <li key={t.value} className="cf-token-list__item">
                                <div className="cf-token-list__text">
                                    <span className="cf-token-list__label">{t.label}</span>
                                    <code className="cf-token-list__code">{breakable(t.code || t.value)}</code>
                                </div>
                                <div className="cf-token-list__actions">
                                    <Button
                                        variant="secondary"
                                        size="small"
                                        onClick={() => handleInsert(t)}
                                        aria-label={sprintf(__('Insert %s', 'craftforms'), t.label)}
                                    >
                                        {__('Insert', 'craftforms')}
                                    </Button>
                                    {!t.insert && (
                                        <Button
                                            size="small"
                                            icon={copied === t.value ? checkIcon : copyIcon}
                                            label={sprintf(__('Copy %s', 'craftforms'), t.value)}
                                            showTooltip
                                            onClick={() => handleCopy(t.value)}
                                        />
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                    {group.note && <p className="cf-token-list__note">{group.note}</p>}
                </section>
            ))}
            </div>

            <p className="cf-token-list__status" role="status" aria-live="polite">{status}</p>
        </div>
    );
};

export default TokenList;
