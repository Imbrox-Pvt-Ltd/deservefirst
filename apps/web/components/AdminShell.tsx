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
import { useCallback, useMemo, type ReactNode } from 'react';

import { branding } from '@deservefirst/config';
import { settingsPaths, storePaths } from '@deservefirst/contracts';

import { signOut } from '../app/actions/auth';
import { AdminFrame, composeNavigation, type ContributedNavItem } from '@deservefirst/ui';

import { CREATE_FORMS } from '../lib/create-forms';

import type { NavigationDto } from '../lib/types';
import { UnsavedGuardProvider, useLeave } from './platform/UnsavedGuard';

export interface AdminShellProps {
  readonly handle: string;
  readonly storeName: string;
  readonly stores: readonly { handle: string; name: string }[];
  readonly contributed: readonly NavigationDto[];
  readonly permissions: readonly string[];
  readonly children: ReactNode;
}

/** Sections whose list screens read `query` from the URL (§24.3). */
const SEARCHABLE = /\/(products|collections|customers|requests|pages|purchase_orders|transfers)(\/|$)/;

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
  contributed,
  permissions,
  children,
}: AdminShellProps) {
  const router = useRouter();
  const leave = useLeave();
  const pathname = usePathname();
  const searchParams = useSearchParams();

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
      ),
    [handle, contributed, permissions],
  );

  /**
   * What the Add row offers.
   *
   * Derived from `CREATE_FORMS` — the one table that already says what this
   * product can create, where each one is created and which permission it
   * needs. Nothing is listed here by name, so a kind added to that table
   * appears in the menu and a kind removed from it disappears, with no second
   * list to keep in step.
   *
   * Filtered by the seat's permissions: an entry that would 403 on arrival is
   * the kind of dead affordance R5 forbids.
   */
  const createOptions = useMemo(() => {
    const granted = new Set(permissions);
    return Object.entries(CREATE_FORMS)
      .filter(([, spec]) => granted.has(spec.permission))
      .map(([id, spec]) => ({
        id,
        label: spec.title,
        labelKey: spec.labelKey,
        path: spec.newPath(handle),
      }));
  }, [handle, permissions]);

  /** Every way out through the chrome, so unsaved work is asked about once. */
  const go = useCallback(
    (path: string) => leave(() => router.push(path)),
    [leave, router],
  );

  /**
   * Top-bar search sets `query` on the current list, because every list screen
   * already reads its state from the URL. Off a list screen there is nothing to
   * filter, so it goes to Products — the largest catalogue surface and the one
   * the reference admin searches by default. A cross-entity search endpoint
   * would let this stop guessing; until then, guessing quietly beats a control
   * that silently does nothing.
   */
  const onSearch = useCallback(
    (term: string) => {
      const trimmed = term.trim();
      const base = SEARCHABLE.test(pathname) ? pathname : storePaths.products(handle);
      const next = new URLSearchParams(base === pathname ? searchParams.toString() : '');
      if (trimmed) next.set('query', trimmed);
      else next.delete('query');
      // A new search starts at the first page; keeping a cursor from the
      // previous result set would page through the wrong list.
      next.delete('after');
      next.delete('before');
      const query = next.toString();
      go(query ? `${base}?${query}` : base);
    },
    [go, handle, pathname, searchParams],
  );

  return (
    <AdminFrame
      brandName={branding.platformName}
      release={branding.release}
      sections={sections}
      settingsPath={settingsPaths.general(handle)}
      settingsSelected={pathname.startsWith(settingsPaths.root(handle))}
      createOptions={createOptions}
      pathname={pathname}
      store={{ handle, name: storeName }}
      stores={stores}
      searchTerm={searchParams.get('query') ?? ''}
      onNavigate={go}
      onSearch={onSearch}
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
          void signOut().then(() => {
            router.push('/login');
            router.refresh();
          });
        });
      }}
    >
      {children}
    </AdminFrame>
  );
}
