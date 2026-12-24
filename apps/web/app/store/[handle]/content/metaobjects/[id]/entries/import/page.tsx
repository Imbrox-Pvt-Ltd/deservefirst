/**
 * Web · app/store/[handle]/content/metaobjects/[id]/entries/import/page.tsx
 * Entries of one content type from a file.
 * Layer: web.
 */

import type { EntryImportDto } from '@deservefirst/contracts';
import { notFound } from 'next/navigation';

import { EntryImportScreen } from '../../../../../../../../components/content-types/EntryImportScreen';
import { ErrorState } from '../../../../../../../../components/ErrorState';
import { apiFetch, isNotFound, refusal } from '../../../../../../../../lib/api';
import { contentRights } from '../../../../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../../../../lib/keep-open';
import { storeClock } from '../../../../../../../../lib/store-clock';
import type { MetaobjectDefinitionDto } from '../../../../../../../../lib/types';

export default keepOpen(async function ImportEntriesPage({ params }: { params: Promise<{ handle: string; id: string }> }) {
  const { handle, id } = await params;
  const type = `/content/metaobject-definitions/${encodeURIComponent(id)}`;
  try {
    const [definition, imports, clock, rights] = await Promise.all([
      apiFetch<MetaobjectDefinitionDto>(`${type}/detail`),
      apiFetch<readonly EntryImportDto[]>(`${type}/imports`),
      storeClock(),
      contentRights(),
    ]);
    if (!rights.manage) {
      return <ErrorState pageTitle="nav.store.metaobjects" title="error.load" resource="error.resource.contentType" message="error.code.forbidden" />;
    }
    const { name, type: key } = definition.data;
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
});
