/**
 * Core · platform-state/module-state.service.ts
 * Who may turn a module on, and who may turn it off.
 *
 * Two levels, and the order between them is the point:
 *
 *   platform release  →  store toggle  →  (plan entitlement)
 *
 * The platform's decision is FIRST and absolute. A module is released `public`,
 * to `selected` stores on an allow-list, or it is `off` — and `off` takes it
 * away from every store, with no allow-list and no store setting able to put it
 * back. That is what makes it usable as an incident control: turning a broken
 * module off has to be one action with no exceptions, not one action per tenant
 * that a tenant can then undo.
 *
 * A store's toggle only narrows what the platform already permits (§5.2). The
 * asymmetry is deliberate: "on" is a request, "off" is a guarantee.
 *
 * An absent row means nobody has decided, and then the module's own manifest
 * answers: `public` for what the platform and a plain website need, `off` for
 * everything else, including a module nobody here has heard of. Deploying code
 * and giving it to every store are two decisions, and this is the second one.
 * The operator's list says which modules are still waiting for it, so a release
 * is something to look up and not a scavenger hunt.
 *
 * Both levels are cached, because every authorised request asks. The caches are
 * dropped on write, never left to expire.
 * Layer: core.
 */

import { randomUUID } from 'node:crypto';

import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type Connection,
  type StoreId,
} from '@deservefirst/contracts';

import type { CacheService } from '../cache/cache.service';
import type { QueryExecutor } from '../list-engine';
import { decodeCursor, encodeCursor, type CursorPosition } from '../list-engine/cursor';
import type { SqlDialect } from '../list-engine/dialect';
import { Query, and, as, col, compare, contains, count, or } from '../query';
import {
  ModuleStateError,
  covers,
  isReleaseState,
  isSwitchable,
  notSwitchableBecause,
  type Release,
  type ReleaseState,
} from './module-release';

export type ModuleAvailability =
  | { readonly available: true }
  | { readonly available: false; readonly blockedBy: 'platform' | 'store'; readonly reason: string };

export interface ModuleStateOptions {
  readonly executor: QueryExecutor;
  readonly dialect: SqlDialect;
  readonly cache: CacheService;
  /** Modules the registry actually loaded, so an unknown id is not silently "on". */
  readonly known: () => readonly string[];
  /** What a module is before anybody decided, from its manifest. Absent is `off`. */
  readonly initial?: (moduleId: string) => ReleaseState | undefined;
  /** The modules one module cannot work without, from its manifest. */
  readonly requires?: (moduleId: string) => readonly string[];
}

export interface ModuleRelease {
  readonly moduleId: string;
  readonly releaseState: ReleaseState;
  /** False while the state is only the module's starting one. */
  readonly decided: boolean;
  /** Advances on every change to the state or the stores; 0 before the first. */
  readonly version: number;
  /** Why it is in this state — or, when `switchable` is false, why it cannot leave it. */
  readonly reason: string | null;
  /** Stores on the allow-list, whatever the state — it survives a switch. */
  readonly storeCount: number;
  readonly switchable: boolean;
  readonly dependsOn: readonly string[];
  readonly requiredBy: readonly string[];
  /** Kept for callers written before release states: true unless `off`. */
  readonly enabled: boolean;
  readonly disabledReason: string | null;
}

export interface StoreModuleRelease extends ModuleRelease {
  /** On the allow-list, whatever the state: a list can be prepared before a release. */
  readonly listed: boolean;
}

export interface ReleasedStore {
  readonly storeId: string;
  readonly name: string;
  readonly handle: string;
  readonly organizationName: string | null;
}

/** One recorded change, as the operator's history shows it. */
export interface ReleaseHistoryEntry {
  readonly id: string;
  readonly at: string;
  readonly actorName: string;
  readonly action: 'state' | 'stores';
  /** Release states; null for a change to the stores. */
  readonly from: ReleaseState | null;
  readonly to: ReleaseState | null;
  readonly reason: string | null;
  readonly storesAdded: number;
  readonly storesRemoved: number;
}

/** Who asked, and why — what the audit entry needs. */
export interface ReleaseChange {
  readonly reason?: string | null;
  readonly actorId?: string | null;
  /** The version the change was decided on. Refused if the module moved since. */
  readonly expectedVersion?: number | undefined;
}

const PLATFORM_TABLE = 'platform_module_states';
const GRANT_TABLE = 'platform_module_stores';
const STORE_TABLE = 'store_module_states';
const AUDIT_TABLE = 'platform_module_states_timeline';

/** The timeline asks for a store and a platform decision has none. No store id is a bare word. */
const AUDIT_STORE = 'platform';

