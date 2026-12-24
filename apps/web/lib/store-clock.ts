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

import { usableTimeZone } from '@deservefirst/contracts';

import type { StoreClock } from './content-admin';
import { currentSession } from './stores';

export async function storeClock(): Promise<StoreClock> {
  const session = await currentSession();
  const store = session?.stores.find((entry) => entry.id === session.storeId);
  if (!store?.timeZone) throw new Error('The time zone of the open store is not known.');
  return { timeZone: usableTimeZone(store.timeZone), locale: session?.locale ?? 'en' };
}
