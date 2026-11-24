/**
 * Download a file served by a CraftForms REST export route (form, email template…).
 * The server names the file in Content-Disposition; `fallbackName` is used if it doesn't.
 * `options` ({ method, data }) for an export the request describes (a bundle).
 */
export const downloadFromRest = async (path, fallbackName, options = {}) => {
    // options: { method, data } for an export built from a request (a bundle).
    const response = await window.wp.apiFetch({ path, parse: false, ...options });
    const disposition = response.headers.get('Content-Disposition') || '';
    const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
    const name = match ? decodeURIComponent(match[1]) : fallbackName;

    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