/** The row every release change locks. `platform` has no switch, so nothing else writes it. */
const RELEASE_LOCK = 'platform';

const PLATFORM_CACHE_TAG = 'platform:module-states';
const grantHandle = (moduleId: string, storeId: string) => `${moduleId}:${storeId}`;
const storeCacheTag = (storeId: string) => `store:${storeId}:module-access`;
/**
 * Short, because dropping the cache on write only reaches THIS process. The
 * terminal kill switch writes the table from another one, and this is the
 * longest it waits. A busy store still reads once per window, not per request.
 */
const CACHE_TTL_SECONDS = 5;

/** Bounds one allow-list edit, so one request cannot build an unbounded IN list. */
const MAX_STORES_PER_CHANGE = 500;

const NO_REASON = 'No reason recorded.';

interface StateRow extends Record<string, unknown> {
  handle: string;
  enabled: number | boolean | null;
  release_state?: string | null;
  reason: string | null;
  version?: number | string;
  deleted_at?: Date | string | null;
}

interface PlatformState {
  /** Null while the row only carries a version and nobody has decided. */
  readonly state: ReleaseState | null;
  readonly reason: string | null;
  readonly version: number;
}

/** What one store has been granted, and what it has turned off for itself. */
interface StoreAccess {
  readonly granted: readonly string[];
  readonly disabled: readonly string[];
}

/**
 * The state a row records.
 *
 * `release_state` is null on a row written before it existed, and on one the
 * terminal kill switch writes, which knows only on and off. Both mean what
 * `enabled` says. A value nobody recognises is off: guessing "available" about
 * a decision this code cannot read is the wrong way to be wrong.
 *
 * With neither column set there is no decision at all: the row is there to
 * carry a version, because the stores can be chosen before the state is.
 */
function stateOf(row: StateRow): ReleaseState | null {
  if (row.deleted_at) return null;
  if (row.release_state === null || row.release_state === undefined) {
    if (row.enabled === null || row.enabled === undefined) return null;
    return Number(row.enabled) ? 'public' : 'off';
  }
  return isReleaseState(row.release_state) ? row.release_state : 'off';
}

const RANK: Readonly<Record<ReleaseState, number>> = { off: 0, selected: 1, public: 2 };

export class ModuleStateService {
  constructor(private readonly options: ModuleStateOptions) {}

  /**
   * The adapter. Only the store's own toggles are tenant rows; the release
   * tables are the operator's and belong to no store, so reads of those say
   * `scope: 'none'` out loud.
   */
  private query(): Query {
    return new Query(this.options.executor, this.options.dialect, {
      storeScopedTables: [STORE_TABLE],
    });
  }

  // --- the cached reads every request makes ---------------------------------

  private async platformStates(): Promise<ReadonlyMap<string, PlatformState>> {
    const entries = await this.options.cache.wrap<[string, PlatformState][]>(
      this.options.cache.platformKey('module-states'),
      { ttlSeconds: CACHE_TTL_SECONDS, tags: [PLATFORM_CACHE_TAG] },
      async () => [...(await this.readStates(this.query()))],
    );
    return new Map(entries);
  }

  /**
   * One store's side of the decision, for every module at once.
   *
   * One entry per store rather than one per module: a request asks about its
   * own module, a navigation asks about all of them, and both are then the same
   * cache hit.
   */
  private async storeAccess(storeId: StoreId): Promise<StoreAccess> {
    return this.options.cache.wrap<StoreAccess>(
      this.options.cache.keyFor(storeId, 'module-access'),
      { ttlSeconds: CACHE_TTL_SECONDS, tags: [storeCacheTag(storeId)] },
      async () => {
        const query = this.query();
        const [granted, toggles] = await Promise.all([
          query
            .table<{ module_id: string }>(GRANT_TABLE, { scope: 'none' })
            .select('module_id')
            // By exact key rather than by store: `handle` carries the only index.
            .whereIn('handle', this.options.known().map((id) => grantHandle(id, storeId)))
            .get(),
          query
            .forStore(storeId)
            .table<StateRow>(STORE_TABLE)
            .select('handle', 'enabled')
            .whereNull('deleted_at')
            .get(),
        ]);
        return {
          granted: granted.map((row) => row.module_id),
          disabled: toggles.filter((row) => !Number(row.enabled)).map((row) => row.handle),
        };
      },
    );
  }

  /**
   * False only when the module is `off`.
   *
   * True for `selected` as well: some store has it, so the platform is running
   * it. Whether a PARTICULAR store has it is `isEnabledForStore`.
   */
  async isEnabledPlatformWide(moduleId: string): Promise<boolean> {
    return this.stateIn(await this.platformStates(), moduleId) !== 'off';
  }

