/**
 * Web · lib/screen-change.ts
 * Knows the moment another screen is asked for, whoever asked.
 *
 * Menus, rows, buttons and saves all move with the framework's router, and it
 * fetches the next screen with the page's own `fetch`. So this one place hears
 * them all. A screen fetched in advance, a redraw of the open one and a new
 * filter on it are not another screen.
 * Layer: web/lib.
 */

type Heard = (leaving: boolean) => void;

const MARK = Symbol.for('deservefirst.screenChange');
const listeners = new Set<Heard>();
const say = (leaving: boolean) => listeners.forEach((hear) => hear(leaving));

export function onScreenChange(hear: Heard): () => void {
  listeners.add(hear);
  return () => void listeners.delete(hear);
}

interface Page {
  fetch: typeof fetch;
  readonly location: { readonly href: string; readonly pathname: string; readonly origin: string };
}

export function hearScreenChanges(page: Page): void {
  const send = page.fetch as typeof fetch & { [MARK]?: true };
  if (send[MARK]) return;
  const heard: typeof send = async (input, init) => {
    if (!asksForAnother(page, input, init)) return send.call(page, input, init);
    say(true);
    try {
      return await send.call(page, input, init);
    } catch (error) {
      say(false);
      throw error;
    }
  };
  heard[MARK] = true;
  page.fetch = heard;
}

function asksForAnother(page: Page, input: RequestInfo | URL, init?: RequestInit): boolean {
  if (init?.method && init.method !== 'GET') return false;
  const headers = new Headers(init?.headers);
  if (headers.get('rsc') !== '1' || headers.has('next-router-prefetch')) return false;
  const to = new URL(typeof input === 'object' && 'url' in input ? input.url : String(input), page.location.href);
  return to.origin === page.location.origin && to.pathname !== page.location.pathname;
}
