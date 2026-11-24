/**
 * <craftforms-form>, free version (build/webcomponents/craftforms-form.js).
 *
 * The runtime is the class in form/craftforms-form-base.js. PRO packages also ship
 * a full version (build/pro/webcomponents/craftforms-form.js) that extends it with
 * the PRO features; PHP loads one or the other (craftforms_build_path()).
 */
import './shared/public-path';
import { CraftFormsFormBase, ELEMENT_NAME } from './form/craftforms-form-base';

export { localizedNumber } from './form/craftforms-form-base';

class CraftFormsForm extends CraftFormsFormBase {}

// prefix whitelabel: class name
if (!customElements.get(ELEMENT_NAME)) {
    customElements.define(ELEMENT_NAME, CraftFormsForm);
}
