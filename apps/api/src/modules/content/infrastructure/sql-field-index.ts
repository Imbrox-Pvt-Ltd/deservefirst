/**
 * Content · infrastructure/sql-field-index.ts
 * `content_field_values` and `content_references`, kept with the records.
 *
 * A save reads its own record back inside its transaction and writes the rows
 * from that, so there is one way from a record to its rows, for a save and for
 * a build alike.
 *
 * `content_index_runs` has a row for each scope: what its index should hold and
 * how far that is built. Every save holds that row shared and every part of a
 * build holds it alone. So a build never meets a save halfway, and a save never
 * goes by fields that have changed under it. It also makes the build safe to
 * stop anywhere, and to run on two servers at once.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import {
  CONTENT_KINDS,
  ENTRY_FIELD_PREFIX,
  RECORD_FIELD_PREFIX,
  entryFieldKey,
  type ContentKind,
  type CustomFieldDefinition,
  type ListedFieldOwner,
} from '@deservefirst/contracts';

import { parseJsonColumn } from '../../../core/database';
import { and, col, compare, isNull, type Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { FieldIndex, IndexScope } from '../application/content-type-ports';
import {
  ContentInvariantError,
  fieldNameOf,
  planOf,
  referencesOf,
  valuesOf,
  withEntryText,
  type IndexedField,
  type MetaobjectDefinition,
  type MetaobjectEntry,
} from '../domain';

const VALUES = 'content_field_values';
const REFERENCES = 'content_references';
const RUNS = 'content_index_runs';
/** What a scope's plan says once its content type is deleted. */
const GONE = 'gone';
/** Records in one part of a build. A save waits for no longer than one part. */
const PART = 200;
/** Rows in one statement: both engines stop at 65,535 values. */
const CHUNK = 1_000;
const RECORD_SCOPES = CONTENT_KINDS.filter((kind): kind is ListedFieldOwner => kind !== 'entry');

const RECORDS: Readonly<Record<ContentKind, string>> = {
  entry: 'metaobject_entries',
  article: 'blog_posts',
  page: 'pages',
  blog: 'blogs',
};
const FIELD_VALUES: Readonly<Record<ListedFieldOwner, string>> = {
  article: 'blog_posts_metafields',
  page: 'pages_metafields',
  blog: 'blogs_metafields',
};

export interface IndexedFieldsPorts {
  /** Null once it is deleted. */
  readonly definition: (id: string) => Promise<MetaobjectDefinition | null>;
  readonly customFields: (owner: ListedFieldOwner) => Promise<
    readonly (CustomFieldDefinition & { readonly filterable?: boolean; readonly uniqueValues?: boolean })[]
  >;
  readonly warn?: (message: string, error: unknown) => void;
}

/** The fields of one scope as they are now. */
interface Shape {
  readonly fields: readonly IndexedField[];
  /** The type of these entries. Null for posts, pages and blogs. */
  readonly definition: MetaobjectDefinition | null;
  readonly plan: string;
}

export interface IndexState {
  readonly fields: readonly IndexedField[];
  readonly ready: boolean;
  readonly done: number;
  readonly total: number;
  /** Records whose value in a field without repeats was there already. */
  readonly repeated: number;
}

type RunRow = {
  id: string;
  scope: string;
  wanted_plan: string;
  built_plan: string | null;
  last_owner_id: string | null;
  done_rows: number | null;
  total_rows: number | null;
  repeated_values: number | null;
};
type ValueRow = { id: string; field_key: string; text_value: string | null; number_value: string | null; unique_value: string | null };

/** A value one record has, asked for by another. */
interface Claim {
  readonly field: IndexedField;
  readonly digest: string;
}

class ValueTaken extends Error {
  constructor(
    readonly field: IndexedField,
    readonly holder: string,
  ) {
    super('taken');
  }
}

/** Somebody stored one of these between the look and the write. */
class ValueTakenMeanwhile extends Error {
  constructor(readonly claims: readonly Claim[]) {
    super('taken meanwhile');
  }
}

const nameOf = (scope: IndexScope): string => (scope.kind === 'entry' ? scope.typeId : scope.kind);
const scopeNamed = (name: string): IndexScope =>
  (RECORD_SCOPES as readonly string[]).includes(name)
    ? { kind: name as ListedFieldOwner }
    : { kind: 'entry', typeId: name };