  async isEnabledForStore(storeId: StoreId, moduleId: string): Promise<boolean> {
    return (await this.availability(storeId, moduleId)).available;
  }

  /** The full answer, including which level said no — support needs to know. */
  async availability(storeId: StoreId, moduleId: string): Promise<ModuleAvailability> {
    // The platform's decision is checked first and cannot be overridden below.
    const states = await this.platformStates();
    const state = this.stateIn(states, moduleId);
    if (state === 'off') {
      const decision = states.get(moduleId);
      return {
        available: false,
        blockedBy: 'platform',
        reason: decision?.state ? (decision.reason ?? NO_REASON) : 'Not released yet.',
      };
    }

    const store = await this.storeAccess(storeId);
    if (state === 'selected' && !store.granted.includes(moduleId)) {
      return {
        available: false,
        blockedBy: 'platform',
        reason: 'Not released to this store.',
      };
    }
    if (store.disabled.includes(moduleId)) {
      return { available: false, blockedBy: 'store', reason: 'Turned off for this store.' };
    }
    return { available: true };
  }

  /**
   * Which of the loaded modules are usable — for one store, or, with no store,
   * anywhere on the platform. What a menu or a storefront filters by.
   */
  async availableModules(storeId: StoreId | null): Promise<ReadonlySet<string>> {
    const available = new Set<string>();
    for (const moduleId of this.options.known()) {
      const usable =
        storeId === null
          ? await this.isEnabledPlatformWide(moduleId)
          : await this.isEnabledForStore(storeId, moduleId);
      if (usable) available.add(moduleId);
    }
    return available;
  }

  /**
   * What a store that does not exist yet will have: the modules released to
   * everybody. One released to chosen stores is not among them.
   */
  async modulesForNewStores(): Promise<readonly string[]> {
    const states = await this.platformStates();
    return this.options.known().filter((moduleId) => this.stateIn(states, moduleId) === 'public');
  }

  // --- the operator's view --------------------------------------------------

  /** Every loaded module's release, for the platform admin screen. */
  async platformOverview(): Promise<readonly ModuleRelease[]> {
    // Not cached: a version from the cache would be refused as out of date. And
    // before the counts, so a change in between leaves the version behind the
    // data, which is a refusal, and never ahead of it, which is a lost change.
    const states = await this.readStates(this.query());
    const counts = await this.storeCounts();

    return this.options.known().map((moduleId) => {
      const decided = Boolean(states.get(moduleId)?.state);
      const state = this.stateIn(states, moduleId);
      const recorded = states.get(moduleId)?.reason ?? null;
      const reason = state === 'off' && decided ? (recorded ?? NO_REASON) : recorded;
      return {
        moduleId,
        releaseState: state,
        decided,
        version: states.get(moduleId)?.version ?? 0,
        reason: notSwitchableBecause(moduleId) ?? reason,
        storeCount: counts.get(moduleId) ?? 0,
        switchable: isSwitchable(moduleId),
        dependsOn: this.requires(moduleId),
        requiredBy: this.requiredBy(moduleId),
        enabled: state !== 'off',
        disabledReason: state === 'off' ? reason : null,
      };
    });
  }

  /** The same, with whether one store is on each list. */
  async releasesFor(storeId: StoreId): Promise<readonly StoreModuleRelease[]> {
    const releases = await this.platformOverview();
    const rows = await this.query()
      .table<{ module_id: string }>(GRANT_TABLE, { scope: 'none' })
      .select('module_id')
      .whereIn('handle', releases.map((entry) => grantHandle(entry.moduleId, storeId)))
      .get();
    const listed = new Set(rows.map((row) => row.module_id));
    return releases.map((entry) => ({ ...entry, listed: listed.has(entry.moduleId) }));
  }

  private async storeCounts(): Promise<ReadonlyMap<string, number>> {
    const rows = await this.query()
      .table<{ module_id: string; n: number | string }>(GRANT_TABLE, { scope: 'none', alias: 'g' })
      .select('module_id', as(count(), 'n'))
      .join('stores', compare(col('s.id'), '=', col('g.store_id')), 's')
      .whereNull('s.deleted_at')
      .groupBy('module_id')
      .get();
    return new Map(rows.map((row) => [row.module_id, Number(row.n)]));
  }

