/**
 * Web · app/store/[handle]/content/menus/[id]/page.tsx
 * One menu, and its tree.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { storePaths } from '@deservefirst/contracts';

import { ErrorState } from '../../../../../../components/ErrorState';
import { MenuEditor } from '../../../../../../components/MenuEditor';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import { currentSession } from '../../../../../../lib/stores';
import type { MenuDetailDto } from '../../../../../../lib/types';

export default async function MenuDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const [response, session] = await Promise.all([
      apiFetch<MenuDetailDto>(`/content/menus/${id}/detail`),
      currentSession(),
    ]);
    return (
      <MenuEditor
        handle={handle}
        menu={response.data}
        canManage={session?.permissions.includes('content.manage') ?? false}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.menus"
        title="error.load"
        resource="error.resource.menu"
        {...refusal(error)}
        backUrl={storePaths.menus(handle)}
      />
    );
  }
}
