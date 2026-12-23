/**
 * Web · lib/history-place.ts
 * Where this screen stands in the tab's own history, counted by us.
 *
 * The Navigation API is meant to say this and cannot be relied on: Firefox 146
 * has none, and in WebKit 26.0 the index stays 0 when a screen is added and is
 * gone after a Back. So each entry carries its number in its own state, which
 * every browser keeps and hands back when the entry is reached again.
 *
 * An entry with no state is a jump within one page (`#main`). It is left alone:
 * the router reloads the page for a state it did not write.
 * Layer: web/lib.
 */

const PLACE = '__dfPlace';

interface EntryState {
  readonly [PLACE]?: number;
  /** The router's mark. */
  readonly __NA?: boolean;
}

let here = 0;
let watching = false;

const placeIn = (state: EntryState | null | undefined): number | undefined => state?.[PLACE];

export const historyPlace = (): number => here;

export const screenAddress = (): string => `${window.location.pathname}${window.location.search}`;

/** Numbers this entry, and every one added from now on. Asked for again, it does nothing. */
export function watchHistory(): void {
  if (watching) return;
  watching = true;
  const { history } = window;
  const push = history.pushState.bind(history);
  const replace = history.replaceState.bind(history);

  history.pushState = (state: EntryState | null, unused: string, url?: string | URL | null) => {
    push({ ...state, [PLACE]: here + 1 }, unused, url);
    here += 1;
  };
  history.replaceState = (state: EntryState | null, unused: string, url?: string | URL | null) =>
    replace({ ...state, [PLACE]: here }, unused, url);

  const known = placeIn(history.state as EntryState | null);
  if (known !== undefined) here = known;
  else if ((history.state as EntryState | null)?.__NA) history.replaceState(history.state, '');
}

/**
 * Takes in an announced move, and says which place was reached.
 *
 * A numbered entry says so itself. One of the router's with no number is older
 * than the counting, so it is behind; one with no state is a jump within the page.
 */
export function arrived(state: EntryState | null): number {
  here = placeIn(state) ?? (state ? -1 : here + 1);
  return here;
}
