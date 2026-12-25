/**
 * Web · lib/stores.ts
 * Which store a handle refers to, and the list-state plumbing every list screen
 * repeats.
 *
 * The handle → id map was copied into every page and every action file. That is
 * fine while it is a stub and actively harmful the moment it is not: the real
 * lookup is a session concern, and it needs one place to become one.
 * Layer: web/lib.
 */

import { cache } from 'react';

import { serializeSort, type SavedView, type SortSpec } from '@deservefirst/contracts';

export interface StoreSummary {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  /** `paused` is a store an operator suspended. */
  readonly status?: string;
  /** The store's own clock. Every member is told it. */
  readonly timeZone?: string;
}

/**
 * Who is signed in, and which stores they may open.
 *
 * This replaces a hardcoded two-store map. That map was harmless while it was
 * obviously a stub and became a lie the moment there was a real tenant: it
 * would have shown every operator the same two stores regardless of membership.
 */
/** The store a session is in and is not let into, by a rule of its organization. */
export interface RefusedStore {
  readonly storeId: string;
  /** Catalogue key, with its values. */
  readonly reason: string;
  readonly params?: Readonly<Record<string, string>>;
  /** The rule is not the store's organization's but that of the partner this person came for. */
  readonly byPartner?: boolean;
}

export interface SessionSummary {
  readonly userId: string;
  readonly storeId: string | null;
  readonly permissions: readonly string[];
  /** The admin's language for this person — drives the translation chain. */
  readonly locale?: string;
  readonly stores: readonly StoreSummary[];
  /** Set: `storeId` is null then, and the permissions are not those of a store. */
  readonly refused?: RefusedStore | null;
}

/**
 * Who is signed in, or null for nobody. No answer is neither, so it throws:
 * taken for nobody, it told people who were signed in that they were not, or
 * that they may not write here. A caller without a `catch` wants `readSession`.
 */
export async function currentSession(): Promise<SessionSummary | null> {
  const read = await readSession();
  if (read.kind === 'failed') throw read.error;
  return read.kind === 'session' ? read.session : null;
}

export type SessionRead =
  | { readonly kind: 'session'; readonly session: SessionSummary }
  | { readonly kind: 'signedOut' }
  /** Nobody could say. The person may well be signed in. */
  | { readonly kind: 'failed'; readonly error: unknown };

type Ask = (signal?: AbortSignal) => Promise<SessionSummary | null>;

/** Pauses before asking again. A restart of the API takes about this long. */
const AGAIN_AFTER_MS = [250, 1000, 2000];
/** Nobody waits longer than this for one more try. */
const PATIENCE_MS = 6000;

/** Busy, too often, or not there at all. Any other refusal would only be repeated. */
const maySoonAnswer = (error: unknown): boolean => {
  const status = (error as { status?: number } | null)?.status;
  return status === undefined || [429, 502, 503, 504].includes(status);
};

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The same question, with "no" told apart from "no answer".
 *
 * Only a 401 means signed out. A busy or broken API used to send people to the
 * sign-in screen too, where a password would not have helped them. It is asked
 * again quietly first, which a question can be. Each try has a `signal` of its
 * own, or React would answer the same question from memory.
 */
export async function readSession(ask?: Ask, wait: (ms: number) => Promise<void> = pause): Promise<SessionRead> {
  return ask ? askAgain(ask, wait) : asOneRead();
}

/** One question for one drawing of a page, however many of its parts want to know. */
const asOneRead = cache(() =>
  askAgain(async (signal) => {
    const { apiFetch } = await import('./api');
    return (await apiFetch<SessionSummary | null>('/auth/session', signal ? { signal } : {})).data;
  }, pause),
);

async function askAgain(ask: Ask, wait: (ms: number) => Promise<void>): Promise<SessionRead> {
  const from = Date.now();
  for (let tries = 0; ; tries += 1) {
    try {
      const session = await ask(tries > 0 ? new AbortController().signal : undefined);
      return session ? { kind: 'session', session } : { kind: 'signedOut' };
    } catch (error) {
      if ((error as { status?: number } | null)?.status === 401) return { kind: 'signedOut' };
      const ms = AGAIN_AFTER_MS[tries];
      if (ms === undefined || !maySoonAnswer(error) || Date.now() - from + ms > PATIENCE_MS) {
        return { kind: 'failed', error };
      }
      await wait(ms);
    }
  }
}

/**
 * Next hands search params as `string | string[] | undefined`; the list engine
 * wants a URLSearchParams. Repeated arrays take their first value — a duplicated
 * `?query=` is a malformed URL, not a request to filter twice.
 */
export function listQueryFrom(
  search: Record<string, string | string[] | undefined>,
  views: readonly SavedView[] = [],
  /** The list's own order, where that is not the API's. */
  order: SortSpec | null = null,
): URLSearchParams {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(search)) {
    if (typeof value === 'string') query.set(key, value);
    else if (Array.isArray(value) && value[0]) query.set(key, value[0]);
  }

  // A saved view supplies the filter only when the URL does not already carry
  // one, so editing filters while a view is selected does not snap back.
  const view = views.find((entry) => entry.id === query.get('savedViewId'));
  if (view?.query && !query.get('query')) query.set('query', view.query);
  // So with the order a person kept in a view. One without a value is the list's own.
  if (!query.has('order') && view && !view.shared && view.sort) query.set('order', serializeSort(view.sort)!);
  if (query.get('order') === '') query.delete('order');
  if (order && !query.has('order')) query.set('order', serializeSort(order)!);

  return query;
}


