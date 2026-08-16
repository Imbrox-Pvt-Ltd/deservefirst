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

import { ErrorState } from '../../../../../../../../components/ErrorState';
import { MetaobjectEntryForm } from '../../../../../../../../components/MetaobjectEntryForm';
import { apiFetch, isNotFound } from '../../../../../../../../lib/api';
import type { MetaobjectDefinitionDto } from '../../../../../../../../lib/types';

export default async function NewEntryPage({
  params,
}: {
  params: Promise<{ handle: string; id: string }>;
}) {
  const { handle, id } = await params;

  try {
    const definition = await apiFetch<MetaobjectDefinitionDto>(
      `/content/metaobject-definitions/${id}/detail`,
    );
    return <MetaobjectEntryForm handle={handle} definition={definition.data} />;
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
