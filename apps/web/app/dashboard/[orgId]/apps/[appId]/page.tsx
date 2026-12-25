/**
 * Web · app/dashboard/[orgId]/apps/[appId]/page.tsx
 * One app, and the ways into what it is doing.
 * Layer: web.
 */

import { notFound } from 'next/navigation';

import { AppOverview } from '../../../../../components/AppOverview';
import { ErrorState } from '../../../../../components/ErrorState';
import { adminScreen } from '../../../../../lib/admin-screen';
import { apiFetch, isNotFound, refusal } from '../../../../../lib/api';
import { developerApp } from '../../../../../lib/developer-seat';
import { partnerModules } from '../../../../../lib/shell-modules';
import { currentSession } from '../../../../../lib/stores';
import type { PartnerStoreDto } from '../../../../../lib/types';

export default adminScreen('/dashboard/:orgId/apps/:appId', async function DeveloperAppPage({
  params,
}: {
  params: Promise<{ orgId: string; appId: string }>;
}) {
  const { orgId, appId } = await params;

  try {
    const [{ app, canManage }, modules, stores] = await Promise.all([
      developerApp(orgId, appId),
      partnerModules(orgId),
      apiFetch<PartnerStoreDto[]>(`/partners/${orgId}/stores`),
    ]);
    // Their own stores they can enter: an app is added by whoever runs the store.
    const open = (await currentSession())?.stores.map(({ handle }) => handle) ?? [];
    const own = stores.data.flatMap(({ createdByPartner, storeHandle, storeName }) =>
      createdByPartner && storeHandle && open.includes(storeHandle) ? [{ handle: storeHandle, name: storeName ?? storeHandle }] : []);

    return <AppOverview orgId={orgId} app={app} modules={modules.on} stores={own} canManage={canManage} />;
  } catch (error) {
    if (isNotFound(error)) notFound();
    return (
      <ErrorState
        pageTitle="error.page.app"
        title="error.load"
        resource="error.resource.app"
        {...refusal(error)}
      />
    );
  }
});
