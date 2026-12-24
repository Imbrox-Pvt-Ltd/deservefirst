/**
 * Storefront · domain/editor-documents.ts
 * The three kinds of theme file the editor opens, as one kind of document.
 *
 * A page template, a header or footer group, and the theme's settings differ in
 * where they live and in what surrounds their sections. The editor's actions do
 * not care, so the difference is stated here and nowhere else.
 * Layer: domain (pure).
 */

import { parseJsonTemplate, type TemplateSection } from './template-resolution';
import type { SectionSchema } from './section-schema';
import { isInputSetting, type SettingDefinition } from './settings-schema';
import { readThemeJson } from './theme-json';

export const THEME_SETTINGS_PATH = 'config/settings_data.json';
/** The one entry a settings document holds. Not a section type a theme can define. */
export const THEME_SETTINGS_TYPE = ':theme-settings';

export type DocumentKind = 'template' | 'group' | 'settings';

/** What kind of file a path names, or null for one the editor does not edit. */
export function documentKindOf(path: string): DocumentKind | null {
  if (path === THEME_SETTINGS_PATH) return 'settings';
  if (/^templates\/(?:metaobject(?:-list)?\/)?[a-z0-9][\w-]*(\.[a-z0-9][\w-]*)?\.json$/i.test(path)) return 'template';
  if (/^sections\/[a-z0-9][\w-]*\.json$/i.test(path)) return 'group';
  return null;
}

export interface OpenedDocument {
  readonly sections: readonly TemplateSection[];
  /** Everything else in the file, written back untouched. */
  readonly extra: Readonly<Record<string, unknown>>;
}

export function openDocument(path: string, source: string): OpenedDocument {
  if (path === THEME_SETTINGS_PATH) {
    const { current, ...extra } = readThemeJson(source) as Record<string, unknown>;
    // `current` may only NAME a preset. The first edit writes the values out.
    const chosen =
      typeof current === 'string'
        ? ((extra.presets as Record<string, Record<string, unknown>> | undefined)?.[current] ?? {})
        : ((current as Record<string, unknown> | undefined) ?? {});
    return {
      extra,
      sections: [
        { id: 'theme', type: THEME_SETTINGS_TYPE, settings: chosen, blocks: [], disabled: false },
      ],
    };
  }

  // Parsed first: it says what is wrong with a file that is not a template.
  const { sections } = parseJsonTemplate(path, source);
  const { sections: _sections, order: _order, ...extra } = readThemeJson(source) as Record<string, unknown>;
  return { extra, sections };
}

/** The document as the JSON its file holds. */
export function serialiseDocument(document: {
  readonly templatePath: string;
  readonly sections: readonly TemplateSection[];
  readonly extra?: Readonly<Record<string, unknown>>;
}): string {
  const extra = document.extra ?? {};
  if (document.templatePath === THEME_SETTINGS_PATH) {
    return `${JSON.stringify({ ...extra, current: document.sections[0]?.settings ?? {} }, null, 2)}\n`;
  }

  const sections: Record<string, unknown> = {};
  for (const section of document.sections) {
    const entry: Record<string, unknown> = {
      type: section.type,
      ...(section.name ? { name: section.name } : {}),
      settings: section.settings,
    };
    if (section.blocks.length > 0) {
      entry.blocks = Object.fromEntries(
        section.blocks.map((block) => [
          block.id,
          {
            type: block.type,
            ...(block.name ? { name: block.name } : {}),
            settings: block.settings,
            ...(block.disabled ? { disabled: true } : {}),
          },
        ]),
      );
      entry.block_order = section.blocks.map((block) => block.id);
    }
    if (section.disabled) entry.disabled = true;
    sections[section.id] = entry;
  }

  // `order` is written even though key order carries it: a tool that rewrites
  // the JSON may not keep key order, and the page would be rearranged.
  return `${JSON.stringify(
    { ...extra, sections, order: document.sections.map((section) => section.id) },
    null,
    2,
  )}\n`;
}

/**
 * The theme's settings file, described the way a section is.
 *
 * Each group's name becomes a heading above its settings, so one form renders
 * them all.
 */
export function themeSettingsSchema(source: string | null): SectionSchema {
  const groups = source === null ? [] : (readThemeJson(source) as unknown);
  const settings: SettingDefinition[] = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    const entry = group as { name?: string; settings?: readonly SettingDefinition[] };
    if (!entry.settings?.some(isInputSetting)) continue;
    settings.push({ type: 'header', content: String(entry.name ?? '') } as SettingDefinition);
    settings.push(...entry.settings);
  }
  return { name: 'theme', settings };
}

// --- the template list --------------------------------------------------------

/** The kinds of page, in the order a merchant is offered them. */
const TEMPLATE_ORDER = [
  'index', 'product', 'collection', 'list-collections', 'gift_card', 'page', 'cart', 'blog',
  'article', 'metaobject-list', 'metaobject', 'search', 'password', '404',
];

