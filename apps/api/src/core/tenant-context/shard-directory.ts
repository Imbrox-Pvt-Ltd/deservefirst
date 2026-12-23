/**
 * Core · tenant-context/shard-directory.ts
 * Shard-key placement and the directory indirection (§11.3, §11.5).
 *
 * Stage 3 design, Stage 1 build. The shard KEY is the store id — the decision
 * that cannot be revised cheaply. The directory maps that key to the shard the
 * store lives on, and every caller asks the directory rather than assuming a
 * host. Today the map is the identity onto one pooled shard. When placement
 * actually splits, this file changes and the callers do not.
 *
 * Resolve never writes. A store that has never been used still has a shard;
 * the row that records the placement is allocated on first use, which is the
 * same lazy rule as a storefront, an index or a cache: pay when the store
 * needs it, not when the id is minted. After a restart the in-memory map is
 * empty, so resolve reloads `provisioned: true` from the stored row rather
 * than reporting a used store as unused.
 * Layer: core.
 */

/** The only shard Stage 1 runs. Named, so a later split is a directory change. */
export const STAGE1_SHARD = 'shard-0';

export interface ShardPlacement {
  readonly storeId: string;
  /** Which shard this store lives on — `RequestContext.shardKey`. */
  readonly shardKey: string;
  /** False until first use has written the directory row. Reloaded from that row after a restart. */
  readonly provisioned: boolean;
}

/**
 * Durable placement. Memory is enough to route; the store is what makes
 * "no row until use" a fact a second process can inspect.
 */
export interface ShardDirectoryStore {
  read(storeId: string): Promise<ShardPlacement | null>;
  write(placement: ShardPlacement): Promise<void>;
  has(storeId: string): Promise<boolean>;
}

const memory = new Map<string, ShardPlacement>();
const persisted = new Set<string>();

let persistent: ShardDirectoryStore | null = null;
let persistAttach: Promise<void> | null = null;
let closePersistent: (() => Promise<void>) | null = null;

/**
 * The shard key of a store is the store id itself.
 *
 * Returned as the store id rather than as the shard name: the key is what
 * placement hashes, and collapsing the two is how a later split has nothing
 * stable to hash.
 */
export function shardKeyOf(storeId: string): string {
  return storeId;
}

/**
 * Stage 1 placement: every store lives on the single pooled shard.
 *
 * The store id is accepted so the signature is already the Stage 3 one. Using
 * it to pick among several shards here would BE the split this lane is
 * forbidden to make.
 */
export function shardFor(storeId: string): string {
  void shardKeyOf(storeId);
  return STAGE1_SHARD;
}

/**
 * Placement already in this process, or the computed Stage 1 default.
 *
 * Request binding is synchronous, so it cannot wait on the store. The shard
 * key is the same either way on Stage 1; `provisioned` is what a later
 * `resolveShard` reloads from the stored row.
 */
export function placementInMemory(storeId: string): ShardPlacement {
  const recorded = memory.get(storeId);
  if (recorded) return recorded;
  return {
    storeId,
    shardKey: shardFor(storeId),
    provisioned: false,
  };
}

/**
 * Looks up placement without allocating anything.
 *
 * A store nobody has used still resolves: the directory's job is to answer
 * "where does this tenant live", and "nowhere yet" is not an answer a request
 * can route on. The default is the Stage 1 shard, computed rather than stored.
 *
 * After a restart the map is empty. A stored row is the fact that the store
 * has already been used, so resolve reads it and reports `provisioned: true`.
 * A miss still writes nothing.
 */
export async function resolveShard(storeId: string): Promise<ShardPlacement> {
  const recorded = memory.get(storeId);
  if (recorded) return recorded;

  await ensurePersistent();
  if (persistent) {
    const stored = await persistent.read(storeId);
    if (stored) {
      const placement: ShardPlacement = {
        storeId,
        shardKey: stored.shardKey || shardFor(storeId),
        provisioned: true,
      };
      memory.set(storeId, placement);
      persisted.add(storeId);
      return placement;
    }
  }

  return placementInMemory(storeId);
}

