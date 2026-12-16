import { useState, useRef, useEffect } from '@wordpress/element';
import Modal from '../Modal';
import { ChatIcon } from '../Icons';
import './craftbot.css'; // not style.css: wp-scripts moves that into a separate sheet nobody enqueues

const { __, sprintf } = wp.i18n;

/**
 * CraftBot: questions about CraftForms, answered from its docs, blog and videos only
 * (PRO). The PRO build prints window.craftformsCraftBot on CraftForms screens
 * (includes/pro-hooks/admin-craftbot__premium_only.php) and proxies the questions to our
 * server; the free build has no config, and the panel says what CraftBot is instead.
 *
 * No answer in the docs, or a limit reached: the reply offers the next step. Send the
 * question to the CraftForms team (by email), a free test drive on craftformswp.com
 * (a form built for you), or the feature request form.
 */

const UPGRADE_URL_FALLBACK = 'https://craftformswp.com/#pricing';
const DOCS_URL = 'https://kb.craftformswp.com';

const config = () => window.craftformsCraftBot || null;

// The chat survives closing the panel and moving between CraftForms screens (this tab only).
const STORE = 'craftforms-craftbot';
function loadChat() {
    try {
        const saved = JSON.parse(window.sessionStorage.getItem(STORE) || 'null');
        if (saved && Array.isArray(saved.messages)) return saved;
    } catch (e) {
        // Storage off or unreadable: start empty.
    }
    return { messages: [], conversationId: '', remaining: null };
}
function saveChat(chat) {
    try {
        window.sessionStorage.setItem(STORE, JSON.stringify(chat));
    } catch (e) {
        // Storage full or off: the chat just won't survive a reload.
    }
}

async function post(path, body) {
    const c = config();
    const response = await fetch(c.restUrl + path, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': c.nonce },
        body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        const error = new Error((data && data.message) || __('CraftBot could not answer. Try again in a minute.', 'craftforms'));
        error.code = data && data.code;
        throw error;
    }
    return data;
}

/** The bot writes plain text: paragraphs, "- " lists and "1. " steps. Rendered as text, never as HTML. */
function AnswerText({ text }) {
    const blocks = String(text || '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    return blocks.map((block, i) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        if (lines.every((l) => /^[-•*]\s+/.test(l))) {
            return <ul key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^[-•*]\s+/, '')}</li>)}</ul>;
        }
        if (lines.every((l) => /^\d+[.)]\s+/.test(l))) {
            return <ol key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^\d+[.)]\s+/, '')}</li>)}</ol>;
        }
        return <p key={i}>{lines.map((l, j) => (j ? [<br key={`b${j}`} />, l] : l))}</p>;
    });
}

const SOURCE_LABEL = {
    kb: __('Docs', 'craftforms'),
    cloud: __('Docs', 'craftforms'), // the KB's CraftForms Cloud pages, offered on hosted sites only
    blog: __('Article', 'craftforms'),
    video: __('Video', 'craftforms'),
};