const isRepeat = (error: unknown): boolean =>
  ['ER_DUP_ENTRY', '23505'].includes(String((error as { code?: unknown } | null)?.code));

const inParts = <T>(all: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, at) => all.slice(at * size, (at + 1) * size));

export class SqlFieldIndex implements FieldIndex {
  constructor(
    private readonly query: Query,
    private readonly ports: IndexedFieldsPorts,
  ) {}

  // --- with a record ------------------------------------------------------------

  async saving<T>(scope: IndexScope, ownerId: string, write: () => Promise<T>): Promise<T> {
    let outdated = false;
    try {
      const saved = await this.query.together(async () => {
        const run = await this.run(scope).forShare().first();
        const written = await write();
        const shape = await this.shapeOf(scope);
        if (shape) await this.rewrite(scope, shape, [ownerId], 'save');
        outdated = shape !== null && run?.wanted_plan !== shape.plan;
        return written;
      });
      // Fields that changed without this being told. The build puts it right.
      if (outdated) await this.quietly(() => this.want(scope));
      return saved;
    } catch (error) {
      if (error instanceof ValueTaken) throw await this.refusal(scope, error.field, error.holder);
      if (!(error instanceof ValueTakenMeanwhile)) throw error;
      const holders = await this.holdersOf(error.claims, [ownerId]);
      for (const { field, digest } of error.claims) {
        const holder = holders.get(`${field.fieldKey} ${digest}`);
        if (holder) throw await this.refusal(scope, field, holder);
      }
      // Whoever had it has let it go again.
      return this.saving(scope, ownerId, write);
    }
  }

  async removing(scope: IndexScope, ownerId: string, write: () => Promise<void>): Promise<void> {
    await this.query.together(async () => {
      await this.run(scope).forShare().first();
      await write();
      await this.erase([ownerId]);
    });
  }

  // --- when fields change -------------------------------------------------------

  async typeChanged<T>(definitionId: string, write: () => Promise<T>): Promise<T> {
    const scope: IndexScope = { kind: 'entry', typeId: definitionId };
    const done = await this.query.together(async () => {
      // Taken first, as a save takes it first: then neither waits for what the other holds.
      await this.run(scope).forUpdate().first();
      const written = await write();
      await this.wantInside(scope);
      return written;
    });
    // A small type is finished at once. The rest of a large one is the job's.
    await this.quietly(() => this.advance(scope));
    return done;
  }

  /** The store's own fields on its posts, pages or blogs are other ones now. */
  async fieldsChanged(owner: ListedFieldOwner): Promise<void> {
    await this.want({ kind: owner });
    await this.quietly(() => this.advance({ kind: owner }));
  }

  // --- building -----------------------------------------------------------------

  /** Stores with something to build. Asked once for all of them. */
  async due(): Promise<readonly { readonly store_id: string }[]> {
    const open = await this.query
      .table<{ store_id: string }>(RUNS, { scope: 'none' })
      .distinct()
      .select('store_id')
      .whereNull('built_plan')
      .get();
    const without = (table: string, alias: string, store: string, scope: string | null) => {
      const query = this.query
        .table<{ store_id: string }>(table, { scope: 'none', alias })
        .distinct()
        .select({ expression: col(`${alias}.${store}`), alias: 'store_id' });
      const on = compare(col('r.store_id'), '=', col(`${alias}.${store}`));
      return query
        .leftJoin(RUNS, and(on, compare(col('r.scope'), '=', scope ?? col(`${alias}.id`))), 'r')
        .whereCondition(isNull(col('r.id')))
        .whereNull(`${alias}.deleted_at`)
        .get();
    };
    const fresh = await without('stores', 's', 'id', 'page');
    const unknown = await without('metaobject_definitions', 'd', 'store_id', null);
    return [...new Set([...open, ...fresh, ...unknown].map((row) => row.store_id))].map((store_id) => ({ store_id }));
  }

  /** Builds what this store's index lacks, until it is whole or the time is over. */
  async build(limitMs = 20_000): Promise<void> {
    const until = Date.now() + limitMs;
    for (const scope of await this.unknownScopes()) await this.want(scope);
    const open = await this.query.table<RunRow>(RUNS).select('scope').whereNull('built_plan').orderBy('scope').get();
    for (const { scope } of open) {
      while (await this.advance(scopeNamed(scope))) if (Date.now() >= until) return;
    }
  }

