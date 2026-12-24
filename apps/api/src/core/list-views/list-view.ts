/**
 * Core · list-views/list-view.ts
 * What a saved view may hold: a name, search words, and filters and an order
 * the list itself declares.
 *
 * The address of a list arrives as text and is never kept as text. It is read
 * into its parts, each part is held against what the list knows, and only the
 * parts are stored.
 * Layer: core.
 */

import {
  parseFilterQuery,
  serializeFilterQuery,
  type FilterToken,
  type ResourceDefinition,
  type SortSpec,
} from '@deservefirst/contracts';

export const MAX_VIEWS = 50;
export const MAX_VIEW_NAME = 40;
const MAX_QUERY = 2_000;
const MAX_FILTERS = 25;

/** What a view narrows its list to. */
export interface ViewContent {
  readonly text: string;
  readonly filters: readonly FilterToken[];
  readonly sort: SortSpec | null;
}

type Check = (filter: FilterToken) => boolean;

/** One list that views can be saved of. */
export interface ViewList {
  /** Names the list in the table. An entry list carries its type's id. */
  readonly key: string;
  /** Whether the list can be narrowed by this now. */
  readonly filter: Check;
  readonly sorts: (field: string) => boolean;
}

export class ListViewError extends Error {
  constructor(
    message: string,
    readonly reason: string,
    readonly status = 422,
    readonly code = 'validation_failed',
    readonly params?: Readonly<Record<string, string | number>>,
  ) {
    super(message);
    this.name = 'ListViewError';
  }
}

const NUMBERS = new Set(['integer', 'decimal']);
const DATES = new Set(['date', 'datetime']);

/** A list as its resource declares it, with the questions only its module can answer. */
export function viewListOf(
  key: string,
  resource: Pick<ResourceDefinition, 'fields'>,
  more: { readonly filters?: Readonly<Record<string, readonly string[] | null>>; readonly filter?: Check; readonly sorts?: ViewList['sorts'] } = {},
): ViewList {
  const fields = new Map(resource.fields.map((field) => [field.name, field]));
  return {
    key,
    filter: (filter) => {
      const own = more.filters && Object.hasOwn(more.filters, filter.field) ? more.filters[filter.field] : undefined;
      if (own !== undefined) return own === null || own.includes(filter.value);
      const field = fields.get(filter.field);
      if (!field?.filterable) return more.filter?.(filter) ?? false;
      if (field.type === 'enum') return (field.values ?? []).includes(filter.value);
      if (field.type === 'boolean') return ['true', 'false', '1', '0'].includes(filter.value);
      if (NUMBERS.has(field.type)) return filter.value !== '' && Number.isFinite(Number(filter.value));
      if (DATES.has(field.type)) return !Number.isNaN(Date.parse(filter.value));
      return true;
    },
    sorts: (name) => name === 'createdAt' || fields.get(name)?.sortable === true || (more.sorts?.(name) ?? false),
  };
}

export function viewName(value: unknown): string {
  // slow-pattern: a name is refused above MAX_QUERY characters before this.
  const name = typeof value === 'string' && value.length <= MAX_QUERY ? value.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  const length = [...name].length;
  if (length < 1 || length > MAX_VIEW_NAME) {
    throw new ListViewError(`A view needs a name of 1 to ${MAX_VIEW_NAME} characters.`, 'view.error.name', 422, 'validation_failed', { count: MAX_VIEW_NAME });
  }
  return name;
}

const unknown = (field: string) =>
  new ListViewError(`This list cannot be narrowed or sorted by "${field}".`, 'view.error.filter', 422, 'validation_failed', { field: field.slice(0, 80) });

/** Search words and filters, as the address of the list writes them. */
export function askedFrom(list: ViewList, raw: unknown): Pick<ViewContent, 'text' | 'filters'> {
  if (raw !== undefined && typeof raw !== 'string') throw new ListViewError('That search cannot be saved.', 'view.error.query');
  if ((raw ?? '').length > MAX_QUERY) throw new ListViewError('That search is too long to save.', 'view.error.long');
  const { text, filters } = parseFilterQuery(raw ?? '');
  if (filters.length > MAX_FILTERS) throw new ListViewError('That search is too long to save.', 'view.error.long');
  for (const filter of filters) if (!list.filter(filter)) throw unknown(filter.field);
  return { text, filters };
}

/** `updatedAt desc`, or nothing: a view does not have to keep an order. */
export function orderFrom(list: ViewList, raw: unknown): SortSpec | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const [, field, direction] = (typeof raw === 'string' && /^([\w.]{1,200})(?: (asc|desc))?$/.exec(raw)) || [];
  if (!field) throw new ListViewError('That order cannot be saved.', 'view.error.query');
  if (!list.sorts(field)) throw unknown(field);
  return { field, direction: direction === 'desc' ? 'desc' : 'asc' };
}

/**
 * What of a stored view the list still understands.
 *
 * A field may be deleted after a view was made of it. Asked for all the same,
 * the list would answer with an error in place of its page, and the view could
 * not even be deleted from there.
 */
export function stillKnown(list: ViewList, content: ViewContent): { readonly query: string; readonly sort: SortSpec | null; readonly stale: boolean } {
  const filters = content.filters.filter((filter) => list.filter(filter));
  const sort = content.sort && list.sorts(content.sort.field) ? content.sort : null;
  return {
    query: serializeFilterQuery(content.text, filters),
    sort,
    stale: filters.length < content.filters.length || sort !== content.sort,
  };
}
