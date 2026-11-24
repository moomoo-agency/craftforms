import { _x } from '@wordpress/i18n';

export function translateBlockMetadata(metadata) {
    const { textdomain, title, description, keywords, styles } = metadata;
    if (!textdomain) return metadata;
    return {
        ...metadata,
        title: _x(title, 'block title', textdomain),
        ...(description && { description: _x(description, 'block description', textdomain) }),
        ...(keywords?.length && { keywords: keywords.map(k => _x(k, 'block keyword', textdomain)) }),
        ...(styles?.length && { styles: styles.map(s => ({ ...s, label: _x(s.label, 'block style label', textdomain) })) }),
    };
}
