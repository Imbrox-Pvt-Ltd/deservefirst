/**
 * Web · app/store/[handle]/page.tsx
 * Store home — composed from whatever the enabled modules contribute (§31.2).
 *
 * It used to count products itself, which meant Home knew about catalog and
 * would have had to learn about every module after it. It now asks the platform
 * for the `home` slot and renders what comes back, so a new module's card
 * arrives with the module.
 * Layer: web.
 */

import { Dashboard } from '../../../components/Dashboard';
import { PrivateStoreBanner } from '../../../components/PrivateStoreBanner';
import { SessionUnreadable } from '../../../components/SessionUnreadable';
import { apiFetch } from '../../../lib/api';
import { readStoreAccess } from '../../../lib/store-access';
import { readSession } from '../../../lib/stores';
import type { DashboardWidgetDto } from '../../../lib/types';

export default async function StoreHome({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  const session = read.kind === 'session' ? read.session : null;
  const store = session?.stores.find((entry) => entry.handle === handle);

  let widgets: DashboardWidgetDto[] = [];
  try {
    const response = await apiFetch<DashboardWidgetDto[]>('/platform/dashboard/home');
    widgets = response.data;
  } catch {
    // An empty dashboard is still a usable admin; the nav is the point of this
    // screen for a merchant who is on their way somewhere else.
    widgets = [];
  }

  return (
    <Dashboard
      handle={handle}
      storeName={store?.name ?? handle}
      widgets={widgets}
      notice={
        <PrivateStoreBanner
          handle={handle}
          access={await readStoreAccess()}
          canManage={session?.permissions.includes('store.preferences.manage') ?? false}
        />
      }
    />
  );
}
