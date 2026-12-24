/**
 * Storefront · domain/section-schema.ts
 * The `{% schema %}` block: what a section is, and what it may contain.
 *
 * A section is the unit a merchant adds, reorders and removes; a block is the
 * unit they add inside one. That two-level structure is the whole of the theme
 * editor's model, and the rules here are what stop a schema producing an editor
 * a merchant cannot use — a section that allows unlimited blocks of a type that
 * renders one at a time, a preset naming a block the section does not define.
 *
 * These are validated when a theme is uploaded rather than when a page renders.
 * A schema error found at render time is a broken storefront; the same error
 * found at upload is a message to the person who can fix it.
 *
 * **B82-044**: that sentence was true of the code in this file and false of the
 * platform, for as long as the file existed. `assertSchemaValid` and
 * `assertPlacementCoherent` had no production caller — `ThemeInstallService`
 * ran the foreign-name scan and the template linter and never parsed a
 * `{% schema %}` at all — so `ThemeSchemaError` was thrown in seventeen places
 * and caught in none of them. `schemaProblemsInTheme` at the foot of this file
 * is the caller.
 *
 * A schema problem **refuses the upload**. That is a harder line than the
 * template linter's warnings, and it is the right one: a lint warning is a
 * heuristic about Liquid that still renders, while a schema that fails these
 * checks is an editor a merchant cannot use, a preset that adds a block the
 * section does not define, or a wrapper tag this platform will not emit. The
 * reference theme already passes every one of these checks in
 * `conformance.test.mjs`. Refusing is a message to the person who can fix the
 * archive; installing anyway is a storefront that looks uploaded and is not.
 * Layer: domain (pure).
 */

import {
  ThemeSchemaError,
  assertNoDuplicateIds,
  assertSettingValid,
  type SettingDefinition,
} from './settings-schema';
import { ThemeJsonError, readThemeJson } from './theme-json';

export interface BlockDefinition {
  readonly type: string;
  readonly name?: string;
  readonly limit?: number;
  readonly settings?: readonly SettingDefinition[];
}

export interface PresetBlock {
  readonly type: string;
  readonly settings?: Readonly<Record<string, unknown>>;
}

export interface SectionPreset {
  readonly name: string;
  readonly settings?: Readonly<Record<string, unknown>>;
  readonly blocks?: readonly PresetBlock[];
}

export interface SectionSchema {
  readonly name: string;
  /**
   * The element this is wrapped in, or `null` for no wrapper at all.
   *
   * `null` is not "unset" — it is a deliberate instruction, and every theme
   * block in the reference theme uses it. A block that wraps itself in a `div`
   * it did not ask for breaks the grid it was dropped into, so the ability to
   * render bare is load-bearing rather than cosmetic.
   *
   * **B82-045**: that paragraph called this load-bearing while **no renderer
   * emitted a wrapper at all**, so neither `tag` nor `class` had any effect on
   * any page. `PageRenderer.renderSections` emits it now, and the three
   * readings are: `null` means no wrapper, a named element means that element,
   * and ABSENT means the default `div` — which is what makes `null` a decision
   * rather than a synonym for leaving it out.
   *
   * The allow-list is applied where the wrapper is EMITTED rather than only at
   * upload, so a tag outside it cannot reach the page however the schema got
   * here.
   */
  readonly tag?: string | null;
  /**
   * Classes on that wrapper.
   *
   * Measured before it was wired: the reference theme declares one on 23 of its
   * sections, and its own stylesheets carry **37 rules** naming
   * `section-overlay-header` alone — 34 of them compounded with the platform
   * wrapper class. The layout wraps `content_for_layout` in `.main-content`,
   * and the theme's first-section rules select that wrapper as a direct child.
   * With no wrapper emitted, every one of those rules selected an element that
   * did not exist.
   *
   * The 23 class declarations all sit on sections whose `tag` is ABSENT, not
   * `null`, so they land on the default `div`. A `class` beside `tag: null` is
   * a schema that contradicts itself, and it is refused rather than resolved by
   * inventing the wrapper the author just refused.
   */
  readonly class?: string;
  readonly limit?: number;
  readonly settings?: readonly SettingDefinition[];
  readonly blocks?: readonly BlockDefinition[];
  readonly max_blocks?: number;
  readonly presets?: readonly SectionPreset[];
  readonly default?: { settings?: Readonly<Record<string, unknown>>; blocks?: readonly PresetBlock[] };
  readonly enabled_on?: { templates?: readonly string[]; groups?: readonly string[] };
  readonly disabled_on?: { templates?: readonly string[]; groups?: readonly string[] };
  /**
   * Editor labels for this section, keyed by locale then by the schema key.
   *
   * Distinct from `locales/*.json`, which is the storefront's own wording.
   * The shape is checked at upload. Nothing in the editor reads this yet —
   * applying it would be a translation decision about the admin, and the
   * reference theme declares none, so there is no measurement that would
   * justify inventing one.
   */
  readonly locales?: Readonly<Record<string, Record<string, string>>>;
}

