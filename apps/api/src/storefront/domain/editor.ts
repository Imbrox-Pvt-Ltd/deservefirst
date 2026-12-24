/**
 * Storefront · domain/editor.ts
 * What a merchant's edit does to a template.
 *
 * The theme editor is a document editor: a JSON template is an ordered list of
 * sections with settings, and every action a merchant takes — drag a section,
 * tick a checkbox, add a block — is a transformation of that document. Doing it
 * here, purely, means the hard parts are testable without a browser.
 *
 * The hard parts are not the obvious ones. Reordering is trivial. What is not:
 *
 *   **Two editors.** A merchant and their designer both have the editor open.
 *   Last-write-wins silently discards one of them, and neither is told. Every
 *   change carries the version it was made against.
 *
 *   **Settings are typed.** A `range` has a min, max and step; a `select` has
 *   options. Storing whatever arrives means the editor accepts a value the
 *   theme cannot render, and the failure appears on the storefront rather than
 *   in the editor where somebody could fix it.
 *
 *   **Limits are the theme's.** `max_blocks`, a block's `limit`, and
 *   `enabled_on`/`disabled_on` are declared by the theme author, and the editor
 *   is where they are enforced — a section added past its limit renders wrongly
 *   for every visitor.
 * Layer: domain (pure).
 */

import {
  CONNECTED_LIMITS, LIST_SETTING_LIMIT, canConnect, fixedKey, isConnected, isTextSetting, partsOfSetting,
  sanitiseRichText, settingOfFixedKey, sourcesIn,
} from '@deservefirst/contracts';

import { documentKindOf, serialiseDocument } from './editor-documents';
import {
  assertSettingValid,
  defaultValueFor,
  isInputSetting,
  type SettingDefinition,
} from './settings-schema';
import { allowedInGroup, allowedOnTemplate, blockCapacity, type SectionSchema } from './section-schema';
import { safeUrl } from './safe-url';
import type { TemplateSection } from './template-resolution';

export class EditorError extends Error {
  constructor(
    readonly code:
      | 'not_found'
      | 'conflict'
      | 'invalid'
      | 'limit_reached'
      | 'exists'
      | 'not_allowed_here',
    message: string,
    /** The catalogue key and its values, where the code alone says too little. */
    readonly reason?: string,
    readonly params?: Readonly<Record<string, string | number>>,
  ) {
    super(message);
    this.name = 'EditorError';
  }
}

/**
 * The document being edited.
 *
 * `version` is what makes concurrent editing safe: an edit states the version it
 * was made against, and a mismatch is refused rather than merged. Two people
 * dragging sections at once produce a conflict somebody is told about, instead
 * of one of them losing their afternoon silently.
 */
export interface TemplateDocument {
  readonly templatePath: string;
  readonly sections: readonly TemplateSection[];
  readonly version: number;
  /** The rest of the file: a layout, a group's kind. Carried, never edited. */
  readonly extra?: Readonly<Record<string, unknown>>;
}

/** The theme's declarations, needed to validate anything. */
export interface SchemaLookup {
  /** The `{% schema %}` of a section type, or undefined if the theme lacks it. */
  schemaFor(sectionType: string): SectionSchema | undefined;
}

export type EditorAction =
  | { readonly kind: 'move_section'; readonly sectionId: string; readonly toIndex: number }
  | { readonly kind: 'add_section'; readonly sectionType: string; readonly atIndex?: number; readonly presetName?: string }
  | { readonly kind: 'remove_section'; readonly sectionId: string }
  | { readonly kind: 'duplicate_section'; readonly sectionId: string }
  /** What the merchant calls a section, or one of its blocks, in the editor. */
  | { readonly kind: 'rename'; readonly sectionId: string; readonly blockId?: string | null; readonly name: string }
  | { readonly kind: 'duplicate_block'; readonly sectionId: string; readonly blockId: string }
  | { readonly kind: 'toggle_block'; readonly sectionId: string; readonly blockId: string; readonly disabled: boolean }
  /** Puts back an earlier state of the whole document, which is what undo is. */
  | { readonly kind: 'restore'; readonly sections: readonly TemplateSection[] }
  | { readonly kind: 'toggle_section'; readonly sectionId: string; readonly disabled: boolean }
  | { readonly kind: 'update_settings'; readonly sectionId: string; readonly settings: Readonly<Record<string, unknown>> }
  | { readonly kind: 'add_block'; readonly sectionId: string; readonly blockType: string; readonly atIndex?: number }
  | { readonly kind: 'remove_block'; readonly sectionId: string; readonly blockId: string }
  | { readonly kind: 'move_block'; readonly sectionId: string; readonly blockId: string; readonly toIndex: number }
  | { readonly kind: 'update_block_settings'; readonly sectionId: string; readonly blockId: string; readonly settings: Readonly<Record<string, unknown>> };

