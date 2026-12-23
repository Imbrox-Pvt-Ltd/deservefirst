/**
 * Web · lib/store-clock.ts
 * The clock on the open store's wall, for a screen drawn on the server.
 *
 * It comes with the session, so everybody who may open the store has it. It
 * used to be read from the store's settings, and staff without that permission
 * were given UTC: they scheduled a post for 09:00 and it went out at 14:30.
 *
 * There is no fallback. A form that opened on the wrong zone would schedule at
 * the wrong hour, so not knowing is an error the screen shows.
 * Layer: web/lib (server).
 */

import { cache } from 'react';

import { usableTimeZone } from '@deservefirst/contracts';

import type { StoreClock } from './content-admin';
import { readSession, type SessionSummary } from './stores';

/** Asked by the clock and by the rights: one read per screen. */
const read = cache(() => readSession());

/** Null when nobody is signed in, and when nobody could say. */
export async function screenSession(): Promise<SessionSummary | null> {
  const answer = await read();
  return answer.kind === 'session' ? answer.session : null;
}

export async function storeClock(): Promise<StoreClock> {
  const answer = await read();
  if (answer.kind === 'failed') throw answer.error;
  const session = answer.kind === 'session' ? answer.session : null;
  const store = session?.stores.find((entry) => entry.id === session.storeId);
  if (!store?.timeZone) throw new Error('The time zone of the open store is not known.');
  return { timeZone: usableTimeZone(store.timeZone), locale: session?.locale ?? 'en' };
}