/**
 * The reference product's ceiling on blocks in one section.
 *
 * A limit rather than a guideline: the editor renders every block's settings in
 * a panel, and a section with two hundred blocks is a panel nobody can scroll.
 */
export const MAX_BLOCKS_PER_SECTION = 50;

/** Wrapper tags a section may use. Not arbitrary HTML — see `assertSchemaValid`. */
const ALLOWED_TAGS = ['div', 'section', 'article', 'aside', 'header', 'footer'];

/** Class names a wrapper may carry. No markup, no selectors. */
const CLASS_NAMES = /^[A-Za-z_][\w-]*(?:\s+[A-Za-z_][\w-]*)*$/;

/**
 * The wrapper class and id prefix a theme written elsewhere already selects.
 *
 * Names live in `config/theme-compat.json`, like every other foreign name.
 * Absent, a wrapper still carries the schema `tag` and `class`; it just does
 * not also answer to the other platform's selectors.
 */
export interface SectionWrapperIdentity {
  readonly className: string;
  readonly idPrefix: string;
}

/**
 * `@app` and `@theme` are block types with meanings rather than names.
 *
 * `@app` lets an installed app place a block in the merchant's section; `@theme`
 * accepts any block the theme defines. Both are the reference product's, and a
 * theme using them expects them to work.
 */
export const SPECIAL_BLOCK_TYPES = ['@app', '@theme'];

/**
 * A block type belonging to a `blocks/*.liquid` file rather than defined inline.
 *
 * Online Store 2.0 theme blocks: a section can reference a block the theme
 * defines in its own file, and the name lives in that file's schema rather than
 * being repeated at every reference. A leading underscore marks it private —
 * usable by the theme, not offered in the merchant's block picker — which is
 * why those carry no name either.
 *
 * Learned from a real theme rather than assumed. Of its 241 block definitions,
 * 238 are named and defined inline; the 3 unnamed ones are every one of them a
 * reference to a file in `blocks/`, and there were no unnamed blocks that were
 * not. The first version of this rule refused those three.
 */
export interface ThemeInventory {
  /** Block types the theme defines as files, without the `_` prefix stripped. */
  readonly blockFiles: ReadonlySet<string>;
}

const NO_BLOCK_FILES: ThemeInventory = { blockFiles: new Set() };