/** Kinds that only mean something while a module is on. The rest always do. */
export const TEMPLATE_MODULES: Readonly<Record<string, string>> = {
  product: 'catalog',
  collection: 'catalog',
  'list-collections': 'catalog',
  cart: 'checkout',
  gift_card: 'gift-cards',
  metaobject: 'content',
  'metaobject-list': 'content',
};

/** A theme's page templates in that order, alternates after their default. */
export function templatesInOrder(
  paths: Iterable<string>,
  offered: (type: string) => boolean = () => true,
): readonly string[] {
  const typeOf = (path: string) => /^templates\/(?:customers\/)?([\w-]+)[./]/.exec(path)?.[1] ?? '';
  const rank = (path: string) => {
    const at = TEMPLATE_ORDER.indexOf(typeOf(path));
    return at === -1 ? TEMPLATE_ORDER.length : at;
  };
  return [...paths]
    .filter((path) => path.startsWith('templates/') && offered(typeOf(path)))
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        Number(suffixOf(a) !== null) - Number(suffixOf(b) !== null) ||
        a.localeCompare(b),
    );
}

// --- alternate templates ----------------------------------------------------

/** The kinds of record that may choose between templates. */
export const ALTERNATE_TEMPLATE_TYPES = ['page', 'blog', 'article', 'product', 'collection'] as const;
export type AlternateTemplateType = (typeof ALTERNATE_TEMPLATE_TYPES)[number];

export function isAlternateTemplateType(value: unknown): value is AlternateTemplateType {
  return (ALTERNATE_TEMPLATE_TYPES as readonly unknown[]).includes(value);
}

/** What a merchant typed, as the suffix a file can carry, or null. */
export function templateSuffixFrom(name: string): string | null {
  const suffix = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
    // slow-pattern: cut to 40 characters above.
    .replace(/-+$/, '');
  return suffix === '' ? null : suffix;
}

/** The suffixes a theme offers for one kind of record, in name order. */
export function suffixesFor(type: AlternateTemplateType, paths: Iterable<string>): readonly string[] {
  const suffixes = new Set<string>();
  for (const path of paths) {
    const match = /^templates\/([\w-]+)\.([\w-]+)\.(?:json|liquid)$/.exec(path);
    if (match?.[1] === type && match[2]) suffixes.add(match[2]);
  }
  return [...suffixes].sort();
}

/**
 * The suffixes that lead somewhere for one content type's list or entries.
 *
 * Its own templates come first, so a general one can only be chosen while the
 * theme has none of its own for the type. See `resolveTemplate`.
 */
export function entrySuffixesFor(
  kind: 'metaobject' | 'metaobject-list',
  type: string,
  paths: Iterable<string>,
): readonly string[] {
  const all = [...paths].flatMap((path) => {
    const read = /^templates\/([\w-]+)(?:\/([\w-]+))?(?:\.([\w-]+))?\.(?:json|liquid)$/.exec(path);
    return read?.[1] === kind ? [{ type: read[2] ?? null, suffix: read[3] ?? null }] : [];
  });
  const own = all.filter((one) => one.type === type);
  const general = own.some(({ suffix }) => suffix === null) ? [] : all.filter((one) => one.type === null);
  return [...new Set([...own, ...general].flatMap(({ suffix }) => suffix ?? []))].sort();
}

/** `templates/page.contact.json` → `contact`. */
export function suffixOf(path: string): string | null {
  return /^templates\/(?:metaobject(?:-list)?\/)?[\w-]+\.([\w-]+)\.(?:json|liquid)$/.exec(path)?.[1] ?? null;
}

// --- labels in the viewer's language ----------------------------------------

/**
 * Replaces every `t:some.key` in a schema with the theme's own words for it.
 *
 * A key nobody translated falls back to its last part, which reads as a rough
 * label rather than as a program's internals.
 */
export function translateSchema<T>(value: T, words: Readonly<Record<string, string>>): T {
  if (typeof value === 'string') {
    if (!value.startsWith('t:')) return value;
    const key = value.slice(2);
    return (words[key] ?? (key.split('.').pop() ?? key).replace(/_/g, ' ')) as T;
  }
  if (Array.isArray(value)) return value.map((entry) => translateSchema(entry, words)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, translateSchema(entry, words)]),
    ) as T;
  }
  return value;
}

/** Which `*.schema.json` serves a viewer: their language, else the theme's default. */
export function schemaLocaleFile(files: readonly string[], locale: string): string | null {
  const wanted = locale.toLowerCase();
  const language = wanted.split('-')[0] as string;
  const names = [wanted, `${wanted}.default`, language, `${language}.default`];
  for (const name of names) {
    const file = files.find((entry) => entry.toLowerCase() === `${name}.schema.json`);
    if (file) return file;
  }
  return files.find((file) => file.endsWith('.default.schema.json')) ?? null;
}
