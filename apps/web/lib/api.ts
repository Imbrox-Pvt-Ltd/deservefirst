/**
 * Web · lib/api.ts
 * The typed client for the platform API. One place that knows the base URL, the
 * dated version and how the response envelope unwraps — so no screen parses a
 * response by hand.
 * Layer: web/lib.
 */

import { LIST_QUERY_PARAMS } from '@deservefirst/contracts';
import { cookies, headers } from 'next/headers';

import { SESSION_COOKIE } from './auth-entry';
import { keptFor, type KeptFor } from './kept-for';
import { once } from './once';
import { onceId, openedStoreHeaders, visitorHeaders } from './request-facts';
import { withReadRetry } from './read-retry';
import { inReadersWords } from './refusal-words';
import { translatorFor } from './server-translate';
import { noteStoreTaken, OTHER_STORE } from './store-taken';
import { readSession } from './stores';
import type { ApiResponse } from './types';
import { isNoAnswer, UnreachableError, answerOf, browserLocale } from './unreachable';

const API_VERSION = '2026-01';
const BASE_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';

/** One of several things wrong, with its catalogue key when it has one. */
export interface ApiProblem {
  readonly detail: string;
  readonly pointer?: string;
  readonly reason?: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
    /**
     * The rest of the envelope's errors, when there were several.
     *
     * `errors` is an array precisely so one refusal can name several problems —
     * a theme archive with four unacceptable files should produce four lines a
     * developer fixes in one pass. Keeping only the first would put that back
     * to one complaint at a time.
     */
    readonly problems: readonly ApiProblem[] = [],
    /**
     * The catalogue key and its values (§4.9.4 / §9.24).
     *
     * Carried so a screen can render the refusal in the merchant's own
     * language. Absent for every refusal that has not been migrated yet, which
     * is why callers fall back to `message` rather than showing nothing.
     */
    readonly reason?: string,
    readonly params: Readonly<Record<string, string | number>> = {},
    /** The field the FIRST error is about, so a form can say it beside that field. */
    readonly pointer?: string,
  ) {
    super(detail);
    this.name = 'ApiError';
  }
}

/**
 * A refusal, in the two props `ErrorState` needs (**B77-001**).
 *
 * Spread into the component — `<ErrorState … {...refusal(error)} />` — so a
 * screen never has to know whether the API answered with a key or with a
 * runtime diagnostic. When the envelope carries `reason`, that key and its
 * values are what a merchant reads. No answer at all has a key of its own, so
 * the runtime's `fetch failed` is never what somebody reads.
 *
 * `unanswered` is there only when nobody said no: the screen offers to ask
 * again, and `keepOpen` leaves what was open where it is.
 */
export function refusal(error: unknown): {
  message: string;
  messageValues?: Readonly<Record<string, string | number>>;
  unanswered?: true;
} {
  const asked = isNoAnswer(error) ? { unanswered: true as const } : {};
  if (error instanceof ApiError && error.reason) {
    return { message: error.reason, messageValues: error.params, ...asked };
  }
  if (error instanceof UnreachableError) return { message: error.reason, ...asked };
  if (error instanceof Error && error.message !== '') return { message: error.message, ...asked };
  return { message: 'error.unknown', ...asked };
}

/**
 * Calls the API as the signed-in person.
 *
 * The session cookie is forwarded from the incoming request, because this runs
 * on the server: a server component has no ambient cookie jar, so without this
 * every call would arrive anonymous. Nothing about identity is sent as a header
 * — the API stopped accepting that, and the fitness suite keeps it that way.
 */
export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<{ data: T; meta: ApiResponse<T>['meta'] }> {
  const sent = {
    'content-type': 'application/json',
    ...(await sessionHeader()),
    ...(await visitorHeaders()),
    ...(await openedStoreHeaders(path)),
    ...(init.headers ?? {}),
  };
  const method = (init.method ?? 'GET').toUpperCase();
  const ask = () => answerOf<ApiResponse<T>>(() => withReadRetry(init.method, (signal) => fetch(`${BASE_URL}/${API_VERSION}${path}`, {
    ...init,
    headers: sent,
    ...(signal ? { signal } : {}),
    // The admin must always reflect current data; a cached product list is a
    // support ticket waiting to happen.
    cache: 'no-store',
  })), unreachableText, method !== 'GET');
  const { response, body } = method === 'GET' ? await ask() : await once({
    ...(await whoWrites(sent)),
    what: `${method} ${path} ${typeof init.body === 'string' ? init.body : ''}`,
    sizeOf: (answer) => JSON.stringify(answer.body).length,
    tooLarge: async () => { throw new UnreachableError(await unreachableText('error.notKnown'), undefined, {}, 'error.notKnown'); },
  }, ask);

  // Something in between may answer in a shape of its own.
  const errors = body?.errors ?? [];
  if (!response.ok || errors.length > 0) {
    const first = errors[0];
    if (!first) throw await unexplained(path, method, response.status);
    const locale = await readersLocale();
    const error = inReadersWords(translatorFor(locale), locale, first);
    if (first.reason === OTHER_STORE) await noteStoreTaken();
    throw new ApiError(
      response.status,
      error.code,
      // Most actions pass on the message alone, so this one is already in words.
      error.reason === OTHER_STORE ? await inTheirLanguage(error.reason, error.params) : error.detail,
      // The first error is the summary and is already the message; the rest are
      // the individual problems.
      errors.slice(1).map(({ detail, pointer, reason, params }) => ({ detail, pointer, reason, params })),
      error.reason,
      error.params ?? {},
      error.pointer,
    );
  }

  return { data: body.data as T, meta: body.meta };
}