export function assertSchemaValid(
  sectionName: string,
  schema: SectionSchema,
  inventory: ThemeInventory = NO_BLOCK_FILES,
): void {
  const where = `section "${sectionName}"`;

  if (typeof schema.name !== 'string' || schema.name.trim().length === 0) {
    // The name is what a merchant sees in "Add section". Without it the editor
    // offers something unlabelled.
    throw new ThemeSchemaError(where, 'a section schema needs a name');
  }

  // `null` means no wrapper, which is a choice rather than an omission.
  if (schema.tag !== undefined && schema.tag !== null && !ALLOWED_TAGS.includes(schema.tag)) {
    // Arbitrary tags would let a section wrap itself in <script> — the section
    // wrapper is emitted by us, so it is ours to constrain.
    throw new ThemeSchemaError(
      where,
      `"${schema.tag}" is not a wrapper tag a section may use (${ALLOWED_TAGS.join(', ')})`,
    );
  }

  if (schema.class !== undefined) {
    if (typeof schema.class !== 'string') {
      throw new ThemeSchemaError(where, 'class must be a string of CSS class names');
    }
    if (schema.tag === null && schema.class.trim() !== '') {
      throw new ThemeSchemaError(
        where,
        'class is set but tag is null, so there is no wrapper to put the class on',
      );
    }
    if (schema.class.trim() !== '' && !CLASS_NAMES.test(schema.class.trim())) {
      throw new ThemeSchemaError(where, 'class may only contain CSS class names');
    }
  }

  if (schema.locales !== undefined) assertLocalesValid(where, schema.locales);

  for (const setting of schema.settings ?? []) {
    assertSettingValid(`${where} settings`, setting);
  }
  assertNoDuplicateIds(`${where} settings`, schema.settings ?? []);

  assertBlocksValid(where, schema, inventory);
  assertPresetsValid(where, schema, inventory);
}

function assertBlocksValid(
  where: string,
  schema: SectionSchema,
  inventory: ThemeInventory,
): void {
  const blocks = schema.blocks ?? [];
  const seen = new Set<string>();

  for (const block of blocks) {
    if (typeof block.type !== 'string' || block.type.length === 0) {
      throw new ThemeSchemaError(where, 'every block needs a type');
    }
    if (seen.has(block.type)) {
      // Two definitions for one type means a block in a template cannot be
      // resolved to a definition, and the editor shows whichever it found first.
      throw new ThemeSchemaError(where, `two blocks share the type "${block.type}"`);
    }
    seen.add(block.type);

    const isThemeBlockFile = inventory.blockFiles.has(block.type);

    if (!SPECIAL_BLOCK_TYPES.includes(block.type) && !isThemeBlockFile) {
      if (!block.name) {
        throw new ThemeSchemaError(
          where,
          `block "${block.type}" needs a name, or a blocks/${block.type}.liquid file to take it from`,
        );
      }
      for (const setting of block.settings ?? []) {
        assertSettingValid(`${where} block "${block.type}"`, setting);
      }
      assertNoDuplicateIds(`${where} block "${block.type}"`, block.settings ?? []);
    }

    if (block.limit !== undefined && (!Number.isInteger(block.limit) || block.limit < 1)) {
      throw new ThemeSchemaError(where, `block "${block.type}" has a limit that is not a count`);
    }
  }

  if (schema.max_blocks !== undefined) {
    if (!Number.isInteger(schema.max_blocks) || schema.max_blocks < 1) {
      throw new ThemeSchemaError(where, 'max_blocks must be a positive whole number');
    }
    if (schema.max_blocks > MAX_BLOCKS_PER_SECTION) {
      throw new ThemeSchemaError(
        where,
        `max_blocks is ${schema.max_blocks}; the editor allows ${MAX_BLOCKS_PER_SECTION}`,
      );
    }
  }

  if (blocks.length === 0 && schema.max_blocks !== undefined) {
    // A limit on something that cannot exist. Almost always a section that lost
    // its blocks in an edit and kept the limit.
    throw new ThemeSchemaError(where, 'max_blocks is set but the section defines no blocks');
  }
}

