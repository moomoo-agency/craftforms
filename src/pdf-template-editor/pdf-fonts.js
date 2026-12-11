import { __ } from '@wordpress/i18n';

/**
 * Fonts offered for the whole PDF (Page panel). Same slugs as
 * PDF_Template_CPT::FONTS. `google` fonts are loaded into the editor canvas for the
 * preview and fetched as TTF by PDF_Font_Resolver when a PDF is made; the others are
 * Dompdf's own and need nothing.
 */
export const PDF_FONTS = [
    { slug: 'helvetica', label: 'Helvetica / Arial', stack: 'Helvetica, Arial, sans-serif' },
    { slug: 'times', label: 'Times New Roman', stack: '"Times New Roman", Times, serif' },
    { slug: 'courier', label: 'Courier', stack: '"Courier New", Courier, monospace' },
    { slug: 'dejavu-sans', label: 'DejaVu Sans', stack: '"DejaVu Sans", Verdana, sans-serif', note: true },
    { slug: 'dejavu-serif', label: 'DejaVu Serif', stack: '"DejaVu Serif", Georgia, serif', note: true },
    { slug: 'inter', label: 'Inter', stack: 'Inter, sans-serif', google: 'Inter' },
    { slug: 'roboto', label: 'Roboto', stack: 'Roboto, sans-serif', google: 'Roboto' },
    { slug: 'open-sans', label: 'Open Sans', stack: '"Open Sans", sans-serif', google: 'Open Sans' },
    { slug: 'lato', label: 'Lato', stack: 'Lato, sans-serif', google: 'Lato' },
    { slug: 'montserrat', label: 'Montserrat', stack: 'Montserrat, sans-serif', google: 'Montserrat' },
    { slug: 'source-sans-3', label: 'Source Sans 3', stack: '"Source Sans 3", sans-serif', google: 'Source Sans 3' },
    { slug: 'noto-sans', label: 'Noto Sans', stack: '"Noto Sans", sans-serif', google: 'Noto Sans' },
    { slug: 'merriweather', label: 'Merriweather', stack: 'Merriweather, serif', google: 'Merriweather' },
    { slug: 'lora', label: 'Lora', stack: 'Lora, serif', google: 'Lora' },
    { slug: 'noto-serif', label: 'Noto Serif', stack: '"Noto Serif", serif', google: 'Noto Serif' },
    { slug: 'playfair-display', label: 'Playfair Display', stack: '"Playfair Display", serif', google: 'Playfair Display' },
];

export function pdfFont(slug) {
    return PDF_FONTS.find(f => f.slug === slug) || null;
}

export function pdfFontOptions() {
    return [
        { label: __('Theme font', 'craftforms'), value: '' },
        ...PDF_FONTS.map(f => ({
            label: f.note ? `${f.label} (${__('all languages', 'craftforms')})` : f.label,
            value: f.slug,
        })),
    ];
}

/** Google Fonts stylesheet for the editor preview (regular, italic, bold). */
export function pdfFontCssUrl(font) {
    if (!font?.google) return '';
    const family = encodeURIComponent(font.google).replace(/%20/g, '+');
    return `https://fonts.googleapis.com/css2?family=${family}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
}
