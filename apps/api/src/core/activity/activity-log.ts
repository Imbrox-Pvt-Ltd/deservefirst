/**
 * Core · activity/activity-log.ts
 * The store's activity log: every record's own history, read as one list.
 *
 * Nothing is written for it. A record's history is kept beside the record, and
 * this reads the newest of each and lays them together, so the log and the
 * history on a page can never tell two stories.
 *
 * What it gives is closed: who, when, which kind of thing was done to what, and
 * the names of the fields. The sentence and the values in the history are left
 * where they are, because people type customers' details and secrets into both.
 * Layer: core.
 */

import type {
  ActivityAction,
  ActivityActorType,
  ActivityEntry,
  ActivityKind,
  ActivityPage,
} from '@deservefirst/contracts';

import { and, as, col, compare, decodeCursor, encodeCursor, or, type Condition, type Query } from '../query';
import { requireStoreContext } from '../tenant-context';

/** One kind of record and where its history lies. */
export interface ActivitySource {
  readonly kind: ActivityKind;
  /** The record's table. Its history is `{table}_timeline`. */
  readonly table: string;
  /** The columns a record is named by: the first that is not empty is shown. */
  readonly titles: readonly string[];
  /** The store's own row, which has no `store_id` because it is the store. */
  readonly isStore?: boolean;
}

export interface ActivityQuestion {
  /** The sources this person may read. The caller decides. */
  readonly sources: readonly ActivitySource[];
  readonly kind?: ActivityKind;
  /** An entry's cursor: older than it, or newer. */
  readonly after?: string;
  readonly before?: string;
  readonly limit: number;
}

interface Row extends Record<string, unknown> {
  id: string;
  owner_id: string;
  actor_id: string | null;
  message: string;
  changes: unknown;
  created_at: Date | string;
}

interface Found {
  readonly source: ActivitySource;
  readonly row: Row;
  readonly at: Date;
}

/** Read together at once, so that one screen does not hold every connection. */
const AT_ONCE = 4;
const MOST_FIELDS = 40;
/** A name of a field, and no sentence: `title`, `address.city`, `custom.sub_title`. */
const FIELD_NAME = /^[\w.:-]{1,120}$/;

/**
 * Which kind of thing a history sentence tells of. The first that fits.
 *
 * What stands in quotes is a title somebody typed and says nothing about what
 * was done: a page called "How to get deleted" was not.
 */
const ACTIONS: readonly (readonly [RegExp, ActivityAction])[] = [
  [/\b(erased|destroyed)\b/, 'erased'],
  [/\bduplicated\b/, 'duplicated'],
  [/\brestored\b/, 'restored'],
  [/\b(unpublished|hidden)\b/, 'unpublished'],
  [/\b(published|made visible)\b/, 'published'],
  [/\bunarchived\b/, 'restored'],
  [/\barchived\b/, 'archived'],
  [/\bdeleted\b/, 'deleted'],
  [/\bexported\b/, 'exported'],
  [/\bcancelled\b/, 'cancelled'],
  [/\bshipped\b/, 'shipped'],
  [/\breceived\b/, 'received'],
  [/\bsubmitted\b/, 'submitted'],
  [/\bcreated\b/, 'created'],
];