  /** One part. Answers whether there is more. */
  async advance(scope: IndexScope): Promise<boolean> {
    return this.query.together(async () => {
      const run = await this.run(scope).forUpdate().first();
      if (!run || run.built_plan !== null) return false;
      const shape = await this.shapeOf(scope);
      if ((shape?.plan ?? GONE) !== run.wanted_plan) {
        await this.wantInside(scope);
        return true;
      }

      const records = () => {
        const all = this.query.table<{ id: string; deleted_at: unknown }>(RECORDS[scope.kind]);
        return scope.kind === 'entry' ? all.where('definition_id', scope.typeId) : all;
      };
      const total = run.total_rows ?? (await records().count());
      const next = records().select('id', 'deleted_at').orderBy('id').limit(PART);
      const rows = await (run.last_owner_id ? next.where('id', '>', run.last_owner_id) : next).get();
      const live = shape ? rows.filter((row) => row.deleted_at === null).map((row) => row.id) : [];
      const dead = rows.map((row) => row.id).filter((id) => !live.includes(id));
      await this.erase(dead);
      const { repeated } = shape ? await this.rewrite(scope, shape, live, 'build') : { repeated: 0 };

      const more = rows.length === PART;
      if (!more && !shape) {
        await this.query.table(RUNS).where('id', run.id).delete();
        return false;
      }
      await this.query.table(RUNS).where('id', run.id).update({
        last_owner_id: rows[rows.length - 1]?.id ?? run.last_owner_id,
        done_rows: (run.done_rows ?? 0) + rows.length,
        total_rows: total,
        repeated_values: (run.repeated_values ?? 0) + repeated,
        built_plan: more ? null : run.wanted_plan,
        updated_at: new Date(),
      });
      return more;
    });
  }

  // --- for whoever reads it -----------------------------------------------------

  async state(scope: IndexScope): Promise<IndexState> {
    const [shape, run] = await Promise.all([this.shapeOf(scope), this.run(scope).first()]);
    return {
      fields: shape?.fields ?? [],
      ready: shape !== null && run !== null && run.built_plan === shape.plan,
      done: run?.done_rows ?? 0,
      total: run?.total_rows ?? 0,
      repeated: run?.repeated_values ?? 0,
    };
  }

  /** Whether every record of the store is in it, so an empty answer means nobody. */
  async isWhole(): Promise<boolean> {
    if ((await this.unknownScopes()).length > 0) return false;
    return (await this.query.table(RUNS).whereNull('built_plan').count()) === 0;
  }

  /** Which of these values somebody has in a field without repeats, and who. */
  async taken(scope: IndexScope, source: string, values: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const field = (await this.shapeOf(scope))?.fields.find((one) => one.source === source && one.uniqueValues);
    if (!field) return new Map();
    const asked = values.flatMap((value) => {
      const digest = valuesOf(field, value)[0]?.unique;
      return digest ? [{ value, digest }] : [];
    });
    const holders = await this.holdersOf(asked.map(({ digest }) => ({ field, digest })));
    return new Map(
      asked.flatMap(({ value, digest }) => {
        const holder = holders.get(`${field.fieldKey} ${digest}`);
        return holder ? [[value, holder] as const] : [];
      }),
    );
  }

  // --- inside -------------------------------------------------------------------

  private run(scope: IndexScope) {
    return this.query.table<RunRow>(RUNS).where('scope', nameOf(scope));
  }

  private async unknownScopes(): Promise<readonly IndexScope[]> {
    const [known, types] = await Promise.all([
      this.query.table<{ scope: string }>(RUNS).select('scope').get(),
      this.query.table<{ id: string }>('metaobject_definitions').select('id').whereNull('deleted_at').get(),
    ]);
    const have = new Set(known.map((row) => row.scope));
    return [...RECORD_SCOPES, ...types.map((row) => row.id)].filter((name) => !have.has(name)).map(scopeNamed);
  }

  private want(scope: IndexScope): Promise<void> {
    return this.query.together(() => this.wantInside(scope));
  }

