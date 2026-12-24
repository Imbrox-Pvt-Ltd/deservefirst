/**
 * Storefront · application/setting-records.ts
 * The pages, posts, blogs and entries that settings name, read together.
 *
 * Every setting of a template is read before its sections are rendered, so
 * what they name is asked for in one go: two queries for each kind of record,
 * however many settings there are. Whether a visitor may see a record is
 * decided by the reader that fields use too. A draft, a deleted record,
 * another store's and an entry of a type closed to themes are simply not there.
 * Layer: application.
 */

import { fileIdsLinkedIn } from '../../modules/files/contracts';
import { imageDrop } from '../domain/drops/catalog';
import type { DropContext } from '../domain/drops/define';
import { articleDrop, blogDrop, pageDrop } from '../domain/drops/content';
import { entryPageDrop, libraryVideoDrop, type EntryRow, type LibraryFileRow } from '../domain/drops/custom-fields';
import { FOLLOWED_LOADERS, type EntryReader, type NamedKind } from '../domain/entry-loaders';

/** Where a render keeps it: a symbol, so that no theme can name it. */
export const SETTING_RECORDS: unique symbol = Symbol('setting records');

/** How many names a page may give that were changed since. Each is looked up by itself. */
const MOST_RENAMED = 20;

type Row = { readonly id: string };
type ByIds = (ids: readonly string[]) => Promise<readonly Row[]>;

export interface SettingReader extends EntryReader {
  currentHandle?(kind: 'blog' | 'article' | 'page', handle: string): Promise<string | null>;
}

const DROPS: Readonly<Record<NamedKind, (row: never, context: DropContext) => unknown>> = {
  page: pageDrop as never,
  blog: blogDrop as never,
  article: articleDrop as never,
  entry: ((row: EntryRow, context: DropContext) => entryPageDrop(row, context)) as never,
};

/** A file of the library, as the object a theme reads. */
export interface FileSetting {
  readonly src: string;
  readonly drop: object;
}

interface Wanted {
  readonly names: Set<string>;
  readonly found: Promise<ReadonlyMap<string, unknown>>;
}

export class SettingRecords {
  private readonly waiting = new Map<NamedKind, Wanted>();
  private readonly known = new Map<string, Promise<unknown>>();
  private renamed = 0;
  private files: { readonly ids: Set<string>; readonly found: Promise<ReadonlyMap<string, LibraryFileRow>> } | null = null;

  constructor(
    private readonly data: SettingReader,
    private readonly context: DropContext,
    /** How a date in a text setting is written. */
    readonly language: string,
    private readonly storeId = '',
  ) {}

  /** The library's file that a picture or video setting holds the address of, or null when it is none of ours. */
  fileAt(address: string): string | null {
    if (!this.data.libraryFiles || /\s/.test(address)) return null;
    return fileIdsLinkedIn(address, this.storeId)[0] ?? null;
  }

  /** That file, when it is still there and is of this kind. All that are asked for at once are read in one query. */
  async file(id: string, kind: 'image' | 'video'): Promise<FileSetting | null> {
    const row = (await this.gatherFile(id)).get(id);
    if (!row?.mimeType.startsWith(`${kind}/`)) return null;
    return { src: row.src, drop: kind === 'image' ? imageDrop(row, this.context) : libraryVideoDrop(row, this.context) };
  }

  private gatherFile(id: string): Promise<ReadonlyMap<string, LibraryFileRow>> {
    if (!this.files) {
      const ids = new Set<string>();
      const found = new Promise<void>((resolve) => setImmediate(resolve)).then(async () => {
        this.files = null;
        const rows = (await this.data.libraryFiles?.([...ids])) ?? [];
        return new Map(rows.map((row) => [row.id, row]));
      });
      this.files = { ids, found };
    }
    this.files.ids.add(id);
    return this.files.found;
  }

  /** The record of this name, or null when a visitor may not see one. */
  named(kind: NamedKind, name: string): Promise<unknown> {
    const key = `${kind}:${name}`;
    const known = this.known.get(key);
    if (known) return known;
    const wanted = this.waiting.get(kind) ?? this.gather(kind);
    wanted.names.add(name);
    const answer = wanted.found.then((found) => found.get(name) ?? null);
    this.known.set(key, answer);
    return answer;
  }

  /** Waits until everything that reads at the same time has said what it wants. */
  private gather(kind: NamedKind): Wanted {
    const names = new Set<string>();
    const found = new Promise<void>((resolve) => setImmediate(resolve)).then(() => {
      this.waiting.delete(kind);
      return this.read(kind, [...names]);
    });
    const wanted = { names, found };
    this.waiting.set(kind, wanted);
    return wanted;
  }

  private async read(kind: NamedKind, names: readonly string[]): Promise<ReadonlyMap<string, unknown>> {
    const ids = new Map(await this.data.idsNamed?.(kind, names));
    if (kind !== 'entry') {
      // A name that somebody holds today means that record. Only then an older one.
      for (const name of names) {
        if (ids.has(name) || this.renamed >= MOST_RENAMED || !this.data.currentHandle) continue;
        this.renamed += 1;
        const now = await this.data.currentHandle(kind, name);
        const id = now && (await this.data.idsNamed?.(kind, [now]))?.get(now);
        if (id) ids.set(name, id);
      }
    }
    const load = this.context.load[FOLLOWED_LOADERS[kind]] as ByIds | undefined;
    const rows = new Map(((await load?.([...new Set(ids.values())])) ?? []).map((row) => [row.id, row]));
    const drops = new Map([...rows].map(([id, row]) => [id, DROPS[kind](row as never, this.context)]));
    return new Map([...ids].flatMap(([name, id]) => (drops.has(id) ? [[name, drops.get(id)] as const] : [])));
  }
}
