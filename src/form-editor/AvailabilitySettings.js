import { TextControl, ToggleControl, Button, Notice } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

/**
 * The form's "Availability" (2.6.3, Form_Availability on the server): opens on, closes on,
 * maximum entries, one entry per logged-in user, and their messages. Dates are stored
 * as "Y-m-d H:i" in the site's time zone.
 */

// "2026-12-31 18:00" <-> "2026-12-31T18:00" (the browser's date-time input).
const toInput = (v) => (v ? String(v).replace(' ', 'T').slice(0, 16) : '');
const fromInput = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');

export default function AvailabilitySettings({ postId, availability, onChange }) {
    const a = availability || {};
    const messages = a.messages || {};
    const set = (patch) => onChange({ ...a, ...patch });
    const setMessage = (key, value) => set({ messages: { ...messages, [key]: value } });

    const [stats, setStats] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!postId) return;
        apiFetch({ path: `/craftforms/v1/form-availability/${postId}` })
            .then(setStats)
            .catch(() => setStats(null));
    }, [postId]);

    const run = (what) => {
        setBusy(true);
        apiFetch({ path: `/craftforms/v1/form-availability/${postId}`, method: 'POST', data: { do: what } })
            .then(setStats)
            .catch(() => {})
            .finally(() => setBusy(false));
    };

    const max = parseInt(a.max_entries, 10) || 0;
    const datesWrong = a.opens_at && a.closes_at && a.closes_at <= a.opens_at;

    return (
        <div className="cf-panel-stack">
            <p className="components-base-control__help" style={{ marginTop: 0 }}>
                {__('Dates and times are in the site’s time zone (Settings → General). Checked on the server for every submit.', 'craftforms')}
            </p>
            <TextControl
                __next40pxDefaultSize
                __nextHasNoMarginBottom
                type="datetime-local"
                label={__('Opens on', 'craftforms')}
                value={toInput(a.opens_at)}
                onChange={(value) => set({ opens_at: fromInput(value) })}
            />
            {!!a.opens_at && (
                <TextControl
                    __next40pxDefaultSize
                    __nextHasNoMarginBottom
                    label={__('Message before it opens', 'craftforms')}
                    placeholder={__('This form opens on {date}.', 'craftforms')}
                    help={__('{date} shows the opening date and time.', 'craftforms')}
                    value={messages.before || ''}
                    onChange={(value) => setMessage('before', value)}
                />
            )}
            <TextControl
                __next40pxDefaultSize
                __nextHasNoMarginBottom
                type="datetime-local"
                label={__('Closes on', 'craftforms')}
                value={toInput(a.closes_at)}
                onChange={(value) => set({ closes_at: fromInput(value) })}
            />
            {!!a.closes_at && (
                <TextControl
                    __next40pxDefaultSize
                    __nextHasNoMarginBottom
                    label={__('Message when closed', 'craftforms')}
                    placeholder={__('This form is closed.', 'craftforms')}
                    value={messages.closed || ''}
                    onChange={(value) => setMessage('closed', value)}
                />
            )}
            {datesWrong && (
                <Notice status="warning" isDismissible={false}>
                    {__('“Closes on” must be after “Opens on”.', 'craftforms')}
                </Notice>
            )}
            <TextControl
                __next40pxDefaultSize
                __nextHasNoMarginBottom
                type="number"
                min={0}
                label={__('Maximum entries', 'craftforms')}
                help={__('Leave empty for no limit. Use {{form.entries_left}} in the form or in emails to show the places left.', 'craftforms')}
                value={max > 0 ? String(max) : ''}
                onChange={(value) => {
                    const n = parseInt(value, 10);
                    set({ max_entries: Number.isFinite(n) && n > 0 ? n : 0 });
                }}
            />
            {max > 0 && (
                <TextControl
                    __next40pxDefaultSize
                    __nextHasNoMarginBottom
                    label={__('Message when full', 'craftforms')}
                    placeholder={__('We have all the entries we need. Thank you.', 'craftforms')}
                    value={messages.full || ''}
                    onChange={(value) => setMessage('full', value)}
                />
            )}
            {stats && (
                <div>
                    <p className="components-base-control__help" style={{ margin: '0 0 8px' }}>
                        {sprintf(
                            /* translators: %d: number of entries */
                            _n('%d entry so far', '%d entries so far', stats.count, 'craftforms'),
                            stats.count
                        )}
                    </p>
                    <Button variant="secondary" size="compact" isBusy={busy} disabled={busy || !stats.count} onClick={() => run('reset')}>
                        {__('Start counting again', 'craftforms')}
                    </Button>
                </div>
            )}
            <ToggleControl
                __nextHasNoMarginBottom
                label={__('One entry per logged-in user', 'craftforms')}
                help={__('A logged-in user who already sent the form sees a message instead. Guests are not counted: to cover everyone, set “Who can send this form” to logged-in users.', 'craftforms')}
                checked={!!a.one_per_user}
                onChange={(value) => set({ one_per_user: value })}
            />
            {!!a.one_per_user && (
                <TextControl
                    __next40pxDefaultSize
                    __nextHasNoMarginBottom
                    label={__('Message for a user who already sent it', 'craftforms')}
                    placeholder={__('You have already sent this form.', 'craftforms')}
                    value={messages.already || ''}
                    onChange={(value) => setMessage('already', value)}
                />
            )}
            {stats && stats.stored > 0 && (
                <div>
                    <p className="components-base-control__help" style={{ margin: '0 0 8px' }}>
                        {sprintf(
                            /* translators: %d: number of stored values */
                            _n('%d value kept for “Only one entry per value”.', '%d values kept for “Only one entry per value”.', stats.stored, 'craftforms'),
                            stats.stored
                        )}
                    </p>
                    <Button variant="secondary" size="compact" isDestructive isBusy={busy} disabled={busy} onClick={() => run('forget')}>
                        {__('Forget stored values', 'craftforms')}
                    </Button>
                </div>
            )}
        </div>
    );
}
