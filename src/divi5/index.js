/** @jsxRuntime classic */
/** @jsx React.createElement */
/**
 * Divi 5 module "CraftForms Form" (Visual Builder side).
 *
 * Loaded into the Visual Builder canvas by includes/divi5/class-divi5.php, with
 * window.craftformsDivi5 (forms, catalog items, the shared style settings, labels).
 * The settings are built from those, one per Divi 4 module key under
 * `craftforms.advanced.<key>`, so the PHP side reads them as the Divi 4 module's props.
 * The canvas shows the form rendered by the server (REST), re-fetched when a setting
 * changes; Divi's own options (fonts, spacing, borders…) are styled here by Divi.
 */
import React, { useEffect, useState } from 'react';
import { addAction, addFilter } from '@wordpress/hooks';
import { registerModule } from '@divi/module-library';
import { ModuleContainer, StyleContainer, CssStyle, elementClassnames } from '@divi/module';
import { fetch as diviFetch } from '@divi/rest';
import { elementsCallbacks } from '@divi/module-utils';

import moduleJson from '../../includes/divi5/form/module.json';

const data = window.craftformsDivi5 || {};
const i18n = data.i18n || {};

const GROUP_SLUGS = {
	look: 'designLook',
	colors: 'designColors',
	type: 'designType',
	spacing: 'designSpacing',
	fields: 'designFields',
	button: 'designButton',
};

const KEYS = ['form', 'catalog_item', 'language', 'cf_style', ...(data.settings || []).map((s) => s.key)];

const options = (map) => Object.fromEntries(Object.entries(map || {}).map(([value, label]) => [value, { label }]));

const noVariants = { responsive: false, hover: false, sticky: false };

const item = (key, groupSlug, priority, label, component, extra = {}) => ({
	groupType: 'group-item',
	item: {
		groupSlug,
		attrName: `craftforms.advanced.${key}`,
		label,
		priority,
		render: true,
		features: { ...noVariants, dynamicContent: false },
		component: { type: 'field', ...component },
		...extra,
	},
});

/** module.json, with the settings and labels the site gives (forms, translated labels). */
const buildMetadata = () => {
	const metadata = JSON.parse(JSON.stringify(moduleJson));
	if (i18n.title) {
		metadata.title = i18n.title;
		metadata.titles = i18n.titles || i18n.title;
	}
	const groups = metadata.settings.groups;
	if (i18n.groupForm) groups.contentForm.component.props.groupLabel = i18n.groupForm;
	Object.entries(data.groups || {}).forEach(([group, label]) => {
		const slug = GROUP_SLUGS[group];
		if (slug && groups[slug]) groups[slug].component.props.groupLabel = label;
	});
	// Divi has its own Spacing group (margin, padding): ours is the space inside the form.
	if (i18n.spacingGroup) groups.designSpacing.component.props.groupLabel = i18n.spacingGroup;
	[['formText', i18n.formText], ['labelText', i18n.labelText], ['fieldText', i18n.fieldText], ['buttonText', i18n.buttonText]].forEach(([attr, label]) => {
		if (label) metadata.attributes[attr].settings.decoration.font.component.props.groupLabel = label;
	});

	const advanced = {};
	advanced.form = item('form', 'contentForm', 10, i18n.form || 'Form', { name: 'divi/select', props: { options: options(data.forms) } });
	if (data.items) {
		advanced.catalog_item = item('catalog_item', 'contentForm', 20, i18n.catalogItem || 'Catalog Item', { name: 'divi/select', props: { options: options(data.items) } });
	}
	if (data.languages) {
		advanced.language = item('language', 'contentForm', 30, i18n.language || 'Form language', { name: 'divi/select', props: { options: options(data.languages) } }, { description: i18n.languageHelp || '' });
	}
	advanced.cf_style = item('cf_style', 'designLook', 10, i18n.style || 'Style', { name: 'divi/select', props: { options: options(data.styles) } }, { description: i18n.styleHelp || '' });
	(data.settings || []).forEach((setting, index) => {
		const component = 'color' === setting.kind
			? { name: 'divi/color-picker' }
			: {
				name: 'divi/range',
				// The value the form uses while none is set (shown, not saved).
				props: { defaultUnit: 'px', allowedUnits: ['px', 'em', 'rem', '%'], min: 0, max: 80, step: 1, minLimit: 0, allowEmpty: true, defaultValue: setting.placeholder || '' },
			};
		advanced[setting.key] = item(setting.key, GROUP_SLUGS[setting.group] || 'designLook', 10 + index, setting.label, component);
	});
	metadata.attributes.craftforms.settings.advanced = advanced;
	return metadata;
};

