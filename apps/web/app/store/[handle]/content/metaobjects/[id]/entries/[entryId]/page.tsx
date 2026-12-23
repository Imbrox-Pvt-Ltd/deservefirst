/**
 * Web · app/store/[handle]/content/metaobjects/[id]/entries/[entryId]/page.tsx
 * One entry, on a form generated from its definition. `new` creates one.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { ErrorState } from '../../../../../../../../components/ErrorState';
import { MetaobjectEntryForm } from '../../../../../../../../components/MetaobjectEntryForm';
import { apiFetch, isNotFound, refusal } from '../../../../../../../../lib/api';
import { contentRights } from '../../../../../../../../lib/content-admin-read';
import type { EntryChoice, FileChoice } from '../../../../../../../../lib/custom-field-form';
import type { FileUsageDto } from '../../../../../../../../lib/media';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto } from '../../../../../../../../lib/types';

export default async function EntryDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string; entryId: string }>;
}) {
  const { handle, entryId } = await params;

  try {
    const [response, usedIn, rights] = await Promise.all([
      apiFetch<{
        definition: MetaobjectDefinitionDto;
        entry: MetaobjectEntryDto;
        entries: readonly EntryChoice[];
        files: readonly FileChoice[];
        records: readonly EntryChoice[];
      }>(`/content/metaobjects/${entryId}/detail`),
      // Not knowing where it is used must not keep anybody from editing it.
      apiFetch<readonly FileUsageDto[]>(`/content/metaobjects/${entryId}/usage`).then(
        ({ data }) => data,
        () => null,
      ),
      contentRights(),
    ]);

    return (
      <MetaobjectEntryForm
        handle={handle}
        definition={response.data.definition}
        entry={response.data.entry}
        rights={rights}
        usedIn={usedIn}
        entries={[...response.data.records, ...response.data.entries]}
        files={response.data.files}
      />
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="nav.store.metaobjects"
        title="error.load"
        resource="error.resource.entry"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}
