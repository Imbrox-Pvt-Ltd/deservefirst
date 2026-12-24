/**
 * Web · lib/once-id.ts
 * Gives every admin action the id that `lib/once.ts` knows a copy by.
 *
 * The framework sends each action with the page's own `fetch`, so this one place
 * serves them all and no form has to remember it. Only actions of this site are
 * touched; every other request goes through as it was.
 * Layer: web/lib.
 */

export const ONCE_HEADER = 'x-df-once';

/** Not a secret: it only ever finds an answer of the same person. */
export const newOnceId = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;

const MARK = Symbol.for('deservefirst.onceId');
type Fetch = typeof fetch & { [MARK]?: true };

export function giveActionsAnId(page: { fetch: typeof fetch }): void {
  const send = page.fetch as Fetch;
  if (send[MARK]) return;
  const marked: Fetch = (input, init) => {
    // The framework hands over an address and plain headers; anything else is not an action.
    if (init?.method !== 'POST' || typeof input !== 'string') return send.call(page, input, init);
    const headers = new Headers(init.headers);
    if (!headers.has('next-action') || headers.has(ONCE_HEADER)) return send.call(page, input, init);
    headers.set(ONCE_HEADER, newOnceId());
    return send.call(page, input, { ...init, headers });
  };
  marked[MARK] = true;
  page.fetch = marked;
}
