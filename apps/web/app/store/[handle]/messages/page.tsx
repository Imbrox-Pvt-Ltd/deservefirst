/**
 * Web · app/store/[handle]/messages/page.tsx
 * What customers sent through the storefront contact form.
 *
 * The counterpart to the POST surface: a form that stores a message nobody can
 * read is a form that loses it. This is where a merchant finds out somebody
 * asked whether they ship to Ireland.
 *
 * All of them lead, because that is what an address without a tab shows, and the
 * list marks the first tab. The menu counts the unread ones, one press away.
 *
 * Addresses left in a theme's sign-up form have a tab of their own. They are
 * people to write to, not messages to answer, so no other tab shows them.
 * Layer: web.
 */

import type { Connection, SavedView } from '@deservefirst/contracts';

import { EntityList } from '../../../../components/EntityList';
import { ErrorState } from '../../../../components/ErrorState';
import { SubscribersNote } from '../../../../components/SubscribersNote';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, facetsFor, refusal, withSearch, withTotal } from '../../../../lib/api';
import { storeClock } from '../../../../lib/store-clock';
import { MANAGE_MESSAGES, messageStart, messageTime, SUBSCRIBERS, type MessageDto } from '../../../../lib/messages';
import { currentSession, listQueryFrom } from '../../../../lib/stores';

const COLUMNS = [
  { field: 'email', label: 'messages.column.from', defaultVisible: true },
  // The message is a column rather than something behind a click: the decision
  // "does this need an answer" is made by reading the first line.
  { field: 'body', label: 'messages.column.body', defaultVisible: true, grows: true },
  { field: 'status', label: 'messages.column.status', defaultVisible: true },
  { field: 'createdAt', label: 'messages.column.received', defaultVisible: true },
];

const SUBSCRIBER_COLUMNS = [
  { field: 'email', label: 'subscribers.column.address', defaultVisible: true },
  { field: 'createdAt', label: 'subscribers.column.since', defaultVisible: true },
  { field: 'sourcePath', label: 'subscribers.column.page', defaultVisible: true },
];

/**
 * Unread ones apart, and spam kept rather than hidden away.
 *
 * A merchant who thinks something was wrongly marked spam needs somewhere to
 * look, so marking one is not the same as deleting it.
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
    id: 'all',
    entity: 'ContactMessage',
    name: 'messages.views.all',
    query: '',
    sort: { field: 'createdAt', direction: 'desc' },
    columns: [],
    shared: true,
    position: 0,
  },
  {
    id: 'new',
    entity: 'ContactMessage',
    name: 'messages.status.new',
    query: 'status:new',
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
  {
    id: SUBSCRIBERS,
    entity: 'ContactMessage',
    name: 'subscribers.title',
    query: '',
    sort: { field: 'createdAt', direction: 'desc' },
    columns: [],
    shared: true,
    position: 3,
  },
];

/** Costs its own line and never the list. */
async function lastExport(): Promise<{ at: string; by: string | null } | null> {
  try {
    const path = '/storefront/contact-messages/subscribers/last-export';
    return (await apiFetch<{ lastExport: { at: string; by: string | null } | null }>(path)).data.lastExport;
  } catch {
    return null;
  }
}

export default adminScreen('/store/:handle/messages', async function MessagesPage({
  params,
  searchParams,
}: {
  params: Promise<{ handle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { handle } = await params;
  const asked = await searchParams;
  const query = listQueryFrom(asked, VIEWS);
  const subscribers = query.get('savedViewId') === SUBSCRIBERS;
  // Whatever else was typed, a tab shows its own kind and never the other.
  query.set('query', `${query.get('query') ?? ''} status:${subscribers ? '' : '!'}subscribed`.trim());

  try {
    const [response, clock, exported, session] = await Promise.all([
      apiFetch<MessageDto[]>(withSearch('/storefront/contact-messages', withTotal(query))),
      storeClock(),
      subscribers ? lastExport() : null,
      currentSession(),
    ]);

    // The store's own filter values (**B40-008**). A failure here costs the
    // chooser, not the list.
    const facets = await facetsFor('/storefront/contact-messages');
    const statuses = facets.status?.filter((value) => value !== 'subscribed');

    const connection = {
      // `EntityList` prints a value as it is given: the whole message, and a
      // date as the wire wrote it.
      nodes: response.data.map((message) => ({
        ...message,
        body: messageStart(message.body),
        createdAt: messageTime(message.createdAt, clock),
      })),
      totalCount: response.meta.pagination?.totalCount,
      pageInfo: response.meta.pagination ?? {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
    } satisfies Connection<{ id: string } & Record<string, unknown>>;

    if (subscribers) {
      return (
        <SubscribersNote
          failed={asked.export === 'failed'}
          exported={exported ? { at: messageTime(exported.at, clock, true), by: exported.by } : null}
        >
          <EntityList
            title="messages.title"
            handle={handle}
            urlSegment="messages"
            resourceName={{ singular: 'subscribers.singular', plural: 'subscribers.plural' }}
            columns={SUBSCRIBER_COLUMNS}
            connection={connection}
            views={VIEWS}
            secondaryActions={
              session?.permissions.includes(MANAGE_MESSAGES)
                ? [{ label: 'subscribers.export', href: 'messages/export', download: true }]
                : []
            }
          />
        </SubscribersNote>
      );
    }

    return (
      <EntityList
        title="messages.title"
        handle={handle}
        urlSegment="messages"
        resourceName={{ singular: 'messages.singular', plural: 'messages.plural' }}
        columns={COLUMNS}
        filters={FILTERS}
        facets={statuses ? { ...facets, status: statuses } : facets}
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
});