export function activityActionOf(message: string): ActivityAction {
  // It names two titles, with the act between them.
  if (/["”] duplicated from ["“]/.test(message)) return 'duplicated';
  const [from, to] = [message.search(/["“]/), Math.max(message.lastIndexOf('"'), message.lastIndexOf('”'))];
  const said = (from >= 0 && to > from ? `${message.slice(0, from)} ${message.slice(to + 1)}` : message).toLowerCase();
  return ACTIONS.find(([pattern]) => pattern.test(said))?.[1] ?? 'updated';
}

export function changedFields(stored: unknown): readonly string[] {
  let changes: unknown = stored;
  if (typeof stored === 'string') {
    try {
      changes = JSON.parse(stored);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(changes)) return [];
  const names = changes.flatMap((change: { field?: unknown } | null) =>
    typeof change?.field === 'string' && FIELD_NAME.test(change.field) ? [change.field] : [],
  );
  return [...new Set(names)].slice(0, MOST_FIELDS);
}

/** Newest first, and by id where two were written in the same moment. */
const newestFirst = (a: Found, b: Found): number =>
  b.at.getTime() - a.at.getTime() || (a.row.id < b.row.id ? 1 : a.row.id > b.row.id ? -1 : 0);

const cursorOf = ({ at, row }: Found): string => encodeCursor(at, row.id);

/** Null for one that is not ours, which then means the start of the list. */
function placeOf(cursor: string | undefined): { readonly at: Date; readonly id: string } | null {
  if (!cursor) return null;
  try {
    const { value, id } = decodeCursor(cursor);
    const at = new Date(String(value));
    return Number.isNaN(at.getTime()) || typeof id !== 'string' ? null : { at, id };
  } catch {
    return null;
  }
}

export class ActivityLog {
  constructor(private readonly query: Query) {}

  async page({ sources, kind, after, before, limit }: ActivityQuestion): Promise<ActivityPage> {
    const kinds = sources.map((source) => source.kind);
    const wanted = kind ? sources.filter((source) => source.kind === kind) : sources;
    const newerThan = placeOf(before);
    const olderThan = newerThan ? null : placeOf(after);

    const found: Found[] = [];
    for (let from = 0; from < wanted.length; from += AT_ONCE) {
      const read = wanted.slice(from, from + AT_ONCE).map((source) => this.newest(source, limit + 1, olderThan, newerThan));
      found.push(...(await Promise.all(read)).flat());
    }
    found.sort(newestFirst);
    // Towards the newer end the rows nearest the cursor are wanted, which are the last.
    const shown = newerThan ? found.slice(-limit) : found.slice(0, limit);
    const more = found.length > shown.length;

    return {
      entries: await this.told(shown),
      kinds,
      newer: shown[0] && (newerThan ? more : olderThan !== null) ? cursorOf(shown[0]) : null,
      older: shown.length > 0 && (newerThan ? true : more) ? cursorOf(shown.at(-1)!) : null,
    };
  }

  private async newest(
    { kind, table, titles, isStore }: ActivitySource,
    limit: number,
    olderThan: ReturnType<typeof placeOf>,
    newerThan: ReturnType<typeof placeOf>,
  ): Promise<readonly Found[]> {
    const storeId = requireStoreContext('activity.log').storeId as string;
    const place = olderThan ?? newerThan;
    const way = olderThan ? '<' : '>';
    const query = this.query
      .table<Row>(`${table}_timeline`, { scope: 'none' })
      .select('id', 'owner_id', 'actor_id', 'message', 'changes', 'created_at')
      .where('store_id', storeId)
      // A note somebody wrote on a record is a message, not something they did.
      .where('kind', '<>', 'comment')
      .orderBy('created_at', newerThan ? 'ASC' : 'DESC')
      .orderBy('id', newerThan ? 'ASC' : 'DESC')
      .limit(limit);
    if (isStore) query.where('owner_id', storeId);
    if (place) query.whereCondition(beyond(way, place));
    const source = { kind, table, titles, isStore };
    return (await query.get()).map((row) => ({ source, row, at: new Date(row.created_at) }));
  }

  private async told(found: readonly Found[]): Promise<readonly ActivityEntry[]> {
    if (found.length === 0) return [];
    const [actors, records] = await Promise.all([
      this.members([...new Set(found.flatMap(({ row }) => (row.actor_id ? [String(row.actor_id)] : [])))]),
      this.records(found),
    ]);
    return found.map(({ source, row, at }) => {
      const actor = row.actor_id ? (actors.get(String(row.actor_id)) ?? null) : null;
      const actorType: ActivityActorType = !row.actor_id ? 'system' : actors.has(String(row.actor_id)) ? 'staff' : 'other';
      const record = records.get(`${source.kind} ${row.owner_id}`);
      return {
        id: String(row.id),
        at: at.toISOString(),
        actor,
        actorType,
        action: activityActionOf(String(row.message)),
        resource: {
          kind: source.kind,
          id: String(row.owner_id),
          title: record?.title ?? null,
          exists: record?.exists ?? false,
        },
        changed: changedFields(row.changes),
      };
    });
  }

  /** Names of those who have, or had, a seat in this organization. Nobody else's is given. */
  private async members(ids: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    const { organizationId, accessType } = requireStoreContext('activity.actors');
    // Somebody without a name is their address, which is not for a partner.
    const unnamed = (row: Record<string, unknown>) => (accessType === 'partner' ? null : String(row.email));
    if (ids.length === 0 || !organizationId) return new Map();
    const rows = await this.query
      .table<Record<string, unknown>>('users', { scope: 'none', alias: 'u' })
      .distinct()
      .select(
        as(col('u.id'), 'id'), as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'), as(col('u.last_name'), 'last_name'),
      )
      .join('memberships', compare(col('m.user_id'), '=', col('u.id')), 'm')
      .where('m.organization_id', organizationId as string)
      .whereIn('u.id', [...ids])
      .get();
    return new Map(
      rows.map((row) => [
        String(row.id),
        [row.first_name, row.last_name].filter(Boolean).join(' ').trim() || unnamed(row),
      ]),
    );
  }

  /** What each record is called now, the deleted ones too. */
  private async records(found: readonly Found[]) {
    const storeId = requireStoreContext('activity.records').storeId as string;
    const bySource = new Map<ActivitySource['kind'], { source: ActivitySource; ids: Set<string> }>();
    for (const { source, row } of found) {
      const held = bySource.get(source.kind) ?? { source, ids: new Set<string>() };
      held.ids.add(String(row.owner_id));
      bySource.set(source.kind, held);
    }
    const told = new Map<string, { readonly title: string | null; readonly exists: boolean }>();
    for (const { source, ids } of bySource.values()) {
      const query = this.query
        .table<Record<string, unknown>>(source.table, { scope: 'none' })
        .select('id', 'deleted_at', ...source.titles)
        .where(source.isStore ? 'id' : 'store_id', storeId)
        .whereIn('id', [...ids]);
      for (const row of await query.get()) {
        const title = source.titles.map((column) => row[column]).find(Boolean);
        told.set(`${source.kind} ${String(row.id)}`, {
          title: title ? String(title) : null,
          exists: row.deleted_at === null,
        });
      }
    }
    return told;
  }
}

const beyond = (way: '<' | '>', { at, id }: { readonly at: Date; readonly id: string }): Condition =>
  or(
    compare(col('created_at'), way, at),
    and(compare(col('created_at'), '=', at), compare(col('id'), way, id)),
  );
