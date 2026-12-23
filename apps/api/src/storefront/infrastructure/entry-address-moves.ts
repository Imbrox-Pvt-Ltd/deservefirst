/**
 * Storefront · infrastructure/entry-address-moves.ts
 * Keeps old addresses of entries working after an entry or its type is renamed.
 *
 * One entry is one rule or a few. A type may have thousands of entries, so its
 * rename is written down first and worked off in batches: the first while the
 * merchant waits, the rest by a job. Each batch and how far it got are stored
 * together, so a restart carries on where the last one ended.
 *
 * Like posts and blogs, this hears of a rename from an event, and every
 * statement is scoped to the store the envelope names.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { contentTypePath, entryPath } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { now, Query } from '../../core/query';
import { pathMoves, type AddressMove } from '../domain/blog-moves';
import { MAX_REDIRECT_PATH } from '../domain/redirects';
import { recordMoves } from './sql-redirects';

interface Row extends Record<string, unknown> {}

const BATCH = 500;
/** How long one run of the job may keep a store's turn. */
const TURN_MS = 20_000;

type ByLocale = Readonly<Record<string, string>>;

export class EntryAddressMoves {
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    /** Every published language except the default, whose address has no prefix. */
    private readonly otherLocales: (storeId: string) => Promise<readonly string[]>,
    private readonly batch = BATCH,
  ) {
    this.query = new Query(executor, dialect, {
      storeScopedTables: [
        'content_address_moves', 'metaobject_definitions', 'metaobject_entries', 'metaobject_entries_translations', 'url_redirects',
      ],
    });
  }

  /** An entry was saved. Does nothing unless its address moved and somebody could have had it. */
  async entryUpdated(storeId: string | null | undefined, payload: unknown): Promise<number> {
    const { entryId, definitionId, handle, previousHandle, address, hasPages, createRedirect } = asRecord(payload);
    if (!storeId || typeof previousHandle !== 'string' || previousHandle === handle) return 0;
    if (createRedirect === false || hasPages !== true || typeof address !== 'string') return 0;

    const store = this.query.forStore(storeId);
    const entry = await store
      .table<Row>('metaobject_entries')
      .select('handle')
      .where('id', String(entryId))
      .whereNotNull('published_at')
      .where('published_at', '<=', new Date())
      .whereNull('deleted_at')
      .first();
    if (!entry) return 0;

    const translated = (await this.handlesOf(store, [String(entryId)])).get(String(entryId)) ?? {};
    const locales = await this.otherLocales(storeId);
    // A type still being moved has not reached this entry yet, and will only know its new handle.
    const waiting = await store
      .table<Row>('content_address_moves')
      .select('from_address')
      .where('definition_id', String(definitionId))
      .whereNull('finished_at')
      .get();
    const now_ = { address, handle: String(entry.handle), translated };
    return this.record(
      store,
      [address, ...waiting.map((move) => String(move.from_address))].flatMap((from) =>
        entryMoves({ address: from, handle: previousHandle, translated }, now_, locales),
      ),
    );
  }

  /** A type was saved. Its list is redirected at once, its entries from here on. */
  async typeUpdated(storeId: string | null | undefined, payload: unknown): Promise<number> {
    const { definitionId, address, previousAddress, hadPages, hasPages, createRedirects } = asRecord(payload);
    if (!storeId || typeof address !== 'string' || typeof previousAddress !== 'string' || address === previousAddress) return 0;
    if (hadPages !== true || hasPages !== true || createRedirects === false) return 0;

    const store = this.query.forStore(storeId);
    const id = randomUUID();
    await store.table('content_address_moves').insert([
      {
        id,
        definition_id: String(definitionId),
        from_address: previousAddress,
        to_address: address,
        last_entry_id: null,
        done_rows: 0,
        finished_at: null,
        created_at: now(),
      },
    ]);
    const listed = await this.record(store, [{ from: contentTypePath(previousAddress), to: contentTypePath(address) }]);
    return listed + (await this.work(storeId, 1));
  }

  /** Carries on with this store's unfinished moves, the oldest first. */
  async work(storeId: string, batches = Infinity): Promise<number> {
    const until = Date.now() + TURN_MS;
    let written = 0;
    for (let done = 0; done < batches && Date.now() < until; done += 1) {
      const step = await this.step(storeId);
      if (step === null) break;
      written += step;
    }
    return written;
  }

  /** One batch: how many rules it wrote, or null when nothing is left or somebody else is at it. */
  private async step(storeId: string): Promise<number | null> {
    const store = this.query.forStore(storeId);
    const move = await store
      .table<Row>('content_address_moves')
      .whereNull('finished_at')
      .orderBy('created_at', 'ASC')
      .orderBy('id', 'ASC')
      .first();
    if (!move) return null;

    const after = move.last_entry_id === null ? '' : String(move.last_entry_id);
    /** Every entry that has been public, not only what is now: links to it are out there. */
    const entries = await store
      .table<Row>('metaobject_entries')
      .select('id', 'handle')
      .where('definition_id', String(move.definition_id))
      .where('id', '>', after)
      .whereNotNull('published_at')
      .where('published_at', '<=', new Date())
      .whereNull('deleted_at')
      .orderBy('id', 'ASC')
      .limit(this.batch)
      .get();
    const handles = await this.handlesOf(store, entries.map(({ id }) => String(id)));
    const locales = await this.otherLocales(storeId);
    const moves = entries.flatMap(({ id, handle }) => {
      const named = { handle: String(handle), translated: handles.get(String(id)) ?? {} };
      return entryMoves({ address: String(move.from_address), ...named }, { address: String(move.to_address), ...named }, locales);
    });

    return store.transaction(async (tx) => {
      // The claim: whoever else read the same row changes nothing and stops.
      const claim = tx.table('content_address_moves').where('id', String(move.id)).whereNull('finished_at');
      const claimed = await (after === '' ? claim.whereNull('last_entry_id') : claim.where('last_entry_id', after)).update({
        last_entry_id: entries.length > 0 ? String(entries.at(-1)!.id) : after || null,
        done_rows: Number(move.done_rows ?? 0) + entries.length,
        finished_at: entries.length < this.batch ? new Date() : null,
      });
      return claimed === 0 ? null : this.record(tx, moves);
    });
  }

  private async record(query: Query, all: readonly AddressMove[]): Promise<number> {
    // Losing the one rule too long for its column is better than losing them all.
    const moves = all.filter(({ from, to }) => from.length <= MAX_REDIRECT_PATH && to.length <= MAX_REDIRECT_PATH);
    await recordMoves(query, moves);
    return moves.length;
  }

  private async handlesOf(query: Query, ids: readonly string[]): Promise<ReadonlyMap<string, ByLocale>> {
    if (ids.length === 0) return new Map();
    const rows = await query
      .table<Row>('metaobject_entries_translations')
      .select('owner_id', 'locale', 'value')
      .whereIn('owner_id', [...ids])
      .where('field', 'handle')
      .where('status', 'published')
      .get();
    const found = new Map<string, Record<string, string>>();
    for (const row of rows) {
      const value = String(row.value ?? '').trim();
      if (value === '') continue;
      const owner = String(row.owner_id);
      found.set(owner, { ...found.get(owner), [String(row.locale)]: value });
    }
    return found;
  }
}

interface EntryPlace {
  readonly address: string;
  readonly handle: string;
  readonly translated: ByLocale;
}

/** The address of a type is the same in every language; an entry's handle may not be. */
const entryMoves = (before: EntryPlace, after: EntryPlace, locales: readonly string[]): readonly AddressMove[] => {
  const pathOf = (place: EntryPlace) => (locale: string | null) =>
    entryPath(place.address, (locale === null ? undefined : place.translated[locale]) ?? place.handle);
  return pathMoves(pathOf(before), pathOf(after), locales);
};

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
