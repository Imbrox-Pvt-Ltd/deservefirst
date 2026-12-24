/**
 * Web · app/store/[handle]/pages/[id]/page.tsx
 * One page, at the reference admin's own URL.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { KeepScreen } from '../../../../../components/KeepScreen';
import { ErrorState } from '../../../../../components/ErrorState';
import { PageEditor } from '../../../../../components/PageEditor';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import type { PageHistoryEntry, SavedRevision } from '../../../../../lib/content-admin';
import { alternateTemplates, contentRights, customFields } from '../../../../../lib/content-admin-read';
import { storeClock } from '../../../../../lib/store-clock';
import type { PageDto, PageSeoDto, ProductTranslationsDto } from '../../../../../lib/types';
import { isNoAnswer } from '../../../../../lib/unreachable';

export default async function PageDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;
  /** Worth showing, never worth blocking an edit for. */
  const orElse = <T,>(path: string, fallback: T): Promise<T> =>
    apiFetch<T>(`/content/pages/${id}/${path}`).then((result) => result.data).catch(() => fallback);

  try {
    const { data: page } = await apiFetch<PageDto>(`/content/pages/${id}/detail`);
    const [seo, history, revisions, translations, templates, clock, rights, fields] = await Promise.all([
      orElse<PageSeoDto | null>('seo', null),
      orElse<readonly PageHistoryEntry[]>('history', []),
      orElse<readonly SavedRevision[]>('revisions', []),
      orElse<ProductTranslationsDto | null>('translations', null),
      alternateTemplates('page'),
      storeClock(),
      contentRights(),
      customFields('page', id),
    ]);

    return (
      <KeepScreen
        screen={
          <PageEditor
            key={id}
            handle={handle}
            page={page}
            seo={seo}
            history={history}
            revisions={revisions}
            translations={translations}
            templates={templates}
            clock={clock}
            rights={rights}
            fields={fields}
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
            pageTitle="nav.store.pages"
            title="error.load"
            resource="error.resource.page"
            {...refusal(error)}
            hint="error.hint.temporary"
          />
        }
      />
    );
  }
}
