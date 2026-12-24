/**
 * Web · lib/view-lists.ts
 * The lists that views can be saved of, and a library view as such a view.
 *
 * The media library writes its filters as parameters of their own. A saved view
 * holds them the way every other list writes them, so they are put over here.
 * No directive: the page and the screens share it.
 * Layer: web/lib.
 */

import { parseFilterQuery, serializeFilterQuery } from '@deservefirst/contracts';

import { viewFrom, type LibraryView } from './media';

const PATHS = {
  posts: '/content/views/blog_posts',
  pages: '/content/views/pages',
  comments: '/content/views/comments',
  types: '/content/views/metaobject-definitions',
  files: '/files/views/files',
  redirects: '/storefront/views/url-redirects',
} as const;

export type ViewedList = keyof typeof PATHS | `entries:${string}`;

/** The entries of one content type. */
export const entriesOf = (type: string): ViewedList => `entries:${type}`;

/** Null for a name that is no list: an action is told it by a browser. */
export function viewsPath(list: string): string | null {
  if (list.startsWith('entries:')) return `/content/views/entries/${encodeURIComponent(list.slice('entries:'.length))}`;
  return Object.hasOwn(PATHS, list) ? PATHS[list as keyof typeof PATHS] : null;
}

const KEPT = ['kind', 'size', 'usedIn', 'alt'] as const;

/** What of a library view a saved one keeps, as the text the API takes. */
export function libraryViewText(view: LibraryView): string {
  const filters = [...(view.status === 'archived' ? ['status' as const] : []), ...KEPT]
    .filter((field) => view[field] !== '')
    .map((field) => ({ field, operator: ':' as const, value: view[field] }));
  return serializeFilterQuery(view.query, filters);
}

/** And back. How the library is laid out and ordered stays as it is on the screen. */
export function libraryViewOf(text: string, { layout, sort }: Pick<LibraryView, 'layout' | 'sort'>): LibraryView {
  const { text: query, filters } = parseFilterQuery(text);
  return viewFrom({ ...Object.fromEntries(filters.map(({ field, value }) => [field, value])), query, layout, sort });
}
