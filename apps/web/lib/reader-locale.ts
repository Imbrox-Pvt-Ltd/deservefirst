/**
 * Web · lib/reader-locale.ts
 * The language to draw in, where not knowing who is reading must not stop work.
 *
 * Nobody, or no answer about it: the browser's own language. For words only.
 * What somebody may do is never guessed; see `currentSession`.
 * Layer: web/lib (server).
 */

import { headers } from 'next/headers';

import { readSession, type SessionRead } from './stores';
import { browserLocale } from './unreachable';

export async function readerLocale(known?: SessionRead): Promise<string> {
  const read = known ?? (await readSession());
  return read.kind === 'session'
    ? (read.session.locale ?? 'en')
    : browserLocale((await headers()).get('accept-language'));
}
