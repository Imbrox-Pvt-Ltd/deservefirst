/**
 * Auth · api/platform-tenancy.controller.ts
 * The operator's view of stores and people, as route definitions.
 *
 * Not a `ModuleController`: that contract guarantees a store scope, and these
 * act on every store. The transport mounts them behind its platform guard,
 * which refuses an app, a merchant and an anonymous caller alike, and applies
 * the permission each route names here.
 * Layer: api.
 */

import { parseListQuery, type RequestContext } from '@deservefirst/contracts';

import type {
  PlatformListRequest,
  PlatformPage,
  PlatformTenancyService,
} from '../application/platform-tenancy-service';
import { PlatformRuleError, STORE_STATUSES, USER_STATUSES } from '../domain/platform-tenancy';

export interface PlatformRouteRequest {
  readonly params: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, unknown>>;
  readonly query: URLSearchParams;
  readonly context: RequestContext;
}

export interface PlatformRoute {
  readonly method: 'GET' | 'POST';
  /** Relative to `/{version}/platform`. */
  readonly path: string;
  readonly permission: string;
  /** A list answers `page`, which carries its own pagination; anything else, `data`. */
  handle(
    request: PlatformRouteRequest,
  ): Promise<{ readonly page: PlatformPage<unknown> } | { readonly data: unknown }>;
}

/**
 * The platform's ordinary list state, plus `status=` for a caller that is not a
 * list screen. An unknown filter is refused by name: ignoring it would show an
 * operator every store under a heading that says otherwise.
 */
export function platformListRequest<TStatus extends string>(
  params: URLSearchParams,
  statuses: readonly TStatus[],
  sortable: readonly string[],
): PlatformListRequest<TStatus> {
  const query = parseListQuery(params);
  let status: string | null = params.get('status') || null;

  for (const filter of query.filters) {
    if (filter.field !== 'status' || filter.operator !== ':') {
      throw new PlatformRuleError('platform.refusal.unknownFilter', { filter: filter.field }, 'query');
    }
    status = filter.value;
  }
  if (status !== null && !(statuses as readonly string[]).includes(status)) {
    throw new PlatformRuleError('platform.refusal.unknownFilter', { filter: `status:${status}` }, 'status');
  }
  const sort = query.sort ?? { field: 'createdAt', direction: 'desc' as const };
  if (!sortable.includes(sort.field)) {
    throw new PlatformRuleError('platform.refusal.unknownFilter', { filter: sort.field }, 'order');
  }

  return {
    text: query.text,
    status: status as TStatus | null,
    sort,
    after: query.cursor,
    before: query.before,
    limit: query.limit,
  };
}

export function platformTenancyRoutes(tenancy: PlatformTenancyService): readonly PlatformRoute[] {
  return [
    {
      method: 'GET',
      path: '/stores',
      permission: 'platform.stores.read',
      async handle({ query }) {
        return {
          page: await tenancy.listStores(
            platformListRequest(query, STORE_STATUSES, ['createdAt', 'name']),
          ),
        };
      },
    },
    {
      method: 'GET',
      path: '/stores/:id',
      permission: 'platform.stores.read',
      handle: async ({ params }) => ({ data: await tenancy.store(params.id as string) }),
    },
    {
      method: 'POST',
      path: '/stores/:id/suspension',
      permission: 'platform.stores.manage',
      handle: async ({ params, body, context }) => ({
        data: await tenancy.setStoreSuspended({
          storeId: params.id as string,
          suspend: suspendFlag(body),
          reason: body.reason,
          actorId: context.userId as string,
        }),
      }),
    },
    {
      method: 'GET',
      path: '/users',
      permission: 'platform.users.read',
      async handle({ query, context }) {
        const page = await tenancy.listUsers(
          platformListRequest(query, USER_STATUSES, ['createdAt', 'email']),
        );
        // `isYou`, so the screen can withhold a button the server would refuse.
        const nodes = page.nodes.map((user) => ({ ...user, isYou: user.id === context.userId }));
        return { page: { ...page, nodes } };
      },
    },
    {
      method: 'POST',
      path: '/users/:id/suspension',
      permission: 'platform.users.manage',
      handle: async ({ params, body, context }) => ({
        data: await tenancy.setUserSuspended({
          userId: params.id as string,
          suspend: suspendFlag(body),
          reason: body.reason,
          actorId: context.userId as string,
        }),
      }),
    },
  ];
}

/** Said outright. Reading an absent flag as "reactivate" would undo a suspension by typo. */
function suspendFlag(body: Readonly<Record<string, unknown>>): boolean {
  if (typeof body.suspend !== 'boolean') {
    throw new PlatformRuleError('platform.refusal.unknownFilter', { filter: 'suspend' }, 'suspend');
  }
  return body.suspend;
}
