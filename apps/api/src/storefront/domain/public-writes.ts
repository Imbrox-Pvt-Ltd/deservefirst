/**
 * Storefront · domain/public-writes.ts
 * Which writes can change a page a visitor sees.
 *
 * Every one of them, unless its table is named here. That is the safe way
 * round: a table added next year clears the pages it might appear on without
 * anybody remembering to say so, and forgetting costs a render rather than a
 * page that stays wrong for a minute.
 *
 * What is named is written often, by visitors or by the platform itself, and
 * would otherwise empty a busy shop's cache all day.
 * Layer: domain (pure).
 */

/** Tables no shared page shows, each with why. */
export const NEVER_ON_A_SHARED_PAGE: Readonly<Record<string, string>> = {
  sessions: 'who is signed in to the admin',
  login_flows: 'a sign-in under way',
  verification_tokens: 'an emailed link',
  mail_messages: 'an email waiting to go, written again at every try',
  users: 'an account; a post keeps the name of its author itself',
  memberships: 'who works where',
  role_assignments: 'who may do what',
  app_request_logs: 'a log',
  app_authorization_codes: 'an app sign-in under way',
  app_tokens: 'a credential',
  app_automation_tokens: 'a credential, marked each time it is used',
  webhook_subscriptions: 'where notices are sent, and how often that failed',
  operator_actions: 'an audit log',
  webhook_deliveries: 'a delivery log',
  page_revisions: 'an earlier version; restoring one writes the page',
  blog_post_revisions: 'an earlier version; restoring one writes the post',
  metaobject_entry_revisions: 'an earlier version; restoring one writes the entry',
  content_field_values: 'worked out from a record, whose own write is the news',
  content_references: 'worked out from a record, whose own write is the news',
  content_imports: 'an import’s progress; the entries it writes are the news',
  content_import_rows: 'what an import did, kept so it can be undone',
  content_index_runs: 'how far an index is built; no page prints it',
  content_address_moves: 'how far a move is; the redirects it writes are the news',
  theme_drafts: 'unsaved edits, shown only in a preview, which is never kept',
  contact_messages: 'read by the merchant only',
  store_notifications: 'the words of an email',
  store_notification_recipients: 'who is emailed',
  store_email_confirmations: 'an emailed link',
  requests: 'one visitor\u2019s cart or quote; a page showing one is never kept',
  request_lines: 'one visitor\u2019s cart or quote; a page showing one is never kept',
  checkouts: 'one visitor\u2019s checkout, never kept',
  checkout_lines: 'one visitor\u2019s checkout, never kept',
  payment_sessions: 'one visitor\u2019s payment, never kept',
  orders: 'one customer\u2019s order; the stock it takes is written apart',
  order_lines: 'one customer\u2019s order; the stock it takes is written apart',
  customers: 'one customer\u2019s record',
};

/** Satellites of any entity that only the admin reads. */
const ADMIN_SATELLITE = /_(?:timeline|saved_views)$/;

/**
 * Written by any stranger who posts a comment, most of them held for review.
 * Only a comment appearing or disappearing changes a page, and both are
 * announced; the wiring clears on these events and the test holds it to them.
 */
export const CLEARED_BY_EVENT: Readonly<Record<string, readonly string[]>> = {
  blog_comments: ['content.comment.published', 'content.comment.hidden'],
};

export function changesPublicPages(table: string | null): boolean {
  if (table === null) return true;
  return (
    !Object.hasOwn(NEVER_ON_A_SHARED_PAGE, table) &&
    !Object.hasOwn(CLEARED_BY_EVENT, table) &&
    !ADMIN_SATELLITE.test(table)
  );
}

export interface PublicWrite {
  readonly table: string | null;
  readonly inserts: boolean;
  readonly parameters: readonly unknown[];
}

/**
 * Whose pages a write may have changed: these stores, everyone, or nobody.
 *
 * The store asking and every store the statement names, because an operator
 * and a job both write to stores they are not standing in. A new row that
 * names no store this process serves changes no page it holds; a change or a
 * removal that names none could be anybody's.
 */
export function storesChangedBy(
  write: PublicWrite,
  current: string | null,
  isServed: (storeId: string) => boolean,
): readonly string[] | 'all' {
  if (!changesPublicPages(write.table)) return [];
  const platformWide = write.table === null || write.table.startsWith('platform_');
  if (platformWide) return 'all';

  const named = new Set<string>(current === null ? [] : [current]);
  for (const value of write.parameters) {
    if (typeof value === 'string' && isServed(value)) named.add(value);
  }
  return named.size === 0 && !write.inserts ? 'all' : [...named];
}