function assertPresetsValid(
  where: string,
  schema: SectionSchema,
  inventory: ThemeInventory,
): void {
  const definedTypes = new Set([
    ...(schema.blocks ?? []).map((block) => block.type),
    ...inventory.blockFiles,
  ]);
  const acceptsAnything = definedTypes.has('@theme');

  for (const preset of schema.presets ?? []) {
    if (typeof preset.name !== 'string' || preset.name.trim().length === 0) {
      throw new ThemeSchemaError(where, 'every preset needs a name');
    }

    for (const block of preset.blocks ?? []) {
      if (!acceptsAnything && !definedTypes.has(block.type)) {
        /**
         * A preset naming a block the section does not define.
         *
         * The failure this prevents is quiet and annoying: a merchant adds the
         * section from "Add section", the preset tries to create a block with
         * no definition, and they get a section that is missing part of itself
         * with nothing saying why.
         */
        throw new ThemeSchemaError(
          where,
          `preset "${preset.name}" adds a "${block.type}" block, which this section does not define`,
        );
      }
    }

    const count = preset.blocks?.length ?? 0;
    if (schema.max_blocks !== undefined && count > schema.max_blocks) {
      throw new ThemeSchemaError(
        where,
        `preset "${preset.name}" adds ${count} blocks but max_blocks is ${schema.max_blocks}`,
      );
    }
  }
}

/**
 * Whether a section may be added to a given template.
 *
 * `enabled_on` and `disabled_on` are mutually exclusive in the reference
 * product — a schema with both is ambiguous about which wins, so it is refused
 * rather than resolved by a rule nobody could guess.
 */
export function assertPlacementCoherent(sectionName: string, schema: SectionSchema): void {
  if (schema.enabled_on && schema.disabled_on) {
    throw new ThemeSchemaError(
      `section "${sectionName}"`,
      'a section may declare enabled_on or disabled_on, not both',
    );
  }
}

/**
 * Whether a section may be placed on a template.
 *
 * `groups` matters as much as `templates`, and missing that was a real bug
 * found against a real theme. Every one of the reference theme's 55 placement
 * declarations uses `groups` and none uses `templates`:
 *
 *   `enabled_on: { groups: ["header"] }` — this belongs in the header group and
 *   NOWHERE ELSE, so it is not addable to a template at all. Checking only
 *   `templates` fell through to "no restriction" and offered nine header and
 *   footer sections in the page picker, where they render wrongly.
 *
 *   `disabled_on: { groups: [...] }` says nothing about templates, so it does
 *   not restrict one. The asymmetry is the point: `enabled_on` is a whitelist
 *   and its absence from a dimension means "not here", while `disabled_on` is a
 *   blacklist and its absence means "fine".
 */
export function allowedOnTemplate(schema: SectionSchema, template: string): boolean {
  const enabled = schema.enabled_on;
  if (enabled) {
    if (enabled.templates) {
      return enabled.templates.includes(template) || enabled.templates.includes('*');
    }
    // Enabled somewhere, and templates are not among the places named.
    if (enabled.groups) return false;
  }

  if (schema.disabled_on?.templates) {
    return !schema.disabled_on.templates.includes(template);
  }
  return true;
}

/** Whether a section may be placed in a named section group — a header or footer. */
export function allowedInGroup(schema: SectionSchema, group: string): boolean {
  const enabled = schema.enabled_on;
  if (enabled) {
    if (enabled.groups) {
      return enabled.groups.includes(group) || enabled.groups.includes('*');
    }
    // Enabled only on templates, so not in a group.
    if (enabled.templates) return false;
  }

  if (schema.disabled_on?.groups) {
    return !schema.disabled_on.groups.includes(group);
  }
  return true;
}

/** How many of one block type a section still accepts. */
export function blockCapacity(
  schema: SectionSchema,
  blockType: string,
  existing: readonly { type: string }[],
): number {
  const definition = (schema.blocks ?? []).find((block) => block.type === blockType);
  const perType = definition?.limit ?? Number.POSITIVE_INFINITY;
  const used = existing.filter((block) => block.type === blockType).length;

  const overall = schema.max_blocks ?? MAX_BLOCKS_PER_SECTION;
  const remainingOverall = overall - existing.length;

  return Math.max(0, Math.min(perType - used, remainingOverall));
}

