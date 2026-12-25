/**
 * Core · http/route-modules.ts
 * Which modules stand behind a route, so that switching one off closes it.
 *
 * Every route is one of these, and the server does not start with one that is not:
 *   - mounted for a module, and says so with `asks`: its handler asks the module;
 *   - under `/auth` or `/platform`, which are modules that have no switch;
 *   - named below, with its modules or with none.
 *
 * A partner's app routes answer for two modules: `apps` holds the records and
 * `developer` is the dashboard they are built from, so either switch closes them.
 * `distribution` has no route of its own, only screens.
 * Layer: core.
 */

const NO_MODULE: readonly string[] = [];
const APP_RECORDS = ['apps', 'developer'];
const APP_FUNCTIONS = ['apps', 'developer', 'functions'];

/** By the route as it is registered, without the version. */
const BEHIND: Readonly<Record<string, readonly string[]>> = {
  '/graphql': NO_MODULE, // Answers only that it is not mounted.
  '/dev/mail': NO_MODULE,
  '/stores': NO_MODULE,
  '/apps/installations/self': ['apps'],
  '/apps/installations/self/webhooks': ['apps'],
  '/apps/installations/self/webhooks/:eventType': ['apps'],
  '/billing/charges': ['billing', 'apps'],
  '/billing/charges/:id/usage': ['billing', 'apps'],
  '/functions/points': ['functions'],
  '/oauth/authorize': ['apps'],
  '/oauth/scopes': ['apps'],
  '/oauth/token': ['apps'],
  '/partners': NO_MODULE,
  '/partners/:partnerId': NO_MODULE,
  '/partners/:partnerId/apps': APP_RECORDS,
  '/partners/:partnerId/apps/:appId': APP_RECORDS,
  '/partners/:partnerId/apps/:appId/automation-tokens': APP_RECORDS,
  '/partners/:partnerId/apps/:appId/automation-tokens/:id': APP_RECORDS,
  '/partners/:partnerId/apps/:appId/functions': APP_FUNCTIONS,
  '/partners/:partnerId/apps/:appId/functions/:id/disable': APP_FUNCTIONS,
  '/partners/:partnerId/apps/:appId/health': APP_RECORDS,
  '/partners/:partnerId/apps/:appId/versions': APP_RECORDS,
  '/partners/:partnerId/module-access': NO_MODULE,
  '/partners/:partnerId/search': NO_MODULE,
  '/partners/:partnerId/staff': NO_MODULE,
  '/partners/:partnerId/staff/:staffId': NO_MODULE,
  '/partners/:partnerId/stores': NO_MODULE,
  '/partners/:partnerId/requestable-permissions': NO_MODULE,
  '/partners/:partnerId/stores/:storeId': NO_MODULE,
  '/partners/:partnerId/stores/:storeId/access': NO_MODULE,
  '/partners/:partnerId/stores/:storeId/transfer': NO_MODULE,
  '/partners/:partnerId/versions/:versionId': APP_RECORDS,
  '/partners/:partnerId/versions/:versionId/release': APP_RECORDS,
};

/** Not the admin API: a liveness probe, and pictures any reader's browser fetches. */
const PUBLIC_ROUTES: ReadonlySet<string> = new Set(['/health', '/files/:storeId/*']);

/** Whatever is not known to be public is the admin API, an address with no route included. */
export const isAdminApi = (route: string | null): boolean => route === null || !PUBLIC_ROUTES.has(route);

/** Said by a route that is mounted for a module and asks it itself. */
export interface MountedFor {
  readonly asks?: string;
}

/** The modules to ask before a route runs. Null for a route nobody has named. */
export function modulesBehind(route: string, version: string, config: MountedFor = {}): readonly string[] | null {
  if (PUBLIC_ROUTES.has(route) || config.asks) return NO_MODULE;
  if (!route.startsWith(`/${version}/`)) return null;
  const path = route.slice(version.length + 1);
  if (/^\/(auth|platform)\//.test(path)) return NO_MODULE;
  return Object.hasOwn(BEHIND, path) ? BEHIND[path]! : null;
}

/** Called for each route as it is registered, so that a forgotten one stops the start. */
export function assertRouteIsNamed(route: string, version: string, config?: MountedFor): void {
  if (modulesBehind(route, version, config) === null) {
    throw new Error(`The route ${route} does not say which module it belongs to. Name it in core/http/route-modules.ts.`);
  }
}
