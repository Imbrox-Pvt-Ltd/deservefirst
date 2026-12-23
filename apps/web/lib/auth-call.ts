/**
 * Web · lib/auth-call.ts
 * One question to the API from somebody who is not signed in, and its answer
 * in words a form can show.
 *
 * Three kinds of "no" were one kind here. A wrong password is the person's to
 * fix; a busy, broken or silent API is not, and the form must say so, keep what
 * was typed and offer to try again. Nothing is thrown: a screen in front of
 * the sign-in has no error page of its own to fall back on.
 * Layer: web/lib.
 */

import { visitorHeaders } from './request-facts';
import { UnreachableError, answerOf } from './unreachable';

const API_VERSION = '2026-01';
const BASE_URL = process.env.API_URL ?? 'http://127.0.0.1:4000';
/** Long enough for a slow password hash, short enough that nobody gives up. */
const PATIENCE_MS = 20_000;

export interface AuthRefusal {
  readonly ok: false;
  /** A catalogue key when there is one, else the API's own sentence. */
  readonly error: string;
  readonly params?: Readonly<Record<string, string | number>>;
  /** The same request may well work in a moment. */
  readonly retry?: boolean;
}

export interface AuthAnswer<T> {
  readonly ok: true;
  readonly data: T;
  readonly setCookie: string | null;
}

interface Envelope<T> {
  readonly data?: T | null;
  readonly errors?: readonly {
    readonly detail?: string;
    readonly reason?: string;
    readonly params?: Readonly<Record<string, string | number>>;
  }[];
}

export async function askAuth<T>(
  path: string,
  { method = 'POST', body, cookie }: { method?: string; body?: unknown; cookie?: string } = {},
): Promise<AuthAnswer<T> | AuthRefusal> {
  try {
    const visitor = await visitorHeaders();
    const { response, body: envelope } = await answerOf<Envelope<T> | null>(
      () =>
        fetch(`${BASE_URL}/${API_VERSION}${path}`, {
          method,
          headers: {
            ...visitor,
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(cookie ? { cookie } : {}),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          cache: 'no-store',
          signal: AbortSignal.timeout(PATIENCE_MS),
        }),
      async () => 'error.unreachable',
    );

    const refused = envelope?.errors?.[0];
    if (response.status >= 500) return { ok: false, error: 'error.serverFailed', retry: true };
    if (refused || !response.ok) {
      return {
        ok: false,
        error: refused?.reason ?? refused?.detail ?? 'state.actionFailed',
        params: refused?.params,
        retry: response.status === 429,
      };
    }
    return { ok: true, data: envelope?.data as T, setCookie: response.headers.get('set-cookie') };
  } catch (error) {
    if (error instanceof UnreachableError) return { ok: false, error: error.reason, retry: true };
    throw error;
  }
}
