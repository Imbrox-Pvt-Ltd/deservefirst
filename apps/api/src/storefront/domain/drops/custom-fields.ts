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
import { defineDrop, dropList, type DropContext } from './define';
import { metafieldDrop, type MetafieldRow, type MetafieldTree } from './media';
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

export const entrySystemDrop = defineDrop<EntryRow>('metaobject_system', {
  id: (entry) => entry.id,
  handle: (entry) => entry.handle,
  type: (entry) => entry.type,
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

/**
 * Keys are the merchant's, so this is a plain record rather than a declared
 * drop. `system` is ours: an entry's own handle would otherwise be hidden by a
 * field of that name. Printing an entry gives its name.
 */
function entryDrop(entry: EntryRow, context: DropContext, depth: number): Record<string, unknown> {
  const built: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(entry.fields)) built[key] = fieldDrop(field, context, depth);
  built.system = entrySystemDrop(entry, context);
  return Object.freeze(Object.defineProperty(built, 'toString', { value: () => entry.name }));
}

/** The entry whose own page this is. */
export const entryPageDrop = (entry: EntryRow, context: DropContext) => entryDrop(entry, context, 0);

const entriesIn = (rows: readonly EntryRow[], context: DropContext, depth: number) =>
  dropList((entry: EntryRow) => entryDrop(entry, context, depth), rows, context);

const listOf = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];

type Loader<Row> = ((ids: readonly string[]) => Promise<readonly Row[]>) | undefined;

function fieldDrop(field: MetafieldRow, context: DropContext, depth: number): Record<string, unknown> {
  const isList = field.type === 'list.metaobject_reference';
  const isFile = field.type === 'file_reference';
  if (!isList && !isFile && field.type !== 'metaobject_reference') return metafieldDrop(field, context);

  const read = async (): Promise<unknown> => {
    const ids = isList ? listOf(field.value) : typeof field.value === 'string' ? [field.value] : [];
    if (isFile) {
      const [file] = (await (context.load.libraryFiles as Loader<LibraryFileRow>)?.(ids)) ?? [];
      if (!file) return null;
      return file.mimeType.startsWith('image/') ? imageDrop(file, context) : genericFileDrop(file, context);
    }
    const tooDeep = depth >= FOLLOWED_REFERENCES.depth;
    if (tooDeep && ids.length > 0) context.load.referencesCut?.();
    const entries = tooDeep
      ? []
      : ((await (context.load.publishedEntries as Loader<EntryRow>)?.(ids)) ?? []);
    if (isList) return entriesIn(entries, context, depth + 1);
    return entries[0] ? entryDrop(entries[0], context, depth + 1) : null;
  };
  return metafieldDrop({ ...field, value: null, read }, context);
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
        Object.entries(fields).map(([key, field]) => [key, fieldDrop(field, context, 0)]),
      ),
    ]),
  );
}