function assertLocalesValid(where: string, locales: unknown): void {
  if (locales === null || typeof locales !== 'object' || Array.isArray(locales)) {
    throw new ThemeSchemaError(where, 'locales must be an object keyed by locale');
  }

  for (const [locale, table] of Object.entries(locales as Record<string, unknown>)) {
    if (table === null || typeof table !== 'object' || Array.isArray(table)) {
      throw new ThemeSchemaError(where, `locales.${locale} must be an object of strings`);
    }
    for (const [key, value] of Object.entries(table as Record<string, unknown>)) {
      if (typeof value !== 'string') {
        throw new ThemeSchemaError(where, `locales.${locale}.${key} must be a string`);
      }
    }
  }
}

/** One problem found in a theme's schemas, ready for the installer to refuse. */
export interface SchemaProblem {
  readonly path: string;
  readonly reason: string;
  readonly suggestion: string;
  /** The reason as a catalogue key, when it has one. */
  readonly key?: string;
}

/**
 * The text between `{% schema %}` and `{% endschema %}`, or null.
 *
 * Two searches rather than one pattern. If the first opening has no end, no
 * later one has either, but a single pattern tries every one of them to the end
 * of the file: 400 KB of openings took over seven seconds.
 */
export function schemaTextOf(liquid: string): string | null {
  const opening = /\{%-?\s*schema\s*-?%\}/.exec(liquid);
  if (!opening) return null;
  const rest = liquid.slice(opening.index + opening[0].length);
  const end = /\{%-?\s*endschema\s*-?%\}/.exec(rest);
  return end ? rest.slice(0, end.index) : null;
}

/**
 * Every schema problem in a theme, collected rather than stopped at the first.
 *
 * The production caller for `assertSchemaValid` and `assertPlacementCoherent`.
 * A section or block with no `{% schema %}` is left alone — some themes use
 * those for fixed layout, and the editor already treats them as unconfigurable
 * rather than broken. Malformed JSON is a problem: a schema nobody can parse
 * is a section the editor cannot draw.
 */
export function schemaProblemsInTheme(
  files: readonly { readonly path: string; readonly contents: string | Uint8Array }[],
): readonly SchemaProblem[] {
  const problems: SchemaProblem[] = [];
  const blockFiles = new Set(
    files
      .filter((file) => file.path.startsWith('blocks/') && file.path.endsWith('.liquid'))
      .map((file) => file.path.slice('blocks/'.length).replace(/\.liquid$/, '')),
  );
  const inventory: ThemeInventory = { blockFiles };

  for (const file of files) {
    const inSections = file.path.startsWith('sections/') && file.path.endsWith('.liquid');
    const inBlocks = file.path.startsWith('blocks/') && file.path.endsWith('.liquid');
    if (!inSections && !inBlocks) continue;

    const source = String(file.contents);
    const block = schemaTextOf(source);
    if (block === null) continue;

    let parsed: unknown;
    try {
      parsed = readThemeJson(block);
    } catch (error) {
      // Counted in the file, which is what its author has open.
      const above = source.slice(0, source.indexOf(block)).split('\n').length - 1;
      problems.push({
        path: error instanceof ThemeJsonError ? `${file.path}:${above + error.line}` : file.path,
        reason: `the schema is not valid JSON (${(error as Error).message})`,
        suggestion: 'Fix the {% schema %} block so it parses, then upload the theme again.',
        key: 'themes.problem.json',
      });
      continue;
    }

    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      problems.push({
        path: file.path,
        reason: 'the schema must be a JSON object',
        suggestion: 'A section schema is one object with a name, settings and optional blocks.',
      });
      continue;
    }

    const schema = parsed as SectionSchema;
    const name = file.path.replace(/\.liquid$/, '');
    try {
      assertSchemaValid(name, schema, inventory);
      if (inSections) assertPlacementCoherent(name, schema);
    } catch (error) {
      if (!(error instanceof ThemeSchemaError)) throw error;
      problems.push({
        path: file.path,
        reason: error.message,
        suggestion: 'Correct the schema named in the error, then upload the theme again.',
      });
    }
  }

  const settings = files.find((file) => file.path === 'config/settings_schema.json');
  if (settings) problems.push(...settingsSchemaProblems(String(settings.contents)));

  return problems;
}