/**
 * Records placement on first use. Idempotent: a second use does not write a
 * second row, and a resolve that raced ahead of this still lands on the same
 * shard.
 *
 * Memory is filled before the first await so a storefront request that cannot
 * wait still sees the row in this process. Persistence is what survives a
 * restart; resolve is what reloads it.
 */
export async function provisionShard(storeId: string): Promise<ShardPlacement> {
  const existing = memory.get(storeId);
  if (existing) {
    await persist(existing);
    return existing;
  }

  const placement: ShardPlacement = {
    storeId,
    shardKey: shardFor(storeId),
    provisioned: true,
  };
  memory.set(storeId, placement);
  await persist(placement);
  return placement;
}

/** True when a directory row exists for this store, in memory or in the store. */
export async function directoryHasRow(storeId: string): Promise<boolean> {
  if (memory.has(storeId)) return true;
  await ensurePersistent();
  return persistent ? persistent.has(storeId) : false;
}

/** How many in-memory rows the directory currently holds. Tests read this. */
export function directoryRowCount(): number {
  return memory.size;
}

export function attachShardDirectoryStore(store: ShardDirectoryStore | null): void {
  persistent = store;
  persistAttach = store ? Promise.resolve() : null;
}

/** Closes the MySQL pool the directory opened for itself, if it opened one. */
export async function closeShardDirectory(): Promise<void> {
  const close = closePersistent;
  closePersistent = null;
  persistent = null;
  persistAttach = null;
  persisted.clear();
  if (close) await close();
}

/** Clears process state. Tests call this; production never does. */
export function resetShardDirectory(): void {
  memory.clear();
  persisted.clear();
}

/**
 * Fills `shardKey` from the directory when a store is in context.
 *
 * Resolve, not provision: binding a context is how a request names its tenant,
 * including the seed and the tests, and writing a row there would make "until
 * use" mean "until somebody constructed a context".
 */
export function withResolvedShardKey<T extends { storeId: string | null; shardKey: string | null }>(
  context: T,
): T {
  if (context.storeId === null) {
    return context.shardKey === null ? context : { ...context, shardKey: null };
  }
  const shardKey = placementInMemory(context.storeId).shardKey;
  return context.shardKey === shardKey ? context : { ...context, shardKey };
}

async function persist(placement: ShardPlacement): Promise<void> {
  if (persisted.has(placement.storeId)) return;
  await ensurePersistent();
  if (!persistent) return;
  await persistent.write(placement);
  persisted.add(placement.storeId);
}

async function ensurePersistent(): Promise<void> {
  if (persistent) return;
  if (persistAttach) {
    await persistAttach;
    return;
  }

  persistAttach = (async () => {
    /**
     * The suite constructs storefront contexts by the hundred. Auto-opening
     * the lane database from those would leave a pool alive after the last
     * assertion and hang `pnpm test`, and would write directory rows for
     * stores the tests never meant to use. Durable proof attaches a store
     * explicitly.
     */
    if (process.env.NODE_TEST_CONTEXT) return;

    const url = process.env.DATABASE_URL ?? '';
    // Postgres is the target engine; this install is still on the MySQL
    // interim (ADR 0002). A directory that guessed a driver would write
    // nowhere useful and call it persistence.
    if (!url.startsWith('mysql:')) return;
    try {
      const { openMysqlShardDirectoryStore } = await import('../platform/shard-directory-store.js');
      const opened = await openMysqlShardDirectoryStore(url);
      persistent = opened.store;
      closePersistent = opened.close;
    } catch {
      // Routing still works from the computed placement. A missing table or a
      // down database must not take the storefront with it. The next use
      // retries rather than remembering the failure for the life of the process.
      persistent = null;
      persistAttach = null;
    }
  })();

  await persistAttach;
}