  /** The allow-list, by name, in cursor pages like every other list. */
  async releasedStores(
    moduleId: string,
    page: { readonly query?: string; readonly after?: string | null; readonly limit?: number } = {},
  ): Promise<Connection<ReleasedStore>> {
    this.assertKnown(moduleId);
    const limit = pageSize(page.limit);
    const position = page.after ? decodeCursor(page.after) : null;
    const text = page.query?.trim();

    const read = this.query()
      .table<{ id: string; name: string; handle: string; organization_name: string | null }>(GRANT_TABLE, { scope: 'none', alias: 'g' })
      .select(as(col('s.id'), 'id'), as(col('s.name'), 'name'), as(col('s.handle'), 'handle'), as(col('o.name'), 'organization_name'))
      .join('stores', compare(col('s.id'), '=', col('g.store_id')), 's')
      .leftJoin('organizations', compare(col('o.id'), '=', col('s.organization_id')), 'o')
      .where('g.module_id', moduleId)
      .whereNull('s.deleted_at');

    if (text) read.whereCondition(or(contains('s.name', text), contains('s.handle', text)));
    if (position && position.sortValue !== null) {
      read.whereCondition(
        or(
          compare(col('s.name'), '>', position.sortValue),
          and(
            compare(col('s.name'), '=', position.sortValue),
            compare(col('s.id'), '>', position.id),
          ),
        ),
      );
    }

    // One more than the page, so "is there a next one" costs no second query.
    const rows = await read.orderBy('s.name').orderBy('s.id').limit(limit + 1).get();
    return pageOf(
      rows,
      limit,
      position !== null,
      (row) => ({ storeId: row.id, name: row.name, handle: row.handle, organizationName: row.organization_name }),
      (row) => ({ sortValue: row.name, id: row.id }),
    );
  }

  /** What was done to a module, newest first: the audit rows, read back. */
  async history(
    moduleId: string,
    page: { readonly after?: string | null; readonly limit?: number } = {},
  ): Promise<Connection<ReleaseHistoryEntry>> {
    this.assertKnown(moduleId);
    const limit = pageSize(page.limit);
    const position = page.after ? decodeCursor(page.after) : null;
    const since = position?.sortValue ? new Date(position.sortValue) : null;

    const read = this.query()
      .table<HistoryRow>(AUDIT_TABLE, { scope: 'none', alias: 't' })
      .select(
        'id', 'created_at', 'actor_label', 'changes',
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
        as(col('u.email'), 'email'),
      )
      // Left, because a change outlives the account that made it.
      .leftJoin('users', compare(col('u.id'), '=', col('t.actor_id')), 'u')
      .where('store_id', AUDIT_STORE)
      .where('owner_id', moduleId);

    if (position && since && !Number.isNaN(since.getTime())) {
      read.whereCondition(
        or(
          compare(col('created_at'), '<', since),
          and(compare(col('created_at'), '=', since), compare(col('id'), '<', position.id)),
        ),
      );
    }

    const rows = await read.orderBy('created_at', 'DESC').orderBy('id', 'DESC').limit(limit + 1).get();
    return pageOf(rows, limit, position !== null, historyEntry, (row) => ({
      sortValue: new Date(row.created_at).toISOString(),
      id: row.id,
    }));
  }

  // --- the operator's writes ------------------------------------------------

  /**
   * Moves a module to a release state.
   *
   * Turning one off needs a reason, because the person who finds a module
   * missing is never the person who turned it off. Returning a module to
   * `public` is always allowed for a protected one, so a row that should never
   * have existed can be undone.
   */
  async setReleaseState(
    moduleId: string,
    next: ReleaseState,
    change: ReleaseChange = {},
  ): Promise<number> {
    this.assertKnown(moduleId);
    if (next !== 'public') this.assertSwitchable(moduleId);

    const reason = change.reason?.trim() || null;
    if (next === 'off' && reason === null) {
      throw new ModuleStateError(
        'Disabling a module platform-wide needs a reason.',
        'module.release.reasonRequired',
        undefined,
        'reason',
      );
    }

    const version = await this.changing(moduleId, change.expectedVersion, async (tx, version) => {
      const releases = await this.releases(tx, moduleId);
      const current = releases.of(moduleId);
      const proposed: Release = { state: next, stores: current.stores };

      if (RANK[next] < RANK[current.state]) this.assertNoneStranded(moduleId, proposed, releases);
      if (RANK[next] > RANK[current.state]) this.assertSupported(moduleId, proposed, releases);

      await tx
        .table(PLATFORM_TABLE, { scope: 'none' })
        .where('handle', moduleId)
        .update({
          release_state: next,
          // Only `public` is on for code that reads the old column alone:
          // that code has no allow-list, and must not open one to everybody.
          enabled: next === 'public',
          reason,
          version: version + 1,
          deleted_at: null,
        });

      await this.audit(tx, moduleId, change.actorId, {
        message: `released ${moduleId}: ${current.state} -> ${next}`,
        changes: [
          { field: 'releaseState', from: current.state, to: next },
          { field: 'reason', from: releases.reasonOf(moduleId), to: reason },
        ],
      });
      return version + 1;
    });

    await this.options.cache.invalidateTags([PLATFORM_CACHE_TAG]);
    return version;
  }

