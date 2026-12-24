/**
 * Web · lib/store-elsewhere.ts
 * Has this browser opened another store since this page was opened?
 *
 * One browser has one open store, so a second tab can take it away from the
 * first. The page's own store is the one in its address. Until somebody goes
 * back to it nothing of that page is drawn again: the rights at hand are those
 * of the other store.
 * Layer: web/lib (server).
 */

import { headers } from 'next/headers';
import { cache } from 'react';

import { storeHandleOf } from './auth-entry';
import { storeEntryDecision } from './store-entry';
import { readSession, type SessionSummary } from './stores';

export interface StoreElsewhere {
  /** The store of this page. */
  readonly id: string;
  readonly name: string;
  /** The address that opens it again and leads back here. */
  readonly enter: string;
}

/** Null when the page's store is the open one, and when this person is not in it: others say that. */
export function elsewhereIn(session: SessionSummary, path: string | null): StoreElsewhere | null {
  const handle = storeHandleOf(path);
  const store = handle ? session.stores.find((entry) => entry.handle === handle) : undefined;
  if (!store || !handle) return null;
  const entry = storeEntryDecision({ sessionStoreId: session.storeId, storeId: store.id, handle, path });
  return entry.kind === 'render' ? null : { id: store.id, name: store.name, enter: entry.url };
}

async function askedOf(session?: (read: SessionSummary) => SessionSummary): Promise<StoreElsewhere | null> {
  const path = await headers().then((entries) => entries.get('x-df-path'), () => null);
  if (!storeHandleOf(path)) return null;
  const read = await readSession();
  if (read.kind !== 'session') return null;
  return elsewhereIn(session ? session(read.session) : read.session, path);
}

export const storeElsewhere = cache(() => askedOf());

/** The same for a page the API refused half way: the store was changed after the session was read. */
export const storeTakenAway = () => askedOf((read) => ({ ...read, storeId: null }));

/** The API's refusal to a page of a store that is no longer the open one. */
export const OTHER_STORE = 'error.otherStore';

/**
 * A page being opened, and not one that is drawn again in place.
 *
 * Only the first may be sent through `/enter`. Inside an open page the router
 * keeps the frame that said "go there" while it goes, hears it again, and never
 * arrives. It never asks for `text/html`.
 */
export async function isOpening(): Promise<boolean> {
  const asked = await headers();
  const kind = asked.get('sec-fetch-dest');
  return kind ? kind === 'document' : (asked.get('accept') ?? '').includes('text/html');
}
