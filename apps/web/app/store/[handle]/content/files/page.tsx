/**
 * Web · app/store/[handle]/content/files/page.tsx
 * The media library.
 *
 * What is shown is read from the URL, so a filtered or archived view can be
 * linked to, reloaded, and returned to with the back button.
 * Layer: web.
 */

import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../../lib/api';
import { keepOpen } from '../../../../../lib/keep-open';
import { apiSearchOf, usedInChoices, viewFrom, type FileLimitsDto, type FilePageDto } from '../../../../../lib/media';
import { moduleAccess } from '../../../../../lib/module-access';
import { ownViews, viewActions } from '../../../../../lib/saved-views';
import { currentSession } from '../../../../../lib/stores';
import { ErrorState } from '../../../../../components/ErrorState';
import { FilesLibrary } from '../../../../../components/FilesLibrary';

export default adminScreen('/store/:handle/content/files', keepOpen(async function FilesPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const view = viewFrom(await searchParams);

  try {
    const [files, limits, session, access, own] = await Promise.all([
      apiFetch<FilePageDto>(`/files/library?${apiSearchOf(view)}`),
      apiFetch<FileLimitsDto>('/files/limits'),
      currentSession(),
      moduleAccess(),
      ownViews('files'),
    ]);

    return (
      <FilesLibrary
        handle={handle}
        locale={session?.locale ?? 'en'}
        view={view}
        files={files.data}
        limits={limits.data}
        usedInChoices={usedInChoices(access)}
        ownViews={own}
        viewActions={viewActions('files')}
        // From the session the server issued, never guessed in the browser.
        canManage={(session?.permissions ?? []).includes('files.write')}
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
}));
