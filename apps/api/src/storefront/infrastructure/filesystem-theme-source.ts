/**
 * Storefront · infrastructure/filesystem-theme-source.ts
 * A theme read from a directory on disk.
 *
 * This is the development and conformance implementation — it is how
 * `theme/broadcast` gets rendered in a test. Production themes live in object
 * storage and get their own implementation of the same interface; the renderer
 * does not change.
 *
 * Every path goes through `confinePath` first and is then resolved against the
 * root with `path.resolve`, and the result is checked to still be inside it.
 * Two checks rather than one because they fail differently: the first refuses
 * paths that do not look like theme paths, the second catches anything the
 * platform's own path handling would resolve elsewhere — a symlink in the theme
 * directory being the obvious one.
 * Layer: infrastructure.
 */

import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import { join, resolve, sep } from 'node:path';

import {
  confinePath,
  NESTED_THEME_DIRECTORIES,
  THEME_DIRECTORIES,
  ThemePathError,
  type ThemeSource,
} from '../domain/theme-source';
import { themeFileCache, type ThemeFileCache } from './theme-file-cache';

export interface FilesystemThemeSourceOptions {
  /**
   * These files will never be written again.
   *
   * True for a PUBLISHED version — `.versions/<theme>/v_<hash>/` is
   * content-addressed, and publishing writes a new directory rather than
   * touching this one. It is what lets the cache skip revalidation entirely
   * and lets the engine keep compiled templates for as long as the process
   * lives.
   *
   * False, and deliberately the default, for the development directory a theme
   * is edited in: a developer saving a file expects the next request to render
   * it, and assuming otherwise is the one mistake here that reads as "the
   * platform ignored my change".
   */
  readonly immutable?: boolean;
  /** For tests that need their own, isolated from the process-wide store. */
  readonly cache?: ThemeFileCache;
}

/** Every folder a theme file can be in. */
const LISTED: readonly string[] = [...THEME_DIRECTORIES, ...NESTED_THEME_DIRECTORIES];

export class FilesystemThemeSource implements ThemeSource {
  private readonly root: string;
  private readonly immutable: boolean;
  private readonly cache: ThemeFileCache;

  constructor(root: string, options: FilesystemThemeSourceOptions = {}) {
    this.root = resolve(root);
    this.immutable = options.immutable ?? false;
    this.cache = options.cache ?? themeFileCache;
  }

  /**
   * A token that changes whenever these files might have.
   *
   * The contract in `ThemeSource.reuseKey`. For an immutable root it is the
   * path and nothing else, because nothing can change. For a mutable one it
   * carries the generation the cache's sweep is up to, so the moment an edit is
   * noticed every compiled template keyed on the old value is abandoned —
   * which is how a theme change still propagates now that the engine keeps
   * parsed templates between requests (**B82-023**).
   *
   * `await`ed rather than read, because the sweep that could move the
   * generation is the one this call is here to trigger.
   */
  async reuseKey(): Promise<string> {
    if (this.immutable) return `fs:${this.root}:immutable`;
    return `fs:${this.root}:g${await this.cache.refresh(this.root, false)}`;
  }

  /** The resolved real root, cached across instances on the same directory. */
  private async resolvedRoot(): Promise<string> {
    const known = this.cache.realRoot(this.root, this.immutable);
    if (known !== null) return known;

    const real = await realpath(this.root);
    this.cache.storeRealRoot(this.root, this.immutable, real);
    return real;
  }

  /**
   * The absolute path for a theme-relative one, or null if it escapes.
   *
   * `realpath` is what closes the symlink case: `snippets/card.liquid` can be a
   * legitimate-looking name pointing at `/etc/passwd`, and a check on the
   * unresolved path would pass it.
   */
  private async locate(confined: string): Promise<string | null> {
    const candidate = resolve(this.root, confined);
    if (!candidate.startsWith(this.root + sep)) return null;

    try {
      const realRoot = await this.resolvedRoot();
      const real = await realpath(candidate);
      // Outside the theme after following links — refuse, whatever it is.
      if (real !== realRoot && !real.startsWith(realRoot + sep)) return null;
      return real;
    } catch {
      // Does not exist. Not an error here: callers ask about absent files.
      return null;
    }
  }

