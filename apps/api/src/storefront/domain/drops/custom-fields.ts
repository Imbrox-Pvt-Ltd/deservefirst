/**
 * Storefront · domain/drops/custom-fields.ts
 * The store's own fields on a post, a page or a blog, and what they point at.
 *
 * `article.metafields.custom.author.value.name`: a field that points at an
 * entry gives the entry, each of whose fields is a field again. Nothing is
 * loaded until a theme reads it.
 *
 * Whether something may be shown is never decided here. A private field, a
 * draft, a deleted entry and another store's all come back from the loader as
 * nothing at all.
 * Layer: domain (pure).
 */

import { imageDrop } from './catalog';
import { articleDrop, blogDrop, pageDrop } from './content';
import { defineDrop, dropList, type DropContext } from './define';
import { printsAs } from './field-values';
import { metafieldDrop, type MetafieldRow, type MetafieldTree } from './media';
import { FOLLOWED_LOADERS, type FollowedKind } from '../entry-loaders';
import { FOLLOWED_REFERENCES } from '../followed-references';

export interface EntryRow {
  readonly id: string;
  readonly handle: string;
  /** The content type's own key, which a theme branches on. */
  readonly type: string;
  /** What the entry is called: the field its type names, or its handle. */
  readonly name: string;
  /** The field that names it, when one does. */
  readonly nameKey: string | null;
  readonly fields: Readonly<Record<string, MetafieldRow>>;
  /** The address of its type. Null when the type has no pages. */
  readonly typeAddress: string | null;
  /** Its own page, without a language in front. Null when it has none. */
  readonly url: string | null;
  /** Whether what is stored in another language may be shown. */
  readonly translatable: boolean;
  readonly templateSuffix?: string | null;
  readonly publishedAt?: Date | string | null;
  readonly updatedAt?: Date | string | null;
}

export interface LibraryFileRow {
  readonly id: string;
  readonly name: string;
  readonly src: string;
  readonly mimeType: string;
  readonly alt: string;
  readonly width: number | null;
  readonly height: number | null;
}

const isoOrNull = (value: Date | string | null | undefined): string | null => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
};

export const entrySystemDrop = defineDrop<EntryRow>('metaobject_system', {
  id: (entry) => entry.id,
  handle: (entry) => entry.handle,
  type: (entry) => entry.type,
  url: (entry, context) => (entry.url ? `${context.rootPath ?? ''}${entry.url}` : null),
  template_suffix: (entry) => entry.templateSuffix ?? null,
  /** Ours, with the two dates: a list of any type can title and date its entries. */
  name: (entry) => entry.name,
  published_at: (entry) => isoOrNull(entry.publishedAt),
  updated_at: (entry) => isoOrNull(entry.updatedAt),
});

/** A file that is not a picture. A picture is an `image`, as it is anywhere else. */
export const genericFileDrop = defineDrop<LibraryFileRow>('generic_file', {
  id: (file) => file.id,
  media_type: () => 'generic_file',
  url: (file) => file.src,
  alt: (file) => file.alt,
  name: (file) => file.name,
  mime_type: (file) => file.mimeType,
});

/** One thing a field points at. */
interface Reference {
  readonly kind: FollowedKind;
  readonly id: string;
}

const KIND_OF: Readonly<Record<string, FollowedKind>> = {
  metaobject_reference: 'entry',
  file_reference: 'file',
  page_reference: 'page',
  article_reference: 'article',
  blog_reference: 'blog',
};

const isList = (type: string): boolean => type.startsWith('list.');

/** What a field points at, or null when it holds a value of its own. */
function referencesIn({ type, value }: MetafieldRow): readonly Reference[] | null {
  const single = type.replace(/^list\./, '');
  const kind = KIND_OF[single];
  if (!kind && single !== 'mixed_reference') return null;
  const held: readonly unknown[] = isList(type) ? (Array.isArray(value) ? value : []) : [value];
  return held.flatMap((one): readonly Reference[] => {
    if (kind) return typeof one === 'string' && one !== '' ? [{ kind, id: one }] : [];
    if (typeof one === 'string') return one === '' ? [] : [{ kind: 'entry', id: one }];
    const { kind: named, id } = (one ?? {}) as { kind?: unknown; id?: unknown };
    return typeof named === 'string' && Object.hasOwn(FOLLOWED_LOADERS, named) && typeof id === 'string'
      ? [{ kind: named as FollowedKind, id }]
      : [];
  });
}

const idsOf = (references: readonly Reference[], kind: FollowedKind): readonly string[] =>
  references.filter((one) => one.kind === kind).map(({ id }) => id);

/**
 * Entries that were read together, and are probably about to be shown together.
 *
 * A loop prints one entry's author, then the next one's. Asked one at a time
 * that is a query each, so the first to be asked reads all of them.
 */
class Beside {
  private readonly followed = new Map<string, Promise<Beside>>();

  constructor(private readonly rows: readonly EntryRow[]) {}

