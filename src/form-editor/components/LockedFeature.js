import { Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import ProIcon from '../../icons/ProIcon';

/**
 * Body of a sidebar panel whose feature needs PRO: what it does, one concrete
 * example, and a quiet link. Secondary on purpose — five of these stack in the
 * form sidebar and must not outweigh the settings a FREE user can change.
 *
 * @param {Object} props
 * @param {string} props.value   One line on what the feature does.
 * @param {string} [props.example] A tiny example, shown as "Example: …".
 * @param {Object} [props.existing] Configuration this form already has for the
 *   feature, which won't run on the Free version. { text, code? }: one sentence,
 *   and the stored value shown read-only.
 */
export default function LockedFeature({ value, example, existing }) {
    return (
        <div className="cf-locked-feature">
            {existing?.text && (
                <div className="cf-locked-feature__existing" role="note">
                    <p className="cf-locked-feature__existing-text">{existing.text}</p>
                    {existing.code && (
                        <code className="cf-locked-feature__existing-code">{existing.code}</code>
                    )}
                </div>
            )}
            <p className="cf-locked-feature__value">
                <span className="cf-locked-feature__mark">
                    <ProIcon />
                    {__('PRO', 'craftforms')}
                </span>
                {value}
            </p>
            {example && (
                <p className="cf-locked-feature__example">
                    <span className="cf-locked-feature__example-label">{__('Example:', 'craftforms')}</span>{' '}
                    {example}
                </p>
            )}
            <Button
                variant="link"
                href={window.craftformsBlocksData?.upgradeUrl}
                target="_blank"
                rel="noopener noreferrer"
            >
                {__('See what PRO includes', 'craftforms')}
                <span className="screen-reader-text">{__('(opens in a new tab)', 'craftforms')}</span>
            </Button>
        </div>
    );
}
