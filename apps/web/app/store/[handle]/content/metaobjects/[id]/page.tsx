/**
 * Web · app/store/[handle]/content/metaobjects/[id]/page.tsx
 * One content type: its fields, and the entries using them.
 * Layer: web.
 */

import { LIST_QUERY_PARAMS, type Connection } from '@deservefirst/contracts';
import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../components/ErrorState';
import { MetaobjectDefinitionDetail } from '../../../../../../components/MetaobjectDefinitionDetail';
import type { ErasedFieldDto } from '../../../../../../components/custom-fields/ErasedFields';
import type { HiddenFieldDto } from '../../../../../../components/custom-fields/HiddenFields';
import { apiFetch, isNotFound, refusal, withSearch } from '../../../../../../lib/api';
import { keepOpen } from '../../../../../../lib/keep-open';
import { currentSession } from '../../../../../../lib/stores';
import { entryListTemplates } from '../../../../../../lib/content-admin-read';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto, ProductTranslationsDto } from '../../../../../../lib/types';

export default keepOpen(async function DefinitionDetail({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle, id } = await params;
  const asked = await searchParams;
  const place = new URLSearchParams();
  for (const side of [LIST_QUERY_PARAMS.cursor, LIST_QUERY_PARAMS.before]) {
    if (typeof asked[side] === 'string') place.set(side, asked[side]);
  }

  try {
    const session = await currentSession();
    const canDefine = session?.permissions.includes('content.definitions.manage') ?? false;
    // One call: the entry list already carries its definition, because rendering
    // entries without it would mean guessing which field names each row.
    const [response, types, hidden, erased, translations] = await Promise.all([
      apiFetch<{
        definition: MetaobjectDefinitionDto;
        entries: MetaobjectEntryDto[];
        pageInfo: Connection<unknown>['pageInfo'];
        total: number;
        reach: 'live' | 'scheduled' | 'draft';
      }>(withSearch(`/content/metaobject-definitions/${id}/entries`, place)),
      apiFetch<readonly MetaobjectDefinitionDto[]>('/content/metaobject-definitions?limit=250'),
      // Not being able to read what was taken away must not keep anybody from the type.
      canDefine
        ? apiFetch<readonly HiddenFieldDto[]>(`/content/metaobject-definitions/${id}/hidden-fields`).then(({ data }) => data, () => [])
        : [],
      canDefine
        ? apiFetch<readonly ErasedFieldDto[]>(`/content/metaobject-definitions/${id}/field-erasures`).then(({ data }) => data, () => [])
        : [],
      apiFetch<ProductTranslationsDto>(`/content/metaobject-definitions/${id}/translations`).then(({ data }) => data, () => null),
    ]);

    return (
      <MetaobjectDefinitionDetail
        handle={handle}
        definition={response.data.definition}
        entries={response.data.entries}
        pageInfo={response.data.pageInfo}
        total={response.data.total}
        contentTypes={types.data}
        hidden={hidden}
        erased={erased}
        translations={translations}
        listTemplates={await entryListTemplates(response.data.definition.type)}
        canDefine={canDefine}
        reach={response.data.reach}
        canPublish={session?.permissions.includes('content.publish') ?? false}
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
});
