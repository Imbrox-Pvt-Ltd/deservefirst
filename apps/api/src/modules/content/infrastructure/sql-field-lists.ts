/**
 * Content · infrastructure/sql-field-lists.ts
 * Lists narrowed and sorted by what records hold in their fields, and what
 * points at a record: every question that is put to the index.
 * Layer: infrastructure.
 */

import {
  ANY_VALUE,
  canFilterBy,
  canSortBy,
  indexedAs,
  isFieldToken,
  isListKind,
  itemKind,
  type FilterToken,
  type ListQuery,
} from '@deservefirst/contracts';

import { UnknownFilterFieldError, UnknownSortFieldError, THROUGH, type ListRefinement } from '../../../core/list-engine';
import { and, col, compare, count, exists, isNotNull, isNull, never, scalar, type Condition, type Query } from '../../../core/query';
import { requireStoreContext } from '../../../core/tenant-context';
import type { IndexScope } from '../application/content-type-ports';
import { ContentInvariantError, comparable, publishMoment, type IndexedField } from '../domain';
import type { IndexState, SqlFieldIndex } from './sql-field-index';

const VALUES = 'content_field_values';
const TABLES = { entry: 'metaobject_entries', article: 'blog_posts', page: 'pages', blog: 'blogs' } as const;
const COLUMNS = { text: 'text_value', number: 'number_value', date: 'date_value' } as const;
const OPERATORS = { ':': '=', ':!': '=', ':>': '>', ':<': '<', ':>=': '>=', ':<=': '<=' } as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** What points at a record, as the "used in" list shows it. */
export interface ReferenceUse {
  readonly kind: 'post' | 'page' | 'blog' | 'metaobject';
  readonly id: string;
  /** The blog a post is in, or the type of an entry. */
  readonly parentId: string | null;
  readonly title: string;
}

const USES = {
  article: { kind: 'post', title: 'title', parent: 'blog_id' },
  page: { kind: 'page', title: 'title', parent: null },
  blog: { kind: 'blog', title: 'title', parent: null },
  entry: { kind: 'metaobject', title: 'display_name', parent: 'definition_id' },
} as const;
/** More than a person reads before deciding, and an entry can be used everywhere. */
const USES_SHOWN = 250;

/** Up to this many are named one by one, in place of what they have in common. */
const FEW = 2_000;
/** A record in a list of values may be found by several of them. */
const ROWS_EACH = 2;

/** One question to one field. */
interface Reading {
  readonly field: IndexedField;
  /** At most one row of a record can answer it. */
  readonly single: boolean;
  /** Of the index row with this name in the statement. */
  readonly matches: (row: string) => Condition;
}

export class SqlFieldLists {
  constructor(
    private readonly query: Query,
    private readonly index: Pick<SqlFieldIndex, 'state'>,
    /** A day in a list is a day where the store is. */
    private readonly timeZone: (storeId: string) => Promise<string>,
    private readonly few = FEW,
  ) {}

