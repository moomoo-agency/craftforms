/**
 * PRO blocks in the Free version: registered as locked stand-ins, with no PRO code.
 *
 * A form made with PRO keeps working in the editor of the Free version: each PRO
 * block is known (so it isn't "unsupported"), shows ProPlaceholder, and saves the
 * same markup as the real block, so nothing is lost or marked invalid. In the
 * inserter they are "(PRO)" upsells (pro-title-filter.js), or absent where locked
 * features are hidden (the WordPress.org package).
 *
 * PRO packages load build/pro/editor.js right after this bundle: it unregisters
 * these stand-ins and registers the real blocks (src/pro/editor/index.js), before
 * the editor starts. The list here and the blocks there must stay the same.
 */
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InnerBlocks } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';
import { lock } from '@wordpress/icons';

import ProPlaceholder from './components/ProPlaceholder';
import { translateBlockMetadata } from './utils/translate-block-metadata';
import { save as repeaterGroupSave, deprecated as repeaterGroupDeprecated } from '../repeater-group/save';

import catalogSearch from '../catalog-search/block.json';
import catalogListing from '../catalog-listing/block.json';
import orderSummary from '../order-summary/block.json';
import account from '../account/block.json';
import payment from '../payment/block.json';
import bookingDatepickerField from '../booking-datepicker-field/block.json';
import bookingDatepicker from '../booking-datepicker/block.json';
import fileField from '../file-field/block.json';
import file from '../file/block.json';
import rangeSliderField from '../range-slider-field/block.json';
import rangeSlider from '../range-slider/block.json';
import colorPickerField from '../color-picker-field/block.json';
import colorPicker from '../color-picker/block.json';
import repeaterField from '../repeater-field/block.json';
import repeaterGroup from '../repeater-group/block.json';
import layeredImage from '../layered-image/block.json';
import ambientScene from '../ambient-scene/block.json';
import pictureFrame from '../picture-frame/block.json';
import imageCropper from '../image-cropper/block.json';
import chart from '../chart/block.json';
import valuePresets from '../value-presets/block.json';
import orderItems from '../order-items/block.json';
import paymentDetails from '../payment-details/block.json';
import coupon from '../coupon/block.json';

const saveNull = () => null;
const saveInner = () => <InnerBlocks.Content />;
// Field wrappers once saved nothing; their old markup still validates.
const oldNullSave = (metadata) => [{ attributes: metadata.attributes, save: saveNull }];

/**
 * @param {Object}   metadata block.json
 * @param {Object}   options
 * @param {string}   [options.title]      Placeholder title (defaults to the block's).
 * @param {string}   [options.cta]        Upgrade call to action.
 * @param {string}   [options.feature]    Feature key a host may withhold.
 * @param {Function} [options.save]       Same output as the real block's save.
 * @param {Array}    [options.deprecated] Same as the real block's.
 */
function registerLocked(metadata, { title, cta, feature, save = saveNull, deprecated } = {}) {
    const settings = translateBlockMetadata(metadata);
    registerBlockType(metadata.name, {
        ...settings,
        icon: lock,
        edit({ attributes }) {
            return (
                <ProPlaceholder
                    title={title || settings.title}
                    label={attributes.label}
                    cta={cta}
                    feature={feature}
                />
            );
        },
        save,
        ...(deprecated ? { deprecated } : {}),
    });
}

// Blocks inside a PRO field wrapper: never shown on their own (the wrapper is a placeholder).
const InnerStandIn = () => <div {...useBlockProps()} />;
function registerLockedInner(metadata, { save = saveNull, deprecated } = {}) {
    registerBlockType(metadata.name, {
        ...translateBlockMetadata(metadata),
        icon: lock,
        edit: InnerStandIn,
        save,
        ...(deprecated ? { deprecated } : {}),
    });
}

registerLocked(catalogSearch, { title: __('CraftForms Catalog Search', 'craftforms') });
registerLocked(catalogListing, { title: __('CraftForms Catalog Listing', 'craftforms') });
registerLocked(orderSummary, {
    title: __('Order Summary', 'craftforms'),
    cta: __('Upgrade to unlock the order summary →', 'craftforms'),
});
registerLocked(payment, {
    feature: 'payments',
    title: __('Payment', 'craftforms'),
    cta: __('Upgrade to unlock Stripe, PayPal, Mollie & Square payments →', 'craftforms'),
});
registerLocked(bookingDatepickerField, {
    title: __('Booking Datepicker', 'craftforms'),
    cta: __('Upgrade to unlock the booking datepicker →', 'craftforms'),
    save: saveInner,
    deprecated: oldNullSave(bookingDatepickerField),
});
registerLockedInner(bookingDatepicker);
registerLocked(fileField, {
    feature: 'file_upload',
    title: __('File Upload', 'craftforms'),
    cta: __('Upgrade to unlock file uploads →', 'craftforms'),
    save: saveInner,
    deprecated: oldNullSave(fileField),
});
registerLockedInner(file);
registerLocked(rangeSliderField, {
    title: __('Range Slider', 'craftforms'),
    cta: __('Upgrade to unlock the range slider →', 'craftforms'),
    save: saveInner,
});
registerLockedInner(rangeSlider);
registerLocked(colorPickerField, {
    title: __('Color Picker', 'craftforms'),
    cta: __('Upgrade to unlock the color picker →', 'craftforms'),
    save: saveInner,
});
registerLockedInner(colorPicker);
registerLocked(repeaterField, {
    title: __('Repeater', 'craftforms'),
    cta: __('Upgrade to unlock repeater fields →', 'craftforms'),
    save: saveInner,
    deprecated: oldNullSave(repeaterField),
});
registerLockedInner(repeaterGroup, { save: repeaterGroupSave, deprecated: repeaterGroupDeprecated });
registerLocked(layeredImage, {
    feature: 'generated_images',
    title: __('Layered Image', 'craftforms'),
    cta: __('Upgrade to unlock the Layered Image →', 'craftforms'),
});
registerLocked(ambientScene, {
    title: __('Ambient Scene', 'craftforms'),
    cta: __('Upgrade to unlock Ambient Scene →', 'craftforms'),
});
registerLocked(pictureFrame, {
    feature: 'generated_images',
    title: __('Picture Frame', 'craftforms'),
    cta: __('Upgrade to unlock the Picture Frame →', 'craftforms'),
});
registerLocked(imageCropper, {
    feature: 'generated_images',
    title: __('Image Cropper', 'craftforms'),
    cta: __('Upgrade to unlock the Image Cropper →', 'craftforms'),
});
registerLocked(chart, {
    title: __('Chart', 'craftforms'),
    cta: __('Upgrade to unlock the Chart →', 'craftforms'),
});
registerLocked(valuePresets, {
    title: __('Value Presets', 'craftforms'),
    cta: __('Upgrade to unlock Value Presets →', 'craftforms'),
});
registerLocked(account, {
    feature: 'payments',
    title: __('My Account', 'craftforms'),
    cta: __('Upgrade to unlock the customer account page →', 'craftforms'),
});
registerLocked(coupon, {
    feature: 'payments',
    title: __('Coupon', 'craftforms'),
    cta: __('Upgrade to unlock discount codes →', 'craftforms'),
});
// Email / PDF template block (no server placeholder): hidden from the inserter by pro-title-filter.js.
registerLocked(orderItems);
registerLocked(paymentDetails);
