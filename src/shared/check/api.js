import apiFetch from '@wordpress/api-fetch';

/** Check form (2.6.1): POST craftforms/v1/check (Form_Check_Controller). */
export const runServerCheck = ({ scope, id, live = {} }) =>
    apiFetch({ path: '/craftforms/v1/check', method: 'POST', data: { scope, id, live } });

/** Fix a tag's letter case in a saved template that isn't open in this editor. */
export const fixTemplateTag = ({ postId, from, to }) =>
    apiFetch({ path: '/craftforms/v1/check/fix', method: 'POST', data: { post_id: postId, from, to } });
