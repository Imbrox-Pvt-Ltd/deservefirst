/**
 * UI · templates/use-list-state.ts
 * Binds list state to the URL (§24.3). Filters, sort, cursor, tab, selection and
 * open dialog are read FROM the URL and written back to it — never held only in
 * component state. That is what makes every view shareable, bookmarkable and
 * correct under back/forward.
 * Layer: ui.
 */

import { useMemo } from 'react';

import {
  type FilterToken,
  type ListQuery,
  type SavedView,
  parseListQuery,
  serializeListQuery,
  type SortSpec,
} from '@deservefirst/contracts';

import { useLastAsked } from './last-asked';

/**
 * The router operations this hook needs. Injected rather than imported so the
 * templates stay framework-agnostic and testable without a router.
 */
export interface ListRouter {
  readonly searchParams: URLSearchParams;
  readonly pathname: string;
  /** `replace` for view tweaks, `push` for real navigation — see below. */
  navigate(url: string, options: { replace: boolean }): void;
}

export interface ListState {
  /**
   * What the list is narrowed by. Under a view that the address names without
   * filters of its own, the view's. So with the order, for a person's own view.
   */
  readonly query: ListQuery;
  /** Somebody searched or filtered beyond the view they are in. */
  readonly narrowed: boolean;
  setText(text: string): void;
  setFilter(token: FilterToken): void;
  /** Every condition on one field at once, such as a range. None takes the field off. */
  setFilters(field: string, tokens: readonly FilterToken[]): void;
  /** One condition on a field when its operator is named, or else all of them. */
  removeFilter(field: string, operator?: FilterToken['operator']): void;
  clearFilters(): void;
  setSort(sort: SortSpec | null): void;
  setColumns(columns: readonly string[]): void;
  selectView(savedViewId: string | null): void;
  nextPage(cursor: string): void;
  previousPage(cursor: string): void;
  peek(id: string | null): void;
  openDialog(dialog: string | null): void;
}

/** The order a person kept in a view. The built-in ones follow the list. */
const orderOf = (views: readonly SavedView[], id: string | null): SortSpec | null => {
  const view = views.find((entry) => entry.id === id);
  return view && !view.shared ? (view.sort ?? null) : null;
};

/** What an address asks for, with the filters and the order its view brings. */
function readList(searchParams: URLSearchParams, views: readonly SavedView[]) {
  const parsed = parseListQuery(searchParams);
  // An `order` without a value is the list's own order, chosen over the view's.
  const asked = searchParams.has('order') ? parsed : { ...parsed, sort: orderOf(views, parsed.savedViewId) };
  const text = searchParams.get('query') ?? '';
  const view = views.find((entry) => entry.id === asked.savedViewId);
  // The server reads the view the same way. Without its filters here, a word
  // typed under "Hidden" searched everything and the list still said Hidden.
  if (!view?.query || text) return { query: asked, view, narrowed: text !== '' && text !== (view?.query ?? '') };
  const { text: words, filters } = parseListQuery(new URLSearchParams({ query: view.query }));
  return { query: { ...asked, text: words, filters }, view, narrowed: false };
}

export function useListState(router: ListRouter, views: readonly SavedView[] = []): ListState {
  const { query, narrowed } = useMemo(() => readList(router.searchParams, views), [router.searchParams, views]);
  const address = useLastAsked(router.searchParams.toString());

  const apply = (change: Partial<ListQuery>, options: { replace: boolean }, entering = false) => {
    const next = { ...readList(address.now(), views).query, ...change };
    const params = serializeListQuery(next);
    if (!entering && !next.sort && orderOf(views, next.savedViewId)) params.set('order', '');
    address.sent(params);
    const search = params.toString();
    router.navigate(search ? `${router.pathname}?${search}` : router.pathname, options);
  };

  /**
   * Changing a filter resets pagination — keeping a cursor from the previous
   * result set would page through rows that no longer match.
   */
  const applyFilterChange = (change: (query: ListQuery) => Partial<ListQuery>) => {
    const { query: asked, view } = readList(address.now(), views);
    const next = { ...asked, ...change(asked) };
    // With nothing left to narrow by, a view that narrows is not where they are.
    const left = view?.query && next.text.trim() === '' && next.filters.length === 0;
    apply({ ...next, ...(left ? { savedViewId: null } : {}), cursor: null, before: null }, { replace: true });
  };

  return {
    query,
    narrowed,

    setText: (text) => applyFilterChange(() => ({ text })),

    setFilter: (token) =>
      applyFilterChange(({ filters }) => ({
        filters: [...filters.filter((filter) => filter.field !== token.field), token],
      })),

    setFilters: (field, tokens) =>
      applyFilterChange(({ filters }) => ({
        filters: [...filters.filter((filter) => filter.field !== field), ...tokens],
      })),

    removeFilter: (field, operator) =>
      applyFilterChange(({ filters }) => ({
        filters: filters.filter(
          (filter) => filter.field !== field || (operator !== undefined && filter.operator !== operator),
        ),
      })),

    clearFilters: () => applyFilterChange(() => ({ filters: [], text: '' })),

    setSort: (sort) => applyFilterChange(() => ({ sort })),

    setColumns: (columns) => apply({ columns }, { replace: true }),

    // Choosing a view is real navigation: the merchant expects Back to return to
    // the previous one rather than skipping the whole list.
    selectView: (savedViewId) =>
      apply(
        // Its own filters and order come with the view; those of the last one stay there.
        { text: '', filters: [], sort: null, savedViewId, cursor: null, before: null, selectedId: null, dialog: null },
        { replace: false },
        true,
      ),

    nextPage: (cursor) => apply({ cursor, before: null }, { replace: false }),
    previousPage: (cursor) => apply({ before: cursor, cursor: null }, { replace: false }),

    peek: (id) => apply({ selectedId: id }, { replace: true }),

    // A dialog is a destination the merchant can share or reload into.
    openDialog: (dialog) => apply({ dialog }, { replace: false }),
  };
}