  /**
   * One lookup, cached: where the path resolves to and what is in it.
   *
   * `locate`, `stat` and `readFile` were three separate syscall trips on every
   * question — and `read`, `readBytes` and `exists` each asked their own. One
   * entry answers all three, which is most of **B82-024**: a product page's 132
   * files were 396 syscalls per request and are now none, within the window.
   *
   * A path that fails `confinePath` is NOT cached. It is a pure string check
   * with no syscall to save, and `renderSectionAlone` takes its name from a
   * query string — so caching refusals would let a visitor fill the map with
   * names nobody will ask for again.
   */
  private async entryFor(path: string): Promise<{ real: string | null; bytes: Buffer | null }> {
    let confined: string;
    try {
      confined = confinePath(path);
    } catch (error) {
      if (error instanceof ThemePathError) return { real: null, bytes: null };
      throw error;
    }

    const cached = this.cache.file(this.root, this.immutable, confined);
    if (cached) return { real: cached.real, bytes: cached.bytes };

    const real = await this.locate(confined);
    let bytes: Buffer | null = null;
    let info: Stats | null = null;

    if (real !== null) {
      try {
        info = await stat(real);
        // A directory read would otherwise throw EISDIR from inside a render.
        bytes = info.isFile() ? await readFile(real) : null;
      } catch {
        bytes = null;
        info = null;
      }
    }

    this.cache.storeFile(this.root, this.immutable, confined, real, bytes, info);
    return { real, bytes };
  }

  async read(path: string): Promise<string | null> {
    const bytes = await this.readBytes(path);
    return bytes === null ? null : bytes.toString('utf8');
  }

  /**
   * The bytes, which is what everything else here is built on.
   *
   * `read` decodes these rather than reading the file twice, so a template and
   * an asset cannot disagree about what is on disk.
   */
  async readBytes(path: string): Promise<Buffer | null> {
    return (await this.entryFor(path)).bytes;
  }

  async exists(path: string): Promise<boolean> {
    return (await this.entryFor(path)).bytes !== null;
  }

  async list(directory: string): Promise<readonly string[]> {
    if (!LISTED.includes(directory)) return [];

    const cached = this.cache.listing(this.root, this.immutable, directory);
    if (cached) return cached;

    try {
      const absolute = join(this.root, directory);
      const entries = await readdir(absolute, { withFileTypes: true });
      const names = entries
        .filter((entry) => entry.isFile())
        // Names that would not survive `confinePath` are not offered, so
        // listing and reading agree about what exists.
        .filter((entry) => /^[A-Za-z0-9][\w.-]*$/.test(entry.name) && !entry.name.includes('..'))
        .map((entry) => entry.name)
        .sort();

      /**
       * Stored with the DIRECTORY's own mtime, which is what the sweep
       * compares. It moves when a name is added, removed or renamed — exactly
       * the events that make a listing wrong, and none of the ones that only
       * change a file's contents.
       */
      await this.resolvedRoot();
      let mtimeMs = 0;
      try {
        mtimeMs = (await stat(absolute)).mtimeMs;
      } catch {
        // A directory we just read and cannot stat: cache the names with a
        // zero mtime, which the sweep treats as always changed.
      }
      this.cache.storeListing(this.root, this.immutable, directory, names, mtimeMs);

      return names;
    } catch {
      return [];
    }
  }

  /** Every theme-relative path this theme holds, for template resolution. */
  async manifest(): Promise<ReadonlySet<string>> {
    const paths = new Set<string>();
    for (const directory of LISTED) {
      for (const name of await this.list(directory)) {
        paths.add(`${directory}/${name}`);
      }
    }
    return paths;
  }
}

/**
 * A theme held in memory, for tests and for the editor's unsaved preview.
 *
 * Deliberately the same confinement: a test that could read a path the real
 * source refuses would prove the renderer works on inputs production rejects.
 */
export class InMemoryThemeSource implements ThemeSource {
  constructor(private readonly files: Readonly<Record<string, string>>) {}

  private confine(path: string): string | null {
    try {
      return confinePath(path);
    } catch {
      return null;
    }
  }

  async read(path: string): Promise<string | null> {
    const confined = this.confine(path);
    return confined ? (this.files[confined] ?? null) : null;
  }

  /**
   * The same files as bytes.
   *
   * This source holds strings, so there is nothing binary to preserve — but
   * without it the editor's preview serves no assets at all, because the
   * transport asks for bytes and a source that cannot answer serves nothing.
   * A preview with no stylesheet is a preview that lies about the page.
   */
  async readBytes(path: string): Promise<Buffer | null> {
    const contents = await this.read(path);
    return contents === null ? null : Buffer.from(contents, 'utf8');
  }

  async exists(path: string): Promise<boolean> {
    const confined = this.confine(path);
    return confined ? confined in this.files : false;
  }

  async list(directory: string): Promise<readonly string[]> {
    return Object.keys(this.files)
      .filter((path) => path.startsWith(`${directory}/`))
      .map((path) => path.slice(directory.length + 1))
      .sort();
  }

  async manifest(): Promise<ReadonlySet<string>> {
    return new Set(Object.keys(this.files));
  }
}