  /** Says what the index should hold. A build under way for something else begins again. */
  private async wantInside(scope: IndexScope): Promise<void> {
    const run = await this.run(scope).forUpdate().first();
    const plan = (await this.shapeOf(scope))?.plan ?? GONE;
    if (run?.wanted_plan === plan) return;
    const start = {
      wanted_plan: plan,
      built_plan: null,
      last_owner_id: null,
      done_rows: 0,
      total_rows: null,
      repeated_values: 0,
      updated_at: new Date(),
    };
    if (run) await this.query.table(RUNS).where('id', run.id).update(start);
    // Two servers may both find it missing, and want the same.
    else {
      await this.query
        .table(RUNS)
        .upsert([{ id: randomUUID(), scope: nameOf(scope), ...start }], { conflict: ['store_id', 'scope'], update: ['updated_at'] });
    }
  }

  private async shapeOf(scope: IndexScope): Promise<Shape | null> {
    if (scope.kind !== 'entry') {
      const fields = (await this.ports.customFields(scope.kind)).map((field) => ({
        fieldKey: field.id,
        source: field.id,
        token: `${RECORD_FIELD_PREFIX}${fieldNameOf(field)}`,
        name: field.name,
        type: field.type,
        filterable: field.filterable === true,
        uniqueValues: field.uniqueValues === true,
      }));
      return { fields, definition: null, plan: planOf(fields) };
    }
    const definition = await this.ports.definition(scope.typeId);
    if (!definition) return null;
    const fields = definition.fields.map((field) => ({
      fieldKey: entryFieldKey(definition.id, field.key),
      source: field.key,
      token: `${ENTRY_FIELD_PREFIX}${field.key}`,
      name: field.name,
      type: field.type,
      filterable: field.filterable === true,
      uniqueValues: field.uniqueValues === true,
    }));
    return { fields, definition, plan: planOf(fields, definition.displayNameKey) };
  }

  /** What these records hold now, by record and by where a field's value is kept. */
  private async heldBy(scope: IndexScope, shape: Shape, ids: readonly string[], renames: boolean) {
    const held = new Map<string, ReadonlyMap<string, unknown>>();
    if (ids.length === 0) return held;
    if (scope.kind !== 'entry') {
      const rows = await this.query
        .table<{ owner_id: string; definition_id: string | null; value: string | null }>(FIELD_VALUES[scope.kind])
        .select('owner_id', 'definition_id', 'value')
        .whereIn('owner_id', [...ids])
        .get();
      for (const id of ids) {
        held.set(id, new Map(rows.flatMap((row) => (row.owner_id === id && row.definition_id ? [[row.definition_id, row.value]] : []))));
      }
      return held;
    }
    const rows = await this.query
      .table<{ id: string; handle: string; values: unknown; display_name: string | null; search_text: string | null }>(RECORDS.entry)
      .select('id', 'handle', 'values', 'display_name', 'search_text')
      .whereIn('id', [...ids])
      .get();
    for (const row of rows) {
      const values = (parseJsonColumn(row.values) ?? {}) as Record<string, unknown>;
      held.set(row.id, new Map(Object.entries(values)));
      if (!renames) continue;
      // The field that names an entry may be another one now.
      const { displayName, searchText } = withEntryText(shape.definition!, { handle: row.handle, values } as MetaobjectEntry);
      if (displayName === row.display_name && searchText === row.search_text) continue;
      await this.query.table(RECORDS.entry).where('id', row.id).update({ display_name: displayName, search_text: searchText });
    }
    return held;
  }

