/**
 * Web · app/store/[handle]/content/metaobjects/entries/[type]/import/page.tsx
 * Entries of one content type from a file.
 * Layer: web.
 */

import type { EntryImportDto } from '@deservefirst/contracts';
import { notFound } from 'next/navigation';

import { EntryImportScreen } from '../../../../../../../../components/content-types/EntryImportScreen';
import { ErrorState } from '../../../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../../lib/api';
import { contentRights } from '../../../../../../../../lib/content-admin-read';
import { contentTypeAt } from '../../../../../../../../lib/content-type-at';
import { keepOpen } from '../../../../../../../../lib/keep-open';
import { storeClock } from '../../../../../../../../lib/store-clock';

export default adminScreen('/store/:handle/content/metaobjects/entries/:type/import', keepOpen(async function ImportEntriesPage({ params }: { params: Promise<{ handle: string; type: string }> }) {
  const { handle, type } = await params;
  try {
    // Before the rest: what the session says counts, whatever else gets no answer.
    const rights = await contentRights();
    if (!rights.manage) {
      return <ErrorState pageTitle="nav.store.metaobjects" title="error.load" resource="error.resource.contentType" message="error.code.forbidden" />;
    }
    const { id, name, type: key } = await contentTypeAt(type);
    const [imports, clock] = await Promise.all([
      apiFetch<readonly EntryImportDto[]>(`/content/metaobject-definitions/${encodeURIComponent(id)}/imports`),
      storeClock(),
    ]);
    return <EntryImportScreen handle={handle} type={{ id, name, key }} imports={imports.data} clock={clock} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.metaobjects"
        title="error.load"
        resource="error.resource.contentType"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}));
