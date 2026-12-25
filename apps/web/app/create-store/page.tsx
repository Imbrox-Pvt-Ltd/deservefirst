/**
 * Web · app/create-store/page.tsx
 * Opening a store.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { CreateStore } from '../../components/stores/CreateStore';
import { adminScreen } from '../../lib/admin-screen';
import { signInUrl } from '../../lib/auth-entry';
import { SessionUnreadable } from '../../components/SessionUnreadable';
import { keepOpen } from '../../lib/keep-open';
import { newStoreModules } from '../../lib/module-access';
import { readSession } from '../../lib/stores';

export default adminScreen('/create-store', keepOpen(async function CreateStorePage() {
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  if (read.kind === 'signedOut') redirect(signInUrl('/create-store'));

  return <CreateStore modules={await newStoreModules()} />;
}));
