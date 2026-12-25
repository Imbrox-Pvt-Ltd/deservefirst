/**
 * Web · lib/same-screen.ts
 * The screen of one store, in another store.
 *
 * A record belongs to its store: its address in the other one leads to
 * nothing. So from a record the way goes to the list it stands in.
 * Layer: web/lib (pure).
 */

import { SCREENS } from './screen-rights';

const ROOT = '/store/:handle';

export function sameScreenIn(pathname: string, handle: string, next: string, query = ''): string {
  const [area, ...rest] = pathname.replace(`/store/${handle}`, '').split('/').filter(Boolean);
  if (area === undefined) return `/store/${next}`;
  // Of the settings every store has the same sections; what is inside one is a record or a form.
  if (area === 'settings') return `/store/${next}/${[area, ...rest.slice(0, 1)].join('/')}`;

  const whole = [area, ...rest];
  for (let length = whole.length; length > 0; length -= 1) {
    const path = whole.slice(0, length).join('/');
    if (!Object.hasOwn(SCREENS, `${ROOT}/${path}`)) continue;
    // A filtered list is a different destination from the list, so its query goes too.
    return `/store/${next}/${path}${query && length === whole.length ? `?${query}` : ''}`;
  }
  return `/store/${next}`;
}
