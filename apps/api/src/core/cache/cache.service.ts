/**
 * Core · cache/cache.service.ts
 * One caching abstraction with tag-based invalidation (§5.5, §30.4). Every module
 * reuses it; none implements its own. A cache entry with no declared
 * invalidation is a bug, so the API makes tags mandatory rather than optional.
 * Layer: core.
 */

import { platformCacheKey, storeCacheKey, type StoreId } from '@deservefirst/contracts';

export interface CacheStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(keys: readonly string[]): Promise<void>;
  addToTag(tag: string, key: string): Promise<void>;
  membersOfTag(tag: string): Promise<readonly string[]>;
  clearTag(tag: string): Promise<void>;
}

/** In-memory store for development and tests; Redis in every other environment. */
export class MemoryCacheStore implements CacheStore {
  private readonly entries = new Map<string, { value: string; expiresAt: number }>();
  private readonly tags = new Map<string, Set<string>>();

  async get(key: string): Promise<string | undefined> {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.entries.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async delete(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.entries.delete(key);
  }

  async addToTag(tag: string, key: string): Promise<void> {
    const set = this.tags.get(tag) ?? new Set<string>();
    set.add(key);
    this.tags.set(tag, set);
  }

  async membersOfTag(tag: string): Promise<readonly string[]> {
    return [...(this.tags.get(tag) ?? [])];
  }

  async clearTag(tag: string): Promise<void> {
    this.tags.delete(tag);
  }

  /** Test helper: how many live entries the store holds. */
  size(): number {
    return this.entries.size;
  }
}

export interface CacheOptions {
  readonly ttlSeconds: number;
  /**
   * Tags this entry belongs to. Required, not optional: an entry nobody can
   * invalidate is a stale-data incident waiting for a deploy.
   */
  readonly tags: readonly string[];
}

/**
 * Marker for a Date that survived JSON. A bare ISO string is left alone: a
 * product handle or an already-serialised timestamp must not become a Date
 * just because it looks like one.
 */
const CACHED_DATE = '$dfDate';

function encodeCacheValue(value: unknown): string {
  return JSON.stringify(value, function encode(_key, nested) {
    const original = (this as Record<string, unknown>)[_key];
    if (original instanceof Date) {
      // JSON.stringify turns an Invalid Date into null; keep that, because
      // toISOString() would throw and a wrap miss would fail after compute.
      return Number.isNaN(original.getTime()) ? null : { [CACHED_DATE]: original.toISOString() };
    }
    return nested;
  });
}

function decodeCacheValue<T>(raw: string): T {
  return JSON.parse(raw, (_key, nested) => {
    if (nested !== null && typeof nested === 'object' && !Array.isArray(nested)) {
      const tagged = nested as Record<string, unknown>;
      const iso = tagged[CACHED_DATE];
      if (Object.keys(tagged).length === 1 && typeof iso === 'string') {
        return new Date(iso);
      }
    }
    return nested;
  }) as T;
}

export class CacheService {
  /**
   * In-flight fills, keyed so a stampede of misses shares one compute.
   *
   * Generation is captured when the fill starts. Invalidation bumps it, so a
   * fill that began before the write cannot store the pre-write value after.
   */
  private readonly inflight = new Map<string, { generation: number; promise: Promise<unknown> }>();
  private readonly inflightTags = new Map<string, Set<string>>();
  private readonly generations = new Map<string, number>();
  private readonly locks = new Map<string, Promise<void>>();

  constructor(private readonly store: CacheStore) {}

  /** Namespaces a key to a store so one tenant can never read another's entry. */
  keyFor(storeId: StoreId, ...segments: readonly string[]): string {
    return storeCacheKey(storeId, ...segments);
  }

  platformKey(...segments: readonly string[]): string {
    return platformCacheKey(...segments);
  }

