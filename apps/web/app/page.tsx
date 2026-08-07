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

import { NoStores } from '../components/stores/NoStores';
import { StorePicker } from '../components/StorePicker';
import { currentSession } from '../lib/stores';

export default async function StoreEntry() {
  const session = await currentSession();
  if (!session) redirect('/login');

  /**
   * No stores is a DESIGNED screen, not an error. Somebody who has just created
   * an account arrives here, and rendering the picker with an empty list showed
   * "Choose a store" above nothing.
   */
  if (session.stores.length === 0) return <NoStores />;

  // One store means no choice worth making. Through /enter, so the session is
  // scoped on the way — going straight to /store/{handle} arrives unscoped.
  if (session.stores.length === 1) redirect(`/enter/${session.stores[0]!.handle}`);

  return (
    <StorePicker
      stores={session.stores.map((store) => ({
        handle: store.handle,
        name: store.name,
        entity: '',
        currency: '',
      }))}
    />
  );
}