/**
 * A refusal that says nothing. The status is for the log; a person reads what to
 * do. A write that broke off may have been done, so that is said of it.
 */
async function unexplained(path: string, method: string, status: number): Promise<Error> {
  console.error(`${method} ${path} was refused with ${status} and no reason.`);
  if (!isNoAnswer({ status })) {
    return new ApiError(status, 'internal_error', await unreachableText('error.unknown'), [], 'error.unknown');
  }
  const reason = method !== 'GET' && status >= 500 ? 'error.notKnown' : 'error.unreachable';
  return new UnreachableError(await unreachableText(reason), status, {}, reason);
}

/**
 * Whose write this is, asked of the API before anything is remembered for them.
 * Nobody, or no answer: then nothing is, and the API judges the write as always.
 */
async function whoWrites(sent: Readonly<Record<string, unknown>>): Promise<{ id: string | null; by: KeptFor | null }> {
  const id = await onceId();
  if (!id || !sent.cookie) return { id: null, by: null };
  const read = await readSession();
  return {
    id,
    by: read.kind === 'session' ? keptFor(read.session, String(sent.cookie), String(sent['x-store-handle'] ?? '')) : null,
  };
}

/** In the browser's language: whose session this is, is what could not be asked. */
async function unreachableText(reason: string): Promise<string> {
  return translatorFor(await browsersLocale())(reason);
}

async function browsersLocale(): Promise<string> {
  const accepted = await headers().then((entries) => entries.get('accept-language'), () => null);
  return browserLocale(accepted);
}

/**
 * The language the admin is drawn in for this person, asked only once
 * something was refused. Asked with `fetch` itself: a refusal here must not
 * lead to another question about it.
 */
async function readersLocale(): Promise<string> {
  const session = await sessionHeader();
  if (!session.cookie) return browsersLocale();
  try {
    const response = await fetch(`${BASE_URL}/${API_VERSION}/auth/session`, {
      headers: { ...session, ...(await visitorHeaders()) },
      cache: 'no-store',
    });
    if (!response.ok) return browsersLocale();
    const { data } = (await response.json()) as ApiResponse<{ locale?: string } | null>;
    return data ? (data.locale ?? 'en') : browsersLocale();
  } catch {
    return browsersLocale();
  }
}

/** For somebody whose session answers, which `unreachableText` cannot assume. */
async function inTheirLanguage(key: string, params?: Readonly<Record<string, string | number>>): Promise<string> {
  const session = await apiFetch<{ locale?: string } | null>('/auth/session').catch(() => null);
  return translatorFor(session?.data?.locale ?? 'en')(key, params);
}

/** Passes the caller's URL search params straight through — list state is the URL. */
export function withSearch(path: string, search: URLSearchParams | string): string {
  const query = typeof search === 'string' ? search : search.toString();
  return query ? `${path}?${query}` : path;
}

/** The same list, also asking how many there are on every page together. */
export function withTotal(search: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams(search);
  query.set(LIST_QUERY_PARAMS.total, 'true');
  return query;
}

/**
 * Whether a failure was a missing resource. Screens previously pattern-matched
 * the message, which is fragile and was already wrong: the API's detail string
 * says "No request with id …", containing neither "404" nor "not_found". The
 * typed code was there the whole time.
 */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'not_found';
}

export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'forbidden' || error.code === 'not_entitled');
}

/**
 * Forwards the browser's session cookie to the API.
 *
 * Returns nothing outside a request — during a build there is no signed-in
 * person, and a page that renders anonymously at build time is correct rather
 * than broken.
 */
async function sessionHeader(): Promise<Record<string, string>> {
  try {
    const jar = await cookies();
    const session = jar.get(SESSION_COOKIE);
    return session ? { cookie: `df_session=${session.value}` } : {};
  } catch {
    return {};
  }
}

/** Whether a failure was "you are not signed in". */
export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'unauthenticated';
}

/**
 * The values a resource's list may be filtered by (**B28-STD-003 / B40-008**).
 *
 * Shared rather than re-declared per screen, because every screen wants the
 * same three lines and the interesting part is the failure: a facets call that
 * fails costs a merchant their filter chooser, not their list. Returning `{}`
 * leaves the screen with whatever it declares statically and a working table,
 * which is the right trade — the list is the point and the chooser is an aid.
 *
 * Which store comes from the session, not from an argument.
 */
export async function facetsFor(path: string): Promise<Record<string, readonly string[]>> {
  try {
    const response = await apiFetch<Record<string, readonly string[]>>(`${path}/facets`);
    return response.data ?? {};
  } catch {
    return {};
  }
}
