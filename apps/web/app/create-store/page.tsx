/**
 * Web · app/create-store/page.tsx
 * Opening a store.
 * Layer: web.
 */

import { redirect } from 'next/navigation';

import { CreateStore } from '../../components/stores/CreateStore';
import { currentSession } from '../../lib/stores';

export default async function CreateStorePage() {
  const session = await currentSession();
  if (!session) redirect(`/lookup?returnPath=${encodeURIComponent('/create-store')}`);

  return <CreateStore />;
}