  /** The switch as it was before release states: on for everybody, or off. */
  async setPlatformState(moduleId: string, enabled: boolean, reason?: string): Promise<void> {
    await this.setReleaseState(moduleId, enabled ? 'public' : 'off', { reason });
  }

  /**
   * Edits the allow-list.
   *
   * Allowed in any state, so a list can be prepared before the module is
   * released to it. It only changes who has the module while it is `selected`,
   * and only then is it checked against the module's dependencies.
   */
  async changeReleasedStores(
    moduleId: string,
    edit: { readonly add: readonly string[]; readonly remove: readonly string[] },
    change: ReleaseChange = {},
  ): Promise<{
    readonly added: readonly string[];
    readonly removed: readonly string[];
    readonly version: number;
  }> {
    this.assertKnown(moduleId);
    this.assertSwitchable(moduleId);

    const add = [...new Set(edit.add)];
    const remove = [...new Set(edit.remove)];
    if (add.length + remove.length > MAX_STORES_PER_CHANGE || add.some((id) => remove.includes(id))) {
      throw new ModuleStateError(
        `Name each store once, as added or removed, and at most ${MAX_STORES_PER_CHANGE} in one change.`,
        'module.release.storeListInvalid',
        { limit: MAX_STORES_PER_CHANGE },
      );
    }

    const result = await this.changing(moduleId, change.expectedVersion, async (tx, version) => {
      const releases = await this.releases(tx, moduleId);
      const current = releases.of(moduleId);
      await this.assertStoresExist(tx, add, remove, current.stores);

      const added = add.filter((id) => !current.stores.has(id));
      const removed = remove.filter((id) => current.stores.has(id));
      if (added.length + removed.length === 0) return { added, removed, version };

      const stores = new Set([...current.stores, ...added].filter((id) => !removed.includes(id)));
      if (current.state === 'selected') {
        const proposed: Release = { state: 'selected', stores };
        if (removed.length > 0) this.assertNoneStranded(moduleId, proposed, releases);
        if (added.length > 0) {
          this.assertSupported(moduleId, { state: 'selected', stores: new Set(added) }, releases);
        }
      }

      if (removed.length > 0) {
        await tx
          .table(GRANT_TABLE, { scope: 'none' })
          .where('module_id', moduleId)
          .whereIn('store_id', removed)
          .delete();
      }
      if (added.length > 0) {
        await tx.table(GRANT_TABLE, { scope: 'none' }).upsert(
          added.map((storeId) => ({
            id: randomUUID(),
            handle: grantHandle(moduleId, storeId),
            module_id: moduleId,
            store_id: storeId,
            version: 1,
          })),
          // Two operators adding one store is one grant, not an error.
          { conflict: ['handle'], update: ['module_id'] },
        );
      }

      await this.audit(tx, moduleId, change.actorId, {
        message: `changed the stores ${moduleId} is released to: +${added.length} -${removed.length}`,
        changes: [
          { field: 'stores', from: removed, to: added },
          { field: 'storeCount', from: current.stores.size, to: stores.size },
          { field: 'reason', from: null, to: change.reason?.trim() || null },
        ],
      });
      await tx
        .table(PLATFORM_TABLE, { scope: 'none' })
        .where('handle', moduleId)
        .update({ version: version + 1 });
      return { added, removed, version: version + 1 };
    });

    await this.options.cache.invalidateTags(
      [...result.added, ...result.removed].map(storeCacheTag),
    );
    return result;
  }