export interface EditRequest {
  readonly action: EditorAction;
  /** The version the merchant's editor was showing. */
  readonly expectedVersion: number;
}

/**
 * Applies one action, returning a new document.
 *
 * Never mutates: the caller holds the previous version, which is what lets the
 * editor undo without re-fetching and what makes a rejected edit leave the
 * document exactly as it was.
 */
export function applyEdit(
  document: TemplateDocument,
  request: EditRequest,
  schemas: SchemaLookup,
  newId: () => string,
): TemplateDocument {
  if (request.expectedVersion !== document.version) {
    throw new EditorError(
      'conflict',
      'This template changed since you opened it — someone else may be editing. ' +
        'Reload to see their changes before saving yours.',
    );
  }

  const sections = applyToSections(document, request.action, schemas, newId);
  if (!ONLY_ARRANGES.has(request.action.kind)) assertConnectionsAllowed(document, sections, schemas);
  return { ...document, sections, version: document.version + 1 };
}

/** Edits that can add no setting to a template. */
const ONLY_ARRANGES: ReadonlySet<EditorAction['kind']> = new Set([
  'move_section', 'remove_section', 'toggle_section', 'move_block', 'remove_block', 'toggle_block', 'rename',
]);

/** How many fields the settings of these sections show, all together. */
function connectionsIn(sections: readonly TemplateSection[], schemas: SchemaLookup): number {
  const inSettings = (
    settings: Readonly<Record<string, unknown>>,
    schema: readonly SettingDefinition[] | undefined,
  ): number =>
    (schema ?? []).reduce(
      (count, { id, type }) => count + (id && isConnected(type, settings[id]) ? sourcesIn(settings[id]).length : 0),
      0,
    );
  return sections.reduce((count, section) => {
    const schema = schemas.schemaFor(section.type);
    return section.blocks.reduce(
      (sum, block) =>
        sum + inSettings(block.settings, schema?.blocks?.find(({ type }) => type === block.type)?.settings),
      count + inSettings(section.settings, schema?.settings),
    );
  }, 0);
}

/** Only an edit that adds one is refused: a file that came with too many can still be edited. */
function assertConnectionsAllowed(
  document: TemplateDocument,
  sections: readonly TemplateSection[],
  schemas: SchemaLookup,
): void {
  const now = connectionsIn(sections, schemas);
  if (now <= connectionsIn(document.sections, schemas)) return;
  if (documentKindOf(document.templatePath) === 'settings') {
    throw new EditorError('invalid', 'Theme settings cannot be connected to a field', 'themes.error.connectTheme');
  }
  if (now > CONNECTED_LIMITS.template) {
    throw new EditorError(
      'limit_reached',
      `A template shows at most ${CONNECTED_LIMITS.template} fields in its settings`,
      'themes.error.connectMax',
      { max: CONNECTED_LIMITS.template },
    );
  }
}

