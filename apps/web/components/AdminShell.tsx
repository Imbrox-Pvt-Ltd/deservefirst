'use client';

/**
 * Web · components/AdminShell.tsx
 * Binds the admin chrome (§8.2) to this app: it supplies the composed navigation
 * and the router, the frame draws it. Enabling a module makes its entry appear
 * and disabling it makes the entry and its routes vanish — one toggle, no
 * clutter.
 *
 * The chrome itself lives in @deservefirst/ui so every screen shares one shell
 * rather than each rebuilding a header.
 * Layer: web.
 */

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState, useTransition, type ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import {
  availableModuleIds,
  settingsEntry,
  settingsPaths,
  storePaths,
  unavailableScreen,
  type StoreModuleAccess,
} from '@deservefirst/contracts';

import {
  AdminFrame, BlockStack, Button, composeNavigation, Text, useTranslate, type ContributedNavItem,
  type SearchGroupOfHits,
} from '@deservefirst/ui';

import { readNavigation } from '../app/actions/content-admin';
import { lookUpInStore } from '../app/actions/store-lookup';
import { signInUrl } from '../lib/auth-entry';
import { attempt } from '../lib/content-attempt';
import { leaveAccount } from '../lib/leave-account';
import { CREATE_FORMS } from '../lib/create-forms';
import { searchKindsFor } from '../lib/store-search';

import type { StoreNavigation } from '../lib/navigation-read';
import type { NavigationDto } from '../lib/types';
import { NotForThisStore } from './NotForThisStore';
import { UnsavedGuardProvider, useLeave } from './platform/UnsavedGuard';
import { EditorFrame, isThemeEditor } from './theme-editor/EditorFrame';
import { useAlerts, type Waiting } from './use-alerts';

export interface AdminShellProps {
  readonly handle: string;
  readonly storeName: string;
  readonly stores: readonly { handle: string; name: string }[];
  readonly contributed: readonly NavigationDto[];
  /** The menu's rows and modules could not be read, so what is here is not all of it. */
  readonly navigationUnread?: boolean;
  readonly permissions: readonly string[];
  /** What the store has; the rail and the search offer nothing else. */
  readonly access: readonly StoreModuleAccess[];
  /** What waits behind a menu row, by the row's id. */
  readonly counts?: Readonly<Record<string, number>>;
  /** What the alerts tell about. */
  readonly waiting?: Waiting;
  /** Who is signed in; null when nobody could say. */
  readonly person?: { readonly name: string; readonly email: string } | null;
  readonly children: ReactNode;
}

const NOTHING_WAITS: Waiting = { messages: 0, comments: 0 };

/** The guard sits outside the shell because the rail is one of the ways out. */
export function AdminShell(props: AdminShellProps) {
  return (
    <UnsavedGuardProvider>
      <Shell {...props} />
    </UnsavedGuardProvider>
  );
}

