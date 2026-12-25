/**
 * Web · app/dashboard/[orgId]/apps/page.tsx
 * The apps this organisation BUILDS (gap B03-005).
 *
 * `developerPaths.apps` has been in contracts since before anything served it,
 * which is how a contract quietly becomes fiction — the same way
 * `developerPaths.stores` did before Batch 03. ADR 0001 D9 puts building on the
 * Dev Dashboard, so this is where the app list belongs; the partner surface
 * keeps distribution.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch, refusal } from '../../../../lib/api';
import { PartnerApps } from '../../../../components/PartnerApps';
import { seatMay } from '../../../../lib/developer-seat';
import { keepOpen } from '../../../../lib/keep-open';
import type { AppScopeDto, PartnerAppDto } from '../../../../lib/types';

export default adminScreen('/dashboard/:orgId/apps', keepOpen(async function DeveloperAppsPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;

  let apps: PartnerAppDto[] = [];
  let scopes: AppScopeDto[] = [];
  let canManage = false;
  // Read separately: a failure fetching the scope list should not also hide the
  // apps that already exist.
  try {
    apps = (await apiFetch<PartnerAppDto[]>(`/partners/${orgId}/apps`)).data;
    canManage = await seatMay(orgId, 'partner.apps.manage');
  } catch (error) {
    // Not an empty list, which would tell somebody with apps that they have none
    // and offer a form the API refuses.
    return (
      <ErrorState
        pageTitle="nav.developer.apps"
        title="error.load"
        resource="error.resource.apps"
        {...refusal(error)}
      />
    );
  }
  try {
    scopes = (await apiFetch<AppScopeDto[]>('/oauth/scopes')).data;
  } catch {
    scopes = [];
  }

  return <PartnerApps partnerId={orgId} apps={apps} scopes={scopes} canManage={canManage} />;
}));
