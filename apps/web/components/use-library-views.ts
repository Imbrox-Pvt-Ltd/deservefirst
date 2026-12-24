'use client';

/**
 * Web · components/use-library-views.ts
 * The tabs of the media library: its two, then the views a person keeps.
 *
 * Every other list keeps its filters as one text; the library has a parameter
 * for each. This puts one over into the other, so that the windows for own
 * views are the kit's and not a second set.
 * Layer: web.
 */

import { parseFilterQuery, type OwnListView } from '@deservefirst/contracts';
import { useOwnViews, useTranslate, type ViewActions } from '@deservefirst/ui';

import type { LibraryView } from '../lib/media';
import { libraryViewOf, libraryViewText } from '../lib/view-lists';

const STATUSES = ['ready', 'archived'] as const;

export function useLibraryViews(
  view: LibraryView,
  own: readonly OwnListView[],
  actions: ViewActions,
  go: (part: Partial<LibraryView>) => void,
) {
  const t = useTranslate();
  const filtersOf = (query: string) => {
    const { kind, size, usedIn, alt, status, query: text } = libraryViewOf(query, view);
    return { kind, size, usedIn, alt, status, query: text };
  };
  const open = own.find(({ id }) => id === view.ownView);

  const selectView = (id: string | null) => {
    const chosen = own.find((entry) => entry.id === id);
    // One made a moment ago is not in the list yet, and holds what is on the screen.
    if (id && !chosen) return go({ ownView: id });
    go({ ...filtersOf(chosen?.query ?? ''), ownView: id ?? '' });
  };
  const { text, filters } = parseFilterQuery(libraryViewText(view));
  const windows = useOwnViews(
    own,
    {
      query: {
        savedViewId: open?.id ?? null,
        text,
        filters,
        sort: null,
        columns: [],
        cursor: null,
        before: null,
        limit: 0,
        selectedId: null,
        dialog: null,
      },
      selectView,
    },
    actions,
  );

  const untouched = { ...filtersOf(open?.query ?? ''), ...(open ? {} : { status: view.status }) };
  return {
    dialog: windows.dialog,
    /** For the bar above the list. */
    bar: {
      tabs: [
        { id: 'ready', content: t('files.tab.all') },
        { id: 'archived', content: t('files.tab.archived') },
        ...own.map((entry) => ({ id: entry.id, content: entry.name, actions: windows.actionsFor(entry) })),
      ],
      selected: open ? STATUSES.length + own.indexOf(open) : STATUSES.indexOf(view.status),
      onSelect: (index: number) => {
        const status = STATUSES[index];
        if (status) go({ ...filtersOf(''), status, ownView: '' });
        else selectView(own[index - STATUSES.length]?.id ?? null);
      },
      onCreateView: windows.onCreateView,
      onSaveView: windows.onSaveView,
      narrowed: libraryViewText(view) !== libraryViewText({ ...view, ...untouched }),
      onCancel: () => go(untouched),
    },
  };
}
