/**
 * Web · app/store/[handle]/content/metaobjects/[id]/entries/[entryId]/page.tsx
 * One entry, on a form generated from its definition. `new` creates one.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../../../components/ErrorState';
import { MetaobjectEntryForm } from '../../../../../../../../components/MetaobjectEntryForm';
import { apiFetch, isNotFound } from '../../../../../../../../lib/api';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto } from '../../../../../../../../lib/types';

export default async function EntryDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string; entryId: string }>;
}) {
  const { handle, entryId } = await params;

  try {
    const response = await apiFetch<{
      definition: MetaobjectDefinitionDto;
      entry: MetaobjectEntryDto;
    }>(`/content/metaobjects/${entryId}/detail`);

    return (
      <MetaobjectEntryForm
        handle={handle}
        definition={response.data.definition}
        entry={response.data.entry}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.metaobjects"
        title="error.load"
        resource="error.resource.entry"
        message={error instanceof Error ? error.message : 'error.unknown'}
        hint="error.hint.temporary"
      />
    );
  }
}
