/**
 * Web · app/store/[handle]/content/menus/page.tsx
 * Storefront menus — admin path matches the reference (`/content/menus`).
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../../components/EntityList';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, refusal, withSearch, withTotal } from '../../../../../lib/api';
import { currentSession, listQueryFrom } from '../../../../../lib/stores';

const COLUMNS = [
  { field: 'title', label: 'menus.column.title', defaultVisible: true },
  // What tells one menu from another is where it leads.
  { field: 'items', label: 'menus.column.items', defaultVisible: true, grows: true },
  { field: 'handle', label: 'menus.column.handle', defaultVisible: true },
];

// One view: a menu has no lifecycle to filter on. Inventing tabs here would be
// chrome the reference product does not have.
const VIEWS: SavedView[] = [
  { id: 'all', entity: 'Menu', name: 'menus.views.all', query: '', sort: null, columns: [], shared: true, position: 0 },
];

export default adminScreen('/store/:handle/content/menus', async function MenusPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const query = listQueryFrom(await searchParams, VIEWS);

  try {
    const permissions = (await currentSession())?.permissions ?? [];
    const response = await apiFetch<Record<string, unknown>[]>(
      withSearch('/content/menus', withTotal(query)),
    );

    const connection = {
      nodes: response.data.map((menu) => ({
        ...(menu as { id: string } & Record<string, unknown>),
        items: ((menu.items ?? []) as { title: string }[]).map(({ title }) => title).join(', '),
      })),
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
        title="nav.store.menus"
        handle={handle}
        urlSegment="content/menus"
        resourceName={{ singular: 'menus.singular', plural: 'menus.plural' }}
        columns={COLUMNS}
        connection={connection}
        views={VIEWS}
        createLabel={permissions.includes('content.publish') ? 'menus.add' : undefined}
        // The reference opens redirects from here rather than from the rail.
        secondaryActions={
          permissions.includes('store.redirects.manage')
            ? [{ label: 'nav.store.urlRedirects', href: 'redirects' }]
            : []
        }
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="nav.store.menus"
        title="error.load"
        resource="error.resource.menus"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
});
