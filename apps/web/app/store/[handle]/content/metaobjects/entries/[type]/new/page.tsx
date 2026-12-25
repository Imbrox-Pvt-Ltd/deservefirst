/**
 * Web · app/store/[handle]/content/metaobjects/entries/[type]/new/page.tsx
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
import { isNotFound, refusal } from '../../../../../../../../lib/api';
import { alternateTemplates, contentRights } from '../../../../../../../../lib/content-admin-read';
import { contentTypeAt } from '../../../../../../../../lib/content-type-at';
import { keepOpen } from '../../../../../../../../lib/keep-open';
import { storeClock } from '../../../../../../../../lib/store-clock';

export default adminScreen('/store/:handle/content/metaobjects/entries/:type/new', keepOpen(async function NewEntryPage({
  params,
}: {
  params: Promise<{ handle: string; type: string }>;
}) {
  const { handle, type } = await params;

  try {
    const definition = await contentTypeAt(type);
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
