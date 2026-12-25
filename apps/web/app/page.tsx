/**
 * Web · app/page.tsx
 * Store entry — the stores this person is actually a member of.
 *
 * It used to be a hardcoded pair, which showed every operator the same two
 * stores regardless of membership. That is harmless while it is obviously a
 * stub and a disclosure the moment it is not.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { AccountNotices, hasPausedAccess } from '../components/account/AccountNotices';
import { NoStores } from '../components/stores/NoStores';
import { StoreNotYours } from '../components/stores/StoreNotYours';
import { StorePicker } from '../components/StorePicker';
import { organizationPaths } from '@deservefirst/contracts';

import { apiFetch } from '../lib/api';
import { safeReturnPath, signInUrl, storeHandleOf, storeTurnedAway } from '../lib/auth-entry';
import { SessionUnreadable } from '../components/SessionUnreadable';
import { readSession } from '../lib/stores';

export default async function StoreEntry({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  const raw = (await searchParams).returnPath;
  const returnPath = safeReturnPath(typeof raw === 'string' ? raw : null);

  if (read.kind === 'signedOut') redirect(signInUrl(returnPath));
  const { session } = read;

  /**
   * Somebody on their way somewhere specific does not need to be asked.
   *
   * The handle is READ from the path and then looked up in this person's own
   * memberships — a path naming a store they do not belong to is answered
   * below rather than being followed. That is the whole reason this is not
   * a redirect straight to `returnPath`.
   */
  const wanted = storeHandleOf(returnPath);
  if (wanted && session.stores.some((store) => store.handle === wanted)) {
    redirect(`/enter/${wanted}?returnPath=${encodeURIComponent(returnPath!)}`);
  }

  /**
   * No stores is a DESIGNED screen, not an error. Somebody who has just created
   * an account arrives here, and rendering the picker with an empty list showed
   * "Choose a store" above nothing.
   */
  const operator = session.permissions.some((permission) => permission.startsWith('platform.'));
  if (session.stores.length === 0) {
    return (
      <NoStores operator={operator} paused={await hasPausedAccess()} notice={<AccountNotices inCard />} />
    );
  }

  const refused = storeTurnedAway(returnPath, session.stores);
  if (refused) return <StoreNotYours handle={refused} />;

  // One store means no choice worth making. Through /enter, so the session is
  // scoped on the way — going straight to /store/{handle} arrives unscoped.
  if (session.stores.length === 1) {
    const only = session.stores[0]!.handle;
    // The return path rides along when it belongs to this store; a path for a
    // different one is dropped rather than followed into the wrong place.
    const carry = storeHandleOf(returnPath) === only ? returnPath : null;
    redirect(carry ? `/enter/${only}?returnPath=${encodeURIComponent(carry)}` : `/enter/${only}`);
  }

  // Refused or unanswered: the address without an organization does the same.
  const organizationId = session.permissions.includes('stores.create')
    ? await apiFetch<{ id: string }>('/auth/organization').then(({ data }) => data.id, () => undefined)
    : null;
  const createUrl =
    organizationId === null
      ? null
      : organizationId
        ? organizationPaths.createStore(organizationId)
        : organizationPaths.createFirstStore();

  return (
    <StorePicker
      stores={session.stores.map(({ handle, name }) => ({ handle, name }))}
      createUrl={createUrl}
      notice={<AccountNotices inCard />}
    />
  );
}