function applyToSections(
  document: TemplateDocument,
  action: EditorAction,
  schemas: SchemaLookup,
  newId: () => string,
): readonly TemplateSection[] {
  const sections = [...document.sections];
  const indexOf = (id: string): number => {
    const at = sections.findIndex((section) => section.id === id);
    if (at === -1) throw new EditorError('not_found', `No section "${id}" in this template`);
    return at;
  };

  switch (action.kind) {
    case 'move_section': {
      const from = indexOf(action.sectionId);
      const [moved] = sections.splice(from, 1);
      // Clamped rather than refused: a drag past the end is a gesture meaning
      // "put it last", not an error to report back to somebody's mouse.
      const to = Math.max(0, Math.min(action.toIndex, sections.length));
      sections.splice(to, 0, moved as TemplateSection);
      return sections;
    }

    case 'add_section': {
      const schema = schemas.schemaFor(action.sectionType);
      if (!schema) {
        throw new EditorError('not_found', `This theme has no "${action.sectionType}" section`);
      }

      /**
       * The theme decides where its sections may go.
       *
       * A section declaring `enabled_on: { templates: ['product'] }` reads
       * `product` and renders nothing anywhere else; letting a merchant add it
       * to the homepage produces an empty band they cannot diagnose.
       */
      assertPlaceable(document, schema);
      assertRoomFor(schema, action.sectionType, sections);

      const preset = action.presetName
        ? schema.presets?.find((entry) => entry.name === action.presetName)
        : (schema.presets?.[0] ?? schema.default);

      const section: TemplateSection = {
        id: uniqueSectionId(action.sectionType, sections, newId),
        type: action.sectionType,
        settings: withDefaults(preset?.settings ?? {}, schema.settings),
        blocks: (preset?.blocks ?? []).map((block) => ({
          id: newId(),
          type: block.type,
          settings: withDefaults(
            block.settings ?? {},
            schema.blocks?.find((entry) => entry.type === block.type)?.settings,
          ),
        })),
        disabled: false,
      };

      const at = action.atIndex === undefined
        ? sections.length
        : Math.max(0, Math.min(action.atIndex, sections.length));
      sections.splice(at, 0, section);
      return sections;
    }

    case 'remove_section': {
      const at = indexOf(action.sectionId);
      sections.splice(at, 1);
      return sections;
    }

    case 'duplicate_section': {
      const at = indexOf(action.sectionId);
      const original = sections[at] as TemplateSection;
      const schema = schemas.schemaFor(original.type);
      if (schema) assertRoomFor(schema, original.type, sections);
      sections.splice(at + 1, 0, {
        ...original,
        id: uniqueSectionId(original.type, sections, newId),
        // New ids: two blocks with one id are one block to everything that
        // looks a block up.
        blocks: original.blocks.map((block) => ({ ...block, id: newId() })),
      });
      return sections;
    }

    case 'rename': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      const name = partName(action.name);
      if (!name) throw new EditorError('invalid', 'A name cannot be blank', 'themes.error.partName');
      if (!action.blockId) {
        sections[at] = { ...section, name };
        return sections;
      }
      if (!section.blocks.some((block) => block.id === action.blockId)) {
        throw new EditorError('not_found', `No block "${action.blockId}" in that section`);
      }
      sections[at] = {
        ...section,
        blocks: section.blocks.map((block) => (block.id === action.blockId ? { ...block, name } : block)),
      };
      return sections;
    }

    case 'duplicate_block': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      const from = section.blocks.findIndex((block) => block.id === action.blockId);
      const original = section.blocks[from];
      if (!original) throw new EditorError('not_found', `No block "${action.blockId}" in that section`);
      const schema = schemas.schemaFor(section.type);
      if (schema && blockCapacity(schema, original.type, section.blocks) <= 0) {
        throw new EditorError('limit_reached', `"${schema.name}" cannot take another "${original.type}" block`);
      }
      const blocks = [...section.blocks];
      blocks.splice(from + 1, 0, { ...original, id: newId() });
      sections[at] = { ...section, blocks };
      return sections;
    }

    case 'toggle_block': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      if (!section.blocks.some((block) => block.id === action.blockId)) {
        throw new EditorError('not_found', `No block "${action.blockId}" in that section`);
      }
      sections[at] = {
        ...section,
        blocks: section.blocks.map((block) =>
          block.id === action.blockId ? { ...block, disabled: action.disabled === true } : block,
        ),
      };
      return sections;
    }

    case 'restore':
      return restored(document, action.sections, schemas);

    case 'toggle_section': {
      const at = indexOf(action.sectionId);
      /**
       * Disabled, not deleted.
       *
       * The settings stay in the file so switching it back on restores what the
       * merchant had configured. Removing and re-adding would give them the
       * preset instead, silently discarding their work.
       */
      sections[at] = { ...(sections[at] as TemplateSection), disabled: action.disabled };
      return sections;
    }

    case 'update_settings': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      const schema = schemas.schemaFor(section.type);
      sections[at] = {
        ...section,
        settings: mergeValidated(section.settings, action.settings, schema?.settings, section.type),
      };
      return sections;
    }

    case 'add_block': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      const schema = schemas.schemaFor(section.type);
      if (!schema) throw new EditorError('not_found', `No schema for "${section.type}"`);

      const capacity = blockCapacity(schema, action.blockType, section.blocks);
      if (capacity <= 0) {
        throw new EditorError(
          'limit_reached',
          `"${schema.name}" cannot take another "${action.blockType}" block`,
        );
      }

      const definition = schema.blocks?.find((entry) => entry.type === action.blockType);
      const blocks = [...section.blocks];
      const index = action.atIndex === undefined
        ? blocks.length
        : Math.max(0, Math.min(action.atIndex, blocks.length));

      blocks.splice(index, 0, {
        id: newId(),
        type: action.blockType,
        settings: withDefaults({}, definition?.settings),
      });

      sections[at] = { ...section, blocks };
      return sections;
    }

    case 'remove_block': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      const blocks = section.blocks.filter((block) => block.id !== action.blockId);
      if (blocks.length === section.blocks.length) {
        throw new EditorError('not_found', `No block "${action.blockId}" in that section`);
      }
      sections[at] = { ...section, blocks };
      return sections;
    }

    case 'move_block': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      const blocks = [...section.blocks];
      const from = blocks.findIndex((block) => block.id === action.blockId);
      if (from === -1) throw new EditorError('not_found', `No block "${action.blockId}"`);

      const [moved] = blocks.splice(from, 1);
      blocks.splice(Math.max(0, Math.min(action.toIndex, blocks.length)), 0, moved as never);
      sections[at] = { ...section, blocks };
      return sections;
    }

    case 'update_block_settings': {
      const at = indexOf(action.sectionId);
      const section = sections[at] as TemplateSection;
      const schema = schemas.schemaFor(section.type);
      const blocks = section.blocks.map((block) => {
        if (block.id !== action.blockId) return block;
        const definition = schema?.blocks?.find((entry) => entry.type === block.type);
        return {
          ...block,
          settings: mergeValidated(block.settings, action.settings, definition?.settings, block.type),
        };
      });
      sections[at] = { ...section, blocks };
      return sections;
    }

    default: {
      // Exhaustive: a new action kind is a compile error rather than a silent
      // no-op that looks like the editor ignoring a click.
      const unreachable: never = action;
      throw new EditorError('invalid', `Unknown action ${JSON.stringify(unreachable)}`);
    }
  }
}

