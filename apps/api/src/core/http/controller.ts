/**
 * Core · http/controller.ts
 * How a module contributes endpoints.
 *
 * A module returns route DEFINITIONS — method, path, permission, handler — and
 * the transport registers them. It never touches Fastify, never builds a
 * response envelope, and never performs its own authorisation check.
 *
 * That last point is the reason this exists at all. Every hand-written endpoint
 * previously repeated the same preamble: resolve context, check the store is
 * present, assert the permission, enter the tenant scope, wrap the result. Five
 * lines that are easy to write and easy to write WRONG — and one of them was:
 * the entitlement check derived its module from the permission's prefix, so
 * every route on the platform asked whether `catalog` was enabled. Here the
 * module id comes from the controller that owns the route, so it cannot be
 * guessed at and cannot be wrong.
 * Layer: core/http.
 */

import type { Connection, RequestContext, StoreId } from '@deservefirst/contracts';

export type ControllerMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** Everything a handler gets, already resolved and already authorised. */
export interface RouteRequest {
  readonly params: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, unknown>>;
  readonly query: URLSearchParams;
  readonly context: RequestContext;
  /** Guaranteed present: a store-scoped route never runs without one. */
  readonly storeId: StoreId;
  /**
   * The unread request body, on a route that declared `streams`.
   *
   * Handed over untouched, so the handler decides how much of it to accept
   * while it arrives instead of after it has all been held.
   */
  readonly stream?: AsyncIterable<Buffer>;
}

export interface RouteDefinition {
  readonly method: ControllerMethod;
  /** Relative to `/{version}/{moduleId}` — a module cannot mount outside itself. */
  readonly path: string;
  readonly permission: string;
  /** 201 for creates; the default is 200. */
  readonly status?: number;
  /**
   * A larger request body than the platform default, in bytes.
   *
   * Per route rather than global, because the default is a defence: every
   * endpoint that accepts a megabyte is an endpoint somebody can send a
   * megabyte to, repeatedly. Raising it everywhere so one upload works trades
   * a real limit for a convenience. A route that genuinely receives a file
   * declares what it needs and the rest stay small.
   */
  readonly bodyLimit?: number;
  /** Takes `application/octet-stream` unparsed, as `request.stream`. */
  readonly streams?: boolean;
  /**
   * Returns the payload, not a response. Throwing is how a handler fails —
   * the transport's single error mapper turns a domain error into its status,
   * so no handler has to know what an HTTP code is.
   */
  handle(request: RouteRequest): Promise<unknown>;
}

/**
 * A page of a list, from a module that serves its own.
 *
 * The transport puts the cursors in `meta.pagination`, exactly where the
 * generic reader's lists have them, so a screen cannot tell which of the two
 * answered. Returned as this class rather than as a bare connection, because a
 * payload that merely HAS `nodes` might be anything.
 */
export class PagedResult<T = unknown> {
  constructor(readonly connection: Connection<T>) {}
}

export const pagedResult = <T>(connection: Connection<T>): PagedResult<T> =>
  new PagedResult(connection);

/** A file sent as it is made, instead of an enveloped payload. */
export class FileResult {
  constructor(
    readonly contentType: string,
    readonly filename: string,
    readonly pieces: AsyncIterable<string>,
  ) {}
}

export interface ModuleController {
  /** Must match the manifest id: it namespaces the routes AND gates the module. */
  readonly moduleId: string;
  readonly routes: readonly RouteDefinition[];
}

/** Convenience for building a controller without repeating the module id. */
export function controller(
  moduleId: string,
  routes: readonly RouteDefinition[],
): ModuleController {
  const duplicate = routes.find(
    (route, index) =>
      routes.findIndex((other) => other.method === route.method && other.path === route.path) !==
      index,
  );
  if (duplicate) {
    // Fastify would refuse this at boot anyway; failing here names the module.
    throw new Error(
      `Module "${moduleId}" declares ${duplicate.method} ${duplicate.path} more than once.`,
    );
  }

  return { moduleId, routes };
}

// --- organisation-scoped modules -------------------------------------------

/**
 * Everything a partner-scoped handler gets, already resolved and authorised.
 *
 * The store-scoped `RouteRequest` above guarantees a `storeId`, which is
 * exactly right for a merchant's modules and impossible for a partner's: a
 * catalog belongs to an ORGANISATION and outlives any one client store. Without
 * this, a module owning organisation data had nowhere to put its endpoints and
 * they grew in the transport instead — which `transport-is-thin` correctly
 * refuses, and which is how the kernel ends up with a section per module.
 */
export interface PartnerRouteRequest {
  readonly params: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, unknown>>;
  readonly query: URLSearchParams;
  readonly context: RequestContext;
  /** Guaranteed: the caller has been proven to work at this organisation. */
  readonly organizationId: string;
  /** What their seat may do there, for an answer that gathers from several records. */
  readonly held: readonly string[];
}

export interface PartnerRouteDefinition {
  readonly method: ControllerMethod;
  /**
   * Relative to `/{version}/partners/{partnerId}/{moduleId}` — a module cannot
   * mount outside itself, exactly as on the store side.
   */
  readonly path: string;
  /**
   * A permission from the PARTNER catalogue, checked against what this seat
   * holds at this organisation. Not a store permission: those are granted per
   * store and mean nothing here.
   */
  readonly permission: string;
  readonly status?: number;
  readonly bodyLimit?: number;
  handle(request: PartnerRouteRequest): Promise<unknown>;
}

export interface PartnerModuleController {
  readonly moduleId: string;
  readonly routes: readonly PartnerRouteDefinition[];
}

/** Convenience for building a partner-scoped controller. */
export function partnerController(
  moduleId: string,
  routes: readonly PartnerRouteDefinition[],
): PartnerModuleController {
  const duplicate = routes.find(
    (route, index) =>
      routes.findIndex((other) => other.method === route.method && other.path === route.path) !==
      index,
  );
  if (duplicate) {
    throw new Error(
      `Module "${moduleId}" declares ${duplicate.method} ${duplicate.path} more than once.`,
    );
  }

  return { moduleId, routes };
}