function settingsSchemaProblems(source: string): SchemaProblem[] {
  let parsed: unknown;
  try {
    parsed = readThemeJson(source);
  } catch (error) {
    return [
      {
        path: 'config/settings_schema.json',
        reason: `settings_schema.json is not valid JSON (${(error as Error).message})`,
        suggestion: 'Fix the JSON, then upload the theme again.',
      },
    ];
  }

  if (!Array.isArray(parsed)) {
    return [
      {
        path: 'config/settings_schema.json',
        reason: 'settings_schema.json must be an array of setting groups',
        suggestion: 'Each entry is a group with a name and a settings list, except theme_info.',
      },
    ];
  }

  const problems: SchemaProblem[] = [];
  for (const [index, group] of parsed.entries()) {
    if (group === null || typeof group !== 'object' || Array.isArray(group)) {
      problems.push({
        path: 'config/settings_schema.json',
        reason: `group ${index} is not an object`,
        suggestion: 'Each entry in settings_schema.json is an object.',
      });
      continue;
    }

    const settings = (group as { settings?: unknown }).settings;
    if (settings === undefined) continue;
    if (!Array.isArray(settings)) {
      problems.push({
        path: 'config/settings_schema.json',
        reason: `group ${index} has a settings value that is not a list`,
        suggestion: 'A group\'s settings are an array of setting definitions.',
      });
      continue;
    }

    const where = `settings_schema group ${index}`;
    try {
      for (const setting of settings) {
        assertSettingValid(where, setting as SettingDefinition);
      }
      assertNoDuplicateIds(where, settings as SettingDefinition[]);
    } catch (error) {
      if (!(error instanceof ThemeSchemaError)) throw error;
      problems.push({
        path: 'config/settings_schema.json',
        reason: error.message,
        suggestion: 'Correct the setting named in the error, then upload the theme again.',
      });
    }
  }

  return problems;
}

export interface SectionWrapper {
  readonly tag: string;
  readonly id: string;
  readonly className: string;
}

/**
 * The wrapper a rendered section is emitted in, or null for none.
 *
 * `schema` is whatever `schemaOf` returned — including null, for a section
 * with no schema. Those still get the default wrapper: the reference theme's
 * layout CSS selects the platform wrapper as a child of `.main-content`, and a
 * section that opted out of configuration did not opt out of being a section.
 *
 * A tag outside the allow-list becomes `div` here rather than reaching the
 * page. Upload already refuses those; this is the emit-time half of the same
 * rule, so a theme that arrived some other way still cannot wrap itself in
 * `<script>`.
 */
export function wrapperFor(
  sectionId: string,
  schema: unknown,
  identity?: SectionWrapperIdentity | null,
): SectionWrapper | null {
  const shape =
    schema !== null && typeof schema === 'object' && !Array.isArray(schema)
      ? (schema as { tag?: unknown; class?: unknown })
      : null;

  if (shape?.tag === null) return null;

  const requested = typeof shape?.tag === 'string' ? shape.tag : 'div';
  const tag = ALLOWED_TAGS.includes(requested) ? requested : 'div';

  const extra =
    typeof shape?.class === 'string' && CLASS_NAMES.test(shape.class.trim())
      ? shape.class.trim()
      : '';
  const platform = identity?.className?.trim() ?? '';
  const className = [platform, extra].filter((part) => part !== '').join(' ');
  const idPrefix = identity?.idPrefix?.trim() || 'section-';

  return {
    tag,
    id: `${idPrefix}${sectionId}`,
    className,
  };
}

/** Apply a wrapper, escaping the attributes a template id could otherwise break. */
export function applySectionWrapper(html: string, wrapper: SectionWrapper | null): string {
  if (!wrapper) return html;
  const classAttr = wrapper.className === '' ? '' : ` class="${escapeAttr(wrapper.className)}"`;
  return `<${wrapper.tag} id="${escapeAttr(wrapper.id)}"${classAttr}>` + html + `</${wrapper.tag}>`;
}

function escapeAttr(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}
