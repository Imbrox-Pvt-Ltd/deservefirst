/**
 * Storefront · infrastructure/theme-file-cache.ts
 * Theme files kept in memory, and the one question that makes that safe.
 *
 * `FilesystemThemeSource` cached nothing (**B82-024**): `realpath` + `stat` +
 * `readFile` on every lookup, across a product page's graph of 132 files and
 * 566 KB of Liquid, with 15.5% of render CPU spent in filesystem syscalls. A
 * fresh source is constructed per request, so a cache held on the instance
 * would have been thrown away before it was read twice — which is why this is a
 * module-level store keyed by root rather than a field.
 *
 * The question a theme cache has to answer is **when does it stop being true**,
 * and there are exactly two kinds of root, with two different answers:
 *
 *   An IMMUTABLE root is a published version — `.versions/<theme>/v_<hash>/`,
 *   content-addressed and never written again. Publishing produces a NEW
 *   directory and moves a pointer, so an entry read from one of these cannot go
 *   stale; it can only be evicted. Nothing is revalidated and nothing needs to be.
 *
 *   A MUTABLE root is the development directory a theme is edited in. Nothing
 *   announces a change there — a developer saves a file and expects the next
 *   request to render it. That worked only because nothing cached, so caching
 *   has to put the propagation back deliberately: every entry carries the
 *   `mtime`, `size` and `inode` it was read at, and a sweep re-`stat`s them once
 *   a window has elapsed. Anything that differs retires the entry and moves the
 *   root's GENERATION, which is the signal `engine/liquid.ts` keys its compiled
 *   templates on — so one sweep invalidates the file bytes and the parsed
 *   template together, rather than leaving the two to disagree.
 *
 * The staleness this admits is bounded and stated: at most one window on a
 * mutable root, zero on an immutable one. `mtime` + `size` + `inode` rather
 * than a content hash, because hashing 566 KB per sweep costs more than the
 * syscalls it replaces; the case it cannot see is a same-size edit landing in
 * the same millisecond as the one before it, which is a developer typing faster
 * than a filesystem timestamp.
 *
 * Bounded by BYTES and by ROOTS, and it evicts a whole root at a time. A theme
 * is a unit — a page render touches a third of one — so evicting half of one
 * leaves a cache that is paid for and not useful, while dropping the least
 * recently used theme entirely leaves the remaining ones intact.
 * Layer: infrastructure.
 */

import { stat } from 'node:fs/promises';
import type { Stats } from 'node:fs';

/** What a cached lookup remembers about one theme-relative path. */
interface FileEntry {
  /**
   * The absolute real path, or null for a path that resolves to nothing.
   *
   * Negative entries are cached too, and they are not an afterthought:
   * template resolution and `defaultsFor` ask about absent files constantly,
   * and a cache that only remembered hits would still pay three syscalls for
   * every "does this theme have a custom template" question.
   */
  readonly real: string | null;
  /** The contents, or null when the path is absent or is not a file. */
  readonly bytes: Buffer | null;
  readonly mtimeMs: number;
  readonly size: number;
  readonly ino: number;
}

/** What a cached directory listing remembers. */
interface DirEntry {
  readonly names: readonly string[];
  readonly mtimeMs: number;
}

/**
 * One theme root's cache.
 *
 * Per root rather than one flat map, so a sweep is O(files in this theme)
 * instead of a scan of every theme the process has ever served.
 */
class RootCache {
  readonly files = new Map<string, FileEntry>();
  readonly dirs = new Map<string, DirEntry>();
  /** Resolved once per root; `locate` needs it to check what links escape to. */
  realRoot: string | null = null;
  /**
   * Moves whenever a sweep finds anything on this root changed.
   *
   * Read by the engine pool, which keys compiled templates on it — see the
   * header. Starts at 0 and only ever increases.
   */
  generation = 0;
  /** When the last sweep finished, so one window holds for the whole root. */
  sweptAt = 0;
  /** The sweep in flight, so concurrent requests join it rather than racing. */
  sweeping: Promise<void> | null = null;
  bytes = 0;

  constructor(readonly immutable: boolean) {}
}

export interface ThemeFileCacheOptions {
  /** The ceiling across every root, in bytes of file content. Default 64 MB. */
  readonly maxBytes?: number;
  /** How many roots may be held at once. Default 64. */
  readonly maxRoots?: number;
  /**
   * How many paths one root may remember. Default 2048.
   *
   * A ceiling rather than a tuning knob. Absent paths are cached too, and a
   * confined path is still a name a visitor can choose — `?section_id=` reaches
   * `sections/<name>.liquid` — so without a bound, probing distinct names would
   * grow this map for as long as the window lasts. The reference theme holds
   * 427 files, so the default leaves a theme four times its own size of room
   * before anything useful is pushed out; past that the cache degrades to
   * reading from disk, which is where it started.
   */
  readonly maxFilesPerRoot?: number;
  /**
   * How long a mutable root's entries are trusted without a `stat`.
   *
   * Zero means every lookup revalidates, which is the behaviour to reach for
   * when a test needs an edit visible immediately.
   */
  readonly revalidateAfterMs?: number;
  readonly now?: () => number;
}

