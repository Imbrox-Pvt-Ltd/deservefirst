/**
 * Web · app/dashboard/[orgId]/stores/collaborations/new/page.tsx
 * Asking a client for a way into their store.
 * Layer: web.
 */

import { notFound, redirect, unstable_rethrow } from 'next/navigation';

import { developerPaths } from '@deservefirst/contracts';

import { ErrorState } from '../../../../../../components/ErrorState';
import { StoreAccessRequest } from '../../../../../../components/developer/StoreAccessRequest';
import { adminScreen } from '../../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../../lib/api';
import { seatMay } from '../../../../../../lib/developer-seat';
import { keepOpen } from '../../../../../../lib/keep-open';
import type { PermissionDto } from '../../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/stores/collaborations/new', keepOpen(async function RequestStoreAccessPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;

  try {
    if (!(await seatMay(orgId, 'partner.stores.request'))) redirect(developerPaths.stores(orgId));
    const { data: permissions } = await apiFetch<PermissionDto[]>(`/partners/${encodeURIComponent(orgId)}/requestable-permissions`);
    return <StoreAccessRequest orgId={orgId} permissions={permissions} />;
  } catch (error) {
    unstable_rethrow(error);
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="storeRequest.title"
        title="error.load"
        resource="error.resource.stores"
        {...refusal(error)}
      />
    );
  }
}));