  /**
   * Cache-first read: hit returns immediately; miss computes, stores and
   * registers the key against every tag so a later write can bust it.
   *
   * Concurrent misses for the same key share one compute. A fill that finishes
   * after its tags were invalidated returns the computed value to its waiters
   * and does not write it back — otherwise the next request would be served
   * the data the write just busted.
   *
   * Dates are tagged on the way in and revived on the way out. JSON.stringify
   * would otherwise turn them into strings, and a cache hit would hand the
   * caller a value whose `.getTime()` throws.
   */
  async wrap<T>(key: string, options: CacheOptions, compute: () => Promise<T>): Promise<T> {
    if (options.tags.length === 0) {
      throw new Error(
        `Cache entry "${key}" declares no tags. Every entry must declare how it is invalidated (§30.4).`,
      );
    }

    const cached = await this.store.get(key);
    if (cached !== undefined) {
      return decodeCacheValue<T>(cached);
    }

    const generation = this.generationOf(key);
    const pending = this.inflight.get(key);
    if (pending && pending.generation === generation) {
      return pending.promise as Promise<T>;
    }

    this.rememberInflight(key, options.tags);
    const promise = this.fill(key, options, compute, generation);
    this.inflight.set(key, { generation, promise });
    try {
      return await promise;
    } finally {
      const current = this.inflight.get(key);
      if (current?.promise === promise) {
        this.inflight.delete(key);
        this.inflightTags.delete(key);
      }
    }
  }

  /** Busts every entry carrying any of these tags. Called on write, from events. */
  async invalidateTags(tags: readonly string[]): Promise<number> {
    this.bumpInflight(tags);

    let removed = 0;
    for (const tag of tags) {
      const keys = await this.store.membersOfTag(tag);
      if (keys.length > 0) {
        for (const key of keys) this.bump(key);
        await this.withLocks(keys, async () => {
          await this.store.delete(keys);
        });
        removed += keys.length;
      }
      await this.store.clearTag(tag);
    }
    return removed;
  }

  async forget(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.bump(key);
    await this.withLocks(keys, async () => {
      await this.store.delete(keys);
    });
  }

  private async fill<T>(
    key: string,
    options: CacheOptions,
    compute: () => Promise<T>,
    generation: number,
  ): Promise<T> {
    const value = await compute();
    await this.withLock(key, async () => {
      if (this.generationOf(key) !== generation) return;
      await this.store.set(key, encodeCacheValue(value), options.ttlSeconds);
      for (const tag of options.tags) {
        await this.store.addToTag(tag, key);
      }
      // Invalidation can land between the generation check and the writes.
      // Drop the entry we just stored rather than leave a value the write
      // already declared stale.
      if (this.generationOf(key) !== generation) {
        await this.store.delete([key]);
      }
    });
    return value;
  }

  private generationOf(key: string): number {
    return this.generations.get(key) ?? 0;
  }

  private bump(key: string): void {
    this.generations.set(key, this.generationOf(key) + 1);
  }

  private rememberInflight(key: string, tags: readonly string[]): void {
    const set = this.inflightTags.get(key) ?? new Set<string>();
    for (const tag of tags) set.add(tag);
    this.inflightTags.set(key, set);
  }

  private bumpInflight(tags: readonly string[]): void {
    const wanted = new Set(tags);
    for (const [key, keyTags] of this.inflightTags) {
      for (const tag of keyTags) {
        if (wanted.has(tag)) {
          this.bump(key);
          break;
        }
      }
    }
  }

  private async withLocks(keys: readonly string[], fn: () => Promise<void>): Promise<void> {
    const unique = [...new Set(keys)].sort();
    const run = async (index: number): Promise<void> => {
      if (index >= unique.length) {
        await fn();
        return;
      }
      await this.withLock(unique[index]!, () => run(index + 1));
    };
    await run(0);
  }

  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    let release: () => void = () => {};
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previous = this.locks.get(key) ?? Promise.resolve();
    this.locks.set(
      key,
      previous.then(() => next),
    );
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

/** Conventional tag shapes, so modules bust each other's caches predictably. */
export const cacheTags = {
  entity: (storeId: StoreId, entity: string) => `store:${storeId}:entity:${entity}`,
  record: (storeId: StoreId, entity: string, id: string) => `store:${storeId}:entity:${entity}:${id}`,
  settings: (storeId: StoreId) => `store:${storeId}:settings`,
  entitlements: (storeId: StoreId) => `store:${storeId}:entitlements`,
} as const;