  /** Reads what this field points at in every entry here, those asked for first. */
  follow(key: string, first: readonly Reference[], context: DropContext): Promise<Beside> {
    const known = this.followed.get(key);
    if (known) return known;
    const ahead = context.load.readAhead as
      | ((kind: FollowedKind, ids: readonly string[]) => Promise<readonly EntryRow[]>)
      | undefined;
    const all = [
      ...first,
      ...this.rows.flatMap((row) => (Object.hasOwn(row.fields, key) ? (referencesIn(row.fields[key]!) ?? []) : [])),
    ];
    const kinds = [...new Set(all.map(({ kind }) => kind))];
    const read = Promise.all(
      kinds.map(async (kind) => {
        const rows = (await ahead?.(kind, idsOf(all, kind))) ?? [];
        return kind === 'entry' ? rows : [];
      }),
    ).then((found) => new Beside(found.flat()));
    this.followed.set(key, read);
    return read;
  }
}

/**
 * Keys are the merchant's, so this is a plain record rather than a declared
 * drop. `system` is ours: an entry's own handle would otherwise be hidden by a
 * field of that name. Printing an entry gives its name.
 */
function entryDrop(entry: EntryRow, context: DropContext, depth: number, beside: Beside): Record<string, unknown> {
  const built: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(entry.fields)) built[key] = fieldDrop(field, context, depth, beside);
  built.system = entrySystemDrop(entry, context);
  return Object.freeze(Object.defineProperty(built, 'toString', { value: () => entry.name }));
}

/** Entries shown together: a loop over a type, or the one a page is about. */
export function entryDrops(rows: readonly EntryRow[], context: DropContext): readonly Record<string, unknown>[] {
  const beside = new Beside(rows);
  return dropList((entry: EntryRow) => entryDrop(entry, context, 1, beside), rows, context);
}

/** The entry a page is about, or that a theme named. */
export const entryPageDrop = (entry: EntryRow, context: DropContext): Record<string, unknown> =>
  entryDrop(entry, context, 1, new Beside([entry]));

type Loader = ((ids: readonly string[]) => Promise<readonly { readonly id: string }[]>) | undefined;

const textOf = (value: unknown): string =>
  Array.isArray(value) ? value.map(textOf).join(', ') : value === null || typeof value === 'object' ? '' : String(value ?? '');

function fieldDrop(
  field: MetafieldRow,
  context: DropContext,
  depth: number,
  beside: Beside = new Beside([]),
): Record<string, unknown> {
  const references = referencesIn(field);
  // Printed without `.value`, a field gives its text, as the reference shows it.
  if (!references) return printsAs(metafieldDrop(field, context), textOf(field.value));

  const read = async (): Promise<unknown> => {
    // A file leads nowhere, so it is not a step further.
    const reachable = depth < FOLLOWED_REFERENCES.depth ? references : references.filter(({ kind }) => kind === 'file');
    if (reachable.length < references.length) context.load.referencesCut?.();

    const near = reachable.length > 0 ? await beside.follow(field.key, reachable, context) : beside;
    const deeper: DropContext = { ...context, referenceDepth: depth + 1 };
    const built = new Map<string, unknown>();
    for (const kind of new Set(reachable.map((one) => one.kind))) {
      const rows = (await (context.load[FOLLOWED_LOADERS[kind]] as Loader)?.(idsOf(reachable, kind))) ?? [];
      for (const row of rows) built.set(`${kind}:${row.id}`, dropOf(kind, row, deeper, near));
    }
    const shown = reachable.flatMap(({ kind, id }) => built.get(`${kind}:${id}`) ?? []);
    return isList(field.type)
      ? dropList((one: { readonly drop: unknown }) => one.drop as Record<string, unknown>, shown.map((drop) => ({ drop })), context)
      : (shown[0] ?? null);
  };
  return metafieldDrop({ ...field, value: null, read }, context);
}

function dropOf(kind: FollowedKind, row: { readonly id: string }, context: DropContext, near: Beside): unknown {
  switch (kind) {
    case 'entry':
      return entryDrop(row as EntryRow, context, context.referenceDepth ?? 1, near);
    case 'file': {
      const file = row as LibraryFileRow;
      return file.mimeType.startsWith('image/') ? imageDrop(file, context) : genericFileDrop(file, context);
    }
    case 'page':
      return pageDrop(row as Parameters<typeof pageDrop>[0], context);
    case 'article':
      return articleDrop(row as Parameters<typeof articleDrop>[0], context);
    case 'blog':
      return blogDrop(row as Parameters<typeof blogDrop>[0], context);
  }
}

/** Every public field of one record, as `namespace.key`. */
export async function ownFields(
  owner: 'Article' | 'Page' | 'Blog',
  id: string,
  context: DropContext,
): Promise<Record<string, Record<string, unknown>>> {
  const load = context.load.metafieldsOf as
    | ((ownerEntity: string, ownerId: string) => Promise<MetafieldTree>)
    | undefined;
  const tree = (await load?.(owner, id)) ?? {};
  return Object.fromEntries(
    Object.entries(tree).map(([namespace, fields]) => [
      namespace,
      Object.fromEntries(
        Object.entries(fields).map(([key, field]) => [key, fieldDrop(field, context, context.referenceDepth ?? 0)]),
      ),
    ]),
  );
}
