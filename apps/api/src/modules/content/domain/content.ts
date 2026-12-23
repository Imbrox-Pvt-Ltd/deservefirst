/**
 * Content · domain/content.ts
 * Pages and metaobjects. Pages are the first entity where SEO genuinely applies
 * — a product is discoverable through a collection, but a page IS the
 * destination — and metaobject definitions are what make custom content
 * structural rather than a pile of bespoke tables (§12.4).
 * Layer: domain (pure).
 */

import { wouldShowNothing, type ContentToShow } from '@deservefirst/contracts';

import { isFollowable } from './followable-url';

export type PageStatus = 'draft' | 'published';

export interface Page {
  readonly id: string;
  readonly handle: string;
  readonly title: string;
  readonly body: string;
  readonly status: PageStatus;
  readonly templateSuffix: string | null;
  readonly publishedAt: Date | null;
  /** When it should publish itself. Null once honoured, or never set. */
  readonly scheduledAt: Date | null;
  readonly version: number;
}

/**
 * Refusals this module can produce, as catalogue keys (**§4.9.4 / §9.24**).
 *
 * Named per refusal rather than per field, for the reason the orders module's
 * list gives: one field covers several different problems, and telling a
 * merchant WHICH one is the entire point.
 *
 * Introduced with the blog rename in Batch 56 and deliberately typed as an
 * open string beside it: this class is thrown from twenty places that predate
 * R32, and forcing every one of them into the union in a single commit would
 * be a rewrite rather than a migration. A throw with no code is visible
 * because `reason` is undefined, not because a sentence looks slightly off.
 */
export type ContentRefusal =
  | 'blog.title.required'
  | 'blog.title.tooLong'
  | 'blog.handle.taken'
  | 'blog.commentPolicy.unknown'
  | 'blog.move.sameBlog'
  | 'content.choice.invalid'
  | 'content.field.unknown'
  | 'content.list.invalid'
  | 'content.pageStatus.separate'
  | 'content.pageStatus.invalid'
  | 'content.templateSuffix.invalid'
  | 'content.publishDate.invalid'
  | 'cms.body.required'
  | 'blogPost.blog.missing'
  | 'blogPost.author.email'
  | 'blogPost.author.unknown'
  | 'blogPost.image.unknown'
  | 'blogPost.tag.tooLong'
  | 'blogPost.tags.tooMany'
  | 'blogPost.bulk.action'
  | 'blogPost.bulk.size'
  | 'blogPost.visibility.unknown'
  | 'metaobject.reference.unknown'
  | 'menu.error.targetMissing'
  | 'menu.error.itemInvalid'
  | 'menu.error.titleRequired'
  | 'menu.error.handleInvalid'
  | 'menu.error.tooDeep'
  | 'menu.error.labelRequired'
  | 'menu.error.repeated'
  | 'menu.error.badLink'
  | 'menu.error.handleProtected'
  | 'menu.error.deleteProtected'
  | 'menu.error.handleTaken'
  | `customField.error.${string}`
  | `content.error.${string}`;

/** Values a catalogue interpolates into the message for a refusal. */
export type ContentRefusalParams = Readonly<Record<string, string | number>>;

export class ContentInvariantError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
    /**
     * The catalogue key and its values (**R32**).
     *
     * Optional so this could be introduced without rewriting every existing
     * throw site — the transport forwards them when they are here and sends
     * the English sentence when they are not (**B54-002**).
     */
    readonly reason?: ContentRefusal,
    readonly params: ContentRefusalParams = {},
  ) {
    super(`${field}: ${detail}`);
    this.name = 'ContentInvariantError';
  }
}

/** The shared rule, as a refusal. The editor asks the same question first. */
export function assertHasContentToShow(next: ContentToShow, before: ContentToShow | null): void {
  if (!wouldShowNothing(next, before)) return;
  throw new ContentInvariantError('body', 'add some content before making this visible', 'cms.body.required');
}

export const PAGE_TITLE_MAX = 255;

export function assertPageValid(page: Page): void {
  if (page.title.trim().length === 0) {
    throw new ContentInvariantError('title', 'is required', 'content.error.titleRequired');
  }
  if (page.title.length > PAGE_TITLE_MAX) {
    throw new ContentInvariantError('title', `must be ${PAGE_TITLE_MAX} characters or fewer`, 'blog.title.tooLong', { max: PAGE_TITLE_MAX });
  }
  if (page.handle.trim().length === 0) {
    throw new ContentInvariantError('handle', 'is required', 'content.error.handleRequired');
  }
  if (page.status === 'published' && page.publishedAt === null) {
    throw new ContentInvariantError('publishedAt', 'a published page needs a publication date');
  }

  /**
   * A published page holds no promise to publish.
   *
   * Leaving one would mean a merchant who published early still sees "goes live
   * Friday" on the screen, and the scheduler would find it due and publish an
   * already-published page — writing a version and a timeline entry for
   * nothing.
   */
  if (page.status === 'published' && page.scheduledAt !== null) {
    throw new ContentInvariantError(
      'scheduledAt',
      'a page that is already published cannot also be waiting to publish',
      'content.error.alreadyVisible',
    );
  }
}

/** Reserved because a page at these handles would shadow storefront routes. */
const RESERVED_PAGE_HANDLES = new Set([
  'cart', 'checkout', 'products', 'collections', 'account', 'search', 'blogs', 'pages',
]);

export function assertPageHandleAvailable(handle: string): void {
  if (RESERVED_PAGE_HANDLES.has(handle)) {
    throw new ContentInvariantError('handle', `"${handle}" is reserved by the storefront`, 'content.error.handleReserved', { handle });
  }
}

