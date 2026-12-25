/**
 * Web · app/store/[handle]/content/metaobjects/[id]/entries/[entryId]/page.tsx
 * One entry, on a form generated from its definition.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { publishesPages } from '@deservefirst/contracts';

import { ErrorState } from '../../../../../../../../components/ErrorState';
import { MetaobjectEntryForm } from '../../../../../../../../components/MetaobjectEntryForm';
import { adminScreen } from '../../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../../lib/api';
import { alternateTemplates, contentRights } from '../../../../../../../../lib/content-admin-read';
import type { EntryNames } from '../../../../../../../../lib/custom-field-form';
import { entryVersion, type EntryRevision } from '../../../../../../../../lib/entry-versions';
import { keepOpen } from '../../../../../../../../lib/keep-open';
import type { FileUsageDto } from '../../../../../../../../lib/media';
import { partReader, type Part } from '../../../../../../../../lib/part-read';
import { storeClock } from '../../../../../../../../lib/store-clock';
import type {
  BlogPostSeoDto, MetaobjectDefinitionDto, MetaobjectEntryDto, ProductTranslationsDto,
} from '../../../../../../../../lib/types';

export default adminScreen('/store/:handle/content/metaobjects/:id/entries/:entryId', keepOpen(async function EntryDetail({
  params,
}: {
  params: Promise<{ handle: string; id: string; entryId: string }>;
}) {
  const { handle, entryId } = await params;

  try {
    const { data } = await apiFetch<
      EntryNames & { definition: MetaobjectDefinitionDto; entry: MetaobjectEntryDto; previewUrl: string | null }
    >(`/content/metaobjects/${entryId}/detail`);
    // The rest costs its own control when it fails, never the screen.
    const orNull = <T,>(part: string): Promise<T | null> =>
      apiFetch<T>(`/content/metaobjects/${entryId}/${part}`).then((answer) => answer.data, () => null);
    const parts = partReader();
    const read = <T,>(part: Part) => parts.read<T>(part, `/content/metaobjects/${entryId}/${part}`);
    const [usedIn, seo, translations, revisions, templates, clock, rights] = await Promise.all([
      orNull<readonly FileUsageDto[]>('usage'),
      read<BlogPostSeoDto>('seo'),
      read<ProductTranslationsDto>('translations'),
      read<readonly EntryRevision[]>('revisions'),
      publishesPages(data.definition.settings) ? alternateTemplates('metaobject', data.definition.type) : [],
      storeClock(),
      contentRights(),
    ]);

    return (
      <MetaobjectEntryForm
        key={entryId}
        handle={handle}
        definition={data.definition}
        entry={data.entry}
        previewUrl={data.previewUrl}
        names={{ entries: data.entries, files: data.files, records: data.records }}
        usedIn={usedIn}
        seo={seo}
        translations={translations}
        revisions={revisions?.map(entryVersion)}
        templates={templates}
        clock={clock}
        rights={rights}
        unread={parts.unread}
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
}));