  /** The part of a list's address that names fields, as what the list engine can ask. */
  async refine(scope: IndexScope, query: ListQuery): Promise<ListRefinement> {
    const asked = query.filters.filter((filter) => isFieldToken(filter.field));
    const sort = query.sort && isFieldToken(query.sort.field) ? query.sort : null;
    if (asked.length === 0 && !sort) return { query };

    const storeId = requireStoreContext('content.lists').storeId as string;
    const state = await this.index.state(scope);
    const named = (token: string) => state.fields.find((field) => field.token === token && field.filterable);
    const fields = asked.map((filter) => {
      const field = named(filter.field);
      if (!field || !canFilterBy(field.type)) throw new UnknownFilterFieldError(filter.field, scope.kind);
      return { filter, field };
    });
    const sorted = sort ? named(sort.field) : undefined;
    if (sort && (!sorted || !canSortBy(sorted.type))) throw new UnknownSortFieldError(sort.field, scope.kind);
    // A list that left out records not looked at yet would read as "there are none".
    if (!state.ready) throw building(state);

    const zone = fields.some(({ field }) => itemKind(field.type) === 'date_time') ? await this.timeZone(storeId) : 'UTC';
    const { found, left } = this.readings(fields, zone);
    const rest = query.filters.filter((filter) => !isFieldToken(filter.field));
    const { ids, total } = await this.among(storeId, found, left, {
      counted: query.withTotalCount === true && rest.length === 0 && !query.text,
    });

    const record = `${TABLES[scope.kind]}.id`;
    const asks = (listed: string, readings: readonly Reading[]) => [
      ...(ids ? [] : readings).map(({ field, matches }) =>
        // Counted, for with "the first one" both engines expect to meet it soon
        // and read a whole range for each record.
        compare(scalar(this.rowOf(listed, storeId, field, matches).select(count())), '>', 0),
      ),
      ...left.map(({ field, matches }) => exists(this.rowOf(listed, storeId, field, matches).select('f.id'), true)),
    ];
    return {
      query: { ...query, filters: rest, sort: sort ? null : query.sort },
      ...(ids ? { ids } : {}),
      ...(total === undefined ? {} : { total }),
      matching: {
        each: asks(record, found),
        all: [
          ...(ids ? [] : found).map(({ field, matches }) => exists(this.rowOf(record, storeId, field, matches).select('f.id'))),
          ...left.map(({ field, matches }) => exists(this.rowOf(record, storeId, field, matches).select('f.id'), true)),
        ],
      },
      ...(sort && sorted
        ? {
            through: {
              table: VALUES,
              owner: 'owner_id',
              value: COLUMNS[indexedAs(sorted.type)!],
              where: [
                compare(col(`${THROUGH}.field_key`), '=', sorted.fieldKey),
                // The same again, of the row at hand: most are passed over
                // without a look at their record.
                ...found.filter(({ field }) => field === sorted).map(({ matches }) => matches(THROUGH)),
                ...asks(`${THROUGH}.owner_id`, found.filter(({ field }) => field !== sorted)),
              ],
              direction: sort.direction,
              read: (text: string) => (indexedAs(sorted.type) === 'date' ? new Date(text) : text),
            },
          }
        : {}),
    };
  }

  /**
   * What the filters ask of each field: rows a record must have, and rows it
   * must not. Two ends of one range are one question to one row.
   */
  private readings(asked: readonly { readonly field: IndexedField; readonly filter: FilterToken }[], zone: string) {
    const found: Reading[] = [];
    const left: Reading[] = [];
    const ranges = new Map<IndexedField, Reading>();
    for (const { field, filter } of asked) {
      const { operator, value } = filter;
      const column = COLUMNS[indexedAs(field.type)!];
      if (value === ANY_VALUE) {
        // A field with nothing in it has a row that says so.
        const is = operator === ':!' ? isNull : isNotNull;
        found.push({ field, single: operator === ':!', matches: (row) => is(col(`${row}.${column}`)) });
        continue;
      }
      const matches = (row: string) => this.matches(field, `${row}.${column}`, operator, value, zone) ?? never();
      if (operator === ':!') left.push({ field, single: false, matches });
      else if (operator === ':') found.push({ field, single: itemKind(field.type) !== 'date_time', matches });
      else {
        const other = ranges.get(field);
        const range = { field, single: false, matches: other ? (row: string) => and(other.matches(row), matches(row)) : matches };
        if (other) found.splice(found.indexOf(other), 1);
        ranges.set(field, range);
        found.push(range);
      }
    }
    return { found, left };
  }

  /**
   * The records that can match, when they are few, and how many there are.
   *
   * A list walks along its order and looks at each record until its page is
   * full. That is quick while many match and slow when hardly any do, and
   * neither engine can tell which it will be. So the index is asked first.
   */
  private async among(
    storeId: string,
    found: readonly Reading[],
    left: readonly Reading[],
    { counted }: { readonly counted: boolean },
  ): Promise<{ readonly ids?: readonly string[]; readonly total?: number }> {
    if (found.length > 0) {
      const few = await this.owners(storeId, found).select('f0.owner_id').limit(this.few * ROWS_EACH + 1).get();
      const ids = [...new Set(few.map((row) => row.owner_id))];
      if (few.length <= this.few * ROWS_EACH && ids.length <= this.few) {
        return { ids, ...(counted && left.length === 0 ? { total: ids.length } : {}) };
      }
    }
    // A list of values has a row for each, and a record is counted once.
    const alike = [...found, ...left].every((reading) => !isListKind(reading.field.type) && canSortBy(reading.field.type));
    if (!counted || left.length > 1 || (!alike && !(left.length === 0 && found.every(({ single }) => single)))) return {};
    if (left.length === 0) return found.length === 0 ? {} : { total: await this.owners(storeId, found).count() };
    const { field } = left[0]!;
    const every: Reading = { field, single: true, matches: (row) => compare(col(`${row}.field_key`), '=', field.fieldKey) };
    const [all, without] = await Promise.all([
      this.owners(storeId, found.length > 0 ? found : [every]).count(),
      this.owners(storeId, [...found, left[0]!]).count(),
    ]);
    return { total: all - without };
  }