  /**
   * Runs one change to a release with every other change to ANY release waiting.
   *
   * One lock for all of them, because a rule is about two modules at once.
   * With a lock each, one operator turning Files off and another turning
   * Content on both saw the other as it was, both were allowed, and Content
   * was left on without its files. One lock also has no order to get wrong,
   * so two changes cannot deadlock; they are rare enough to take turns.
   *
   * The row is locked by writing to it, which both engines honour, and only
   * then is anything read, so what is read is what the last one committed.
   *
   * The lock's own row has to exist to be locked, so it is made first, once in
   * the life of a database. A module's row is made inside the lock: made before
   * it, twelve changes at once met over the same missing row, and the database
   * ended that by failing one of them.
   */
  private async changing<T>(
    moduleId: string,
    expected: number | undefined,
    change: (tx: Query, version: number) => Promise<T>,
  ): Promise<T> {
    const versionOf = async (query: Query, id: string) =>
      (await query.table<StateRow>(PLATFORM_TABLE, { scope: 'none' }).select('version').where('handle', id).first())
        ?.version;
    // A row like this records no decision and version 0, which is what its absence means.
    const make = (query: Query, id: string) =>
      query
        .table(PLATFORM_TABLE, { scope: 'none' })
        .upsert([{ id: randomUUID(), handle: id, module_id: id, enabled: null, version: 0 }], {
          conflict: ['handle'],
          update: ['module_id'],
        });

    if ((await versionOf(this.query(), RELEASE_LOCK)) === undefined) await make(this.query(), RELEASE_LOCK);

    return this.query().transaction(async (tx) => {
      await tx
        .table(PLATFORM_TABLE, { scope: 'none' })
        .where('handle', RELEASE_LOCK)
        .update({ module_id: RELEASE_LOCK });
      const recorded = await versionOf(tx, moduleId);
      if (recorded === undefined) await make(tx, moduleId);
      const version = Number(recorded ?? 0);

      if (expected !== undefined && expected !== version) {
        throw new ModuleStateError(
          `"${moduleId}" was changed by someone else. Reload to see it, then try again.`,
          'module.release.conflict',
          { module: moduleId },
        );
      }
      return change(tx, version);
    });
  }

  /**
   * A store's own toggle. It can only narrow what the platform permits.
   *
   * It keeps what the platform keeps: nothing stays on without what it needs.
   * Only a module this store HAS can refuse: being told that something it
   * never got is in the way leaves an owner with nothing to do about it.
   *
   * What still waits for release here and needs this one follows it, off and
   * on. Left on, a later release would hand it over already broken; left off,
   * it would arrive switched off by an owner who never saw it.
   */
  async setStoreState(storeId: StoreId, moduleId: string, enabled: boolean): Promise<void> {
    this.assertKnown(moduleId);

    if (enabled) {
      const current = await this.availability(storeId, moduleId);
      if (!current.available && current.blockedBy === 'platform') {
        throw (await this.isEnabledPlatformWide(moduleId))
          ? new ModuleStateError(
              `"${moduleId}" is not released to this store and cannot be enabled here.`,
              'module.release.notReleasedHere',
              { module: moduleId },
            )
          : new ModuleStateError(
              `"${moduleId}" is disabled platform-wide and cannot be enabled for one store.`,
              'module.release.offEverywhere',
              { module: moduleId },
            );
      }
    } else {
      // A store that turned these off could not reach the screen to undo it.
      this.assertSwitchable(moduleId);
    }

    await this.query().transaction(async (tx) => {
      // The store's row is the lock. Two people turning off a module and what
      // it needs would each see the other's still as it was.
      await tx.table('stores', { scope: 'none' }).where('id', storeId).update({ id: storeId });
      const rows = await tx
        .forStore(storeId)
        .table<{ handle: string }>(STORE_TABLE)
        .select('handle')
        .where('enabled', false)
        .whereNull('deleted_at')
        .get();
      const off = new Set(rows.map((row) => row.handle));
      const waiting = await this.waitingOn(tx, storeId, moduleId);
      if (enabled) this.assertStoreSupports(moduleId, off);
      else this.assertStoreCanSpare(moduleId, new Set([...off, ...waiting]));

      const following: string[] = [];
      for (const id of waiting) {
        if (enabled !== off.has(id)) continue;
        // Something else it needs is still off, so it stays off too.
        const missing = this.requires(id).some(
          (needed) => needed !== moduleId && off.has(needed) && !following.includes(needed),
        );
        if (!enabled || !missing) following.push(id);
      }

      await tx
        .forStore(storeId)
        .table(STORE_TABLE)
        .upsert(
          [moduleId, ...following].map((id) => ({
            id: randomUUID(),
            handle: id,
            module_id: id,
            enabled,
            version: 1,
            deleted_at: null,
          })),
          { conflict: ['store_id', 'handle'], update: ['enabled', 'deleted_at'] },
        );
    });
    await this.options.cache.invalidateTags([storeCacheTag(storeId)]);
  }

  /** Reads again what is remembered about one store, because another thread changed it. */
  async forget(storeId: StoreId): Promise<void> {
    await this.options.cache.invalidateTags([PLATFORM_CACHE_TAG, storeCacheTag(storeId)]);
  }

  /** The recorded state, or the one the module starts in. */
  private stateIn(states: ReadonlyMap<string, PlatformState>, moduleId: string): ReleaseState {
    return states.get(moduleId)?.state ?? this.options.initial?.(moduleId) ?? 'off';
  }

