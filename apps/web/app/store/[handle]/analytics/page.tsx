/**
 * Web · app/store/[handle]/analytics/page.tsx
 * Analytics — the `analytics` dashboard slot.
 *
 * Same composition as Home: this file declares no numbers of its own, and a
 * module contributing a `analytics` widget appears here without it changing.
 * Layer: web.
 */

import { Dashboard } from '../../../../components/Dashboard';
import { adminScreen } from '../../../../lib/admin-screen';
import { apiFetch } from '../../../../lib/api';
import type { DashboardWidgetDto } from '../../../../lib/types';

export default adminScreen('/store/:handle/analytics', async function AnalyticsPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;

  let widgets: DashboardWidgetDto[] | null = null;
  try {
    const response = await apiFetch<DashboardWidgetDto[]>('/platform/dashboard/analytics');
    widgets = response.data;
  } catch {
    // The screen says that they could not be read.
  }

  return (
    <Dashboard
      handle={handle}
      widgets={widgets}
      titleKey="nav.store.analytics"
      subtitleKey="page.analytics.sub"
    />
  );
});
