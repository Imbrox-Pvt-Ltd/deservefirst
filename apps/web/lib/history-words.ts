/**
 * Web · lib/history-words.ts
 * What happened to a page, in the reader's language.
 *
 * The record keeps an English sentence, for every page there already is. The
 * sentences are few and ours, so they are recognised here; one that is not is
 * shown as it was written.
 * Layer: web/lib (pure).
 */

import type { Translator } from '@deservefirst/ui';

const START = 'page "';
const DONE = ['created', 'edited', 'deleted', 'published', 'unpublished'];
const COPIED = '" duplicated from "';
const RESTORED = '" restored to version ';

/** Cut by hand: a title may hold anything and be long, which a pattern would try again and again. */
export function historyWords(t: Translator, message: string): string {
  if (!message.startsWith(START)) return message;
  const said = message.slice(START.length);

  const what = DONE.find((word) => said.endsWith(`" ${word}`));
  if (what) return t(`page.history.${what}`, { title: said.slice(0, -what.length - 2) });

  const restored = said.lastIndexOf(RESTORED);
  const version = said.slice(restored + RESTORED.length);
  if (restored >= 0 && /^\d{1,9}$/.test(version)) {
    return t('page.history.restored', { title: said.slice(0, restored), version });
  }
  const copied = said.lastIndexOf(COPIED);
  if (copied >= 0 && said.endsWith('"')) {
    return t('page.history.copied', { title: said.slice(0, copied), from: said.slice(copied + COPIED.length, -1) });
  }
  return message;
}
