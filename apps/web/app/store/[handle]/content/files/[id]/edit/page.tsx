/**
 * Web · app/store/[handle]/content/files/[id]/edit/page.tsx
 * One file, in a window of its own.
 *
 * The file itself is read by the screen, which reads it again after every
 * change. Asked for here first, so that one that is not there is not found.
 * Layer: web.
 */

import { storePaths } from '@deservefirst/contracts';
import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../../components/ErrorState';
import { FileScreen } from '../../../../../../../components/FileScreen';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { ApiError, apiFetch, refusal } from '../../../../../../../lib/api';
import { keepOpen } from '../../../../../../../lib/keep-open';
import { searchOf, viewFrom, type FileLimitsDto } from '../../../../../../../lib/media';
import { currentSession } from '../../../../../../../lib/stores';

export default adminScreen('/store/:handle/content/files/:id/edit', keepOpen(async function FilePage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle, id } = await params;
  const list = searchOf(viewFrom(await searchParams));
  const files = storePaths.files(handle);

  try {
    const [limits, session] = await Promise.all([
      apiFetch<FileLimitsDto>('/files/limits'),
      currentSession(),
      apiFetch(`/files/files/${encodeURIComponent(id)}`),
    ]);
    return (
      <FileScreen
        key={id}
        handle={handle}
        id={id}
        back={list === '' ? files : [files, list].join('?')}
        locale={session?.locale ?? 'en'}
        limits={limits.data}
        canManage={(session?.permissions ?? []).includes('files.write')}
      />
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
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
