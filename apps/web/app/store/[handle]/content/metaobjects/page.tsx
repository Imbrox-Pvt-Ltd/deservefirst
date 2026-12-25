/**
 * Web · app/store/[handle]/content/metaobjects/page.tsx
 * The content types a merchant has defined.
 *
 * Metaobjects are browsed definition-first — a merchant thinks "edit an Author",
 * not "edit entry 41" — so this lists definitions and the entries live one level
 * down, under the type they belong to. A row opens those entries, because that
 * is the daily work; the type itself is one step further.
 * Layer: web.
 */

import { settingsPaths, type Connection, type SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../../components/EntityList';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal, withSearch, withTotal } from '../../../../../lib/api';
import { ownViews, viewActions } from '../../../../../lib/saved-views';
import { currentSession, listQueryFrom } from '../../../../../lib/stores';

/**
 * The HEADERS are keys; the `type` column's VALUES stay as the merchant typed
 * them. `statusNamespaces` deliberately names no vocabulary for `type` here — a
 * definition's type is a handle somebody wrote and has to read identically in
 * every locale (**B67-003**).
 */
const COLUMNS = [
  { field: 'name', label: 'metaobjects.column.name', defaultVisible: true },
  { field: 'type', label: 'metaobjects.column.type', defaultVisible: true },
  { field: 'description', label: 'metaobjects.column.description', defaultVisible: true, grows: true },
];

const VIEWS: SavedView[] = [
  { id: 'all', entity: 'MetaobjectDefinition', name: 'metaobjects.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
];

export default adminScreen('/store/:handle/content/metaobjects', async function MetaobjectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const views = [...VIEWS, ...(await ownViews('types'))];
  const query = listQueryFrom(await searchParams, views);

  try {
    const permissions = (await currentSession())?.permissions ?? [];
    const response = await apiFetch<Record<string, unknown>[]>(
      withSearch('/content/metaobject-definitions', withTotal(query)),
    );

    const connection = {
      nodes: response.data as ({ id: string } & Record<string, unknown>)[],
      totalCount: response.meta.pagination?.totalCount,
      pageInfo: response.meta.pagination ?? {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
    } satisfies Connection<{ id: string } & Record<string, unknown>>;

    return (
      <EntityList
        title="nav.store.metaobjects"
        handle={handle}
        urlSegment="content/metaobjects"
        resourceName={{ singular: 'metaobjects.singular', plural: 'metaobjects.plural' }}
        columns={COLUMNS}
        connection={connection}
        rowsAt={{ urlSegment: 'content/metaobjects/entries', field: 'type' }}
        createUrl={settingsPaths.createMetaobjectDefinition(handle)}
        views={views}
        viewActions={viewActions('types')}
        createLabel={permissions.includes('content.definitions.manage') ? 'customField.addDefinition' : undefined}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.metaobjects"
        title="error.load"
        resource="error.resource.contentTypes"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
