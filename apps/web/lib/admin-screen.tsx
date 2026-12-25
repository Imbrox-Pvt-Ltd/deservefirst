/**
 * Web · lib/admin-screen.tsx
 * The one door every admin page goes through.
 *
 * `export default adminScreen('/store/:handle/pages', async function PagesPage(…) { … })`.
 * Before the page asks for anything: is somebody signed in, are they in this
 * store, does the store have the feature, and do they hold the right that
 * `SCREENS` names. On a "no" the page does not run at all.
 *
 * No answer is not a "no". While the API is busy the page runs as it always
 * did: it keeps what is open, or offers "Try again", and the API still judges
 * every request it makes. The same when another store is open in this browser,
 * because the rights at hand are then those of the other store.
 * Layer: web/lib (server).
 */

import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { unavailableScreen } from '@deservefirst/contracts';

import { OrganizationRefused } from '../components/security/OrganizationRefused';
import { ScreenRefused, ScreenSwitchedOff } from '../components/ScreenRefused';
import { signInUrl, storePickerUrl } from './auth-entry';
import { readModuleAccess } from './module-access';
import { SCREENS, type ScreenAddress, type ScreenRule } from './screen-rights';
import { readSession, type SessionSummary } from './stores';

/** Null when this person holds what the rule asks for. */
export function missingRight(rule: ScreenRule, permissions: readonly string[]): string | null {
  if (rule === 'operator') return permissions.some((key) => key.startsWith('platform.')) ? null : 'platform.*';
  if (typeof rule === 'string') return null;
  return permissions.includes(rule.right) ? null : rule.right;
}

type Asked = { readonly params?: Promise<Record<string, unknown>> };

/** What to draw instead of the page; null lets it through. */
async function refused(address: ScreenAddress, props: Asked): Promise<ReactNode | null> {
  const read = await readSession();
  if (read.kind === 'failed') return null;
  if (read.kind === 'signedOut') redirect(signInUrl());
  const { session } = read;

  if (address.startsWith('/store/')) {
    const handle = String((await props.params)?.handle ?? '');
    const store = session.stores.find((entry) => entry.handle === handle);
    if (!store) redirect(storePickerUrl(`/store/${handle}`));
    if (session.refused?.storeId === store.id) return shutOut(session);
    if (session.storeId !== store.id) return null;
    const off = await switchedOff(address, handle);
    if (off) return off;
  }
  return withoutRight(address, session);
}

/** A rule of the organization, met by no right: the way past it is said instead. */
function shutOut(session: SessionSummary): ReactNode | null {
  const { refused: rule, stores } = session;
  if (!rule) return null;
  const name = stores.find(({ id }) => id === rule.storeId)?.name ?? '';
  return <OrganizationRefused name={name} refused={rule} hasOthers={stores.length > 1} />;
}

function withoutRight(address: ScreenAddress, session: SessionSummary): ReactNode | null {
  const rule = SCREENS[address];
  // The organization's own screens. A partner's are judged by the API, by their address.
  if (rule === 'organization' && address.startsWith('/organization/') && session.refused) return shutOut(session);
  const missing = missingRight(rule, session.permissions);
  if (!missing) return null;
  // Whoever is no operator is not told what the operator's screens are.
  if (address.startsWith('/platform') && missingRight('operator', session.permissions)) redirect('/');
  return <ScreenRefused right={missing} />;
}

async function switchedOff(address: ScreenAddress, handle: string): Promise<ReactNode | null> {
  const access = await readModuleAccess().catch(() => null);
  const screen = access && unavailableScreen(handle, address.replace(':handle', handle), access);
  return screen ? <ScreenSwitchedOff handle={handle} screen={screen} /> : null;
}

export function adminScreen<Props extends object = object>(
  address: ScreenAddress,
  page: (props: Props) => ReactNode | Promise<ReactNode>,
): (props: Props) => Promise<ReactNode> {
  return async (props) => (await refused(address, props as Asked)) ?? page(props);
}
