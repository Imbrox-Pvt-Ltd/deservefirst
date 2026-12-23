/**
 * Storefront · api/domains.controller.ts
 * Connecting, checking and choosing a store's hostnames.
 *
 * Five endpoints, all of them writes or actions — reading the list is here too,
 * and deliberately not left to the generic resource surface, because a domain
 * is never useful without the DNS records that go with it. A merchant looking
 * at `store_domains` rows learns a token and nothing about what to do with it;
 * `list` returns each domain beside the exact records to paste at a registrar.
 *
 * Every route needs `store.domains.manage`, which the storefront module owns
 * rather than borrowing the general settings permission. Connecting a hostname
 * decides where every customer of this store lands, and disconnecting the
 * primary one moves the whole shop — staff who may change a shipping rate
 * should not inherit that by accident.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import type { DomainService } from '../application/domain-service';
import { DomainError } from '../application/domain-service';

export interface DomainServices {
  domains(): DomainService;
}

/**
 * A domain as the admin shows it.
 *
 * The verification token appears only inside `records`, where it is part of an
 * instruction. On its own it is a value nobody can act on.
 */
const present = (entry: Awaited<ReturnType<DomainService['list']>>[number]) => ({
  id: entry.domain.id,
  host: entry.domain.host,
  role: entry.domain.role,
  status: entry.domain.status,
  verifiedAt: entry.domain.verifiedAt,
  records: entry.records,
});

/**
 * Turns a refusal into the status code it deserves.
 *
 * Without this every one of these is a 500, and a merchant typing a domain they
 * already own gets "something went wrong" instead of "you already have that".
 */
function asHttp(error: unknown): never {
  if (error instanceof DomainError) {
    /**
     * Status and code together, because they answer different questions.
     *
     * The status tells a browser what happened; the code tells an integration
     * what to DO — `conflict` means somebody else has this name and retrying
     * will not help, `validation_failed` means fix the value and try again.
     * Sending a 409 labelled `validation_failed` would invite exactly the retry
     * loop that cannot succeed.
     */
    const { status, code } = {
      not_set_up: { status: 409, code: 'conflict' },
      invalid: { status: 422, code: 'validation_failed' },
      taken: { status: 409, code: 'conflict' },
      not_found: { status: 404, code: 'not_found' },
      not_verified: { status: 422, code: 'validation_failed' },
      last_primary: { status: 422, code: 'validation_failed' },
    }[error.code];
    /**
     * `status`, not `statusCode`.
     *
     * The transport's error handler reads `.status`; an error carrying only
     * `statusCode` falls through to the generic branch and is served as a 500
     * with its message replaced by "An unexpected error occurred." So a
     * merchant typing a domain they already own got a server error instead of
     * being told they already own it.
     */
    throw Object.assign(new Error(error.message), { status, code, reason: error.reason });
  }
  throw error;
}

export function domainsController(services: DomainServices): ModuleController {
  return controller('storefront', [
    {
      method: 'GET',
      path: '/domains',
      permission: 'store.domains.manage',
      handle: async () => {
        const service = services.domains();
        return { domains: (await service.list()).map(present), setUp: service.isSetUp };
      },
    },
    {
      method: 'POST',
      path: '/domains',
      permission: 'store.domains.manage',
      handle: async (request: RouteRequest) => {
        try {
          const entry = await services.domains().connect(String(request.body.host ?? ''));
          return present(entry);
        } catch (error) {
          asHttp(error);
        }
      },
    },
    {
      /**
       * Checks DNS and records what it found.
       *
       * A POST rather than a GET despite reading nothing of ours: it performs
       * live network lookups and writes a status, so it is neither safe nor
       * something a proxy should ever repeat on its own.
       */
      method: 'POST',
      path: '/domains/:id/verify',
      permission: 'store.domains.manage',
      handle: async (request: RouteRequest) => {
        try {
          const { domain, result } = await services.domains().verify(request.params.id as string);
          return {
            id: domain.id,
            host: domain.host,
            status: domain.status,
            owns: result.owns,
            reachesUs: result.reachesUs,
            message: result.message,
            reason: result.reason,
            params: result.params,
          };
        } catch (error) {
          asHttp(error);
        }
      },
    },
    {
      method: 'POST',
      path: '/domains/:id/primary',
      permission: 'store.domains.manage',
      handle: async (request: RouteRequest) => {
        try {
          await services.domains().makePrimary(request.params.id as string);
          return { ok: true };
        } catch (error) {
          asHttp(error);
        }
      },
    },
    {
      method: 'DELETE',
      path: '/domains/:id',
      permission: 'store.domains.manage',
      handle: async (request: RouteRequest) => {
        try {
          await services.domains().disconnect(request.params.id as string);
          return { ok: true };
        } catch (error) {
          asHttp(error);
        }
      },
    },
  ]);
}
