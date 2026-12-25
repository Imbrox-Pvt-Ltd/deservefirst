/**
 * Storefront · infrastructure/subscribers.ts
 * The addresses people left in a theme's sign-up form, as a file.
 *
 * Read a page at a time while it is being sent, so a list of any length costs
 * the same memory. Each reading is made in the store it was asked for: the
 * file is still being written long after the request's own scope has ended.
 *
 * Every export is written in the store's history before the first address goes
 * out, and without a record there is no file.
 * Layer: infrastructure.
 */

import { fullName, type RequestContext } from '@deservefirst/contracts';

import { csvCell, type ToolkitPorts } from '../../core/entity-toolkit';
import { and, as, col, compare, or, type Query } from '../../core/query';
import { withRequestContext } from '../../core/tenant-context';

const PAGE = 500;
/** The history's own words for it, and how the last one is found again. */
const EXPORTED = 'Exported the list of subscribers';

const HEADINGS = {
  en: ['Email', 'Subscribed (UTC)', 'Page'],
  fr: ['Adresse e-mail', 'Inscription (UTC)', 'Page'],
} as const;

interface SubscriberRow extends Record<string, unknown> {
  id: string;
  email: string;
  source_path: string | null;
  created_at: Date | string;
}

export interface LastExport {
  readonly at: string;
  /** Null when it was an app, or somebody since removed. */
  readonly by: string | null;
}

export class SqlSubscribers {
  constructor(
    private readonly query: Query,
    /** Writes in the store's own history. */
    private readonly history: Pick<ToolkitPorts, 'recordTimeline'>,
  ) {}

  /** A partner is told a name, and no colleague's address. */
  async lastExport(storeId: string, forPartner = false): Promise<LastExport | null> {
    const row = await this.query
      // The store's own record is not one of a store's rows, so nor is its history.
      .table('stores_timeline', { scope: 'none', alias: 't' })
      .select(
        as(col('t.created_at'), 'at'), as(col('u.email'), 'by'),
        as(col('u.first_name'), 'first_name'), as(col('u.last_name'), 'last_name'),
      )
      .leftJoin('users', compare(col('u.id'), '=', col('t.actor_id')), 'u')
      .where('t.store_id', storeId)
      .where('t.owner_id', storeId)
      .where('t.kind', 'system')
      .where('t.message', EXPORTED)
      .orderBy('t.created_at', 'DESC')
      .first();
    if (!row) return null;
    const by = forPartner ? fullName({ firstName: row.first_name, lastName: row.last_name }) : row.by;
    return { at: new Date(row.at as string).toISOString(), by: by ? String(by) : null };
  }

  /** The file, in pieces. Refused before the first one if it cannot be recorded. */
  async export(context: RequestContext, language: 'en' | 'fr'): Promise<AsyncIterable<string>> {
    await this.history.recordTimeline({
      ownerId: context.storeId as string,
      kind: 'system',
      message: EXPORTED,
      changes: [],
    });
    return this.lines(context, HEADINGS[language]);
  }

  private async *lines(context: RequestContext, headings: readonly string[]): AsyncGenerator<string> {
    // The mark tells a spreadsheet the file is UTF-8.
    yield `\uFEFF${headings.map(csvCell).join(',')}\r\n`;
    for (let last: SubscriberRow | null = null; ; ) {
      const rows: SubscriberRow[] = await withRequestContext(context, () => this.after(last));
      if (rows.length === 0) return;
      yield rows
        .map((row) =>
          [row.email, new Date(row.created_at).toISOString(), row.source_path ?? ''].map(csvCell).join(','),
        )
        .join('\r\n')
        .concat('\r\n');
      if (rows.length < PAGE) return;
      last = rows.at(-1)!;
    }
  }

  private after(last: SubscriberRow | null): Promise<SubscriberRow[]> {
    const page = this.query
      .table<SubscriberRow>('contact_messages')
      .select('id', 'email', 'source_path', 'created_at')
      .where('status', 'subscribed')
      .whereNull('deleted_at')
      .orderBy('created_at')
      .orderBy('id')
      .limit(PAGE);
    if (last) {
      const at = new Date(last.created_at);
      page.whereCondition(
        or(
          compare(col('created_at'), '>', at),
          and(compare(col('created_at'), '=', at), compare(col('id'), '>', last.id)),
        ),
      );
    }
    return page.get();
  }
}