  /** The rows of each reading, joined where they are of one record. */
  private owners(storeId: string, readings: readonly Reading[]) {
    const [first, ...others] = readings;
    const query = this.query
      .table<{ owner_id: string }>(VALUES, { alias: 'f0' })
      .where('f0.field_key', first!.field.fieldKey)
      .whereCondition(first!.matches('f0'));
    others.forEach(({ field, matches }, at) => {
      const alias = `f${at + 1}`;
      query.join(
        VALUES,
        and(
          compare(col(`${alias}.store_id`), '=', storeId),
          compare(col(`${alias}.field_key`), '=', field.fieldKey),
          compare(col(`${alias}.owner_id`), '=', col('f0.owner_id')),
          matches(alias),
        ),
        alias,
      );
    });
    return query;
  }

  /** This listed record's row, if it has one like that. */
  private rowOf(listed: string, storeId: string, field: IndexedField, matches: Reading['matches']) {
    return this.query
      .forStore(storeId)
      .table(VALUES, { alias: 'f' })
      .where('f.field_key', field.fieldKey)
      .whereCondition(compare(col('f.owner_id'), '=', col(listed)))
      .whereCondition(matches('f'));
  }

  /** What the lists of this scope can be narrowed by, and whether they can be yet. */
  state(scope: IndexScope): Promise<IndexState> {
    return this.index.state(scope);
  }

  async usesOf(target: { readonly kind: string; readonly id: string }): Promise<readonly ReferenceUse[]> {
    const found = await Promise.all(
      (Object.keys(USES) as (keyof typeof USES)[]).map(async (owner) => {
        const { kind, title, parent } = USES[owner];
        const pointing = this.query
          .table<{ owner_id: string }>('content_references', { alias: 'p' })
          .distinct()
          .select('p.owner_id')
          .where('p.target_kind', target.kind)
          .where('p.target_id', target.id)
          .where('p.owner_kind', owner)
          .join(TABLES[owner], compare(col('o.id'), '=', col('p.owner_id')), 'o')
          .whereNull('o.deleted_at')
          .orderBy('p.owner_id')
          .limit(USES_SHOWN);
        const ids = (await pointing.get()).map((row) => row.owner_id);
        if (ids.length === 0) return [];
        const rows = await this.query
          .table<Record<string, unknown>>(TABLES[owner])
          .select('id', title, ...(parent ? [parent] : []))
          .whereIn('id', ids)
          .get();
        return rows.map((row) => ({
          kind,
          id: String(row.id),
          parentId: parent ? String(row[parent] ?? '') || null : null,
          title: String(row[title] ?? ''),
        }));
      }),
    );
    return found.flat();
  }

  private matches(
    field: IndexedField,
    column: string,
    operator: FilterToken['operator'],
    value: string,
    zone: string,
  ): Condition | null {
    if (itemKind(field.type) === 'date_time' && DAY.test(value)) {
      const [from, until] = dayIn(value, zone);
      const since = compare(col(column), '>=', from);
      const before = compare(col(column), '<', until);
      switch (operator) {
        case ':<': return compare(col(column), '<', from);
        case ':<=': return before;
        case ':>': return compare(col(column), '>=', until);
        case ':>=': return since;
        default: return and(since, before);
      }
    }
    const compared = comparable(field.type, value);
    return compared === null ? null : compare(col(column), OPERATORS[operator], compared);
  }
}

/** From the first moment of a day to the first of the next, in the store's own time. */
function dayIn(day: string, zone: string): readonly [Date, Date] {
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return [publishMoment(day, zone, 'query')!, publishMoment(next, zone, 'query')!];
}

const building = ({ done, total }: IndexState) =>
  new ContentInvariantError('query', 'this list is still being prepared', 'content.error.listBuilding', { done, total });
