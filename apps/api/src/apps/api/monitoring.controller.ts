/**
 * Apps · api/monitoring.controller.ts
 * What an app did, and what the platform tried to tell it.
 *
 * Both surfaces read data that has existed since the apps module was built and
 * that nothing served: every app request has been logged to `app_request_logs`
 * on its way out, and an install registers the app's own webhook endpoints
 * through `ensureAppSubscription`. The contracted URLs — `/apps/{id}/logs` and
 * `/apps/{id}/monitoring/webhooks` — had no route behind them, so the only way
 * to see any of it was the API-health summary, which shows fifty rows and no
 * filter.
 *
 * Partner-scoped, so the platform proves the caller works at this organisation
 * before a handler runs, and owning the app is checked here because a partner
 * must not learn another partner's app ids by probing.
 * Layer: api.
 */

import {
  partnerController,
  type PartnerModuleController,
  type PartnerRouteRequest,
} from '../../core/http/controller';
import { countByType, filterLogs, LOG_TYPES, type AppRequestLog } from '../domain/monitoring';

export interface MonitoringServices {
  /** The apps this organisation owns, for the ownership check. */
  appsForPartner(partnerId: string): Promise<readonly { id: string; name: string }[]>;
  /** Flushed before reading so an author who just made a call sees it. */
  flushLogs(): Promise<number>;
  logsFor(appId: string, since: Date): Promise<readonly AppRequestLog[]>;
  subscriptionsForApp(
    appId: string,
  ): Promise<readonly { id: string; storeId: string; eventType: string; url: string; status: string; consecutiveFailures: number; disabledReason: string | null }[]>;
  deliveriesFor(
    subscriptionIds: readonly string[],
    /** The stores those subscriptions live on — see the repository for why. */
    storeIds: readonly string[],
  ): Promise<
    readonly {
      id: string;
      subscriptionId: string;
      eventType: string;
      status: string;
      attempts: number;
      responseStatus: number | null;
      error: string | null;
      /** Set once it succeeded; null while it is still being retried. */
      deliveredAt: Date | null;
      nextAttemptAt: Date | null;
    }[]
  >;
}

const notFound = () =>
  Object.assign(new Error('No such app.'), { status: 404, code: 'not_found' });

/**
 * How far back a screen looks.
 *
 * Bounded because the window is a `LIMIT` on a table every app writes to, and a
 * caller asking for a year would read a partner's entire history to render one
 * page. Seven days matches the health screen so the two agree.
 */
function windowDays(raw: string | null): number {
  const days = Number(raw ?? 7);
  if (!Number.isFinite(days) || days <= 0) return 7;
  return Math.min(Math.trunc(days), 30);
}

export function appMonitoringController(services: MonitoringServices): PartnerModuleController {
  /** Refuses an app this organisation does not own, without confirming it exists. */
  const ownedApp = async (request: PartnerRouteRequest) => {
    const appId = String(request.params.appId ?? '');
    const owned = await services.appsForPartner(request.organizationId);
    const app = owned.find((entry) => entry.id === appId);
    if (!app) throw notFound();
    return app;
  };

  return partnerController('apps', [
    {
      /**
       * The log, filtered.
       *
       * Counts come from the UNFILTERED window on purpose: a filter that
       * reports "0 webhook" only when webhook is already selected cannot tell
       * an author whether there were none or whether they are looking at the
       * wrong tab.
       */
      method: 'GET',
      path: '/:appId/logs',
      /**
       * The PARTNER-category permission, not the store one.
       *
       * `apps.read` is declared for stores and organisations — it means "see
       * the apps installed here" — so no partner seat can hold it, and using it
       * made both screens 403 for everybody including the org owner. What a Dev
       * Dashboard seat holds is `partner.read`. A finer-grained
       * `apps.build.read` would be better still, but inventing a permission no
       * role grants is how a screen ships dead.
       */
      permission: 'partner.read',
      handle: async (request: PartnerRouteRequest) => {
        const app = await ownedApp(request);
        const days = windowDays(request.query.get('days'));

        await services.flushLogs();
        const all = await services.logsFor(app.id, new Date(Date.now() - days * 86_400_000));

        const type = request.query.get('type');
        const outcome = request.query.get('outcome');
        const shown = filterLogs(all, { type, outcome });

        return {
          appName: app.name,
          days,
          total: all.length,
          counts: countByType(all),
          types: LOG_TYPES,
          entries: shown.slice(0, 250).map((log) => ({
            id: log.id,
            type: log.type,
            method: log.method,
            path: log.path,
            status: log.status,
            durationMs: log.durationMs,
            apiVersion: log.apiVersion,
            deprecation: log.deprecation,
            storeId: log.storeId,
            at: log.at instanceof Date ? log.at.toISOString() : String(log.at),
          })),
        };
      },
    },

    {
      /**
       * The endpoints this app registered, and what happened when we called them.
       *
       * An app with no endpoints is the normal state rather than an error — an
       * app only gets one when it asks for topics at install — so the screen is
       * told the difference between "none registered" and "registered, nothing
       * delivered yet".
       */
      method: 'GET',
      path: '/:appId/monitoring/webhooks',
      /**
       * The PARTNER-category permission, not the store one.
       *
       * `apps.read` is declared for stores and organisations — it means "see
       * the apps installed here" — so no partner seat can hold it, and using it
       * made both screens 403 for everybody including the org owner. What a Dev
       * Dashboard seat holds is `partner.read`. A finer-grained
       * `apps.build.read` would be better still, but inventing a permission no
       * role grants is how a screen ships dead.
       */
      permission: 'partner.read',
      handle: async (request: PartnerRouteRequest) => {
        const app = await ownedApp(request);

        const subscriptions = await services.subscriptionsForApp(app.id);
        const deliveries = await services.deliveriesFor(
          subscriptions.map((entry) => entry.id),
          [...new Set(subscriptions.map((entry) => entry.storeId))],
        );

        const failing = subscriptions.filter(
          (entry) => entry.status !== 'active' || entry.consecutiveFailures > 0,
        ).length;

        return {
          appName: app.name,
          installs: new Set(subscriptions.map((entry) => entry.storeId)).size,
          failing,
          subscriptions: subscriptions.map((entry) => ({
            id: entry.id,
            storeId: entry.storeId,
            eventType: entry.eventType,
            url: entry.url,
            status: entry.status,
            consecutiveFailures: entry.consecutiveFailures,
            disabledReason: entry.disabledReason,
          })),
          deliveries: deliveries.map((delivery) => ({
            id: delivery.id,
            subscriptionId: delivery.subscriptionId,
            eventType: delivery.eventType,
            status: delivery.status,
            attempts: delivery.attempts,
            responseStatus: delivery.responseStatus,
            error: delivery.error,
            /**
             * Two timestamps rather than one invented "at".
             *
             * The delivery record keeps when it SUCCEEDED and when it will next
             * be tried; it does not keep when it was queued. Collapsing those
             * into one field would mean showing a retry time as if it were the
             * moment the event happened.
             */
            deliveredAt: delivery.deliveredAt ? delivery.deliveredAt.toISOString() : null,
            nextAttemptAt: delivery.nextAttemptAt ? delivery.nextAttemptAt.toISOString() : null,
          })),
        };
      },
    },
  ]);
}
