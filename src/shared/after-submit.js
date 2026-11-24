import { __ } from '@wordpress/i18n';

/**
 * What a visitor sees after a successful submit — the editor's wording of the
 * rule in includes/class-after-submit.php (keep the two in step):
 * Redirect URL, else the Confirmation block, else the default (the success
 * message; after an online payment, Settings → Payments → Payment success URL).
 *
 * @param {Object}  form
 * @param {string}  form.redirectUrl     The form's Redirect URL (After Submission).
 * @param {boolean} form.hasConfirmation The form has a Confirmation block.
 * @param {boolean} form.takesPayment    The form has a Payment block.
 * @return {{ text: string, warning: string }}
 */
export function describeAfterSubmit({ redirectUrl, hasConfirmation, takesPayment }) {
    if ((redirectUrl || '').trim()) {
        return {
            text: takesPayment
                ? __('After a submit, and after an online payment, the visitor goes to the Redirect URL.', 'craftforms')
                : __('After a submit, the visitor goes to the Redirect URL.', 'craftforms'),
            warning: hasConfirmation
                ? __('The Redirect URL wins, so the Confirmation message isn’t shown. Clear the Redirect URL to use it.', 'craftforms')
                : '',
        };
    }
    if (hasConfirmation) {
        return {
            text: takesPayment
                ? __('After a submit, the Confirmation message replaces the form. After an online payment, the visitor comes back to this form’s page and sees it there.', 'craftforms')
                : __('After a submit, the Confirmation message replaces the form.', 'craftforms'),
            warning: '',
        };
    }
    return {
        text: takesPayment
            ? __('After a submit, the success message is shown. After an online payment, the visitor goes to the Payment success URL (Settings → Payments).', 'craftforms')
            : __('After a submit, the success message is shown. Add a Confirmation block to show your own message in place of the form, or set a Redirect URL.', 'craftforms'),
        warning: '',
    };
}

/** Facts for describeAfterSubmit() from the edited form (block tree + meta). */
export function afterSubmitFacts(blocks, formMeta) {
    let hasConfirmation = false;
    let takesPayment = false;
    const walk = list => (list || []).forEach((b) => {
        if (b.name === 'craftforms/confirmation') hasConfirmation = true;
        if (b.name === 'craftforms/payment') takesPayment = true;
        walk(b.innerBlocks);
    });
    walk(blocks);
    return { redirectUrl: formMeta?.redirectUrl || '', hasConfirmation, takesPayment };
}
