/**
 * Inline style for a full-width sidebar <Button>.
 *
 * WordPress' Button is a fixed-height (36px), non-wrapping flex box, so a long
 * translated label ("Вибрати шаблон електронної пошти") ran out of the button.
 * This lets the label wrap onto more lines and the button grow to fit.
 */
const FULL_WIDTH_BUTTON_STYLE = {
    width: '100%',
    height: 'auto',
    minHeight: '36px',
    whiteSpace: 'normal',
    justifyContent: 'center',
    textAlign: 'center',
    lineHeight: 1.4,
    paddingTop: '8px',
    paddingBottom: '8px',
};

export default FULL_WIDTH_BUTTON_STYLE;