function Links({ title, links }) {
    if (!links || !links.length) return null;
    return (
        <div className="craftforms-craftbot__links">
            <p className="craftforms-craftbot__links-title">{title}</p>
            <ul>
                {links.map((link) => (
                    <li key={link.url}>
                        <span className="craftforms-craftbot__source">{SOURCE_LABEL[link.source] || link.source}</span>
                        <a href={link.url} target="_blank" rel="noopener noreferrer">
                            {link.title}{link.section ? ` › ${link.section}` : ''}
                            <span className="screen-reader-text"> {__('(opens in a new tab)', 'craftforms')}</span>
                        </a>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function limitText(outcome) {
    switch (outcome) {
        case 'limit_user':
            return __('You have used all your CraftBot questions for today. These pages may help. You can also send your question to the CraftForms team.', 'craftforms');
        case 'limit_chat':
            return __('This chat is long. Start a new chat to ask more.', 'craftforms');
        case 'limit_budget':
        case 'off':
        case 'error':
            return __('CraftBot cannot answer right now. These pages may help. You can also send your question to the CraftForms team.', 'craftforms');
        default:
            return '';
    }
}

function SendForm({ question, logId, onDone, onCancel }) {
    const c = config();
    const [name, setName] = useState(c.userName || '');
    const [email, setEmail] = useState(c.userEmail || '');
    const [text, setText] = useState(question);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            await post('submit', { question: text, email, name, log_id: logId || 0 });
            onDone(email);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <form className="craftforms-craftbot__send" onSubmit={submit}>
            <p className="craftforms-craftbot__send-intro">
                {__('Your question goes to the CraftForms team by email. The reply comes to the address below.', 'craftforms')}
            </p>
            <div className="craftforms-craftbot__send-row">
                <label>
                    <span>{__('Name', 'craftforms')}</span>
                    <input type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </label>
                <label>
                    <span>{__('Email', 'craftforms')}</span>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
                </label>
            </div>
            <label>
                <span>{__('Question', 'craftforms')}</span>
                <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} required />
            </label>
            {error && <p className="craftforms-craftbot__error" role="alert">{error}</p>}
            <div className="craftforms-craftbot__send-actions">
                <button type="submit" className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm" disabled={busy}>
                    {busy ? __('Sending…', 'craftforms') : __('Send question', 'craftforms')}
                </button>
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm" onClick={onCancel}>
                    {__('Cancel', 'craftforms')}
                </button>
            </div>
        </form>
    );
}

function BotMessage({ message, onUpdate, onNewChat, onRequestFeature }) {
    const c = config();
    const [sending, setSending] = useState(false);
    const { outcome, answer, sources, related, suggest, logId, rating, sentTo, question } = message;
    const limited = ['limit_user', 'limit_budget', 'limit_chat', 'off', 'error'].includes(outcome);
    const answered = outcome === 'answered';
    // Off-topic questions come back not found with nothing to suggest: no actions for those.
    const offerSend = outcome !== 'limit_chat' && (limited || suggest !== 'none');
    const text = answer || limitText(outcome) || __('I could not find this in the CraftForms docs.', 'craftforms');

    const rate = async (value) => {
        const next = rating === value ? 0 : value;
        onUpdate({ rating: next });
        try {
            await post('rate', { log_id: logId, rating: next });
        } catch (err) {
            onUpdate({ rating });
        }
    };

    return (
        <div className="craftforms-craftbot__msg craftforms-craftbot__msg--bot">
            <div className="craftforms-craftbot__bubble">
                <AnswerText text={text} />
                <Links title={__('Sources', 'craftforms')} links={answered ? sources : []} />
                <Links title={__('Pages that may help', 'craftforms')} links={answered ? [] : related} />
            </div>

            <div className="craftforms-craftbot__actions">
                {answered && logId > 0 && (
                    <div className="craftforms-craftbot__rate" role="group" aria-label={__('Was this answer helpful?', 'craftforms')}>
                        <span>{__('Helpful?', 'craftforms')}</span>
                        <button type="button" aria-pressed={rating === 1} className={`craftforms-craftbot__chip ${rating === 1 ? 'is-on' : ''}`} onClick={() => rate(1)}>
                            {__('Yes', 'craftforms')}
                        </button>
                        <button type="button" aria-pressed={rating === -1} className={`craftforms-craftbot__chip ${rating === -1 ? 'is-on' : ''}`} onClick={() => rate(-1)}>
                            {__('No', 'craftforms')}
                        </button>
                    </div>
                )}
                {outcome === 'limit_chat' && (
                    <button type="button" className="craftforms-craftbot__chip" onClick={onNewChat}>{__('Start a new chat', 'craftforms')}</button>
                )}
                {suggest === 'test_drive' && (
                    <a className="craftforms-craftbot__chip" href={c.testDriveUrl} target="_blank" rel="noopener noreferrer">
                        {__('Get a free test drive: we build your form', 'craftforms')}
                        <span className="screen-reader-text"> {__('(opens in a new tab)', 'craftforms')}</span>
                    </a>
                )}
                {suggest === 'feature_request' && (onRequestFeature ? (
                    <button type="button" className="craftforms-craftbot__chip" onClick={onRequestFeature}>{__('Request this feature', 'craftforms')}</button>
                ) : c.featureRequestUrl && (
                    // The block editors have no feature request form: it opens on the CraftForms screens.
                    <a className="craftforms-craftbot__chip" href={c.featureRequestUrl} target="_blank" rel="noopener noreferrer">
                        {__('Request this feature', 'craftforms')}
                        <span className="screen-reader-text"> {__('(opens in a new tab)', 'craftforms')}</span>
                    </a>
                ))}
                {(offerSend || (answered && rating === -1)) && !sentTo && !sending && (
                    <button type="button" className="craftforms-craftbot__chip" onClick={() => setSending(true)}>
                        {__('Send this question to the CraftForms team', 'craftforms')}
                    </button>
                )}
            </div>

            {sending && (
                <SendForm
                    question={question}
                    logId={logId}
                    onCancel={() => setSending(false)}
                    onDone={(email) => {
                        setSending(false);
                        onUpdate({ sentTo: email });
                    }}
                />
            )}
            {sentTo && (
                <p className="craftforms-craftbot__sent" role="status">
                    {sprintf(
                        /* translators: %s: email address */
                        __('Sent. The CraftForms team will reply to %s.', 'craftforms'),
                        sentTo
                    )}
                </p>
            )}
        </div>
    );
}

function Locked() {
    const c = config();
    const upgradeUrl = (window.craftformsAdmin && window.craftformsAdmin.upgradeUrl) || UPGRADE_URL_FALLBACK;
    return (
        <div className="craftforms-craftbot__locked">
            <p>{__('CraftBot answers your questions about CraftForms in your language, from the CraftForms docs, blog and videos, with links to the pages it used.', 'craftforms')}</p>
            {c ? (
                <>
                    <p>{__('Activate your CraftForms PRO licence on this site to use CraftBot.', 'craftforms')}</p>
                    <a className="craftforms-admin-btn craftforms-admin-btn--primary" href={c.activateUrl}>{__('Activate your licence', 'craftforms')}</a>
                </>
            ) : (
                <>
                    <p>{__('CraftBot is part of CraftForms PRO.', 'craftforms')}</p>
                    <p className="craftforms-craftbot__locked-actions">
                        <a className="craftforms-admin-btn craftforms-admin-btn--primary" href={upgradeUrl} target="_blank" rel="noopener noreferrer">{__('See PRO plans', 'craftforms')}</a>
                        <a className="craftforms-admin-btn craftforms-admin-btn--outlined" href={DOCS_URL} target="_blank" rel="noopener noreferrer">{__('Open the documentation', 'craftforms')}</a>
                    </p>
                </>
            )}
        </div>
    );
}

const EXAMPLES = [
    __('How do I take a deposit with Stripe?', 'craftforms'),
    __('Can a form send a PDF to the customer?', 'craftforms'),
    __('How do I show a field only when a checkbox is ticked?', 'craftforms'),
];

function Chat({ onRequestFeature }) {
    const [saved] = useState(loadChat);
    const [messages, setMessages] = useState(saved.messages);
    const [conversationId, setConversationId] = useState(saved.conversationId);
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [remaining, setRemaining] = useState(saved.remaining);
    const listRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        saveChat({ messages, conversationId, remaining });
    }, [messages, conversationId, remaining]);

    useEffect(() => {
        const list = listRef.current;
        if (list) list.scrollTop = list.scrollHeight;
    }, [messages, busy]);

    const updateMessage = (index, patch) => {
        setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)));
    };

    const ask = async (question) => {
        const q = question.trim();
        if (!q || busy) return;
        setError('');
        setInput('');
        setMessages((prev) => [...prev, { role: 'user', text: q }]);
        setBusy(true);
        try {
            const result = await post('ask', { question: q, conversation_id: conversationId });
            setConversationId(result.conversationId || '');
            setRemaining(typeof result.remainingToday === 'number' ? result.remainingToday : null);
            setMessages((prev) => [...prev, { role: 'bot', question: q, rating: null, ...result }]);
        } catch (err) {
            setError(err.message);
            setInput(q);
        } finally {
            setBusy(false);
            if (inputRef.current) inputRef.current.focus();
        }
    };

    const newChat = () => {
        setMessages([]);
        setConversationId('');
        setError('');
        if (inputRef.current) inputRef.current.focus();
    };

    const onKeyDown = (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            ask(input);
        }
    };

    return (
        <div className="craftforms-craftbot">
            <div className="craftforms-craftbot__messages" ref={listRef} aria-live="polite">
                {messages.length === 0 && (
                    <div className="craftforms-craftbot__intro">
                        <p>{__('Ask how to do something in CraftForms. I answer from the CraftForms docs, blog and videos, in your language, and show the pages I used.', 'craftforms')}</p>
                        <ul className="craftforms-craftbot__examples">
                            {EXAMPLES.map((example) => (
                                <li key={example}>
                                    <button type="button" className="craftforms-craftbot__chip" onClick={() => ask(example)}>{example}</button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
                {messages.map((m, i) =>
                    m.role === 'user' ? (
                        <div key={i} className="craftforms-craftbot__msg craftforms-craftbot__msg--user">
                            <div className="craftforms-craftbot__bubble">{m.text}</div>
                        </div>
                    ) : (
                        <BotMessage key={i} message={m} onUpdate={(patch) => updateMessage(i, patch)} onNewChat={newChat} onRequestFeature={onRequestFeature} />
                    )
                )}
                {busy && <p className="craftforms-craftbot__busy">{__('CraftBot is looking in the docs…', 'craftforms')}</p>}
            </div>

            {error && <p className="craftforms-craftbot__error" role="alert">{error}</p>}

            <form
                className="craftforms-craftbot__composer"
                onSubmit={(event) => {
                    event.preventDefault();
                    ask(input);
                }}
            >
                <label htmlFor="craftforms-craftbot-input" className="screen-reader-text">{__('Your question', 'craftforms')}</label>
                <textarea
                    id="craftforms-craftbot-input"
                    ref={inputRef}
                    rows={2}
                    maxLength={1000}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder={__('Ask a question about CraftForms…', 'craftforms')}
                    data-autofocus
                />
                <button type="submit" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={busy || !input.trim()}>
                    {__('Ask', 'craftforms')}
                </button>
            </form>
            <div className="craftforms-craftbot__footer">
                <p>{__('Answers come from the CraftForms docs and can be wrong. Questions and answers are saved to improve the docs.', 'craftforms')}</p>
                <p className="craftforms-craftbot__footer-row">
                    {remaining !== null && (
                        <span>
                            {sprintf(
                                /* translators: %d: number of questions */
                                __('Questions left today: %d', 'craftforms'),
                                remaining
                            )}
                        </span>
                    )}
                    {messages.length > 0 && (
                        <button type="button" className="craftforms-craftbot__link-btn" onClick={newChat}>{__('New chat', 'craftforms')}</button>
                    )}
                </p>
            </div>
        </div>
    );
}

export function CraftBotButton({ onClick }) {
    return (
        <button type="button" className="craftforms-admin-topbar__btn--feature craftforms-admin-topbar__btn--craftbot" onClick={onClick}>
            <ChatIcon width={15} height={15} />
            {__('Ask CraftBot', 'craftforms')}
        </button>
    );
}

/**
 * The chat alone, for a place that has its own frame: the block editors' sidebar
 * (src/pro/editor/craftbot-sidebar.js). Without onRequestFeature, "Request this feature"
 * opens the CraftForms screens' form in a new tab.
 */
export function CraftBotChat({ onRequestFeature }) {
    const c = config();
    return c && c.enabled ? <Chat onRequestFeature={onRequestFeature} /> : <Locked />;
}

export default function CraftBotPanel({ isOpen, onClose, onRequestFeature }) {
    const c = config();
    return (
        <Modal isOpen={isOpen} onClose={onClose} title={__('CraftBot', 'craftforms')} className="craftforms-admin-modal--craftbot">
            {c && c.enabled ? <Chat onRequestFeature={onRequestFeature} /> : <Locked />}
        </Modal>
    );
}
