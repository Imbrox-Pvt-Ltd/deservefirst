/**
 * Content · infrastructure/sql-entry-file-names.ts
 * What a file of entries calls the records its fields point at, and which
 * record of the open store such a name means.
 *
 * Everything is looked up here. An address is read as text and compared with
 * this store's own; nothing is ever fetched.
 * Layer: infrastructure.
 */

import type { FieldReference, ReferenceKind } from '@deservefirst/contracts';

import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { EntryFileNames, FieldReader, FoundName } from '../application';
import type { NamedReference, ReferenceNames } from '../domain';

/** The library, asked by whoever owns it. */
export interface FilesByName {
  /** The ids a name or an address of this store's stands for. A name may stand for several. */
  find(names: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>>;
  /** An address that says which file it is, however many share a name. */
  addressesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

type Row = Record<string, unknown>;
type Kind = Exclude<ReferenceKind, 'file'>;
interface Place {
  readonly table: string;
  /** What its handle is only unique within: written before it, as `recipe/soup`. */
  readonly within: { readonly table: string; readonly column: string; readonly name: string } | null;
}

const PLACES: Readonly<Record<Kind, Place>> = {
  entry: { table: 'metaobject_entries', within: { table: 'metaobject_definitions', column: 'definition_id', name: 'type' } },
  article: { table: 'blog_posts', within: { table: 'blogs', column: 'blog_id', name: 'handle' } },
  page: { table: 'pages', within: null },
  blog: { table: 'blogs', within: null },
};
const KINDS = Object.keys(PLACES) as Kind[];
const AT_ONCE = 500;

/** Entries are what the file is about; the rest is another permission's. */
const kindsFor = (reader: FieldReader): readonly Kind[] => (reader.canSeeContent === false ? ['entry'] : KINDS);

const lower = (value: unknown): string => String(value).trim().toLowerCase();
/** A file is found by its exact name; every handle is in lower case. */
const keyOf = ({ kind, contentTypeId, name }: NamedReference): string =>
  kind === 'file' ? `file||${name}` : `${kind}|${contentTypeId ?? ''}|${lower(name)}`;

export class SqlEntryFileNames implements EntryFileNames {
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    private readonly files: FilesByName,
  ) {
    this.query = new Query(executor, dialect, {
      storeScopedTables: ['metaobject_entries', 'metaobject_definitions', 'blog_posts', 'blogs', 'pages'],
    });
  }

  async find(names: readonly NamedReference[], reader: FieldReader): Promise<(name: NamedReference) => FoundName | null> {
    const found = new Map<string, FoundName>();
    for (const kind of kindsFor(reader)) {
      const asked = names.filter((one) => one.kind === kind);
      if (asked.length > 0) await this.findRecords(PLACES[kind], asked, found);
    }
    const files = reader.canSeeFiles !== false ? names.filter(({ kind }) => kind === 'file') : [];
    if (files.length > 0) {
      const held = await this.files.find([...new Set(files.map(({ name }) => name))]);
      for (const one of files) {
        const ids = held.get(one.name) ?? [];
        if (ids.length > 0) found.set(keyOf(one), ids.length === 1 ? { id: ids[0]! } : 'several');
      }
    }
    return (name) => found.get(keyOf(name)) ?? null;
  }

  private async findRecords({ table, within }: Place, asked: readonly NamedReference[], found: Map<string, FoundName>): Promise<void> {
    const named = asked.map((one) => {
      const name = lower(one.name);
      const slash = within && !one.contentTypeId ? name.indexOf('/') : -1;
      return { one, inside: slash > 0 ? name.slice(0, slash) : null, handle: name.slice(slash + 1) };
    });
    const insides = named.flatMap(({ inside }) => (inside === null ? [] : [inside]));
    const parents = within ? await this.rowsBy(within.table, ['id', within.name], within.name, insides) : [];
    const parentId = new Map(within ? parents.map((row) => [lower(row[within.name]), String(row.id)]) : []);

    const rows = await this.rowsBy(table, ['id', 'handle', ...(within ? [within.column] : [])], 'handle', named.map(({ handle }) => handle));
    const placed = new Map(rows.map((row) => [`${within ? String(row[within.column]) : ''}/${lower(row.handle)}`, String(row.id)]));
    for (const { one, inside, handle } of named) {
      const parent = within ? (one.contentTypeId ?? (inside === null ? undefined : parentId.get(inside))) : '';
      const id = parent === undefined ? undefined : placed.get(`${parent}/${handle}`);
      if (id) found.set(keyOf(one), { id });
    }
  }

  async of(references: readonly FieldReference[], reader: FieldReader): Promise<ReferenceNames> {
    const names = new Map<string, string>();
    const idsOf = (kind: ReferenceKind) => references.filter((one) => one.kind === kind).map(({ id }) => id);
    for (const kind of kindsFor(reader)) {
      const { table, within } = PLACES[kind];
      const rows = await this.rowsBy(table, ['id', 'handle', ...(within ? [within.column] : [])], 'id', idsOf(kind));
      const parents = within ? await this.rowsBy(within.table, ['id', within.name], 'id', rows.map((row) => String(row[within.column]))) : [];
      const parentName = new Map(within ? parents.map((row) => [String(row.id), String(row[within.name])]) : []);
      for (const row of rows) {
        const parent = within ? parentName.get(String(row[within.column])) : '';
        // Something in a type or a blog that is gone has no name to be found by.
        if (parent !== undefined) names.set(`${kind}|${String(row.id)}`, `${parent}${within ? '/' : ''}${String(row.handle)}`);
      }
    }
    const files = reader.canSeeFiles !== false ? [...new Set(idsOf('file'))] : [];
    if (files.length > 0) for (const [id, address] of await this.files.addressesOf(files)) names.set(`file|${id}`, address);
    return ({ kind, id }) => names.get(`${kind}|${id}`) ?? null;
  }

  private async rowsBy(table: string, columns: readonly string[], by: string, values: readonly string[]): Promise<readonly Row[]> {
    requireStoreContext('content.entryFileNames');
    const distinct = [...new Set(values)];
    const rows: Row[] = [];
    for (let at = 0; at < distinct.length; at += AT_ONCE) {
      const some = distinct.slice(at, at + AT_ONCE);
      rows.push(...(await this.query.table<Row>(table).select(...columns).whereIn(by, some).whereNull('deleted_at').get()));
    }
    return rows;
  }
}
