/**
 * Web · app/store/[handle]/content/metaobjects/entries/[type]/page.tsx
 * The entries of one content type.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';
import { notFound } from 'next/navigation';

import { EntryIndex } from '../../../../../../../components/content/EntryIndex';
import { ErrorState } from '../../../../../../../components/ErrorState';
import { adminScreen } from '../../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal, withSearch, withTotal } from '../../../../../../../lib/api';
import { contentRights } from '../../../../../../../lib/content-admin-read';
import { contentTypeAt } from '../../../../../../../lib/content-type-at';
import { fieldListOf } from '../../../../../../../lib/field-lists-read';
import { keepOpen } from '../../../../../../../lib/keep-open';
import { storeClock } from '../../../../../../../lib/store-clock';
import { ownViews, viewActions } from '../../../../../../../lib/saved-views';
import { entriesOf } from '../../../../../../../lib/view-lists';
import { listQueryFrom } from '../../../../../../../lib/stores';
import type { MetaobjectDefinitionDto, MetaobjectEntryDto } from '../../../../../../../lib/types';

const view = (id: string, name: string, query: string, position: number): SavedView => ({
  id, entity: 'MetaobjectEntry', name, query, sort: null, columns: [], shared: true, position,
});
const VIEWS: SavedView[] = [
  view('all', 'pages.views.all', '', 0),
  view('published', 'metaobject.status.published', 'status:published', 1),
  view('draft', 'metaobject.status.draft', 'status:draft', 2),
];

export default adminScreen('/store/:handle/content/metaobjects/entries/:type', keepOpen(async function EntriesPage({ params, searchParams }: {
  params: Promise<{ handle: string; type: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle, type } = await params;

  try {
    const { id } = await contentTypeAt(type);
    const viewed = entriesOf(id);
    const views = [...VIEWS, ...(await ownViews(viewed))];
    const query = listQueryFrom(await searchParams, views);
    const [response, list, clock, rights] = await Promise.all([
      apiFetch<{
        definition: MetaobjectDefinitionDto;
        entries: MetaobjectEntryDto[];
        pageInfo: Connection<unknown>['pageInfo'];
        matching?: number;
      }>(withSearch(`/content/metaobject-definitions/${encodeURIComponent(id)}/entries`, withTotal(query))),
      fieldListOf(id),
      storeClock(),
      contentRights(),
    ]);
    const { definition, entries, pageInfo, matching } = response.data;
    return (
      <EntryIndex
        handle={handle}
        definition={definition}
        connection={{ nodes: entries, pageInfo, ...(matching === undefined ? {} : { totalCount: matching }) }}
        search={query.toString()}
        list={list}
        views={views}
        viewActions={viewActions(viewed)}
        clock={clock}
        now={Date.now()}
        rights={rights}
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