/** The module's settings as the Divi 4 module's props: desktop values, set ones only. */
const propsFromAttrs = (attrs) => {
	const advanced = attrs?.craftforms?.advanced || {};
	const props = {};
	KEYS.forEach((key) => {
		const value = advanced?.[key]?.desktop?.value;
		if (undefined !== value && null !== value && '' !== value) {
			props[key] = String(value);
		}
	});
	return props;
};

const cache = new Map();

const escapeHtml = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ModuleStyles = ({ settings, mode, state, noStyleTag, elements, attrs, orderClass, defaultPrintedStyleAttrs }) => (
	<StyleContainer mode={mode} state={state} noStyleTag={noStyleTag}>
		{elements.style({
			attrName: 'module',
			styleProps: {
				defaultPrintedStyleAttrs: defaultPrintedStyleAttrs?.module?.decoration,
				disabledOn: { disabledModuleVisibility: settings?.disabledModuleVisibility },
			},
		})}
		{elements.style({ attrName: 'formText' })}
		{elements.style({ attrName: 'labelText' })}
		{elements.style({ attrName: 'fieldText' })}
		{elements.style({ attrName: 'buttonText' })}
		<CssStyle selector={orderClass} attr={attrs?.css} cssFields={moduleJson.customCssFields} />
	</StyleContainer>
);

const moduleClassnames = ({ classnamesInstance, attrs }) => {
	if ('function' === typeof elementClassnames) {
		classnamesInstance.add(elementClassnames(attrs?.module?.decoration ?? {}));
	}
};

const CraftFormsFormEdit = ({ attrs, id, name, elements, isLooped, loopIndex }) => {
	const props = propsFromAttrs(attrs);
	const scope = 'craftforms-divi5-' + String(id || '').replace(/[^A-Za-z0-9_-]/g, '');
	const request = JSON.stringify({ props, scope });
	const [html, setHtml] = useState(() => cache.get(request) ?? null);

	useEffect(() => {
		if (cache.has(request)) {
			setHtml(cache.get(request));
			return undefined;
		}
		let live = true;
		// A colour dragged or a size slid changes the setting many times a second.
		const timer = setTimeout(() => {
			diviFetch({ restRoute: data.restRoute || '/craftforms/v1/divi5/form', method: 'POST', data: { props, scope } })
				.then((response) => {
					const out = 'string' === typeof response?.html
						? { html: response.html, css: 'string' === typeof response?.css ? response.css : '' }
						: { html: `<div class="craftforms-divi-empty">${escapeHtml(i18n.failed || '')}</div>`, css: '' };
					cache.set(request, out);
					if (live) setHtml(out);
				})
				.catch(() => {
					if (live) setHtml({ html: `<div class="craftforms-divi-empty">${escapeHtml(i18n.failed || '')}</div>`, css: '' });
				});
		}, null === html ? 0 : 250);
		return () => {
			live = false;
			clearTimeout(timer);
		};
	}, [request]);

	return (
		<ModuleContainer
			attrs={attrs}
			elements={elements}
			id={id}
			name={name}
			stylesComponent={ModuleStyles}
			classnamesFunction={moduleClassnames}
			isLooped={isLooped}
			loopIndex={loopIndex}
		>
			{elements.styleComponents({ attrName: 'module' })}
			{html?.css ? <style>{html.css}</style> : null}
			<div
				className={`craftforms-divi5-preview ${scope}`}
				// Server-rendered form markup (the same render as the front end).
				dangerouslySetInnerHTML={{ __html: null === html ? `<div class="craftforms-divi-empty">${escapeHtml(i18n.loading || '')}</div>` : html.html }}
			/>
		</ModuleContainer>
	);
};

// The module's icon in the module picker and layers.
addFilter('divi.iconLibrary.icon.map', 'craftforms/divi5', (icons) => ({
	...icons,
	'craftforms/module-form': {
		name: 'craftforms/module-form',
		viewBox: '0 0 24 24',
		component: () => (
			<path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm0 2v14h14V5H5zm2 2h10v2H7V7zm0 4h10v2H7v-2zm0 4h6v2H7v-2z" />
		),
	},
}));

addAction('divi.moduleLibrary.registerModuleLibraryStore.after', 'craftforms/divi5', () => {
	const metadata = buildMetadata();
	registerModule(metadata, {
		conversionOutline: data.conversionOutline,
		renderers: { edit: CraftFormsFormEdit },
		callbacks: { content: { elements: elementsCallbacks } },
	});
});
