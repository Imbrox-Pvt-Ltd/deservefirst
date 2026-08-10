/**
 * Core · platform-state/module-state.service.ts
 * Who may turn a module on, and who may turn it off.
 *
 * Two levels, and the order between them is the point:
 *
 *   platform admin  →  store  →  (plan entitlement)
 *
 * A platform admin's decision is FIRST and absolute: disabling a module
 * platform-wide takes it away from every store, and no store setting can put it
 * back. That is what makes it usable as an incident control — turning a broken
 * module off has to be one action with no exceptions, not one action per tenant
 * that a tenant can then undo.
 *
 * A store's toggle only narrows what the platform already permits (§5.2). The
 * asymmetry is deliberate: "on" is a request, "off" is a guarantee.
 *
 * An absent row means "no decision recorded", which resolves to enabled. A newly
 * deployed module is available unless somebody says otherwise — the alternative
 * makes every release a scavenger hunt for the toggle that turns it on.
 * Layer: core.
 */

import { randomUUID } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import type { CacheService } from '../cache/cache.service';
import type { QueryExecutor } from '../list-engine';
import type { SqlDialect } from '../list-engine/dialect';
import { Query } from '../query';

export type ModuleAvailability =
  | { readonly available: true }
  | { readonly available: false; readonly blockedBy: 'platform' | 'store'; readonly reason: string };

export interface ModuleStateOptions {
  readonly executor: QueryExecutor;
  readonly dialect: SqlDialect;
  readonly cache: CacheService;
  /** Modules the registry actually loaded, so an unknown id is not silently "on". */
  readonly known: () => readonly string[];
}

const PLATFORM_TABLE = 'platform_module_states';
const STORE_TABLE = 'store_module_states';

/** Platform decisions change rarely and are read on every request. */
const PLATFORM_CACHE_TAG = 'platform:module-states';
const CACHE_TTL_SECONDS = 60;

interface StateRow extends Record<string, unknown> {
  handle: string;
  enabled: number | boolean;
  reason: string | null;
}

export class ModuleStateService {
  constructor(private readonly options: ModuleStateOptions) {}

  /**
   * The state table for one scope — the same split as the settings service
   * beside it, and for the same reason: a module is disabled either for one
   * store or for the whole platform, and those are different rows in different
   * tables read through one method. The store comes from the caller, so
   * `forStore` supplies it; the platform table says `scope: 'none'` because a
   * platform decision genuinely belongs to no tenant.
   */
  private states(table: string, storeId: StoreId | null) {
    const query = new Query(this.options.executor, this.options.dialect, {
      storeScopedTables: storeId === null ? [] : [table],
    });
    return storeId === null
      ? query.table<StateRow>(table, { scope: 'none' })
      : query.forStore(storeId as unknown as string).table<StateRow>(table);
  }

  /**
   * Platform-wide decisions, keyed by module id.
   *
   * Cached because every authorisation check reads this and it changes when a
   * platform admin acts, which is rare. The cache is dropped on every write
   * rather than expiring on its own — a kill switch that takes a minute to take
   * effect is not a kill switch.
   */
  private async platformStates(): Promise<ReadonlyMap<string, { enabled: boolean; reason: string }>> {
    const entries = await this.options.cache.wrap<[string, { enabled: boolean; reason: string }][]>(
      this.options.cache.platformKey('module-states'),
      { ttlSeconds: CACHE_TTL_SECONDS, tags: [PLATFORM_CACHE_TAG] },
      async () => {
        const rows = await this.states(PLATFORM_TABLE, null)
          .select('handle', 'enabled', 'reason')
          .whereNull('deleted_at')
          .get();

        return rows.map((row) => [
          row.handle,
          { enabled: Boolean(Number(row.enabled)), reason: row.reason ?? 'No reason recorded.' },
        ]);
      },
    );

    return new Map(entries);
  }

  /** True unless a platform admin has explicitly turned this module off. */
  async isEnabledPlatformWide(moduleId: string): Promise<boolean> {
    const state = (await this.platformStates()).get(moduleId);
    return state ? state.enabled : true;
  }