function Shell({
  handle,
  storeName,
  stores,
  contributed: givenContributed,
  navigationUnread = false,
  permissions,
  access: givenAccess,
  counts,
  waiting = NOTHING_WAITS,
  person = null,
  children,
}: AdminShellProps) {
  const router = useRouter();
  const leave = useLeave();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  /** The last menu there was an answer for: one busy moment does not take it away. */
  const [read, setRead] = useState<StoreNavigation | null>(null);
  if (!navigationUnread && read?.access !== givenAccess) setRead({ contributed: givenContributed, access: givenAccess });
  const { contributed, access } = read ?? { contributed: givenContributed, access: givenAccess };

  const sections = useMemo(
    () =>
      composeNavigation(
        handle,
        contributed
          .filter(
            (item): item is NavigationDto & { section: 'primary' | 'sales-channels' | 'apps' } =>
              item.section !== 'settings',
          )
          .map(
            (item): ContributedNavItem => ({
              section: item.section,
              position: item.position,
              parentId: item.parentId,
              moduleId: item.moduleId,
              item: {
                id: item.id,
                label: item.label,
                // Carried through, not resolved here: the frame is the render
                // edge, and a shell that translated would translate once for
                // three rails (**B70-004**).
                ...(item.labelKey === undefined ? {} : { labelKey: item.labelKey }),
                // Manifest paths are templates; the shell resolves the active store.
                path: item.path.replace(':handle', handle),
                permission: item.permission,
                icon: item.icon,
              },
            }),
          ),
        new Set(permissions),
        availableModuleIds(access),
      ),
    [handle, contributed, permissions, access],
  );

  /**
   * What the search offers to create.
   *
   * Derived from `CREATE_FORMS` — the one table that already says what this
   * product can create, where each one is created and which permission it
   * needs. Nothing is listed here by name, so a kind added to that table
   * is found there and a kind removed from it disappears, with no second
   * list to keep in step.
   *
   * Filtered by the seat's permissions: an entry that would 403 on arrival is
   * the kind of dead affordance R5 forbids.
   */
  const createOptions = useMemo(() => {
    const granted = new Set(permissions);
    return Object.entries(CREATE_FORMS)
      .filter(([, spec]) => granted.has(spec.permission))
      .filter(([, spec]) => unavailableScreen(handle, spec.newPath(handle), access) === null)
      .map(([id, spec]) => ({
        id,
        label: spec.title,
        labelKey: spec.labelKey,
        path: spec.newPath(handle),
      }));
  }, [handle, permissions, access]);

  const t = useTranslate();
  const { alerts, markRead } = useAlerts(handle, waiting);
  const kinds = useMemo(
    () => searchKindsFor(availableModuleIds(access), permissions)
      .map(({ id, labelKey }) => ({ id, label: t(labelKey) })),
    [access, permissions, t],
  );
  const lookUp = useCallback(
    async (term: string, kind: string | null): Promise<readonly SearchGroupOfHits[]> =>
      (await lookUpInStore(handle, term, kind)).map((group) => ({
        id: group.id,
        label: t(group.labelKey),
        failed: group.failed,
        hits: group.hits.map(({ id, title, url }) => ({ id, title, path: url })),
      })),
    [handle, t],
  );

  const missing = unavailableScreen(handle, pathname, access);

  /** Every way out through the chrome, so unsaved work is asked about once. */
  const go = useCallback(
    (path: string) => leave(() => router.push(path)),
    [leave, router],
  );

  // The theme editor has the window to itself, with its own way out.
  if (!missing && isThemeEditor(pathname)) {
    return <EditorFrame brand={branding.platformName} place={storeName}>{children}</EditorFrame>;
  }

  return (
    <AdminFrame
      brandName={branding.platformName}
      sections={sections}
      counts={counts}
      navNotice={navigationUnread && !read ? <UnreadMenu onRead={setRead} /> : undefined}
      // Its root: a phone shows the list of sections there, a wide screen the first one beside it.
      settingsPath={settingsEntry(handle, permissions, availableModuleIds(access)) ? settingsPaths.root(handle) : undefined}
      withColumn={!missing && pathname === storePaths.files(handle)}
      settingsSelected={pathname.startsWith(settingsPaths.root(handle))}
      person={person ? { ...person, path: '/account' } : undefined}
      createOptions={createOptions}
      pathname={pathname}
      store={{ handle, name: storeName }}
      stores={stores}
      // Elsewhere `query` is a list's own filter, not something typed up here.
      searchTerm={pathname === storePaths.search(handle) ? (searchParams.get('query') ?? '') : ''}
      onNavigate={go}
      alerts={alerts}
      onAlertsRead={markRead}
      searchKinds={kinds}
      onLookUp={lookUp}
      onSearch={(term) =>
        go(`${storePaths.search(handle)}?${new URLSearchParams({ query: term.trim() }).toString()}`)
      }
      /**
       * Through `/enter/{handle}`, not straight to the URL.
       *
       * This used to rewrite the path and nothing else. The address bar and the
       * chrome changed; the session's scoped store did not — so the merchant
       * read the new store's name above the old store's data (B17-005). Only
       * the entry route can reissue the scoped cookie, because only a route
       * handler may set one.
       *
       * The section is still kept, carried as `returnPath`, so a merchant
       * comparing two shops still lands on the same screen in the other one.
       */
      onSwitchStore={(next) => {
        /**
         * The query goes too. A filtered list is a different destination from
         * the list, and dropping it lands the merchant somewhere they did not
         * ask for — the same reasoning the sign-in return path already follows.
         */
        const query = searchParams.toString();
        const wanted = `${pathname.replace(`/store/${handle}`, `/store/${next}`)}${query ? `?${query}` : ''}`;
        go(`/enter/${next}?returnPath=${encodeURIComponent(wanted)}`);
      }}
      onSignOut={() => {
        // Revoked server-side, not merely forgotten locally: a cookie the
        // client drops is a session that still works for anyone holding it.
        leave(() => {
          void leaveAccount().then(() => {
            router.push(signInUrl());
            router.refresh();
          });
        });
      }}
    >
      {missing ? <NotForThisStore handle={handle} screen={missing} onHome={go} /> : children}
    </AdminFrame>
  );
}

/** Said where the missing rows would be, with a way to ask for them. */
function UnreadMenu({ onRead }: { readonly onRead: (navigation: StoreNavigation) => void }) {
  const t = useTranslate();
  const [pending, startTransition] = useTransition();
  const again = () =>
    startTransition(async () => {
      const result = await attempt(readNavigation);
      if (result.ok && result.data) onRead(result.data);
    });
  return (
    <BlockStack gap="200">
      <Text as="p" variant="bodySm">{t('nav.unread.menu')}</Text>
      <div>
        <Button size="slim" loading={pending} onClick={again}>
          {t(pending ? 'platform.retrying' : 'platform.retry')}
        </Button>
      </div>
    </BlockStack>
  );
}
