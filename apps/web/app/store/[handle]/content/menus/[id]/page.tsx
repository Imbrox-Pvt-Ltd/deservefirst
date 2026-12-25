/**
 * Web · app/store/[handle]/content/menus/[id]/page.tsx
 * One menu, and its tree.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { settingsPaths, storePaths } from '@deservefirst/contracts';

import { KeepScreen } from '../../../../../../components/KeepScreen';
import { ErrorState } from '../../../../../../components/ErrorState';
import { MenuEditor } from '../../../../../../components/MenuEditor';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import { contentRightsFrom, rightsOver } from '../../../../../../lib/content-admin';
import { keepOpen } from '../../../../../../lib/keep-open';
import { partReader } from '../../../../../../lib/part-read';
import { currentSession } from '../../../../../../lib/stores';
import type { MenuDetailDto, ProductTranslationsDto } from '../../../../../../lib/types';
import { isNoAnswer } from '../../../../../../lib/unreachable';

export default adminScreen('/store/:handle/content/menus/:id', keepOpen(async function MenuDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  const parts = partReader();
  try {
    const [response, session, translations] = await Promise.all([
      apiFetch<MenuDetailDto>(`/content/menus/${id}/detail`),
      currentSession(),
      // Worth showing, never worth blocking an edit for.
      parts.read<ProductTranslationsDto>('translations', `/content/menus/${id}/translations`),
    ]);
    const may = (permission: string) => session?.permissions.includes(permission) ?? false;
    const rights = rightsOver(contentRightsFrom(session?.permissions), 'always');
    return (
      <KeepScreen
        screen={
          <MenuEditor
            handle={handle}
            menu={response.data}
            canManage={rights.manage}
            locked={rights.locked}
            translations={translations}
            languagesUrl={may('store.settings.read') ? settingsPaths.languages(handle) : undefined}
            unread={parts.unread}
          />
        }
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <KeepScreen
        refused={!isNoAnswer(error)}
        instead={
          <ErrorState
            pageTitle="nav.store.menus"
            title="error.load"
            resource="error.resource.menu"
            {...refusal(error)}
            backUrl={storePaths.menus(handle)}
          />
        }
      />
    );
  }
}));
