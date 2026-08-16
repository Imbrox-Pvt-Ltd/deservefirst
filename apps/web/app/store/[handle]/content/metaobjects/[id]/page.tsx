/**
 * Web · app/store/[handle]/content/metaobjects/[id]/page.tsx
 * One content type: its fields, and the entries using them.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../components/ErrorState';
import { MetaobjectDefinitionDetail } from '../../../../../../components/MetaobjectDefinitionDetail';
import { apiFetch, isNotFound } from '../../../../../../lib/api';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto } from '../../../../../../lib/types';

export default async function DefinitionDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    // One call: the entry list already carries its definition, because rendering
    // entries without it would mean guessing which field names each row.
    const response = await apiFetch<{
      definition: MetaobjectDefinitionDto;
      entries: MetaobjectEntryDto[];
    }>(`/content/metaobject-definitions/${id}/entries`);

    return (
      <MetaobjectDefinitionDetail
        handle={handle}
        definition={response.data.definition}
        entries={response.data.entries}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.metaobjects"
        title="error.load"
        resource="error.resource.contentType"
        message={error instanceof Error ? error.message : 'error.unknown'}
        hint="error.hint.temporary"
      />
    );
  }
}