  /**
   * Puts these records' rows in place of the ones they had.
   *
   * A value that is there already is refused in a save and only counted in a
   * build: the record that has it keeps it, and the other is asked to change
   * its own when somebody next moves that value. Until then it can be saved,
   * hidden and deleted like any record.
   */
  private async rewrite(
    scope: IndexScope,
    shape: Shape,
    ids: readonly string[],
    during: 'save' | 'build',
  ): Promise<{ readonly repeated: number }> {
    const held = await this.heldBy(scope, shape, ids, during === 'build');
    const kept = [...held].flatMap(([ownerId, values]) =>
      shape.fields.flatMap((field) =>
        valuesOf(field, values.get(field.source)).map((value) => ({ ownerId, field, value })),
      ),
    );
    const claims = kept.flatMap(({ field, value }) => (value.unique ? [{ field, digest: value.unique }] : []));
    const holders = await this.holdersOf(claims);
    const before = during === 'save' && claims.length > 0 ? await this.rowsOf(ids) : [];

    let repeated = 0;
    const rows = kept.map(({ ownerId, field, value }) => {
      let unique = value.unique;
      if (unique) {
        const key = `${field.fieldKey} ${unique}`;
        const holder = holders.get(key);
        if (!holder) holders.set(key, ownerId);
        else if (holder !== ownerId) {
          const wasRepeated = before.some(
            (row) =>
              row.field_key === field.fieldKey &&
              row.unique_value === null &&
              (value.text === null ? Number(row.number_value) === Number(value.number) : row.text_value === value.text),
          );
          if (during === 'save' && !wasRepeated) throw new ValueTaken(field, holder);
          unique = null;
          repeated += 1;
        }
      }
      return {
        id: randomUUID(),
        owner_kind: scope.kind,
        owner_id: ownerId,
        field_key: field.fieldKey,
        position: value.position,
        text_value: value.text,
        number_value: value.number,
        date_value: value.date,
        unique_value: unique,
      };
    });
    const references = [...held].flatMap(([ownerId, values]) =>
      shape.fields.flatMap((field) =>
        referencesOf(field, values.get(field.source)).map((reference) => ({
          id: randomUUID(),
          owner_kind: scope.kind,
          owner_id: ownerId,
          field_key: field.fieldKey,
          position: reference.position,
          target_kind: reference.targetKind,
          target_id: reference.targetId,
        })),
      ),
    );

    await this.erase(ids);
    try {
      for (const part of inParts(rows, CHUNK)) await this.query.table(VALUES).insert(part);
    } catch (error) {
      throw isRepeat(error) ? new ValueTakenMeanwhile(claims) : error;
    }
    for (const part of inParts(references, CHUNK)) await this.query.table(REFERENCES).insert(part);
    return { repeated };
  }

  private rowsOf(ids: readonly string[]): Promise<readonly ValueRow[]> {
    return this.query
      .table<ValueRow>(VALUES)
      .select('id', 'field_key', 'text_value', 'number_value', 'unique_value')
      .whereIn('owner_id', [...ids])
      .get();
  }

  /** Who has each of these values, by field and digest. */
  private async holdersOf(claims: readonly Claim[], except: readonly string[] = []): Promise<Map<string, string>> {
    const holders = new Map<string, string>();
    for (const fieldKey of new Set(claims.map((claim) => claim.field.fieldKey))) {
      const digests = new Set(claims.filter((claim) => claim.field.fieldKey === fieldKey).map((claim) => claim.digest));
      const rows = await this.query
        .table<{ owner_id: string; unique_value: string }>(VALUES)
        .select('owner_id', 'unique_value')
        .where('field_key', fieldKey)
        .whereIn('unique_value', [...digests])
        .get();
      for (const row of rows) {
        if (!except.includes(row.owner_id)) holders.set(`${fieldKey} ${row.unique_value}`, row.owner_id);
      }
    }
    return holders;
  }

  /**
   * By row, and only rows there are. A delete by owner that finds none locks the
   * space around it, and two new records at the same moment then wait for each
   * other.
   */
  private async erase(ownerIds: readonly string[]): Promise<void> {
    if (ownerIds.length === 0) return;
    for (const table of [VALUES, REFERENCES]) {
      const rows = await this.query.table<{ id: string }>(table).select('id').whereIn('owner_id', [...ownerIds]).get();
      for (const part of inParts(rows, CHUNK)) {
        await this.query.table(table).whereIn('id', part.map((row) => row.id)).delete();
      }
    }
  }

  private async refusal(scope: IndexScope, field: IndexedField, holder: string): Promise<ContentInvariantError> {
    const naming = scope.kind === 'entry' ? 'display_name' : 'title';
    const row = await this.query.table<Record<string, unknown>>(RECORDS[scope.kind]).select(naming).where('id', holder).first();
    return new ContentInvariantError(field.token, `"${field.name}" has this value elsewhere`, 'content.error.valueTaken', {
      field: field.name,
      name: String(row?.[naming] ?? ''),
    });
  }

  /** What can wait for the job must not fail a save that is done. */
  private async quietly(work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      const store = String(requireStoreContext('content.index').storeId);
      (this.ports.warn ?? console.warn)(`[content] the field index of store ${store} is left to its job:`, error);
    }
  }
}