/**
 * Merges a merchant's changes, refusing anything the schema does not declare.
 *
 * Unknown ids are dropped rather than stored: a setting the theme does not
 * declare cannot be rendered, so keeping it would grow the file with values
 * nothing reads. Wrong values are refused loudly — this is the editor, the one
 * place where a person is present to be told.
 */
function mergeValidated(
  current: Readonly<Record<string, unknown>>,
  incoming: Readonly<Record<string, unknown>>,
  schema: readonly SettingDefinition[] | undefined,
  where: string,
): Readonly<Record<string, unknown>> {
  if (!schema) return { ...current, ...incoming };

  const declared = new Map(
    schema.filter(isInputSetting).map((setting) => [setting.id as string, setting]),
  );

  const merged: Record<string, unknown> = { ...current };
  for (const [id, value] of Object.entries(incoming)) {
    const kept = settingOfFixedKey(id);
    const setting = declared.get(kept ?? id);
    if (!setting) continue;
    if (kept !== null && (value === null || !canConnect(setting.type) || sourcesIn(value).length > 0)) {
      delete merged[id];
      continue;
    }
    assertValueAllowed(setting, value, where);
    // The theme prints these without escaping, so they are cleaned going in.
    merged[id] =
      typeof value === 'string' && RICH_TEXT.has(setting.type) ? sanitiseRichText(value).html : value;
  }
  // The value from before is kept for as long as the setting shows a field.
  for (const key of Object.keys(merged)) {
    const kept = settingOfFixedKey(key);
    if (kept === null) continue;
    const type = declared.get(kept)?.type;
    if (type === undefined || !isConnected(type, merged[kept])) delete merged[key];
  }
  return merged;
}

/**
 * Whether a value is one the theme can actually render.
 *
 * The schema already says what a setting is; this holds the merchant's value to
 * it. Without this the editor happily stores `"large"` in a `range` and the
 * storefront renders a broken layout with nothing to explain why.
 */
