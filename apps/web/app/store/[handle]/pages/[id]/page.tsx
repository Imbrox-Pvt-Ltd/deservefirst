/**
 * Web · app/store/[handle]/pages/[id]/page.tsx
 * One page, at the reference admin's own URL.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { KeepScreen } from '../../../../../components/KeepScreen';
import { ErrorState } from '../../../../../components/ErrorState';
import { PageEditor } from '../../../../../components/PageEditor';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import type { PageHistoryEntry, SavedRevision } from '../../../../../lib/content-admin';
import { alternateTemplates, contentRights, customFields } from '../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../lib/keep-open';
import { partReader, type Part } from '../../../../../lib/part-read';
import { storeClock } from '../../../../../lib/store-clock';
import type { PageDto, PageSeoDto, ProductTranslationsDto } from '../../../../../lib/types';
import { isNoAnswer } from '../../../../../lib/unreachable';

export default adminScreen('/store/:handle/pages/:id', keepOpen(async function PageDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;
  /** Worth showing, never worth blocking an edit for. */
  const parts = partReader();
  const read = <T,>(part: Part) => parts.read<T>(part, `/content/pages/${id}/${part}`);

  try {
    const { data: page } = await apiFetch<PageDto>(`/content/pages/${id}/detail`);
    const [seo, history, revisions, translations, templates, clock, rights, fields] = await Promise.all([
      read<PageSeoDto>('seo'),
      read<readonly PageHistoryEntry[]>('history'),
      read<readonly SavedRevision[]>('revisions'),
      read<ProductTranslationsDto>('translations'),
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
            history={history ?? []}
            revisions={revisions ?? []}
            translations={translations}
            templates={templates}
            clock={clock}
            rights={rights}
            fields={fields}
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
}));
