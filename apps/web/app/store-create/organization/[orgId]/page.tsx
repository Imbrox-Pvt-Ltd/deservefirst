/**
 * Web · app/store-create/organization/[orgId]/page.tsx
 * Opening a store of an organization.
 *
 * A new store always belongs to the organization of the person who opens it, so
 * the address of another one is not found.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { SessionUnreadable } from '../../../../components/SessionUnreadable';
import { CreateStore } from '../../../../components/stores/CreateStore';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch } from '../../../../lib/api';
import { keepOpen } from '../../../../lib/keep-open';
import { newStoreModules } from '../../../../lib/module-access';
import { isNoAnswer } from '../../../../lib/unreachable';

export default adminScreen('/store-create/organization/:orgId', keepOpen(async function CreateStoreOfPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  let own: string | null = null;
  try {
    own = (await apiFetch<{ id: string }>('/auth/organization')).data.id;
  } catch (error) {
    if (isNoAnswer(error)) return <SessionUnreadable error={error} />;
  }
  if (own !== orgId) notFound();

  return <CreateStore modules={await newStoreModules()} />;
}));
