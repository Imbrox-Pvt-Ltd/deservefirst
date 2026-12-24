/**
 * Web · lib/saved-views.ts
 * The views a person saved of one list, read for its page.
 *
 * They join the end of the page's own views, so the address of a tab and
 * `listQueryFrom` work for both alike.
 * Layer: web/lib (server).
 */

import type { OwnListView } from '@deservefirst/contracts';

import { createView, deleteView, duplicateView, renameView, saveView } from '../app/actions/saved-views';
import { apiFetch } from './api';
import { viewsPath, type ViewedList } from './view-lists';

/** Tabs are an extra: a list without them is still the list. */
export async function ownViews(list: ViewedList): Promise<readonly OwnListView[]> {
  try {
    return (await apiFetch<{ views?: readonly OwnListView[] }>(viewsPath(list)!)).data.views ?? [];
  } catch (error) {
    console.error(`The saved views of ${list} were not read.`, error);
    return [];
  }
}

/**
 * For a list screen's `viewActions`. The order of the rows is kept in a view of
 * entries only: of our lists, the reference says it of that one.
 */
export const viewActions = (list: ViewedList) => ({
  keepsSort: list.startsWith('entries:'),
  create: createView.bind(null, list),
  save: saveView.bind(null, list),
  rename: renameView.bind(null, list),
  duplicate: duplicateView.bind(null, list),
  remove: deleteView.bind(null, list),
});
