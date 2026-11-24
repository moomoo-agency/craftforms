import { PanelBody, ToggleControl, SelectControl, FormTokenField } from '@wordpress/components';
import { useMemo } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { COUNTRIES } from '../../../webcomponents/shared/phone-data';

/**
 * "Phone" inspector panel for a tel text input: the country picker (flag + dial code,
 * validation per country) and its countries. Stored as comma-separated ISO codes.
 */
const useCountryOptions = () => useMemo(() => {
    const locale = (document.documentElement.lang || 'en').replace('_', '-');
    let names = null;
    try {
        names = new Intl.DisplayNames([locale, 'en'], { type: 'region' });
    } catch (e) {
        // very old browser: ISO codes only
    }
    const collator = new Intl.Collator(locale);
    return COUNTRIES
        .map(([iso, dial]) => {
            let name = iso;
            try {
                name = (names && names.of(iso)) || iso;
            } catch (e) {
                // unknown to Intl
            }
            return { iso, dial, name, token: `${name} (${iso}, +${dial})` };
        })
        .sort((a, b) => collator.compare(a.name, b.name));
}, []);

const toTokens = (csv, options) => String(csv || '')
    .split(',')
    .map(s => s.trim().toUpperCase())
    .map(iso => options.find(o => o.iso === iso))
    .filter(Boolean)
    .map(o => o.token);

const toCsv = (tokens, options) => tokens
    .map(t => options.find(o => o.token === t || o.iso === String(t).trim().toUpperCase()))
    .filter(Boolean)
    .map(o => o.iso)
    .filter((iso, i, all) => all.indexOf(iso) === i)
    .join(',');

const PhoneSettingsPanel = ({ attributes, setAttributes }) => {
    const options = useCountryOptions();
    if ((attributes.type || 'text') !== 'tel') return null;
    const on = !!attributes.phoneCountryPicker;

    return (
        <PanelBody title={__('Phone', 'craftforms')} initialOpen={true}>
            <ToggleControl
                label={__('Country picker', 'craftforms')}
                checked={on}
                onChange={(value) => setAttributes({ phoneCountryPicker: value })}
                help={on
                    ? __('Flag and dial code before the number; the number is checked for its country and saved in international form (+380671234567).', 'craftforms')
                    : __('Off: a plain phone input that accepts any text.', 'craftforms')}
            />
            {on && (
                <>
                    <SelectControl
                        label={__('Default country', 'craftforms')}
                        value={attributes.phoneDefaultCountry || ''}
                        options={[
                            { label: __('Automatic (visitor\'s browser language)', 'craftforms'), value: '' },
                            ...options.map(o => ({ label: `${o.name} (+${o.dial})`, value: o.iso })),
                        ]}
                        onChange={(value) => setAttributes({ phoneDefaultCountry: value })}
                        help={__('Automatic uses the visitor\'s browser language (e.g. Ukrainian → Ukraine). Nothing is looked up online.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                    <FormTokenField
                        label={__('Countries at the top of the list', 'craftforms')}
                        value={toTokens(attributes.phonePreferred, options)}
                        suggestions={options.map(o => o.token)}
                        onChange={(tokens) => setAttributes({ phonePreferred: toCsv(tokens, options) })}
                        __experimentalExpandOnFocus
                        __nextHasNoMarginBottom
                    />
                    <FormTokenField
                        label={__('Allow only these countries', 'craftforms')}
                        value={toTokens(attributes.phoneOnly, options)}
                        suggestions={options.map(o => o.token)}
                        onChange={(tokens) => setAttributes({ phoneOnly: toCsv(tokens, options) })}
                        __experimentalExpandOnFocus
                        __nextHasNoMarginBottom
                    />
                    <p className="components-base-control__help">
                        {__('Leave empty to allow every country.', 'craftforms')}
                    </p>
                </>
            )}
        </PanelBody>
    );
};

export default PhoneSettingsPanel;
