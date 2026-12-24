/**
 * Storefront · api/redirects.controller.ts
 * Creating and removing URL redirects.
 *
 * Writes and reports only, because reading is already served by the generic surface from
 * the resource declaration — the same division as contact messages next door.
 * Writing is module-owned for a reason that is not ceremony: a rule that loops,
 * points at another host, or duplicates a source is refused by the domain, and
 * a generic writer would be a way around that check.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import { listViewRoutes, viewListOf, type SqlListViews } from '../../core/list-views';
import { urlRedirectResource } from '../contracts';
import { RedirectRefused, type RedirectService } from '../application/redirect-service';

export interface RedirectServices {
  redirects(): RedirectService;
  readonly listViews: SqlListViews;
}

const VIEWED = viewListOf('url-redirects', urlRedirectResource);

/**
 * Turns a refusal into the status code it deserves.
 *
 * Without this each one is a 500, and a merchant who typed a rule for a path
 * they already redirected gets "something went wrong" instead of being told
 * which rule is in the way.
 */
function asHttp(error: unknown): never {
  if (error instanceof RedirectRefused) {
    const { status, code } = {
      invalid: { status: 422, code: 'validation_failed' },
      taken: { status: 409, code: 'conflict' },
      not_found: { status: 404, code: 'not_found' },
    }[error.code];
    /**
     * `reason` and `params` travel with the status (§4.9.4 / **B74-002**).
     *
     * They were dropped here, and that one omission is what a French merchant
     * saw: the envelope carried `reason: null` and the screen had nothing to
     * translate, so it printed the English `detail` the platform wrote for a
     * log. The generic error branch in `main.ts` has forwarded both fields
     * since B54 — this only ever had to hand them over.
     */
    throw Object.assign(new Error(error.message), {
      status,
      code,
      reason: error.reason,
      params: error.params,
      ...(error.pointer === undefined ? {} : { pointer: error.pointer }),
    });
  }
  throw error;
}

export function redirectsController(services: RedirectServices): ModuleController {
  return controller('storefront', [
    ...listViewRoutes({
      path: 'url-redirects', permission: 'store.redirects.manage', entity: 'UrlRedirect', views: services.listViews, list: () => VIEWED,
    }),
    {
      method: 'POST',
      path: '/url-redirects',
      permission: 'store.redirects.manage',
      status: 201,
      handle: async (request: RouteRequest) => {
        try {
          return await services.redirects().create({
            from: String(request.body.from ?? ''),
            to: String(request.body.to ?? ''),
          });
        } catch (error) {
          asHttp(error);
        }
      },
    },
    {
      /**
       * A whole redirect map, from a file (**B17-009**, Stream B).
       *
       * The catalog import writes a 301 per product it creates. This is for
       * everything else a moved store has: collection pages, blog posts,
       * campaign URLs, years of one-off links. Same JSON-carrying-a-CSV shape
       * as the catalog import, for the same reason — one body parser, not two.
       */
      method: 'POST',
      path: '/url-redirects/import',
      permission: 'store.redirects.manage',
      bodyLimit: 1024 * 1024,
      handle: async (request: RouteRequest) => {
        const csv = typeof request.body.csv === 'string' ? request.body.csv : '';
        if (csv.trim() === '') {
          // Through the service's own refusal rather than a hand-built error, so
          // it carries a key like every other one on this route (**B74-002**).
          asHttp(new RedirectRefused('invalid', 'redirect.import.emptyFile', {}, 'csv'));
        }
        try {
          return await services.redirects().importCsv(csv, { check: request.body.check === true });
        } catch (error) {
          asHttp(error);
        }
      },
    },
    {
      /**
       * The rules whose target no longer resolves (**B41-003**).
       *
       * Its own endpoint rather than a column on the generic list: the list is
       * served from the resource declaration and every row is two columns of
       * stored text, while this one runs a lookup per rule. Folding it in would
       * make every page of the redirect list pay for a report, including the
       * pages nobody is looking at it on.
       *
       * Before `/url-redirects/:id` in this array on purpose — a path segment
       * declared after a `:id` route would be read as an id.
       */
      method: 'GET',
      path: '/url-redirects/stale',
      permission: 'store.redirects.manage',
      handle: async () => services.redirects().stale(),
    },
    {
      /** Every rule, as the file the import accepts. JSON-carried, like it. */
      method: 'GET',
      path: '/url-redirects/export',
      permission: 'store.redirects.manage',
      handle: async () => ({ csv: await services.redirects().exportCsv() }),
    },
    {
      /** The rules named, as the same file. A body, because a page of ids does not fit an address. */
      method: 'POST',
      path: '/url-redirects/export',
      permission: 'store.redirects.manage',
      handle: async (request: RouteRequest) => {
        const ids = Array.isArray(request.body.ids) ? request.body.ids : [];
        return { csv: await services.redirects().exportCsv(ids.map(String)) };
      },
    },
    {
      method: 'POST',
      path: '/url-redirects/bulk-delete',
      permission: 'store.redirects.manage',
      handle: async (request: RouteRequest) => {
        const ids = Array.isArray(request.body.ids) ? request.body.ids : [];
        return services
          .redirects()
          .removeMany(ids.filter((id): id is string => typeof id === 'string').slice(0, 1000));
      },
    },
    {
      method: 'PUT',
      path: '/url-redirects/:id',
      permission: 'store.redirects.manage',
      handle: async (request: RouteRequest) => {
        try {
          const seen = request.body.seen as { from?: unknown; to?: unknown } | undefined;
          return await services.redirects().update(
            request.params.id as string,
            { from: String(request.body.from ?? ''), to: String(request.body.to ?? '') },
            seen ? { from: String(seen.from ?? ''), to: String(seen.to ?? '') } : undefined,
          );
        } catch (error) {
          asHttp(error);
        }
      },
    },
    {
      method: 'DELETE',
      path: '/url-redirects/:id',
      permission: 'store.redirects.manage',
      handle: async (request: RouteRequest) => {
        try {
          await services.redirects().remove(request.params.id as string);
          return { id: request.params.id, removed: true };
        } catch (error) {
          asHttp(error);
        }
      },
    },
  ]);
}
