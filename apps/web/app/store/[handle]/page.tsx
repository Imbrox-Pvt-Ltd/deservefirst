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
import { StoreLanguageNote } from '../../../components/StoreLanguageNote';
import { adminScreen } from '../../../lib/admin-screen';
import { apiFetch } from '../../../lib/api';
import { keepOpen } from '../../../lib/keep-open';
import { readStoreAccess } from '../../../lib/store-access';
import { readSession } from '../../../lib/stores';
import type { DashboardWidgetDto, StoreProfileDto } from '../../../lib/types';

export default adminScreen('/store/:handle', keepOpen(async function StoreHome({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const read = await readSession();
  if (read.kind === 'failed') return <SessionUnreadable error={read.error} />;
  const session = read.kind === 'session' ? read.session : null;
  const store = session?.stores.find((entry) => entry.handle === handle);

  let widgets: DashboardWidgetDto[] | null = null;
  try {
    const response = await apiFetch<DashboardWidgetDto[]>('/platform/dashboard/home');
    widgets = response.data;
  } catch {
    // The rest of the admin works without it; the screen says that it could not be read.
  }

  const may = (permission: string) => session?.permissions.includes(permission) ?? false;
  const access = await readStoreAccess();
  // Only while nobody can read the store: afterwards its language is no news.
  const language =
    access?.state === 'private' && may('store.settings.read')
      ? await apiFetch<StoreProfileDto>('/auth/store-profile').then(({ data }) => data.defaultLocale, () => null)
      : null;

  return (
    <Dashboard
      handle={handle}
      storeName={store?.name ?? handle}
      widgets={widgets}
      notice={
        <>
          <PrivateStoreBanner handle={handle} access={access} canManage={may('store.preferences.manage')} />
          {language ? (
            <StoreLanguageNote handle={handle} language={language} canManage={may('store.settings.manage')} />
          ) : null}
        </>
      }
    />
  );
}));
