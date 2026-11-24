/**
 * Convert a string to a URL-friendly slug
 *
 * @param {string} text - The text to slugify
 * @returns {string} The slugified string
 *
 * @example
 * slugify('Hello World') // 'hello-world'
 * slugify('Café Menu!') // 'cafe-menu'
 * slugify('User  Name') // 'user-name'
 */
export default function slugify(text) {
    if (!text || typeof text !== 'string') {
        return '';
    }

    return text
        .toString()
        .toLowerCase()
        // Normalize unicode characters (é → e, ñ → n, etc.)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        // Replace spaces with hyphens
        .replace(/\s+/g, '-')
        // Remove all non-word characters except hyphens
        .replace(/[^\w\-]+/g, '')
        // Replace multiple hyphens with single hyphen
        .replace(/\-\-+/g, '-')
        // Trim hyphens from start and end
        .replace(/^-+/, '')
        .replace(/-+$/, '');
}