  // --- rules ----------------------------------------------------------------

  private assertKnown(moduleId: string): void {
    if (!this.options.known().includes(moduleId)) {
      throw new ModuleStateError(
        `No module "${moduleId}" is loaded on this platform.`,
        'module.release.unknownModule',
        { module: moduleId },
      );
    }
  }

  private assertSwitchable(moduleId: string): void {
    if (isSwitchable(moduleId)) return;
    throw new ModuleStateError(
      `"${moduleId}" cannot be switched. ${notSwitchableBecause(moduleId) ?? ''}`,
      'module.release.notSwitchable',
      { module: moduleId },
    );
  }

  /** Required modules only, and only loaded ones: `core` is not a module here. */
  private requires(moduleId: string): readonly string[] {
    const known = this.options.known();
    return (this.options.requires?.(moduleId) ?? []).filter((id) => known.includes(id));
  }

  private requiredBy(moduleId: string): readonly string[] {
    return this.options.known().filter((id) => this.requires(id).includes(moduleId));
  }

  /** Refuses taking a module from a store where something else still needs it. */
  private assertNoneStranded(moduleId: string, proposed: Release, releases: Releases): void {
    const stranded = this.requiredBy(moduleId).filter((id) => !covers(proposed, releases.of(id)));
    if (stranded.length === 0) return;
    throw new ModuleStateError(
      `"${moduleId}" is required by ${stranded.join(', ')} in stores that would lose it. ` +
        'Turn those off, or release them to the same stores, first.',
      'module.release.requiredBy',
      { module: moduleId, dependents: stranded.join(', ') },
    );
  }

  /** Refuses giving a module to a store that lacks something it needs. */
  private assertSupported(moduleId: string, proposed: Release, releases: Releases): void {
    const missing = this.requires(moduleId).filter((id) => !covers(releases.of(id), proposed));
    if (missing.length === 0) return;
    throw new ModuleStateError(
      `"${moduleId}" needs ${missing.join(', ')}, which some of those stores do not have. ` +
        'Release that to them first.',
      'module.release.requires',
      { module: moduleId, dependencies: missing.join(', ') },
    );
  }

  private assertStoreCanSpare(moduleId: string, off: ReadonlySet<string>): void {
    const needing = this.requiredBy(moduleId).filter((id) => !off.has(id));
    if (needing.length === 0) return;
    throw new ModuleStateError(
      `"${moduleId}" is needed by ${needing.join(', ')} in this store. Turn those off here first.`,
      'module.release.storeRequiredBy',
      { module: moduleId, dependents: needing.join(', ') },
    );
  }

  /**
   * The modules that need this one, directly or through another, and have not
   * been released to the store. Nearest first.
   */
  private async waitingOn(tx: Query, storeId: StoreId, moduleId: string): Promise<readonly string[]> {
    const needing = [moduleId];
    // Grows as it is walked, which is how it reaches the ones further out.
    for (const id of needing) needing.push(...this.requiredBy(id).filter((next) => !needing.includes(next)));
    needing.shift();
    if (needing.length === 0) return [];

    const states = await this.readStates(tx);
    const grants = await tx
      .table<{ module_id: string }>(GRANT_TABLE, { scope: 'none' })
      .select('module_id')
      .whereIn('handle', needing.map((id) => grantHandle(id, storeId)))
      .get();
    const listed = new Set(grants.map((row) => row.module_id));
    return needing.filter((id) => {
      const state = this.stateIn(states, id);
      return state === 'off' || (state === 'selected' && !listed.has(id));
    });
  }

  private assertStoreSupports(moduleId: string, off: ReadonlySet<string>): void {
    const missing = this.requires(moduleId).filter((id) => off.has(id));
    if (missing.length === 0) return;
    throw new ModuleStateError(
      `"${moduleId}" needs ${missing.join(', ')}, which this store has turned off. Turn that on first.`,
      'module.release.storeRequires',
      { module: moduleId, dependencies: missing.join(', ') },
    );
  }

  /** A store being removed may be deleted, as long as it is on the list. */
  private async assertStoresExist(
    tx: Query,
    add: readonly string[],
    remove: readonly string[],
    listed: ReadonlySet<string>,
  ): Promise<void> {
    const unproven = [...add, ...remove.filter((id) => !listed.has(id))];
    if (unproven.length === 0) return;

    const found = await tx
      .table<{ id: string }>('stores', { scope: 'none' })
      .select('id')
      .whereIn('id', unproven)
      .whereNull('deleted_at')
      .get();
    const existing = new Set(found.map((row) => row.id));
    const unknown = unproven.filter((id) => !existing.has(id));
    if (unknown.length === 0) return;

    throw new ModuleStateError(
      `No store exists with the id ${unknown.join(', ')}.`,
      'module.release.unknownStores',
      { stores: unknown.join(', ') },
    );
  }

