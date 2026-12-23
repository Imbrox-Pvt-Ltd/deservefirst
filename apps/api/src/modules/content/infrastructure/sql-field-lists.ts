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
  itemKind,
  type FilterToken,
  type ListQuery,
} from '@deservefirst/contracts';

import { UnknownFilterFieldError, UnknownSortFieldError, THROUGH, type ListRefinement } from '../../../core/list-engine';
import { and, col, compare, exists, isNotNull, never, type Condition, type Query } from '../../../core/query';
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

export class SqlFieldLists {
  constructor(
    private readonly query: Query,
    private readonly index: Pick<SqlFieldIndex, 'state'>,
    /** A day in a list is a day where the store is. */
    private readonly timeZone: (storeId: string) => Promise<string>,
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
    return {
      query: {
        ...query,
        filters: query.filters.filter((filter) => !isFieldToken(filter.field)),
        sort: sort ? null : query.sort,
      },
      conditions: fields.map(({ filter, field }) => this.holds(scope, storeId, field, filter, zone)),
      ...(sort && sorted
        ? {
            through: {
              table: VALUES,
              owner: 'owner_id',
              value: COLUMNS[indexedAs(sorted.type)!],
              where: [
                compare(col(`${THROUGH}.field_key`), '=', sorted.fieldKey),
                compare(col(`${THROUGH}.position`), '=', 0),
              ],
              direction: sort.direction,
              read: (text: string) => (indexedAs(sorted.type) === 'date' ? new Date(text) : text),
            },
          }
        : {}),
    };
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

  private holds(scope: IndexScope, storeId: string, field: IndexedField, filter: FilterToken, zone: string): Condition {
    const column = `f.${COLUMNS[indexedAs(field.type)!]}`;
    const rowWhere = (condition: Condition, negated = false): Condition =>
      exists(
        this.query
          .forStore(storeId)
          .table(VALUES, { alias: 'f' })
          .select('f.id')
          .where('f.store_id', storeId)
          .where('f.field_key', field.fieldKey)
          .whereCondition(compare(col('f.owner_id'), '=', col(`${TABLES[scope.kind]}.id`)))
          .whereCondition(condition),
        negated,
      );

    const { operator, value } = filter;
    if (value === ANY_VALUE) return rowWhere(isNotNull(col(column)), operator === ':!');
    const condition = this.matches(field, column, operator, value, zone);
    return condition ? rowWhere(condition, operator === ':!') : never();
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
