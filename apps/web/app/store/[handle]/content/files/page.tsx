/**
 * Web · app/store/[handle]/content/files/page.tsx
 * The media library.
 *
 * What is shown is read from the URL, so a filtered or archived view can be
 * linked to, reloaded, and returned to with the back button.
 * Layer: web.
 */

import { apiFetch, refusal } from '../../../../../lib/api';
import { apiSearchOf, usedInChoices, viewFrom, type FileLimitsDto, type FilePageDto } from '../../../../../lib/media';
import { moduleAccess } from '../../../../../lib/module-access';
import { readStoreAccess } from '../../../../../lib/store-access';
import { currentSession } from '../../../../../lib/stores';
import { ErrorState } from '../../../../../components/ErrorState';
import { FilesLibrary } from '../../../../../components/FilesLibrary';

export default async function FilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const view = viewFrom(await searchParams);

  try {
    const [files, limits, session, access, storeAccess] = await Promise.all([
      apiFetch<FilePageDto>(`/files/library?${apiSearchOf(view)}`),
      apiFetch<FileLimitsDto>('/files/limits'),
      currentSession(),
      moduleAccess(),
      readStoreAccess(),
    ]);

    return (
      <FilesLibrary
        handle={handle}
        locale={session?.locale ?? 'en'}
        view={view}
        files={files.data}
        limits={limits.data}
        usedInChoices={usedInChoices(access)}
        // From the session the server issued, never guessed in the browser.
        canManage={(session?.permissions ?? []).includes('files.write')}
        storeIsPrivate={storeAccess?.state === 'private'}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.files"
        title="error.load"
        resource="error.resource.mediaLibrary"
        {...refusal(error)}
      />
    );
  }
}
