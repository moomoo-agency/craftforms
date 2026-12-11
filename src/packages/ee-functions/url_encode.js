/**
 * url_encode(value): the value made safe for a URL query or path part, as PHP's
 * rawurlencode() on the server (includes/class-expression-language-provider.php):
 * encodeURIComponent() plus ! ' ( ) *, which rawurlencode() encodes too. An empty
 * value (null, undefined) gives ''.
 */
export default function(val, str) {
    if (str === null || str === undefined) {
        return '';
    }
    return encodeURIComponent(String(str)).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}
