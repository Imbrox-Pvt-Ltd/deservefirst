/**
 * Web · app/store/[handle]/themes/page.tsx
 * The themes a store has.
 *
 * This path was reachable from the navigation and fell through to the "not
 * installed yet" placeholder, which is what the catch-all is for and was the
 * wrong answer here — the module IS installed, and until now there was simply
 * nowhere to see its themes or add one.
 * Layer: web.
 */

import { ErrorState } from '../../../../components/ErrorState';
import { PrivateStoreBanner } from '../../../../components/PrivateStoreBanner';
import { ThemeLibrary, type ThemeDto } from '../../../../components/ThemeLibrary';
import { apiFetch, refusal } from '../../../../lib/api';
import { readStoreAccess } from '../../../../lib/store-access';
import { currentSession } from '../../../../lib/stores';

export default async function ThemesPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;

  try {
    const [response, session, access] = await Promise.all([
      apiFetch<{ themes: ThemeDto[] }>('/storefront/editor/themes'),
      currentSession().catch(() => null),
      readStoreAccess(),
    ]);
    return (
      <ThemeLibrary
        handle={handle}
        locale={session?.locale ?? 'en'}
        themes={response.data.themes}
        privacy={
          <PrivateStoreBanner
            handle={handle}
            access={access}
            canManage={session?.permissions.includes('store.preferences.manage') ?? false}
          />
        }
      />
    );
  } catch (error) {
    return (
      <ErrorState
        pageTitle="themes.title"
        title="themes.loadFailed"
        {...refusal(error)}
        hint="error.hint.temporary"
      />
    );
  }
}
