/**
 * Contracts · moved-paths.ts
 * Where an admin address that moved is now.
 *
 * One table for the redirects, the menu and the tests, so that no two of them
 * can disagree. Entries are permanent: an old address is a bookmark somebody
 * has. The query always travels along.
 * Layer: contracts (pure data and functions; no I/O).
 */

export interface MovedPath {
  /** `:name` stands for one part of the address; `*` at the end for any rest, or none. */
  readonly from: string;
  readonly to: string;
}

const STORE = '/store/:handle';

export const MOVED_PATHS: readonly MovedPath[] = [
  { from: `${STORE}/blogs/*`, to: `${STORE}/content/articles/*` },
  { from: `${STORE}/navigation/*`, to: `${STORE}/content/menus/*` },
  { from: `${STORE}/preferences`, to: `${STORE}/online_store/preferences` },
  { from: `${STORE}/content/metaobjects/new`, to: `${STORE}/settings/custom_data/metaobjects/create` },
  { from: `${STORE}/settings/policies`, to: `${STORE}/settings/legal` },
  { from: `${STORE}/settings/billing`, to: `${STORE}/settings/organization-billing` },
  { from: `${STORE}/settings/roles/*`, to: `${STORE}/settings/organization-account/roles/*` },
  { from: '/create-store', to: '/store-create' },
  { from: '/partners/:org/stores', to: '/dashboard/:org/stores' },
  { from: '/partners/:org/apps', to: '/dashboard/:org/apps' },
  { from: '/partners/:org/apps/:app/versions', to: '/dashboard/:org/apps/:app/versions' },
  { from: '/partners/:org/apps/:app/functions', to: '/dashboard/:org/apps/:app/monitoring/function' },
  { from: '/partners/:org/apps/:app/monitoring/api_health', to: '/dashboard/:org/apps/:app/monitoring/api_health' },
];

const partsOf = (path: string): string[] => path.split('/').filter(Boolean);

function filled({ from, to }: MovedPath, path: readonly string[]): string | null {
  const pattern = partsOf(from);
  const open = pattern.at(-1) === '*';
  const fixed = open ? pattern.slice(0, -1) : pattern;
  if (open ? path.length < fixed.length : path.length !== fixed.length) return null;
  if (!fixed.every((part, at) => part.startsWith(':') || part === path[at])) return null;
  const parts = partsOf(to).flatMap((part) =>
    part === '*' ? path.slice(fixed.length) : part.startsWith(':') ? [path[fixed.indexOf(part)]!] : [part],
  );
  return `/${parts.join('/')}`;
}

/** The theme used to be in the query. Without one, the editor opens the published theme. */
function themeEditor(path: readonly string[], query: URLSearchParams): string | null {
  if (path.length !== 4 || path[0] !== 'store' || path[2] !== 'themes' || path[3] !== 'editor') return null;
  const theme = query.get('theme') || 'current';
  query.delete('theme');
  // A part of only dots would be taken for "one level up".
  return `/store/${path[1]}/themes/${/^\.+$/.test(theme) ? 'current' : encodeURIComponent(theme)}/editor`;
}

/** The present address of a path that moved, with its query; null when it did not move. */
export function movedAddress(address: string): string | null {
  const [, pathname = '', search = '', hash = ''] = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(address) ?? [];
  const path = partsOf(pathname);
  const query = new URLSearchParams(search);
  const editor = themeEditor(path, query);
  if (editor) return `${editor}${query.size > 0 ? `?${query.toString()}` : ''}${hash}`;
  for (const move of MOVED_PATHS) {
    const to = filled(move, path);
    if (to) return `${to}${search}${hash}`;
  }
  return null;
}
