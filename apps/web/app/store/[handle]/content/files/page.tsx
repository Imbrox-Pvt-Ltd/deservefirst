/**
 * Web · app/store/[handle]/content/files/page.tsx
 * The media library (gap B02-003).
 *
 * This path resolved to "Files is not part of this install" until the files
 * module landed. It is a real screen now, and the honest placeholder it
 * replaced is the reason the nav entry was always reachable: the information
 * architecture was right long before the product was.
 *
 * The tab is `status` in the URL rather than component state, so the archived
 * view is a destination — linkable, reloadable, and where the back button
 * returns you.
 * Layer: web.
 */

import { apiFetch } from '../../../../../lib/api';
import { currentSession } from '../../../../../lib/stores';
import { ErrorState } from '../../../../../components/ErrorState';
import { FilesLibrary } from '../../../../../components/FilesLibrary';
import type { FileDto } from '../../../../../lib/types';

export default async function FilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const requested = (await searchParams).status;
  // An unknown value falls back rather than rendering nothing: a stale link
  // should land on the library, not on an empty screen that reads as loss.
  const status = requested === 'archived' ? 'archived' : 'ready';
  const raw = (await searchParams).query;
  const query = typeof raw === 'string' ? raw : '';

  // Every narrowing lives in the URL, so a filtered library is a destination
  // somebody can link to — the same rule the tab and the search already follow.
  const rawKind = (await searchParams).kind;
  const kind = rawKind === 'image' || rawKind === 'document' ? rawKind : 'all';
  const rawSort = (await searchParams).sort;
  const sort =
    rawSort === 'oldest' || rawSort === 'name' || rawSort === 'largest'
      ? rawSort
      : 'newest';

  let files: FileDto[] = [];
  let canManage = false;

  try {
    const search = new URLSearchParams({ status, sort });
    if (query.trim() !== '') search.set('query', query.trim());
    if (kind !== 'all') search.set('kind', kind);
    files = (await apiFetch<FileDto[]>(`/files/files?${search.toString()}`)).data;
    // What this seat may do, from the session the server issued — never
    // guessed from a role in the browser (§authority-from-session).
    const session = await currentSession();
    canManage = (session?.permissions ?? []).includes('files.write');
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.files"
        title="error.load"
        resource="error.resource.mediaLibrary"
        message={error instanceof Error ? error.message : 'error.unknown'}
      />
    );
  }

  return (
    <FilesLibrary
      handle={handle}
      files={files}
      status={status}
      query={query}
      kind={kind}
      sort={sort}
      canManage={canManage}
    />
  );
}
