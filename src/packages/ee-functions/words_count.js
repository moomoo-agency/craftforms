// Counts runs of letters and digits, like the server's words_count in
// includes/class-expression-language-provider.php, so a price per word matches on
// submit: "don't" is 2 words and a lone "-" is none.
export default function words_count(context, str) {
    if (str === undefined || str === null || typeof str === 'object') {
        return 0;
    }

    // Strip HTML tags if present
    const stripped = String(str).replace(/<[^>]*>/g, '');

    return (stripped.match(/[\p{L}\p{N}]+/gu) || []).length;
}
