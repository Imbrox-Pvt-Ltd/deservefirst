/**
 * Web · app/store/[handle]/content/metaobjects/[id]/page.tsx
 * One content type: its fields, and the entries using them.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../components/ErrorState';
import { MetaobjectDefinitionDetail } from '../../../../../../components/MetaobjectDefinitionDetail';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import { currentSession } from '../../../../../../lib/stores';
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
    const [session, response, types] = await Promise.all([
      currentSession(),
      apiFetch<{
        definition: MetaobjectDefinitionDto;
        entries: MetaobjectEntryDto[];
      }>(`/content/metaobject-definitions/${id}/entries`),
      apiFetch<readonly MetaobjectDefinitionDto[]>('/content/metaobject-definitions?limit=250'),
    ]);

    return (
      <MetaobjectDefinitionDetail
        handle={handle}
        definition={response.data.definition}
        entries={response.data.entries}
        contentTypes={types.data}
        canDefine={session?.permissions.includes('content.definitions.manage') ?? false}
        canAdd={session?.permissions.includes('content.manage') ?? false}
      />
    );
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
}