function assertValueAllowed(setting: SettingDefinition, value: unknown, where: string): void {
  // The declaration itself is checked at upload; this is only about the value.
  assertSettingValid(`${where}.${setting.id}`, setting);

  const refuse = (rule: string, detail: string, params: Readonly<Record<string, number>> = {}) =>
    new EditorError('invalid', `"${setting.id}" ${detail}`, `themes.error.setting.${rule}`, {
      setting: nameOf(setting),
      ...params,
    });

  if (isConnected(setting.type, value)) {
    const parts = partsOfSetting(value as string);
    if (!isTextSetting(setting.type) && parts.length > 1) {
      throw refuse('connectAlone', 'shows one field and nothing beside it');
    }
    if (parts.filter((part) => typeof part !== 'string').length > CONNECTED_LIMITS.setting) {
      throw refuse('connectMax', `shows at most ${CONNECTED_LIMITS.setting} fields`, { max: CONNECTED_LIMITS.setting });
    }
    return;
  }

  switch (setting.type) {
    case 'checkbox':
      if (typeof value !== 'boolean') {
        throw refuse('yesNo', 'is a checkbox and takes true or false');
      }
      return;

    case 'range':
    case 'number': {
      const numeric = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(numeric)) {
        throw refuse('number', 'takes a number');
      }
      if (setting.type === 'range') {
        const { min = 0, max = 100, step = 1 } = setting;
        if (numeric < min || numeric > max) {
          throw refuse('range', `must be between ${min} and ${max}`, { min, max });
        }
        /**
         * On a step, not merely within range.
         *
         * A slider can only produce values on its steps, so one that is not is
         * either an API caller bypassing the editor or a bug — and the theme's
         * CSS may well assume the increments.
         */
        const offset = (numeric - min) / step;
        if (Math.abs(offset - Math.round(offset)) > 1e-9) {
          throw refuse('step', `moves in steps of ${step}`, { step });
        }
      }
      return;
    }

    case 'select':
    case 'radio': {
      const allowed = (setting.options ?? []).map((option) => option.value);
      if (!allowed.includes(String(value))) {
        throw refuse('option', `must be one of: ${allowed.join(', ')}`);
      }
      return;
    }

    case 'url':
      // An address that runs code would run it for every visitor who follows it.
      if (typeof value === 'string' && value !== '' && safeUrl(value) === '') {
        throw refuse('url', 'takes a web address, an email or a phone link');
      }
      return;

    case 'color':
      // Printed inside a stylesheet, where a bracket ends the rule.
      if (typeof value === 'string' && /[<>{};"'\\]/.test(value)) {
        throw refuse('color', 'takes a color');
      }
      return;

    case 'product_list':
    case 'collection_list':
    case 'article_list':
    case 'metaobject_list': {
      if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) {
        throw refuse('list', 'takes a list');
      }
      const own = setting.type === 'article_list' || setting.type === 'metaobject_list' ? LIST_SETTING_LIMIT : Infinity;
      const max = Math.min(typeof setting.limit === 'number' ? setting.limit : Infinity, own);
      if (value.length > max) {
        throw refuse('listMax', `takes at most ${max}`, { max });
      }
      return;
    }

    default:
      // Text-like and reference types: the schema constrains what the editor
      // OFFERS, and the value is whatever was chosen from it.
      return;
  }
}

/** Long enough for a phrase, short enough for a line of the list. */
const PART_NAME_MAX = 100;

/** A given name on one line, or nothing. */
const partName = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, PART_NAME_MAX) : '';

/** What the panel calls a setting. A theme may give a translation key instead. */
const nameOf = (setting: SettingDefinition): string =>
  setting.label && !setting.label.startsWith('t:') ? setting.label : String(setting.id);

/** A section's settings with every declared default present. */
function withDefaults(
  chosen: Readonly<Record<string, unknown>>,
  schema: readonly SettingDefinition[] | undefined,
): Readonly<Record<string, unknown>> {
  if (!schema) return { ...chosen };
  const settings: Record<string, unknown> = {};
  for (const setting of schema) {
    if (!setting.id || !isInputSetting(setting)) continue;
    settings[setting.id] =
      chosen[setting.id] !== undefined ? chosen[setting.id] : defaultValueFor(setting);
  }
  return settings;
}

/**
 * A readable, unique id for a new section.
 *
 * Readable because it ends up in the JSON file a developer reads and in the
 * editor's own URLs — `image-banner-2` says what it is where `s_a91f3` does
 * not. Uniqueness is checked against the document rather than assumed from the
 * generator, since a merchant may have removed and re-added the same type.
 */
