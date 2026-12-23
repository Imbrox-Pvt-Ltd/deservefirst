/**
 * Web · app/store/[handle]/messages/page.tsx
 * What customers sent through the storefront contact form.
 *
 * The counterpart to the POST surface: a form that stores a message nobody can
 * read is a form that loses it. This is where a merchant finds out somebody
 * asked whether they ship to Ireland.
 *
 * The views matter more than usual here. A single undifferentiated list of
 * everything ever received is one people stop opening, so "New" leads — a
 * message inbox is only useful if it can be emptied.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { withMerchantDates } from '../../../format-merchant-date';
import { apiFetch, facetsFor, refusal, withSearch, withTotal } from '../../../../lib/api';
import { storeClock } from '../../../../lib/store-clock';
import { listQueryFrom } from '../../../../lib/stores';

const COLUMNS = [
  { field: 'email', label: 'messages.column.from', defaultVisible: true },
  // The message is a column rather than something behind a click: the decision
  // "does this need an answer" is made by reading the first line.
  { field: 'body', label: 'messages.column.body', defaultVisible: true },
  { field: 'status', label: 'messages.column.status', defaultVisible: true },
  { field: 'createdAt', label: 'messages.column.received', defaultVisible: true },
];

/**
 * New first, and spam kept rather than hidden away.
 *
 * A merchant who thinks something was wrongly marked spam needs somewhere to
 * look — which is also why the platform never deletes one.
 */
/**
 * How far a message has been dealt with. `spam` is the one worth having as a
 * facet rather than a tab: it is what somebody filters OUT when triaging.
 */
const FILTERS = [
  {
    field: 'status',
    label: 'messages.filters.status',
    options: [
      { label: 'messages.status.new', value: 'new' },
      { label: 'messages.status.read', value: 'read' },
      { label: 'messages.status.replied', value: 'replied' },
      { label: 'messages.status.spam', value: 'spam' },
    ],
  },
];

const VIEWS: SavedView[] = [
  {
    id: 'new',
    entity: 'ContactMessage',
    name: 'messages.status.new',
    query: 'status:new',
    sort: { field: 'createdAt', direction: 'desc' },
    columns: [],
    shared: true,
    position: 0,
  },
  {
    id: 'all',
    entity: 'ContactMessage',
    name: 'messages.views.all',
    query: '',
    sort: { field: 'createdAt', direction: 'desc' },
    columns: [],
    shared: true,
    position: 1,
  },
  {
    id: 'spam',
    entity: 'ContactMessage',
    name: 'messages.status.spam',
    query: 'status:spam',
    sort: { field: 'createdAt', direction: 'desc' },
    columns: [],
    shared: true,
    position: 2,
  },
];

export default async function MessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const query = listQueryFrom(await searchParams, VIEWS);

  try {
    const clock = await storeClock();
    const response = await apiFetch<Record<string, unknown>[]>(
      withSearch('/storefront/contact-messages', withTotal(query)),
    );

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list.
    const facets = await facetsFor('/storefront/contact-messages');

    const connection = {
      // `EntityList` prints a date as the wire wrote it — an ISO timestamp
      // in the Reçu le column. The route writes it on the store's clock.
      nodes: withMerchantDates(
        response.data as ({ id: string } & Record<string, unknown>)[],
        'createdAt',
        clock.locale,
        clock,
      ),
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
        title="messages.title"
        handle={handle}
        urlSegment="messages"
        rowsOpen={false}
        resourceName={{ singular: 'messages.singular', plural: 'messages.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={facets}
        connection={connection}
        views={VIEWS}
        statusNamespaces={{ status: 'messages.status' }}
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="error.page.messages"
        title="error.load"
        resource="error.resource.messages"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}
