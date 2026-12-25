/**
 * Web · app/store/[handle]/content/metaobjects/[id]/entries/new/page.tsx
 * A new entry of one content type.
 *
 * Its own route rather than an `entryId === 'new'` branch on the detail screen.
 * That branch worked, but it made "new" a reserved entry id and left the create
 * path invisible to anything reading the route tree — which is precisely how
 * eight other create screens went missing without anyone noticing.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { publishesPages } from '@deservefirst/contracts';

import { ErrorState } from '../../../../../../../../components/ErrorState';
import { MetaobjectEntryForm } from '../../../../../../../../components/MetaobjectEntryForm';
import { adminScreen } from '../../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../../../lib/api';
import { alternateTemplates, contentRights } from '../../../../../../../../lib/content-admin-read';
import { keepOpen } from '../../../../../../../../lib/keep-open';
import { storeClock } from '../../../../../../../../lib/store-clock';
import type { MetaobjectDefinitionDto } from '../../../../../../../../lib/types';

export default adminScreen('/store/:handle/content/metaobjects/:id/entries/new', keepOpen(async function NewEntryPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const { data: definition } = await apiFetch<MetaobjectDefinitionDto>(
      `/content/metaobject-definitions/${id}/detail`,
    );
    const [templates, clock, rights] = await Promise.all([
      publishesPages(definition.settings) ? alternateTemplates('metaobject', definition.type) : [],
      storeClock(),
      contentRights(),
    ]);
    return (
      <MetaobjectEntryForm handle={handle} definition={definition} templates={templates} clock={clock} rights={rights} />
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
