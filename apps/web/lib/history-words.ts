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

const DONE = /^page "(.*)" (created|edited|deleted|published|unpublished)$/s;
const COPIED = /^page "(.*)" duplicated from "(.*)"$/s;
const RESTORED = /^page "(.*)" restored to version (\d+)$/s;

export function historyWords(t: Translator, message: string): string {
  const copied = COPIED.exec(message);
  if (copied) return t('page.history.copied', { title: copied[1]!, from: copied[2]! });
  const restored = RESTORED.exec(message);
  if (restored) return t('page.history.restored', { title: restored[1]!, version: restored[2]! });
  const done = DONE.exec(message);
  return done ? t(`page.history.${done[2]}`, { title: done[1]! }) : message;
}
