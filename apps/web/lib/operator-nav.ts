/**
 * Web · lib/operator-nav.ts
 * Where an operator can go, declared once.
 *
 * Read by the rail, by the strip that replaces it on a narrow screen, and by the
 * landing page. Three copies of six destinations is how one of them ends up
 * missing the seventh.
 * Layer: web/lib.
 */

export interface OperatorDestination {
  readonly id: string;
  /** The rail's drawing for it, by its name in the kit. */
  readonly icon: string;
  readonly labelKey: string;
  /** The landing page's one line on what the screen is for. */
  readonly helpKey: string;
  readonly path: string;
  /** What the screen's own endpoints ask for. */
  readonly permission: string;
}

export const OPERATOR_DESTINATIONS: readonly OperatorDestination[] = [
  { id: 'modules', icon: 'settings', labelKey: 'page.modules', helpKey: 'platform.home.modules', path: '/platform/modules', permission: 'platform.modules.manage' },
  { id: 'stores', icon: 'store', labelKey: 'platform.nav.stores', helpKey: 'platform.home.stores', path: '/platform/stores', permission: 'platform.stores.read' },
  { id: 'users', icon: 'team', labelKey: 'platform.nav.users', helpKey: 'platform.home.users', path: '/platform/users', permission: 'platform.users.read' },
  { id: 'apps', icon: 'apps', labelKey: 'nav.section.apps', helpKey: 'platform.home.apps', path: '/platform/apps', permission: 'platform.apps.suspend' },
  { id: 'reviews', icon: 'privacy', labelKey: 'page.scopeRequests', helpKey: 'platform.home.reviews', path: '/platform/reviews', permission: 'platform.apps.review' },
  { id: 'partner-leads', icon: 'growth', labelKey: 'platform.leads.title', helpKey: 'platform.home.leads', path: '/platform/partner-leads', permission: 'platform.leads.manage' },
  { id: 'explorer', icon: 'customer-events', labelKey: 'page.apiExplorer', helpKey: 'platform.home.explorer', path: '/platform/explorer', permission: 'platform.modules.manage' },
];
