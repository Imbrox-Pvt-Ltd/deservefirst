/**
 * Storefront · domain/section-defaults.ts
 * The values a section's schema says a setting has when the template omits it.
 *
 * A template that writes `"settings": {}` is not a section with no settings —
 * it is a section using every default its schema declares. Nothing applied
 * them, so `section.settings.display_type` was nil where the schema said
 * `"all"`, and the collections page rendered a heading and an empty div: a 200
 * with nothing on it. The same silence applied to every padding, column count
 * and layout in the theme, which is why the storefront looked subtly wrong
 * everywhere rather than obviously broken in one place.
 *
 * A setting with no `default` key stays ABSENT rather than becoming null. Liquid
 * treats a missing value and nil identically in a condition, but `{% if %}` on a
 * key the schema never defaulted is the theme's own business — inventing a null
 * would be this module deciding something the theme author did not.
 * Layer: domain (pure).
 */

import { schemaTextOf } from './section-schema';
import { readThemeJson } from './theme-json';

/** As much of a section schema as defaults need. Deliberately loose: this reads
 * files written by other people, and a schema with an unexpected shape must
 * yield no defaults rather than throw during a page render. */
interface SchemaLike {
  readonly settings?: unknown;
  readonly blocks?: unknown;
}

export interface SectionDefaults {
  /** Defaults for the section's own settings. */
  readonly settings: Readonly<Record<string, unknown>>;
  /** Defaults for each block type the section declares, keyed by type. */
  readonly blocks: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

export const NO_DEFAULTS: SectionDefaults = { settings: {}, blocks: {} };

function defaultsFromSettings(settings: unknown): Record<string, unknown> {
  if (!Array.isArray(settings)) return {};

  const out: Record<string, unknown> = {};
  for (const entry of settings) {
    if (entry === null || typeof entry !== 'object') continue;
    const setting = entry as { id?: unknown; default?: unknown };

    // `header` and `paragraph` entries are labels in the editor, not settings —
    // they have no id and nothing reads them.
    if (typeof setting.id !== 'string' || setting.id === '') continue;
    if (!('default' in setting)) continue;

    out[setting.id] = setting.default;
  }
  return out;
}

/** The defaults declared by one parsed `{% schema %}` object. */
export function defaultsOf(schema: unknown): SectionDefaults {
  if (schema === null || typeof schema !== 'object') return NO_DEFAULTS;
  const shape = schema as SchemaLike;

  const blocks: Record<string, Record<string, unknown>> = {};
  if (Array.isArray(shape.blocks)) {
    for (const entry of shape.blocks) {
      if (entry === null || typeof entry !== 'object') continue;
      const block = entry as { type?: unknown; settings?: unknown };
      if (typeof block.type !== 'string' || block.type === '') continue;
      blocks[block.type] = defaultsFromSettings(block.settings);
    }
  }

  return { settings: defaultsFromSettings(shape.settings), blocks };
}

/**
 * The `{% schema %}` JSON inside a section file, or null.
 *
 * Tolerant on purpose, exactly like the editor's reader: one section with
 * malformed JSON must not stop a page rendering. That section simply gets no
 * defaults, which is the behaviour it had before this existed.
 */
export function schemaOf(liquid: string): unknown {
  const block = schemaTextOf(liquid);
  if (block === null) return null;
  try {
    return readThemeJson(block);
  } catch {
    return null;
  }
}

/**
 * Stored settings on top of their defaults.
 *
 * The template ALWAYS wins, including when it stored `false`, `0` or `""` — a
 * merchant who turned something off did so deliberately, and `??` or a
 * truthiness check would quietly turn it back on. Only a key that is absent
 * falls through to the default.
 */
export function withDefaults(
  defaults: Readonly<Record<string, unknown>>,
  stored: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
  return { ...defaults, ...(stored ?? {}) };
}