  // --- uncached reads and the audit row, for the writes above ---------------

  private async readStates(query: Query): Promise<ReadonlyMap<string, PlatformState>> {
    const rows = await query
      .table<StateRow>(PLATFORM_TABLE, { scope: 'none' })
      .select('handle', 'enabled', 'release_state', 'reason', 'version', 'deleted_at')
      .get();
    return new Map(
      rows.map((row) => {
        const state = stateOf(row);
        const reason = state ? row.reason : null;
        return [row.handle, { state, reason, version: Number(row.version ?? 0) }];
      }),
    );
  }

  /** The module's release and its neighbours', read fresh inside the write. */
  private async releases(tx: Query, moduleId: string): Promise<Releases> {
    const states = await this.readStates(tx);
    const grants = await tx
      .table<{ module_id: string; store_id: string }>(GRANT_TABLE, { scope: 'none' })
      .select('module_id', 'store_id')
      .whereIn('module_id', [moduleId, ...this.requires(moduleId), ...this.requiredBy(moduleId)])
      .get();

    const stores = new Map<string, Set<string>>();
    for (const row of grants) {
      stores.set(row.module_id, (stores.get(row.module_id) ?? new Set()).add(row.store_id));
    }
    return {
      of: (id) => ({ state: this.stateIn(states, id), stores: stores.get(id) ?? new Set() }),
      reasonOf: (id) => states.get(id)?.reason ?? null,
    };
  }

  /**
   * Appends who changed what. In the same transaction as the change, so there
   * is never one without the other.
   *
   * Owned by the MODULE ID rather than the row's id: a history that restarts
   * when a row is rewritten is not one.
   */
  private async audit(
    tx: Query,
    moduleId: string,
    actorId: string | null | undefined,
    entry: {
      readonly message: string;
      readonly changes: readonly { field: string; from: unknown; to: unknown }[];
    },
  ): Promise<void> {
    await tx.table(AUDIT_TABLE, { scope: 'none' }).insert([
      {
        id: randomUUID(),
        store_id: AUDIT_STORE,
        owner_id: moduleId,
        kind: 'change',
        actor_id: actorId ?? null,
        actor_label: actorId ?? 'System',
        message: entry.message,
        changes: JSON.stringify(entry.changes),
      },
    ]);
  }
}

interface Releases {
  of(moduleId: string): Release;
  reasonOf(moduleId: string): string | null;
}

interface HistoryRow extends Record<string, unknown> {
  id: string;
  created_at: Date | string;
  actor_label: string;
  changes: unknown;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
}

function historyEntry(row: HistoryRow): ReleaseHistoryEntry {
  // A JSON column arrives parsed from one engine and as text from another.
  const changes = (typeof row.changes === 'string' ? JSON.parse(row.changes) : row.changes) as
    | { field: string; from: unknown; to: unknown }[]
    | null;
  const change = (field: string) => (changes ?? []).find((entry) => entry.field === field);
  const state = change('releaseState');
  const stores = change('stores');
  const size = (value: unknown) => (Array.isArray(value) ? value.length : 0);

  return {
    id: row.id,
    at: new Date(row.created_at).toISOString(),
    actorName:
      [row.first_name, row.last_name].filter(Boolean).join(' ') || row.email || row.actor_label,
    action: stores ? 'stores' : 'state',
    from: isReleaseState(state?.from) ? state.from : null,
    to: isReleaseState(state?.to) ? state.to : null,
    reason: (change('reason')?.to as string | null | undefined) ?? null,
    storesAdded: size(stores?.to),
    storesRemoved: size(stores?.from),
  };
}

const pageSize = (asked: number | undefined): number =>
  Math.min(Math.max(1, asked ?? DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE);

/** A page from rows read one past its end, which is how it knows about the next. */
function pageOf<TRow, TNode>(
  rows: readonly TRow[],
  limit: number,
  hasPreviousPage: boolean,
  node: (row: TRow) => TNode,
  position: (row: TRow) => CursorPosition,
): Connection<TNode> {
  const shown = rows.slice(0, limit);
  const cursor = (row: TRow | undefined) => (row ? encodeCursor(position(row)) : null);
  return {
    nodes: shown.map(node),
    pageInfo: {
      hasNextPage: rows.length > limit,
      hasPreviousPage,
      startCursor: cursor(shown[0]),
      endCursor: cursor(shown.at(-1)),
    },
  };
}