  async isEnabledForStore(storeId: StoreId, moduleId: string): Promise<boolean> {
    // The platform's decision is checked first and cannot be overridden below.
    if (!(await this.isEnabledPlatformWide(moduleId))) return false;

    const row = await this.states(STORE_TABLE, storeId)
      .select('enabled')
      .where('handle', moduleId)
      .whereNull('deleted_at')
      .first();

    // No row means nobody has decided, and the default is on.
    return row ? Boolean(Number(row.enabled)) : true;
  }

  /** The full answer, including which level said no — support needs to know. */
  async availability(storeId: StoreId, moduleId: string): Promise<ModuleAvailability> {
    const platform = (await this.platformStates()).get(moduleId);
    if (platform && !platform.enabled) {
      return { available: false, blockedBy: 'platform', reason: platform.reason };
    }

    const enabledHere = await this.isEnabledForStore(storeId, moduleId);
    if (!enabledHere) {
      return { available: false, blockedBy: 'store', reason: 'Turned off for this store.' };
    }

    return { available: true };
  }

  /** Platform-wide state for every loaded module, for the platform admin screen. */
  async platformOverview(): Promise<
    readonly { moduleId: string; enabled: boolean; reason: string | null }[]
  > {
    const states = await this.platformStates();
    return this.options.known().map((moduleId) => {
      const state = states.get(moduleId);
      return {
        moduleId,
        enabled: state ? state.enabled : true,
        reason: state && !state.enabled ? state.reason : null,
      };
    });
  }

  /**
   * The platform admin's switch. Disabling requires a reason, because the person
   * who finds a module missing is never the person who turned it off.
   */
  async setPlatformState(moduleId: string, enabled: boolean, reason?: string): Promise<void> {
    this.assertKnown(moduleId);
    if (!enabled && !reason?.trim()) {
      throw new ModuleStateError('Disabling a module platform-wide needs a reason.');
    }

    await this.upsert(PLATFORM_TABLE, null, moduleId, enabled, reason?.trim() ?? null);
    // Invalidated rather than left to expire: a kill switch that takes a minute
    // to take effect is not a kill switch.
    await this.options.cache.invalidateTags([PLATFORM_CACHE_TAG]);
  }

  /** A store's own toggle. It can only narrow what the platform permits. */
  async setStoreState(storeId: StoreId, moduleId: string, enabled: boolean): Promise<void> {
    this.assertKnown(moduleId);
    if (enabled && !(await this.isEnabledPlatformWide(moduleId))) {
      throw new ModuleStateError(
        `"${moduleId}" is disabled platform-wide and cannot be enabled for one store.`,
      );
    }

    await this.upsert(STORE_TABLE, storeId, moduleId, enabled, null);
  }

  private assertKnown(moduleId: string): void {
    if (!this.options.known().includes(moduleId)) {
      throw new ModuleStateError(`No module "${moduleId}" is loaded on this platform.`);
    }
  }

  /**
   * Written as delete-then-insert rather than a dialect-specific upsert.
   *
   * `ON DUPLICATE KEY UPDATE` and `ON CONFLICT` are spelled differently in MySQL
   * and Postgres, and this table is written a handful of times a year by an
   * operator — the portability is worth more here than the round trip.
   */
  private async upsert(
    table: string,
    storeId: StoreId | null,
    moduleId: string,
    enabled: boolean,
    reason: string | null,
  ): Promise<void> {
    await this.states(table, storeId).where('handle', moduleId).delete();

    /**
     * The store row carries no `reason` and the platform row does, which is not
     * an oversight: a platform admin turning something off owes an explanation
     * that support will read back, and a merchant turning a module off in their
     * own shop does not.
     */
    await this.states(table, storeId).insert([
      {
        id: randomUUID(),
        handle: moduleId,
        module_id: moduleId,
        enabled: enabled ? 1 : 0,
        version: 1,
        ...(storeId === null ? { reason } : {}),
      },
    ]);
  }
}

export class ModuleStateError extends Error {
  readonly status = 422;
  constructor(message: string) {
    super(message);
    this.name = 'ModuleStateError';
  }
}