// --- metaobjects ------------------------------------------------------------

export type MetaobjectFieldType =
  | 'single_line_text'
  | 'multi_line_text'
  | 'rich_text'
  | 'integer'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'url'
  | 'file_reference'
  | 'metaobject_reference';

export interface MetaobjectFieldDefinition {
  readonly key: string;
  readonly name: string;
  readonly type: MetaobjectFieldType;
  readonly required: boolean;
  readonly description: string | null;
}

/**
 * A metaobject definition is a merchant-authored content type. Adding one never
 * triggers a migration — the definition and its entries are rows, which is what
 * lets a tenant invent structure without DDL (§17.4).
 */
export interface MetaobjectDefinition {
  readonly id: string;
  readonly type: string;
  readonly name: string;
  readonly description: string | null;
  readonly fields: readonly MetaobjectFieldDefinition[];
  /** The field whose value names an entry in lists. */
  readonly displayNameKey: string | null;
  readonly version: number;
}

export interface MetaobjectEntry {
  readonly id: string;
  readonly definitionId: string;
  readonly handle: string;
  readonly values: Readonly<Record<string, unknown>>;
  readonly status: PageStatus;
  readonly version: number;
}

const IDENTIFIER = /^[a-z][a-z0-9_]*$/;

export function assertDefinitionValid(definition: MetaobjectDefinition): void {
  if (!IDENTIFIER.test(definition.type)) {
    throw new ContentInvariantError('type', 'must be lower_snake_case', 'content.error.typeKey');
  }
  if (definition.name.trim().length === 0) {
    throw new ContentInvariantError('name', 'is required', 'content.error.nameRequired');
  }
  if (definition.fields.length === 0) {
    throw new ContentInvariantError('fields', 'a definition needs at least one field', 'content.error.noFields');
  }

  const keys = new Set<string>();
  for (const field of definition.fields) {
    if (!IDENTIFIER.test(field.key)) {
      throw new ContentInvariantError('fields', `field key "${field.key}" must be lower_snake_case`, 'content.error.fieldKey', { key: field.key });
    }
    if (keys.has(field.key)) {
      throw new ContentInvariantError('fields', `duplicate field key "${field.key}"`, 'content.error.fieldRepeated', { key: field.key });
    }
    keys.add(field.key);
  }

  if (definition.displayNameKey && !keys.has(definition.displayNameKey)) {
    throw new ContentInvariantError('displayNameKey', 'must name one of this definition\'s fields', 'content.error.displayName');
  }
}

/**
 * Validates an entry against its definition. Unknown keys are rejected rather
 * than ignored: silently dropping a value the merchant typed is worse than
 * telling them the field does not exist.
 */
export function assertEntryValid(
  definition: MetaobjectDefinition,
  entry: MetaobjectEntry,
): void {
  const byKey = new Map(definition.fields.map((field) => [field.key, field]));

  for (const key of Object.keys(entry.values)) {
    if (!byKey.has(key)) {
      throw new ContentInvariantError('values', `"${key}" is not a field on ${definition.type}`, 'content.field.unknown', { field: key });
    }
  }

  for (const field of definition.fields) {
    const value = entry.values[field.key];
    // Whitespace does not satisfy a required field. A merchant who typed spaces
    // has not filled it in, and storing "   " as an author's name is worse than
    // refusing it.
    const missing =
      value === undefined ||
      value === null ||
      (typeof value === 'string' && value.trim() === '');

    if (field.required && missing) {
      throw new ContentInvariantError('values', `"${field.name}" is required`, 'content.error.valueRequired', { field: field.name });
    }
    if (missing) continue;

    switch (field.type) {
      case 'integer':
        if (!Number.isInteger(value)) {
          throw new ContentInvariantError('values', `"${field.name}" must be a whole number`, 'content.error.wholeNumber', { field: field.name });
        }
        break;
      case 'decimal':
        if (typeof value !== 'number' || Number.isNaN(value)) {
          throw new ContentInvariantError('values', `"${field.name}" must be a number`, 'content.error.number', { field: field.name });
        }
        break;
      case 'boolean':
        if (typeof value !== 'boolean') {
          throw new ContentInvariantError('values', `"${field.name}" must be true or false`, 'content.error.yesNo', { field: field.name });
        }
        break;
      case 'date':
        if (Number.isNaN(new Date(String(value)).getTime())) {
          throw new ContentInvariantError('values', `"${field.name}" must be a valid date`, 'content.error.date', { field: field.name });
        }
        break;
      case 'url':
        if (!isFollowable(String(value))) {
          throw new ContentInvariantError('values', `"${field.name}" must be a valid URL`, 'content.error.url', { field: field.name });
        }
        break;
      case 'single_line_text':
        if (typeof value !== 'string') {
          throw new ContentInvariantError('values', `"${field.name}" must be text`, 'content.error.text', { field: field.name });
        }
        if (value.includes('\n')) {
          throw new ContentInvariantError('values', `"${field.name}" is single-line`, 'content.error.oneLine', { field: field.name });
        }
        break;
      default:
        if (typeof value !== 'string') {
          throw new ContentInvariantError('values', `"${field.name}" must be text`, 'content.error.text', { field: field.name });
        }
    }
  }
}

/** Name for an entry in a list, falling back rather than showing blank. */
export function entryDisplayName(
  definition: MetaobjectDefinition,
  entry: MetaobjectEntry,
): string {
  if (definition.displayNameKey) {
    const value = entry.values[definition.displayNameKey];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return entry.handle;
}
