/**
 * Web · app/store/[handle]/settings/custom_data/metaobjects/[type]/page.tsx
 * One content type: its fields, and what it does.
 * Layer: web.
 */

import { LIST_QUERY_PARAMS } from '@deservefirst/contracts';
import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../../components/ErrorState';
import { MetaobjectDefinitionDetail } from '../../../../../../../components/MetaobjectDefinitionDetail';
import type { ErasedFieldDto } from '../../../../../../../components/custom-fields/ErasedFields';
import type { HiddenFieldDto } from '../../../../../../../components/custom-fields/HiddenFields';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { contentTypeAt } from '../../../../../../../lib/content-type-at';
import { apiFetch, isNotFound, refusal, withSearch } from '../../../../../../../lib/api';
import { keepOpen } from '../../../../../../../lib/keep-open';
import { currentSession } from '../../../../../../../lib/stores';
import { entryListTemplates } from '../../../../../../../lib/content-admin-read';
import type { MetaobjectDefinitionDto, ProductTranslationsDto } from '../../../../../../../lib/types';

export default adminScreen('/store/:handle/settings/custom_data/metaobjects/:type', keepOpen(async function DefinitionDetail({
  params,
}: {
  params: Promise<{ handle: string; type: string }>;
}) {
  const { handle, type } = await params;

  try {
    const session = await currentSession();
    const canDefine = session?.permissions.includes('content.definitions.manage') ?? false;
    const { id } = await contentTypeAt(type);
    // The list of entries says how many there are and how far they reach, which decides what may change.
    const [response, types, hidden, erased, translations] = await Promise.all([
      apiFetch<{
        definition: MetaobjectDefinitionDto;
        total: number;
        reach: 'live' | 'scheduled' | 'draft';
      }>(withSearch(`/content/metaobject-definitions/${id}/entries`, new URLSearchParams({ [LIST_QUERY_PARAMS.limit]: '1' }))),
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
        total={response.data.total}
        contentTypes={types.data}
        hidden={hidden}
        erased={erased}
        translations={translations}
        listTemplates={await entryListTemplates(response.data.definition.type)}
        canDefine={canDefine}
        reach={response.data.reach}
        canPublish={session?.permissions.includes('content.publish') ?? false}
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
}));