/**
 * The store itself.
 *
 * A class rather than module-level maps so a test can build an isolated one,
 * and so the defaults are stated in one place. The process-wide instance is
 * `themeFileCache` below.
 */
export class ThemeFileCache {
  /**
   * Insertion-ordered, which is what makes eviction cheap — the same property
   * `MemoryPageCache` relies on. Re-inserting on use moves a root to the end.
   */
  private readonly roots = new Map<string, RootCache>();
  private bytes = 0;

  private readonly maxBytes: number;
  private readonly maxRoots: number;
  private readonly maxFilesPerRoot: number;
  private readonly revalidateAfterMs: number;
  private readonly now: () => number;

  constructor(options: ThemeFileCacheOptions = {}) {
    this.maxBytes = options.maxBytes ?? 64 * 1024 * 1024;
    this.maxRoots = options.maxRoots ?? 64;
    this.maxFilesPerRoot = options.maxFilesPerRoot ?? 2048;
    this.revalidateAfterMs = options.revalidateAfterMs ?? 1_000;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * This root's cache, created on demand and moved to the end of the LRU.
   *
   * `immutable` is fixed by the first caller and not re-read, because two
   * sources disagreeing about whether the same directory can change is a
   * contradiction rather than a configuration — and resolving it towards
   * "immutable" would be the unsafe half.
   */
  private rootFor(root: string, immutable: boolean): RootCache {
    const existing = this.roots.get(root);
    if (existing) {
      this.roots.delete(root);
      this.roots.set(root, existing);
      return existing;
    }

    const created = new RootCache(immutable);
    this.roots.set(root, created);
    this.evict();
    return created;
  }

  /** Drops whole roots, oldest first, until both ceilings are respected. */
  private evict(): void {
    while (
      (this.bytes > this.maxBytes || this.roots.size > this.maxRoots) &&
      this.roots.size > 1
    ) {
      const oldest = this.roots.keys().next().value as string;
      const evicted = this.roots.get(oldest);
      this.roots.delete(oldest);
      if (evicted) this.bytes -= evicted.bytes;
    }
  }

  /** Whether this root's entries may be trusted without touching the disk. */
  private fresh(cache: RootCache): boolean {
    if (cache.immutable) return true;
    if (this.revalidateAfterMs === 0) return false;
    return this.now() - cache.sweptAt < this.revalidateAfterMs;
  }

  /**
   * A cached entry for this path, or null to say "go and read it".
   *
   * Deliberately does NOT revalidate on its own. Revalidation is a whole-root
   * sweep driven by `refresh`, so that one pass serves every lookup in the
   * window AND decides the generation — a per-entry check would have each file
   * discovering a change at a different moment, which is how a page renders
   * half of one edit.
   */
  file(root: string, immutable: boolean, path: string): FileEntry | null {
    const cache = this.rootFor(root, immutable);
    if (!this.fresh(cache)) return null;
    return cache.files.get(path) ?? null;
  }

  /** Remembers one lookup. `bytes` is null for an absent path. */
  storeFile(
    root: string,
    immutable: boolean,
    path: string,
    real: string | null,
    bytes: Buffer | null,
    info: Stats | null,
  ): void {
    const cache = this.rootFor(root, immutable);

    const previous = cache.files.get(path);
    if (previous?.bytes) {
      cache.bytes -= previous.bytes.length;
      this.bytes -= previous.bytes.length;
    }

    cache.files.set(path, {
      real,
      bytes,
      mtimeMs: info?.mtimeMs ?? 0,
      size: info?.size ?? 0,
      ino: Number(info?.ino ?? 0),
    });

    if (bytes) {
      cache.bytes += bytes.length;
      this.bytes += bytes.length;
    }

    // Oldest-first within the root, so a theme's own files survive a burst of
    // lookups for names that are not in it — see `maxFilesPerRoot`.
    while (cache.files.size > this.maxFilesPerRoot) {
      const oldest = cache.files.keys().next().value as string;
      const evicted = cache.files.get(oldest);
      cache.files.delete(oldest);
      if (evicted?.bytes) {
        cache.bytes -= evicted.bytes.length;
        this.bytes -= evicted.bytes.length;
      }
    }

    this.evict();
  }

  listing(root: string, immutable: boolean, directory: string): readonly string[] | null {
    const cache = this.rootFor(root, immutable);
    if (!this.fresh(cache)) return null;
    return cache.dirs.get(directory)?.names ?? null;
  }

  storeListing(
    root: string,
    immutable: boolean,
    directory: string,
    names: readonly string[],
    mtimeMs: number,
  ): void {
    this.rootFor(root, immutable).dirs.set(directory, { names, mtimeMs });
  }

  /** The real path of the root, resolved once. */
  realRoot(root: string, immutable: boolean): string | null {
    return this.rootFor(root, immutable).realRoot;
  }

  storeRealRoot(root: string, immutable: boolean, real: string): void {
    this.rootFor(root, immutable).realRoot = real;
  }

  /**
   * Brings this root up to date, and answers what generation it is now at.
   *
   * The whole invalidation story runs through here. An immutable root answers
   * immediately with generation 0. A mutable one, once its window has elapsed,
   * re-`stat`s everything it holds; anything that moved is dropped and the
   * generation advances, which is the signal every compiled template keyed on
   * this root is now wrong.
   *
   * Awaited by the render path before it chooses an engine, so an edit is
   * visible on the NEXT request rather than the one after it — a cache a
   * developer has to refresh twice to get past is a cache that reads as a bug.
   */
  async refresh(root: string, immutable: boolean): Promise<number> {
    const cache = this.rootFor(root, immutable);
    if (cache.immutable) return 0;
    if (this.fresh(cache)) return cache.generation;

    // One sweep per root at a time. Without this, thirty concurrent requests
    // arriving on an expired window would each stat the whole theme.
    cache.sweeping ??= this.sweep(cache).finally(() => {
      cache.sweeping = null;
    });
    await cache.sweeping;

    return cache.generation;
  }

  /** The current generation without touching the disk, for a cheap key. */
  generation(root: string, immutable: boolean): number {
    return this.rootFor(root, immutable).immutable ? 0 : this.rootFor(root, immutable).generation;
  }

  private async sweep(cache: RootCache): Promise<void> {
    let changed = false;

    for (const [path, entry] of [...cache.files]) {
      /**
       * An ABSENT path is retired rather than re-checked.
       *
       * Confirming that a file is still missing costs the same `stat` as
       * discovering that it appeared, and dropping the entry makes the next
       * lookup do that read anyway — with the difference that a theme which
       * gained a `templates/product.custom.json` is then rendered with it
       * instead of without.
       */
      if (entry.real === null || entry.bytes === null) {
        cache.files.delete(path);
        changed = true;
        continue;
      }

      let info: Stats;
      try {
        info = await stat(entry.real);
      } catch {
        // Gone. The entry goes with it, and the theme has changed.
        cache.files.delete(path);
        cache.bytes -= entry.bytes.length;
        this.bytes -= entry.bytes.length;
        changed = true;
        continue;
      }

      if (
        info.mtimeMs === entry.mtimeMs &&
        info.size === entry.size &&
        Number(info.ino) === entry.ino
      ) {
        continue;
      }

      cache.files.delete(path);
      cache.bytes -= entry.bytes.length;
      this.bytes -= entry.bytes.length;
      changed = true;
    }

    /**
     * Directories are checked by their own `mtime`, which moves when a name is
     * added, removed or renamed — not when a file's contents change. That is
     * exactly the question a listing asks, and the file loop above is what
     * answers the other one.
     */
    for (const [directory, entry] of [...cache.dirs]) {
      const real = cache.realRoot;
      if (!real) break;
      try {
        const info = await stat(`${real}/${directory}`);
        if (info.mtimeMs === entry.mtimeMs) continue;
      } catch {
        // A theme directory that disappeared is a change like any other.
      }
      cache.dirs.delete(directory);
      changed = true;
    }

    if (changed) cache.generation++;
    cache.sweptAt = this.now();
  }

  /** Forgets everything. For tests, and for a process that wants a clean slate. */
  clear(): void {
    this.roots.clear();
    this.bytes = 0;
  }

  stats(): { roots: number; bytes: number } {
    return { roots: this.roots.size, bytes: this.bytes };
  }
}

/**
 * How long a mutable theme root's files are trusted, from the environment.
 *
 * Read once: a value that could change between two reads in the same render
 * would make one page half-revalidated.
 */
function configuredWindow(): number {
  const raw = process.env.DF_THEME_CACHE_MS;
  if (raw === undefined || raw.trim() === '') return 1_000;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1_000;
}

/**
 * The process-wide cache.
 *
 * A module singleton because the thing it has to outlive is the source
 * instance, and a new `FilesystemThemeSource` is built for every request that
 * resolves a store.
 */
export const themeFileCache = new ThemeFileCache({ revalidateAfterMs: configuredWindow() });