function uniqueSectionId(
  type: string,
  sections: readonly TemplateSection[],
  newId: () => string,
): string {
  const taken = new Set(sections.map((section) => section.id));
  if (!taken.has(type)) return type;

  for (let suffix = 2; suffix < 100; suffix++) {
    const candidate = `${type}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${type}-${newId()}`;
}

/** `templates/product.wholesale.json` → `product`, and `templates/metaobject/recipe.json` → `metaobject`. */
export function templateNameOf(path: string): string {
  const nested = /^templates\/(metaobject(?:-list)?)\//.exec(path);
  if (nested) return nested[1]!;
  const file = path.split('/').pop() ?? '';
  return file.replace(/\.(json|liquid)$/, '').split('.')[0] ?? '';
}

/** The document as the JSON a theme file holds. */
export const serialiseTemplate: (document: TemplateDocument) => string = serialiseDocument;

/** Setting types whose value is markup. */
const RICH_TEXT: ReadonlySet<string> = new Set(['richtext', 'inline_richtext']);

/** Refuses a section where its own schema says it does not belong. */
function assertPlaceable(document: TemplateDocument, schema: SectionSchema): void {
  switch (documentKindOf(document.templatePath)) {
    case 'group': {
      const group = String(document.extra?.type ?? '');
      if (allowedInGroup(schema, group)) return;
      throw new EditorError('not_allowed_here', `"${schema.name}" cannot be used in the ${group}`);
    }
    case 'settings':
      throw new EditorError('not_allowed_here', 'Theme settings do not hold sections');
    default: {
      const templateName = templateNameOf(document.templatePath);
      if (allowedOnTemplate(schema, templateName)) return;
      throw new EditorError(
        'not_allowed_here',
        `"${schema.name}" cannot be used on the ${templateName} template`,
      );
    }
  }
}

function assertRoomFor(
  schema: SectionSchema,
  type: string,
  sections: readonly TemplateSection[],
): void {
  if (schema.limit === undefined) return;
  if (sections.filter((section) => section.type === type).length < schema.limit) return;
  throw new EditorError(
    'limit_reached',
    `This template already has the most "${schema.name}" sections it allows (${schema.limit})`,
  );
}

/**
 * An earlier state, checked before it replaces the current one.
 *
 * It comes back from a browser, so it is input like any other: every section
 * must be one the theme has or the document already holds, and every setting
 * passes the same checks as an edit.
 */
function restored(
  document: TemplateDocument,
  sections: unknown,
  schemas: SchemaLookup,
): readonly TemplateSection[] {
  const refuse = (reason: string): never => {
    throw new EditorError('invalid', `That earlier version cannot be restored: ${reason}`, 'themes.error.restore');
  };
  if (!Array.isArray(sections)) return refuse('it is not a list of sections');

  const present = new Set(document.sections.map((section) => section.type));
  const ids = new Set<string>();
  const named = (value: unknown): string =>
    typeof value === 'string' && /^[\w:.-]{1,100}$/.test(value) ? value : refuse('a name is unusable');
  const values = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return (sections as readonly Partial<TemplateSection>[]).map((entry) => {
    const id = named(entry?.id);
    const type = named(entry?.type);
    if (ids.has(id)) refuse(`two sections are called "${id}"`);
    ids.add(id);

    const schema = schemas.schemaFor(type);
    if (!schema && !present.has(type)) refuse(`this theme has no "${type}" section`);

    const blocks = Array.isArray(entry.blocks) ? entry.blocks : [];
    const called = (value: unknown) => (partName(value) ? { name: partName(value) } : {});
    return {
      id,
      type,
      ...called(entry.name),
      disabled: entry.disabled === true,
      settings: mergeValidated({}, values(entry.settings), schema?.settings, type),
      blocks: blocks.map((block) => {
        const blockType = named(block?.type);
        const definition = schema?.blocks?.find((candidate) => candidate.type === blockType);
        return {
          id: named(block?.id),
          type: blockType,
          ...called(block?.name),
          settings: mergeValidated({}, values(block?.settings), definition?.settings, blockType),
          ...(block?.disabled === true ? { disabled: true } : {}),
        };
      }),
    };
  });
}
