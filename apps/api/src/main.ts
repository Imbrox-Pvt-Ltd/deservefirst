/**
 * main.ts
 * The HTTP entry point. Fastify, kept deliberately thin (ADR 0003): parse,
 * establish context, authorize, serialize, call a use-case. No business logic
 * lives here, which is what keeps the same services usable from GraphQL, a
 * worker or the CLI (§13.1).
 * Layer: transport.
 */

import { adminOrigins, isOwnWrite, listenHost, platformEnv } from '@deservefirst/config';
import { trustedProxies } from '@deservefirst/config/dist/trusted-proxies';

import { DatabaseAddressError, isDatabaseUnavailable } from './core/database';
import { actingAs } from './core/lasting-access';
import { credentialOf } from './core/tenant-context/credential';
import {
  BusyError, LARGE_BODY_BYTES, LargeBodies, OPENED_STORE_HEADER, OtherStoreError, WORTH_A_TURN,
  answerBrokenRequest, assertTextFits, brokenOff, discardRest, endIfTooSlow, errorStatusOf, inTurn,
  isTooLongToStore, largeBodyWeight, plainPage, streamedBody,
} from './core/http';
import { MAIL_STATUSES, isLocalCaller, localOrigin, mailboxExists, type MailStatus } from './core/mail';
import { Readable } from 'node:stream';
import { createHash, randomUUID } from 'node:crypto';

import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';

import { branding } from '@deservefirst/config';

import {
  apiError,
  bindResources,
  failure,
  GenericReader,
  FileResult,
  PagedResult,
  availabilityForStore,
  moduleAccessFor,
  settingsForStore,
  partnerModuleAccess,
  paginated,
  ModuleReleaseController,
  serializeRow,
  storeHeaderRefusal,
  success,
  withCredential,
  withRequestContext,
} from './core';
import { boundaryOf, cookieValue, listsOf, parseMultipartAll, requestTokenFrom, scriptPolicyWarning } from './storefront/domain';
import { preferredLocale, ResponseEncoder } from './storefront/api';
import { renderLimitPage, shopperMessage } from './storefront/application';
import { AccessDeniedError, denialDetail } from './auth/application';
import { AppNotFoundError, logTypeFor } from './apps/application';
import type { VersionInput } from './apps/application';
import { AppRuleError, wholeVersion } from './apps/domain';
import { can, capabilityFor, headline, summarise, type AutomationToken } from './apps/domain';
import { isErrorCode, type ErrorCode } from './core/http/response-envelope';
import { ADMIN_LOCALES, addressChoice, PlatformRuleError, assertBusinessEntityValid } from './auth/domain';
import { ProductInvariantError } from './modules/catalog/domain';
// Aliased: `Request` would collide with the transport's own Request type.
import { RequestInvariantError, subtotal, type Request as QuoteRequest } from './modules/orders/domain';
import { CollectionInvariantError, type Collection, type Condition } from './modules/catalog/domain';
import { CustomerInvariantError, displayName, type Customer, type MarketingConsent } from './modules/customers/domain';
import {
  InventoryInvariantError,
  inTransit,
  type InventoryAdjustment,
  type PurchaseOrder,
  type Transfer,
} from './modules/inventory/domain';
import type { StoredLevel, StoredLocation } from './modules/inventory/application';
import {
  ContentInvariantError,
  entryDisplayName,
  type MetaobjectDefinition,
  type MetaobjectEntry,
  type Page,
} from './modules/content/domain';
import { bootstrap } from './composition-root';
import { generateOpenApi } from './describe';
import { openSessionCookie } from './auth/infrastructure';
import { platformLeadRoutes } from './modules/distribution/api';
import {
  AuthController, activityOf, deviceLabelFor, isPersonal, organizationRecoveryRoute, organizationSecurityRoutes,
  platformTenancyRoutes, securityActor, signupPolicyRoutes,
} from './auth/api';
import type { Arrival, OrganizationRefusedError } from './auth/domain';
import type { SessionIdentity } from './auth/infrastructure';
import { createSignInMethodRegistry } from './auth/config/sign-in-methods';
import { partnerPermissionsFor, reasonFor, sentenceFor } from './auth/domain';
import { FINISH_MS, endsWithin, gracefulStop } from './core/graceful-stop';
import { askedAddress, askedText, matchedRoute, namesAnotherHost } from './core/http/asked-address';
import { OpenRequests } from './core/http/open-requests';
import { requestIdFrom } from './core/http/request-id';
import { assertRouteIsNamed, isAdminApi, modulesBehind, type MountedFor } from './core/http/route-modules';
import { rateLimitBuckets } from './core/rate-limit/rate-limiter';
import { queryCost } from './core/rate-limit/query-cost';

import { toProductDto } from './modules/catalog/api/product.controller';
import { PASSWORD_LIMITS,
  moneyFromDecimalString,
  parseListQuery,
  toDecimalString,
  type OrganizationId,
  type PartnerId,
  type RequestContext,
  type StoreId,
  type UserId,
  describeNavigation,
  availableModuleIds,
  addressFits,
  FORM_TEXT_MAX,
} from '@deservefirst/contracts';

/**
 * A bearer token that did not resolve.
 *
 * Its message says what to do rather than which of expired / revoked /
 * uninstalled it was: distinguishing them for an unauthenticated caller tells
 * somebody holding a stolen token exactly how stale it is.
 */
class InvalidTokenError extends Error {
  readonly status = 401;
  /**
   * Says why when there is something true to say.
   *
   * A suspended app's author needs "suspended, and here is the reason", not a
   * list of four things it might be. When the token is simply unknown there is
   * nothing true to say, and the vague message is the honest one — inventing a
   * reason would tell a stranger which tokens exist.
   */
  constructor(reason?: string | null) {
    super(
      reason ??
        'This access token is not valid. It may have expired, been revoked, or the app may have been uninstalled.',
    );
    this.name = 'InvalidTokenError';
  }
}

/**
 * Endpoints scheduled for removal, and what to do instead.
 *
 * A map rather than a flag on the route declaration, because a deprecation has
 * a REPLACEMENT and a date, and the useful thing to tell an app author is not
 * "this is deprecated" but "use that instead, before then". Empty today, which
 * is honest: nothing has been deprecated yet, and the machinery exists so that
 * the first thing to be does not also require building the machinery.
 */
const DEPRECATIONS: ReadonlyMap<string, string> = new Map();

function deprecationFor(pathname: string): string | null {
  for (const [prefix, notice] of DEPRECATIONS) {
    if (pathname.startsWith(prefix)) return notice;
  }
  return null;
}

/**
 * How an automation token is recognised before anything is looked up.
 *
 * A prefix rather than a database probe, so a leaked token is greppable in a
 * CI log and a scanner can spot one in a repository — the same reason every
 * other platform prefixes theirs.
 */
const AUTOMATION_PREFIX = 'dfa_';

/** Dated API version (§13.6). */
const API_VERSION = '2026-01';

/** What the reference tells an integrator to call. */
const PUBLIC_API_URL = process.env.PUBLIC_API_URL ?? 'https://api.deservefirst.example';

const SESSION_COOKIE = 'df_session';

/**
 * Signs the session cookie.
 *
 * A generated fallback means a restart invalidates every session, which is the
 * right failure: the alternative is a hardcoded default secret that works, and
 * therefore ships.
 */


const cookieFrom = (header: string | null): string | null => cookieValue(header, SESSION_COOKIE);

/**
 * Reads and parses a storefront POST body from the raw stream.
 *
 * The storefront answers from an `onRequest` hook, which runs BEFORE Fastify
 * parses a body — so `request.body` is always undefined there. Every
 * `<form method="post">` on a storefront therefore arrived with no fields at
 * all: the contact form, the quote request and the cart alike. Nothing errored,
 * because an empty field set is indistinguishable from a shopper submitting a
 * blank form, so each one reported that required fields were missing.
 *
 * Moving the hook later is not the fix — running first is what keeps storefront
 * traffic out of session resolution and the admin routes — so the body is read
 * here instead, from the stream Fastify has not touched yet.
 *
 * Bounded, because this is the one place an anonymous stranger sends us bytes.
 */
async function storefrontFormBody(request: {
  raw: Readable;
  headers: Record<string, unknown>;
}): Promise<{ fields: Record<string, string>; lists: Record<string, string[]> } | 'too-long' | undefined> {
  const rawType = String(request.headers['content-type'] ?? '');
  const type = rawType.toLowerCase();
  const isForm = type.startsWith('application/x-www-form-urlencoded');
  const isJson = type.startsWith('application/json');
  /**
   * Themes submit with `FormData`, which a browser always encodes as multipart.
   * Without this every add-to-cart made by a theme's JavaScript arrived with no
   * fields and was refused for missing the variant it had included.
   */
  /**
   * From the ORIGINAL header, not the lowercased copy. A boundary is
   * case-sensitive and browsers write things like
   * `----WebKitFormBoundaryABC`; lowercasing it means it matches nothing in the
   * body and every field comes back empty — which is the same symptom as not
   * parsing multipart at all, and cost a round of debugging to tell apart.
   */
  const multipartBoundary = type.startsWith('multipart/form-data') ? boundaryOf(rawType) : null;
  if (!isForm && !isJson && multipartBoundary === null) return undefined;

  const LIMIT = 128 * 1024;
  const chunks: Buffer[] = [];
  let size = 0;

  // Left open: closing it takes the connection, and with it any answer.
  for await (const chunk of request.raw.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buffer.length;
    // Stopping at the limit rather than buffering the rest and then rejecting:
    // the point of a limit is not to hold the bytes in the first place.
    if (size > LIMIT) {
      discardRest(request.raw);
      return 'too-long';
    }
    chunks.push(buffer);
  }

  const text = Buffer.concat(chunks).toString('utf8');
  if (text === '') return { fields: {}, lists: {} };

  if (multipartBoundary !== null) {
    return withinLimits(parseMultipartAll(text, multipartBoundary));
  }

  if (isJson) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') return { fields: {}, lists: {} };
      const fields = Object.fromEntries(
        Object.entries(parsed as Record<string, unknown>).map(([key, value]) => [
          key,
          String(value ?? ''),
        ]),
      );
      return withinLimits(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, [v]])));
    } catch {
      return { fields: {}, lists: {} };
    }
  }

  // Kept in order: a cart posts `updates[]` once per line and the order is the
  // meaning. `fields` still answers with the first, as it always has.
  return withinLimits(listsOf(new URLSearchParams(text)));
}

/** The fields of a form, unless one is longer than anybody types into it. */
function withinLimits(lists: Record<string, string[]>) {
  const long = Object.entries(lists).some(([name, values]) =>
    name.length > FORM_TEXT_MAX || values.some((value) => value.length > FORM_TEXT_MAX));
  return long ? ('too-long' as const) : { fields: firstOf(lists), lists };
}

/** The first value of each field, which is what most reads want. */
/** The parts of a version somebody sent. What was left out stays as it is. */
function versionInput(body: Record<string, unknown>): VersionInput {
  const words = (key: string) => (typeof body[key] === 'string' ? body[key] : undefined);
  const list = (key: string) => (Array.isArray(body[key]) ? body[key].map(String) : undefined);
  const orNone = (key: string) => (body[key] === null ? null : words(key));
  return {
    appName: words('appName'),
    name: words('name'),
    message: orNone('message'),
    scopes: list('scopes'),
    redirectUris: list('redirectUris'),
    appUrl: orNone('appUrl'),
    webhookApiVersion: words('webhookApiVersion'),
  };
}

function firstOf(lists: Record<string, string[]>): Record<string, string> {
  return Object.fromEntries(Object.entries(lists).map(([key, values]) => [key, values[0] ?? '']));
}

async function start(): Promise<void> {
  const platform = await bootstrap();
  const trusts = trustedProxies(process.env);
  if (platformEnv(process.env.NODE_ENV) === 'production' && !process.env.TRUSTED_PROXIES?.trim()) {
    console.warn(
      'WARN [api] TRUSTED_PROXIES is not set, so everybody who comes through a proxy or the admin shares one ' +
        'sign-in limit. Set it to the addresses of both.',
    );
  }
  const openToScripts = scriptPolicyWarning(process.env);
  if (platformEnv(process.env.NODE_ENV) === 'production' && openToScripts) console.warn(openToScripts);
  /** What a browser is shown before any store or theme is known. */
  const brokenPage = (status: number, acceptLanguage: string | null): string => {
    const locale = preferredLocale(acceptLanguage);
    const key = { 400: 'storefront.address.broken', 414: 'storefront.address.tooLong' }[status] ?? 'storefront.request.broken';
    return plainPage(locale, shopperMessage(locale, key), shopperMessage(locale, 'storefront.home'));
  };
  const app = Fastify({
    logger: false,
    trustProxy: (address: string) => trusts(address),
    clientErrorHandler: answerBrokenRequest({
      // Not known to be the address: anything in the request may be what could not be read.
      page: (_status, acceptLanguage) => brokenPage(0, acceptLanguage),
    }),
    // An address that cannot be decoded, which no route or hook is ever given.
    frameworkErrors: (_error, request, reply: FastifyReply) => {
      if (isStorefrontHost(String(request.headers.host ?? ''))) {
        return void reply
          .status(400)
          .headers({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
          .type('text/html; charset=utf-8')
          .send(brokenPage(400, request.headers['accept-language'] ?? null));
      }
      return void reply.status(400).header('cache-control', 'no-store').send(
        failure([apiError('validation_failed', 'Bad address', 'That address could not be read.')], { requestId: request.id }),
      );
    },
  });
  const openRequests = new OpenRequests();
  openRequests.watch(app.server);
  // Before the first route, so that every one of them is followed.
  app.addHook('onRoute', (route) => {
    assertRouteIsNamed(route.url, API_VERSION, route.config as MountedFor | undefined);
    route.handler = openRequests.following(route.handler);
  });

  /**
   * A DELETE with no body is normal, and clients routinely send a default
   * `Content-Type: application/json` on every request. Fastify's stock parser
   * rejects that combination with a 400, which reads as "your delete was
   * malformed" when nothing was wrong.
   */
  app.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (_request, body, done) => {
      const text = typeof body === 'string' ? body.trim() : '';
      if (text.length === 0) return done(null, {});
      const read = () => {
        try {
          return JSON.parse(text) as unknown;
        } catch {
          // The caller's mistake, which was answered as a failure of ours.
          throw Object.assign(new Error('The body is not valid JSON.'), { status: 400, code: 'validation_failed' });
        }
      };
      if (text.length > WORTH_A_TURN) return void inTurn(read).then((value) => done(null, value), done);
      try {
        done(null, read());
      } catch (error) {
        done(error as Error);
      }
    },
  );

  /**
   * The body an ordinary HTML form sends.
   *
   * Fastify parses JSON out of the box and nothing else, so without this every
   * `<form method="post">` on a storefront arrived with no body at all — the
   * contact form, the quote request and the cart alike. They did not error;
   * they read an empty field set and reported that required fields were
   * missing, which is indistinguishable from a shopper submitting a blank form.
   *
   * Bounded, because this is the one place an anonymous stranger sends us
   * bytes. A body larger than this is not a form somebody filled in.
   */
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string', bodyLimit: 128 * 1024 },
    (_request, body, done) => {
      const text = typeof body === 'string' ? body : '';
      const fields: Record<string, string> = {};
      for (const [key, value] of new URLSearchParams(text)) {
        // First value wins, matching how the storefront reads a form
        // elsewhere: a repeated field is a theme's mistake, not a list.
        if (!(key in fields)) fields[key] = value;
      }
      done(null, fields);
    },
  );

  /**
   * A file sent as the request itself, for the routes that declared they take
   * one. Handed on unread: permission is checked before a byte is accepted.
   * Everywhere else it stays the unsupported type it always was.
   */
  app.addContentTypeParser('application/octet-stream', (request, payload, done) => {
    if ((request.routeOptions.config as { streams?: boolean }).streams === true) return done(null, payload);
    done(Object.assign(new Error('This address does not take a file.'), { status: 415, code: 'validation_failed' }));
  });
  // Whatever refused it, an upload not read to its end must not block the connection.
  app.addHook('onSend', async (request, reply) => {
    const large = Number(request.headers['content-length'] ?? 0) > LARGE_BODY_BYTES;
    if (large || request.headers['content-type'] === 'application/octet-stream' || reply.statusCode === 415) {
      discardRest(request.raw);
    }
  });

  // First of all: what follows believes the header.
  app.addHook('onRequest', async (request, reply) => {
    if (!namesAnotherHost(request)) return;
    return reply.status(400).header('cache-control', 'no-store').send(
      failure([apiError('validation_failed', 'Bad address', 'The address and the Host header name different hosts.')], {
        requestId: request.id,
      }),
    );
  });

  // Before anything else reads them: see `entry-limits.ts`.
  app.addHook('onRequest', async (request, reply) => {
    const { path, query } = askedText(request);
    if (addressFits(path, query)) return;
    if (isStorefrontHost(String(request.headers.host ?? ''))) {
      return reply
        .status(414)
        .header('cache-control', 'no-store')
        .type('text/html; charset=utf-8')
        .send(brokenPage(414, request.headers['accept-language'] ?? null));
    }
    throw Object.assign(new Error('That address is longer than any of ours.'), {
      status: 414, code: 'validation_failed', reason: 'error.requestTooLarge',
    });
  });
  app.addHook('preValidation', async (request) => assertTextFits(request.body));

  /**
   * Establishes the request context (§5.6) from the SESSION, and only from the
   * session.
   *
   * This used to read `x-permissions`, `x-store-id` and `x-user-id` from
   * headers, which meant every caller declared its own authority: anyone with
   * curl could send `x-permissions: platform.modules.manage` and disable a
   * module for every store. Every access check in the platform was correct
   * logic applied to an untrusted input — a lock on a door with no frame.
   *
   * The headers are GONE rather than kept behind a flag. A development bypass
   * for authentication is the one nobody remembers to remove, and the fitness
   * suite now fails the build if one returns.
   *
   * Permissions are looked up per request rather than carried in the cookie.
   * A cookie holding claims would keep a revoked session working until it
   * expired, and "sign out everywhere" has to mean it.
   */
  type Arriving = { headers: Record<string, unknown>; id: string; ip?: string };
  /** What was found out about a request beside its context. */
  interface Known {
    /** How the session came in, for the rules of any organization it asks about. */
    readonly arrival: Extract<Arrival, { readonly as: 'person' }>;
    /** The session's store has a rule this request does not meet: it is in no store and holds no right of one. */
    readonly refused: { readonly error: OrganizationRefusedError; readonly storeId: string | null; readonly byPartner: boolean } | null;
  }
  const known = new WeakMap<object, Known>();
  const arrivalOf = (identity: SessionIdentity, address: string | null) =>
    ({ as: 'person', address, secondStep: identity.secondStep, signedOutOf: identity.signedOutOf }) as const;
  /** By the store it is in, and for a partner's people by the partner's organization too. */
  const refusedIn = async ({ organizationId, partnerId }: SessionIdentity, arrival: Arrival) =>
    organizationId ? platform.organizationSecurity.refusalInStore({ organizationId, partnerId }, arrival) : null;

  /**
   * The context, or the refusal of the organization whose store is open.
   *
   * Everything that acts for a session or a token comes through here, so its
   * security rules hold for every route, one added tomorrow included. Only what
   * is the person's own stays open to somebody refused, and there they are in
   * no store and hold nothing: `arrivalFor` has taken that away already.
   */
  const contextFor = async (request: Arriving): Promise<RequestContext> => {
    const context = await arrivalFor(request);
    const refused = known.get(request)?.refused;
    if (refused && !isPersonal(matchedRoute(request as never), API_VERSION)) throw refused.error;
    return context;
  };

  const arrivalFor = async (request: Arriving): Promise<RequestContext> => {
    // By TRUSTED_PROXIES. An address nobody can tell is let in by no policy.
    const address = request.ip ?? null;
    const header = (name: string) => {
      const value = request.headers[name];
      return typeof value === 'string' && value.length > 0 ? value : null;
    };

    const base = {
      requestId: requestIdFrom(request.headers['x-request-id'], request.id),
      correlationId: requestIdFrom(request.headers['x-correlation-id'], request.id),
      actorType: 'user' as const,
      businessEntityId: null,
      partnerId: null,
      appId: null,
      accessType: 'member' as const,
      supportSessionId: null,
      entitlementsHash: null,
      locale: header('accept-language') ?? 'en-US',
      timeZone: 'UTC',
      shardKey: null,
    };

    const anonymous: RequestContext = {
      ...base,
      userId: null,
      organizationId: null,
      storeId: null,
      roleKeys: [],
      permissions: [],
    };

    /**
     * A bearer token means an app is calling.
     *
     * Checked BEFORE the session cookie, because an app's request may carry
     * both — a browser embedding an app sends its cookies too, and resolving
     * the cookie first would silently run the app's request as the person
     * looking at it, with THEIR permissions rather than the app's scopes.
     *
     * Past this point nothing downstream knows the difference. The app arrives
     * as a caller with permissions, so every authorisation check further in is
     * the same check it always was.
     */
    const bearer = /^Bearer\s+(.+)$/i.exec(header('authorization') ?? '')?.[1]?.trim();

    /**
     * A CI token, recognised by its prefix.
     *
     * Resolved before the app-token path and returned as an ANONYMOUS context
     * with a partner id and nothing else: no store, no permissions, no user. So
     * every store-scoped route refuses it by the checks that already exist,
     * rather than by a new rule somebody has to remember to add.
     *
     * A build server's token lives in CI environment variables and gets printed
     * by a careless `env`. The design assumes it will leak, and makes the leak
     * worth as little as possible.
     */
    if (bearer?.startsWith(AUTOMATION_PREFIX)) {
      const automation = await platform.automation.resolve(bearer);
      // The service's own reason, not a sentence invented here. "Not valid"
      // when the truth is "the app was suspended for exfiltrating the customer
      // list" sends a partner to debug their CI secret for a day.
      if (!automation.ok) {
        throw new InvalidTokenError(automation.reason ?? 'This automation token is not valid.');
      }

      /**
       * Stashed for the capability check in `requireUser`.
       *
       * `RequestContext` carries no capability list and should not: it is the
       * shape every caller arrives in, and automation is the only one of them
       * that has capabilities. The alternative — looking the token up a second
       * time per route — is how the check got skipped in the first place.
       */
      (request as { deserveAutomation?: AutomationToken }).deserveAutomation = automation.token;
      await platform.organizationSecurity.admitApp({ partnerId: automation.token.partnerId }, address, null);

      return {
        ...base,
        actorType: 'system',
        userId: null,
        organizationId: null,
        storeId: null,
        partnerId: automation.token.partnerId as never,
        appId: automation.token.appId,
        accessType: 'partner',
        roleKeys: [],
        // Deliberately empty. Automation deploys; it does not read store data,
        // and there is no permission that would let it.
        permissions: [],
      };
    }

    if (bearer) {
      const caller = await platform.apps.resolveToken(bearer);
      // Not a fall-through to anonymous. A token that does not resolve is
      // expired, revoked, suspended, or for an app that was uninstalled — and
      // every one of those is a thing the app's author needs told plainly.
      // Falling through reported "no store selected", which sends them to debug
      // the wrong end entirely.
      if (!caller.ok) throw new InvalidTokenError(caller.reason);

      // Here rather than only in the evaluator: some app routes, billing among
      // them, act on the token's store without asking it for a permission.
      if (await platform.tenancy.isStoreSuspended(caller.storeId)) {
        throw new PlatformRuleError('access.denied.storeSuspended');
      }
      // A token carrying a person's authority ends when that person's does:
      // removed from the store or suspended, they may not even open it.
      if (caller.personGone) {
        throw new PlatformRuleError('access.denied.permissionMissing', { permission: 'store.read' });
      }
      await platform.organizationSecurity.admitApp({ storeId: caller.storeId }, address, caller.userId);

      const appContext = withCredential({
        ...base,
        actorType: 'app',
        appId: caller.appId,
        // The store comes from the TOKEN, never from a header. A token issued
        // for one store cannot be pointed at another by changing a request.
        storeId: caller.storeId,
        userId: caller.userId as UserId | null,
        organizationId: null,
        roleKeys: [],
        permissions: [...caller.permissions],
      }, { appTokenId: caller.tokenId });

      // Stashed for the onResponse hook, which runs after the handler and would
      // otherwise have to repeat the token lookup to write one log line.
      (request as { deserveContext?: RequestContext }).deserveContext = appContext;
      return appContext;
    }

    const sessionId = openSessionCookie(platform.sessionSecret, cookieFrom(header('cookie')));
    if (!sessionId) return anonymous;

    const identity = await platform.resolveSession(sessionId);
    if (!identity) return anonymous;

    // Refused here because everything that acts for a session comes through here.
    const opened = header(OPENED_STORE_HEADER);
    if (opened && identity.storeId && opened !== (await platform.tenancy.storeHandle(identity.storeId))) {
      throw new OtherStoreError(opened);
    }

    const arrival = arrivalOf(identity, address);
    const refused = await refusedIn(identity, arrival);
    known.set(request, { arrival, refused: refused && { ...refused, storeId: identity.storeId } });
    if (refused) {
      return withCredential({
        ...base, userId: identity.userId, organizationId: null, storeId: null, roleKeys: [],
        // An operator is still one: that is who lets an organization back in.
        permissions: [...platform.withImplied(identity.platformPermissions)],
        accessType: identity.accessType,
      }, { sessionId });
    }

    return withCredential({
      ...base,
      userId: identity.userId,
      organizationId: identity.organizationId as OrganizationId | null,
      storeId: identity.storeId,
      roleKeys: [...identity.roleKeys],
      permissions: [...platform.withImplied(identity.permissions)],
      // Carried from the session rather than assumed: `base` defaults to
      // `member`, and an operator that silently stayed a member would be
      // refused by its own guard.
      accessType: identity.accessType,
      partnerId: identity.partnerId,
    }, { sessionId });
  };

  /**
   * Records every app request, once it is finished.
   *
   * An `onResponse` hook rather than something in the route handlers: there are
   * two ways into the data and I have already been caught once putting a
   * cross-cutting concern on only one of them. A hook sees whatever the
   * transport served, including the routes nobody remembered to instrument.
   *
   * The context is stashed on the request during resolution, because this hook
   * runs after the handler and re-resolving it would mean a second session or
   * token lookup per request purely to write a log line.
   */
  /**
   * `X-Store-Id` must agree with the session, or the request is refused.
   *
   * The header used to CHOOSE the store, until §5.6 moved authority into the
   * session and every `x-*` authority header was deleted — a caller could
   * otherwise name any store and be believed. What was left behind is worse
   * than either: the header is accepted, ignored, and the request runs against
   * whatever store the session happens to be scoped to. A caller who writes to
   * store B gets a 201 describing a row that landed in store A, and nothing
   * anywhere says so. That cost a batch a false negative before it was noticed.
   *
   * A hook rather than a check in each route loop, for the reason the audit log
   * is a hook: there are four places routes get registered and the one nobody
   * remembers to instrument is the one that matters.
   *
   * Not a tenant leak — the fallback store is always one the caller is a member
   * of — which is exactly why it is a trap rather than a breach, and why it has
   * to fail loudly rather than be quietly corrected.
   */
  app.addHook('onRequest', async (request, reply) => {
    const claimed = request.headers['x-store-id'];
    if (typeof claimed !== 'string' || claimed.length === 0) return;

    const isStorefront = isStorefrontHost(String(request.headers.host ?? ''));
    if (isStorefront) return;

    const context = await contextFor(request as never);
    const refusal = storeHeaderRefusal({
      claimed,
      sessionStoreId: context.storeId,
      isStorefront,
    });
    if (!refusal) return;

    return reply
      .status(409)
      .send(
        failure([apiError('conflict', 'Wrong store', refusal.detail, 'x-store-id')], {
          requestId: context.requestId,
        }),
      );
  });

  app.addHook('onResponse', async (request, reply) => {
    const context = (request as { deserveContext?: RequestContext }).deserveContext;
    if (!context || context.actorType !== 'app' || !context.appId || !context.storeId) return;

    const { pathname } = askedAddress(request);
    const route = matchedRoute(request) ?? pathname;
    platform.appRequestLogger.record({
      appId: context.appId,
      storeId: context.storeId,
      type: logTypeFor(route),
      method: request.method,
      // The path without the query: a health page groups by endpoint, and
      // keeping the query would make every filtered list its own row.
      path: pathname,
      status: reply.statusCode,
      durationMs: Math.round(reply.elapsedTime),
      apiVersion: API_VERSION,
      deprecation: deprecationFor(route),
      at: new Date(),
    });
  });

  /**
   * The hostnames the platform serves its OWN application on.
   *
   * A closed set, and that is what makes the dispatch below possible. Once
   * merchants can connect their own domains, storefront traffic arrives on
   * hostnames nobody can enumerate in advance — so the question cannot be "is
   * this a storefront host", which has no finite answer. It has to be "is this
   * one of ours", which does.
   *
   * The development hosts are in the set because the admin and the storefront
   * share a port locally. Without them `localhost` would be read as somebody's
   * shop and the entire admin API would answer with a store-not-found page.
   */
  const platformHosts = new Set(
    [
      branding.domains.marketing,
      branding.domains.accounts,
      branding.domains.admin,
      branding.domains.partners,
      branding.domains.developers,
      branding.domains.api,
      ...(process.env.DF_PLATFORM_HOSTS?.split(',') ?? ['localhost', '127.0.0.1', '[::1]']),
    ].map((entry) => entry.trim().toLowerCase()).filter(Boolean),
  );

  /**
   * Whether this request belongs to a storefront rather than to the admin.
   *
   * Anything that is not one of ours is treated as a shop, and a hostname no
   * store has connected gets the branded 404 the handler already renders. That
   * is the right answer for a multi-tenant platform: an unknown host is a
   * mistyped shop, not a reason to expose the admin.
   */
  const isStorefrontHost = (rawHost: string): boolean => {
    // The port is dropped before comparing, or `localhost:4000` matches nothing.
    const host = rawHost.split(',')[0]!.trim().toLowerCase().replace(/:\d+$/, '');
    if (host === '') return false;
    return !platformHosts.has(host);
  };

  /**
   * The public storefront, dispatched by Host before anything else runs.
   *
   * An `onRequest` hook rather than a route, because a storefront answers every
   * path on its host — `/products/x`, `/robots.txt`, anything — and registering
   * a catch-all route would shadow the admin API on the hosts that serve it.
   *
   * Running first is the point. A storefront request must never reach session
   * resolution, permission checks or the admin routes: it is anonymous traffic
   * on a different hostname, and the only thing it shares with the admin API is
   * the process it happens to run in.
   */
  const encoder = new ResponseEncoder();
  app.addHook('onRequest', async (request, reply) => {
    const host = String(request.headers.host ?? '');
    if (!isStorefrontHost(host)) return;

    /**
     * `rateLimitBuckets.storefrontApi` — declared, and until now read by nothing.
     *
     * KEYED ON THE SOURCE ADDRESS, NOT ON THE STORE, and that is the whole
     * decision. The bucket's neighbours are keyed per store, and per store is
     * what the name invites — but the hostname is what selects the store and
     * the hostname is supplied by the caller, so a per-store key would let any
     * stranger on the internet burn a named shop's entire budget with
     * `Host: that-shop.example`. That is `authPerAccount`'s trap exactly: a
     * limit keyed on an attacker-supplied identifier is a lockout with extra
     * steps, and a limit one tenant can spend on another's behalf is worse than
     * no limit. Per (store, address) has the same flaw in a second form —
     * `MemoryTokenBucketStore` never evicts, so a varying Host mints unbounded
     * keys in a map that only grows.
     *
     * `request.ip` is the visitor by TRUSTED_PROXIES, so a caller who writes
     * `x-forwarded-for` can neither reset a budget nor spend somebody else's.
     *
     * CHARGED BEFORE THE BODY IS READ. `storefrontFormBody` drains the raw
     * stream and the render below is the expensive thing; a limit that fires
     * after either of them has already paid for what it meant to refuse.
     *
     * Refused in plain text rather than through the theme. Rendering a themed
     * 429 costs a Liquid render per refused request, which turns a limiter into
     * an amplifier — the one thing a load-shedding control must never be. The
     * storefront's own submission limits do serve a themed page, and correctly:
     * those are one POST by one person, not a flood.
     */
    const address = request.ip ?? 'unknown';
    const url = askedAddress(request);
    let budget = await platform.rateLimiter.check(
      `storefront:ip:${address}`,
      rateLimitBuckets.storefrontApi,
    );
    // In any language, so whatever comes before it: `/search`, `/fr/search/suggest`.
    if (budget.allowed && url.searchParams.has('q') && /\/search(\/|\.|$)/i.test(url.pathname)) {
      budget = await platform.rateLimiter.check(
        `storefront:search:${address}`,
        rateLimitBuckets.storefrontSearch,
      );
    }
    if (!budget.allowed) {
      return reply
        .status(429)
        .header('retry-after', String(Math.max(1, budget.retryAfterSeconds)))
        .type('text/plain; charset=utf-8')
        .send('Too many requests. Please wait a moment and try again.\n');
    }

    const parsedBody = await storefrontFormBody(request as never);
    if (parsedBody === 'too-long') {
      // Plain, as above: whose page it would be is not worth a render.
      return reply
        .status(413)
        .header('connection', 'close')
        .type('text/plain; charset=utf-8')
        .send(`${shopperMessage(preferredLocale(request.headers['accept-language'] ?? null), 'storefront.form.tooLong')}\n`);
    }

    const left = new AbortController();
    // Also fires after an answer that was sent whole, which changes nothing by then.
    reply.raw.once('close', () => left.abort());

    const answering = platform.storefront.handle({
      gone: left.signal,
      host,
      path: url.pathname,
      query: url.search.replace(/^\?/, ''),
      method: request.method,
      /**
       * Everything a submission needs to be judged.
       *
       * `origin` is how a cross-site POST is recognised — a browser sends it on
       * every one and cannot be made to lie about it. `clientIp` keys the rate
       * limit, and comes from Fastify's own resolution rather than a header we
       * read ourselves, so a forwarded-for header cannot be used to reset
       * somebody else's budget.
       */
      form: parsedBody?.fields,
      formLists: parsedBody?.lists,
      origin: (request.headers.origin as string | undefined) ?? null,
      /**
       * Only read for the store-not-found page (**B67-004**), which is served
       * when no store owns the hostname and therefore has no language of its
       * own to follow.
       */
      acceptLanguage: (request.headers['accept-language'] as string | undefined) ?? null,
      /**
       * The theme editor's preview says so in its own URL.
       *
       * The editor has been sending `design_mode=1` since the preview started
       * pointing at a real storefront; nothing read it, so a theme rendering
       * inside the editor was told it was a live shop and ran its countdown
       * timers and pop-ups over the merchant's work.
       */
      designMode: url.searchParams.get('design_mode') === '1',
      clientIp: request.ip,
      userAgent: (request.headers['user-agent'] as string | undefined) ?? null,
      /**
       * Raw, for the draft request a visitor carries.
       *
       * The storefront parses what it will read rather than being handed a bag
       * of everything — an admin session cookie has no business reaching a
       * public page render.
       */
      cookies: (request.headers.cookie as string | undefined) ?? null,
      // From the connection rather than the hostname: a real store hostname
      // served over plain HTTP in development must not be sent a Secure cookie,
      // because the browser would drop it and nothing would ever persist.
      // Some proxies write it in capitals.
      secure: request.protocol.toLowerCase() === 'https',
      // Read by the blog feeds, which are polled far more often than they change.
      ifNoneMatch: (request.headers['if-none-match'] as string | undefined) ?? null,
      ifModifiedSince: (request.headers['if-modified-since'] as string | undefined) ?? null,
    });
    const response = await answering.catch((error: unknown) => {
      if (!isDatabaseUnavailable(error)) throw error;
      console.error(`[error] request ${request.id}:`, (error as Error).message);
      return null;
    });
    // Not the shape the admin API fails in: a person or a search engine reads
    // this, and neither may keep it.
    if (response === null) {
      return reply
        .status(503)
        .header('retry-after', '5')
        .header('cache-control', 'no-store')
        .header('x-robots-tag', 'noindex')
        .type('text/html; charset=utf-8')
        .send(renderLimitPage({ locale: preferredLocale(request.headers['accept-language'] ?? null) }));
    }

    const sent = await encoder.encode(response, {
      acceptEncoding: (request.headers['accept-encoding'] as string | undefined) ?? null,
      personal: requestTokenFrom(request.headers.cookie) !== null,
    });
    for (const [name, value] of Object.entries(sent.headers)) reply.header(name, value);
    // The cache key travels as a header so a CDN or reverse proxy can vary on
    // exactly the parameters the render read, rather than on the whole query.
    if (response.cacheKey) reply.header('x-cache-key', response.cacheKey);

    await reply.status(response.status).send(sent.body);
  });

  /**
   * A web page may write here only if it is one of ours.
   *
   * `SameSite=Lax` does not cover this: a store under the same parent domain is
   * the same site, so its theme could post a form here with the session cookie.
   *
   * An app's token is exempt. A browser never adds one by itself.
   */
  const ownOrigins = adminOrigins(process.env);
  app.addHook('onRequest', async (request, reply) => {
    if (isStorefrontHost(String(request.headers.host ?? ''))) return;
    if (/^Bearer\s/i.test(request.headers.authorization ?? '')) return;

    const { origin, cookie, 'sec-fetch-site': fetchSite, 'content-type': type } = request.headers;
    if (!isOwnWrite({ method: request.method, origin, fetchSite: fetchSite as string | undefined }, ownOrigins)) {
      return reply.status(403).send(
        failure([apiError('forbidden', 'Not allowed', 'A page on another website sent this request.')], {
          requestId: request.id,
        }),
      );
    }
    // The types an HTML form can send are the ones a browser sends without asking first.
    if (cookieFrom(cookie ?? null) && type && !/^application\/(json|octet-stream)\s*(;|$)/i.test(type)) {
      return reply.status(415).send(
        failure([apiError('validation_failed', 'Unsupported type', 'Send this request as application/json.')], {
          requestId: request.id,
        }),
      );
    }
  });

  /**
   * Who is spending the admin API's budget — decided without a single lookup.
   *
   * A rate limit that needs a database read to know whom to charge has already
   * paid for the thing it exists to shed. So the caller is identified from what
   * the request itself proves: the session cookie is HMAC-sealed, so
   * `openSessionCookie` either returns a session id or null with no IO at all,
   * and a bearer token is a secret only its holder has. Neither is a header
   * anyone can claim — the `x-*` authority headers were deleted for exactly
   * that reason and nothing here brings one back.
   *
   * FINGERPRINTED, NOT USED WHOLE. `RateLimitedError`'s message contains the
   * key and the error handler sends that message in the 429 body, so a raw
   * session id or token here would be echoed to the caller and written to every
   * log that records a refusal. A truncated SHA-256 keys the bucket just as
   * well and discloses nothing.
   */
  const callerFingerprint = (value: string): string =>
    createHash('sha256').update(value).digest('hex').slice(0, 16);

  const adminApiKey = (request: FastifyRequest): string => {
    const authorization = request.headers.authorization;
    const bearer =
      typeof authorization === 'string'
        ? /^Bearer\s+(.+)$/i.exec(authorization)?.[1]?.trim()
        : undefined;
    /**
     * Per TOKEN, which for an app means per install.
     *
     * An app's tokens are issued per store, so this is already store-scoped and
     * one merchant's noisy use of an app cannot exhaust another merchant's
     * budget for the same app. Keying on the app id alone would do exactly
     * that, which is the cross-tenant failure this whole pass is about.
     */
    if (bearer) return `admin:token:${callerFingerprint(bearer)}`;

    /**
     * Per SESSION rather than per user, and the difference is deliberate.
     *
     * Resolving the user needs a database read; the session id does not. Three
     * browsers signed in as one person get three budgets, which is right — the
     * ceiling sheds load from one client, and three real clients are three real
     * clients. What it must not do is let one person's traffic refuse another's,
     * and a key neither of them can name for the other guarantees that.
     */
    const sessionId = openSessionCookie(
      platform.sessionSecret,
      cookieFrom(typeof request.headers.cookie === 'string' ? request.headers.cookie : null),
    );
    if (sessionId) return `admin:session:${callerFingerprint(sessionId)}`;

    /**
     * Nobody identified: the source address, the same key `authPerIp` uses.
     *
     * Unauthenticated admin API traffic is a sign-in page and nothing else, so
     * sharing a budget behind one office address costs a legitimate caller
     * nothing at 100 burst and 20 a second. A forged or expired cookie lands
     * here too, which is correct — it proved nothing, so it buys nothing.
     */
    return `admin:anon:${request.ip ?? 'unknown'}`;
  };

  /**
   * `rateLimitBuckets.adminApi` — declared since the limiter was written, read
   * by nothing until now. There was no request ceiling on the admin API at all.
   *
   * A hook rather than a check per route, for the reason the audit log and the
   * `x-store-id` guard are hooks: there are four places routes get registered
   * here and the one nobody remembers to instrument is the one that matters.
   *
   * Registered AFTER the storefront dispatch on purpose. A storefront request
   * is answered and the lifecycle ends there, so public traffic never spends the
   * admin budget — and the host check below is the belt to that braces, because
   * the dispatch falls through for the platform's own hostnames.
   *
   * Everything on our own hosts is "the admin API" unless it is named as public,
   * and an address with no route counts: looking for one is not free. `/health`
   * is deliberately outside it: refusing an orchestrator's liveness probe is how
   * a rate limit gets a healthy node killed, which would make this control the
   * outage rather than the thing that prevented one. `/files/...` is outside it
   * too — those are asset reads, not API calls, and a media-heavy screen should
   * not spend an API budget on thumbnails.
   *
   * Charged, never refunded. `authPerIp` is a limit on ATTEMPTS and so has to be
   * given back on success; this is a limit on REQUESTS, and a request that
   * succeeded is exactly the thing being counted.
   */
  app.addHook('onRequest', async (request) => {
    if (isStorefrontHost(String(request.headers.host ?? ''))) return;
    if (!isAdminApi(matchedRoute(request))) return;
    await platform.rateLimiter.enforce(adminApiKey(request), rateLimitBuckets.adminApi);
  });

  app.addHook('onSend', async (request, reply) => {
    // People's names, addresses and messages: no proxy or browser keeps a copy.
    if (
      !reply.hasHeader('cache-control') &&
      isAdminApi(matchedRoute(request)) &&
      !isStorefrontHost(String(request.headers.host ?? ''))
    ) {
      reply.header('cache-control', 'no-store');
    }
    // Correlation ids propagate end to end so a log line can be traced to a
    // request and an event (§14.7).
    reply.header('x-api-version', API_VERSION);
  });

  /**
   * Platform `off` for the routes this file registers by hand.
   *
   * Module controllers are gated where they are mounted. The developer
   * dashboard, the app authorization flow and functions are not controllers,
   * so nothing asked whether the module behind them was on. A hook, for the
   * reason the limits above are hooks. The answer is cached: no query here.
   */
  app.addHook('onRequest', async (request) => {
    const route = matchedRoute(request);
    if (route === null) return;
    // Never null: a route that names nothing was refused when it was registered.
    for (const moduleId of modulesBehind(route, API_VERSION, request.routeOptions.config as MountedFor) ?? []) {
      await platform.access.assertModule(moduleId);
    }
  });

  // --- authentication --------------------------------------------------------
  // The only endpoints that run without a session, which is why they are here
  // rather than in a module controller — that contract guarantees an authorised
  // store scope, and here there is not one yet.

  const auth = new AuthController(platform.auth, (userId) =>
    platform.verification.sendVerification(userId as never),
  );
  const signInMethods = createSignInMethodRegistry();

  /**
   * What may be offered on one sign-in screen.
   *
   * Public and unauthenticated by necessity — it is read before anyone has
   * identified themselves. It discloses nothing about any account: the same
   * answer comes back for every caller, because it describes the INSTALL, not
   * a person.
   */
  app.get(`/${API_VERSION}/auth/methods`, async (request) => {
    const context = await contextFor(request as never);
    const query = (request.query ?? {}) as Record<string, string | undefined>;

    const surface = query.surface === 'signup' ? 'signup' : 'login';
    const intent = query.intent === 'partner' ? 'partner' : 'store';

    return success(
      {
        surface,
        intent,
        // So the screens can say it before anybody types an address.
        accounts: await platform.signupPolicy.read(),
        methods: signInMethods.forSurface(surface, intent).map((method) => ({
          id: method.id,
          kind: method.kind,
          label: method.label,
          available: method.available,
          // The reason is for a merchant reading logs, not for the visitor —
          // the screen says "coming soon" and does not repeat this.
          unavailableReason: method.unavailableReason ?? null,
        })),
      },
      { requestId: context.requestId },
    );
  });

  const setSessionCookie = (reply: FastifyReply, sealed: string, expiresAt: Date) => {
    reply.header(
      'set-cookie',
      [
        `${SESSION_COOKIE}=${encodeURIComponent(sealed)}`,
        'Path=/',
        // httpOnly: script must never be able to read it, so an XSS bug is not
        // automatically a session theft.
        'HttpOnly',
        'SameSite=Lax',
        ...(platformEnv(process.env.NODE_ENV) === 'production' ? ['Secure'] : []),
        `Expires=${expiresAt.toUTCString()}`,
      ].join('; '),
    );
  };

  /** Somebody came into an organization, which its activity says. */
  const entered = async (request: FastifyRequest, identity: SessionIdentity | null) => {
    if (!identity?.organizationId) return;
    const address = request.ip ?? null;
    const refused = await refusedIn(identity, arrivalOf(identity, address));
    await platform.organizationSecurity.record({
      organizationId: identity.organizationId, actorId: identity.userId, action: refused ? 'refused' : 'signedIn', subject: null, address,
      device: deviceLabelFor(request.headers['user-agent'] ?? null),
    });
  };

  app.post(`/${API_VERSION}/auth/login`, async (request, reply) => {
    const context = await contextFor(request as never);

    /**
     * The credential-stuffing limit, which was declared and called by nothing.
     *
     * `rateLimitBuckets.authPerIp` has existed since the limiter was written,
     * with the comment "Auth is deliberately tight — credential stuffing
     * (§4.6)" above it, and the constant had **two** occurrences in the whole
     * tree: its own declaration and the generated `.d.ts`. Sixty consecutive
     * failed logins for one account from one address returned sixty 401s and
     * never a 429. The ceiling was real, the enforcement was not.
     *
     * Per ATTEMPT rather than per failure, because that is what the declared
     * bucket describes and because an attacker learns nothing from being
     * refused: 10 burst then one per five seconds is invisible to a person
     * signing in and ruinous to a list of passwords.
     *
     * Keyed on the address alone. The per-account ceiling below is a second
     * bucket, not a replacement: one address stuffing many accounts still hits
     * this one, and one account stuffed from one address hits the tighter of
     * the two.
     *
     * Charged BEFORE the attempt and refunded on success. Charging after would
     * still pay for the password hash, which is the cost an attacker spends;
     * not refunding would make this a limit on SIGN-INS, which is what it
     * looked like when the auth journey's sixteen legitimate logins turned into
     * eight 429s.
     */
    const loginBody = (request.body ?? {}) as Record<string, unknown>;
    const loginBucket = `auth:ip:${request.ip ?? 'unknown'}`;
    await platform.rateLimiter.enforce(loginBucket, rateLimitBuckets.authPerIp);

    /**
     * `rateLimitBuckets.authPerAccount` — declared beside `authPerIp` under
     * "Auth is deliberately tight", and until now read by nothing.
     *
     * KEYED ON (EMAIL, ADDRESS), NOT ON EMAIL ALONE. The email is supplied by
     * the caller. A bucket named only by that string lets anyone who knows a
     * merchant's address burn its five tokens and lock the real person out
     * from every other address — a denial of service wearing a stuffing
     * control's name. Pairing with `request.ip` keeps the cover: five password
     * guesses against one account from one client, tighter than the ten
     * `authPerIp` allows across accounts, and a stranger on another address
     * cannot spend this budget.
     *
     * Charged only when a password is presented. A lookup that asks whether an
     * address exists is not a guess, and charging it would make five visits to
     * the sign-in screen a 429.
     *
     * Fingerprinted for the same reason the admin keys are: `RateLimitedError`
     * puts the bucket key in the 429 body.
     *
     * Charged after the IP bucket so an address that is already refused does
     * not also spend the account's tokens, and refunded on the same successes
     * as `authPerIp`.
     */
    const email =
      typeof loginBody.email === 'string' ? loginBody.email.trim().toLowerCase() : '';
    const passwordPresented =
      typeof loginBody.password === 'string' && loginBody.password.length > 0;
    const accountBucket =
      passwordPresented && email
        ? `auth:account:${createHash('sha256')
            .update(`${email}|${request.ip ?? 'unknown'}`)
            .digest('hex')
            .slice(0, 16)}`
        : null;
    if (accountBucket) {
      await platform.rateLimiter.enforce(accountBucket, rateLimitBuckets.authPerAccount);
    }

    const outcome = await auth.login({
      body: loginBody,
      cookie: null,
      ip: request.ip ?? null,
      userAgent: (request.headers['user-agent'] as string | undefined) ?? null,
    });

    /**
     * A step forward is not a guess. `store-select` and `mfa` are successful
     * first factors, so they cost nothing either — only an answer that failed
     * leaves the token spent.
     */
    if (outcome.session || outcome.step) {
      await platform.rateLimiter.refund(loginBucket, rateLimitBuckets.authPerIp);
      if (accountBucket) {
        await platform.rateLimiter.refund(accountBucket, rateLimitBuckets.authPerAccount);
      }
    }

    if (outcome.session) {
      setSessionCookie(
        reply,
        platform.sealSession(outcome.session.id),
        outcome.session.expiresAt,
      );
    }

    if (outcome.session?.organizationId) {
      await entered(request, await platform.resolveSession(outcome.session.id));
    }

    return success(
      {
        step: outcome.step,
        rid: outcome.rid,
        returnPath: outcome.returnPath ?? null,
        // The session id is never returned in the body — it lives in an
        // httpOnly cookie precisely so no script can read it.
        signedIn: Boolean(outcome.session),
        // Sent when a store still has to be chosen, so the client does not have
        // to make a second call to find out what the options are.
        stores:
          outcome.session && !outcome.session.storeId
            ? await platform.storesFor(outcome.session.userId)
            : undefined,
      },
      { requestId: context.requestId },
    );
  });

  /**
   * `rateLimitBuckets.graphqlCost` — declared with the comment that one deep
   * query can be worth a thousand shallow ones, and until now called by
   * nothing. `enforceQueryCost` had no production caller because there was no
   * `/graphql` route to call it from.
   *
   * The cost is `queryCost` of the document, not 1 per request: a ceiling that
   * cannot tell those two queries apart is a request counter. Charged BEFORE
   * any work, including the 422 below — there is still no schema and no
   * executor, and building that transport is a later pass. What this route
   * exists for is the ceiling: a flood of expensive documents is refused with
   * 429 rather than 404, and a cheap document spends less of the budget than
   * a deep one.
   *
   * Keyed per store when the session has one, otherwise per source address.
   * The store id comes from the session, not from a header the caller can
   * name, so one tenant cannot spend another's GraphQL budget.
   *
   * An empty body still costs 1, so a flood of blanks spends the budget
   * rather than bypassing it.
   */
  app.post(`/${API_VERSION}/graphql`, async (request, reply) => {
    const context = await contextFor(request as never);
    const body = (request.body ?? {}) as Record<string, unknown>;
    const document = typeof body.query === 'string' ? body.query : '';
    const cost = queryCost(document);
    const tenant = (context.storeId ?? `anon:${request.ip ?? 'unknown'}`) as StoreId;
    await platform.rateLimiter.enforceQueryCost(tenant, rateLimitBuckets.graphqlCost, cost);

    return reply.status(422).send(
      failure(
        [
          apiError(
            'validation_failed',
            'GraphQL is not mounted',
            'The cost of this query was charged against the GraphQL budget. Execution is not available on this transport yet.',
            'query',
          ),
        ],
        { requestId: context.requestId },
      ),
    );
  });

  /**
   * A flow, by its rid — what a page load needs to draw the right step.
   *
   * This is what makes the URL structure real rather than cosmetic: the step
   * lives on the server and the URL carries only the rid, so reloading
   * /signup?rid=... mid-flow restores the screen instead of starting over.
   *
   * Unauthenticated by necessity — nobody has identified themselves yet — and
   * it returns only what the screen must draw. An unknown or expired rid is a
   * 404, which is the honest answer to a stale link.
   */
  app.get(`/${API_VERSION}/auth/flow/:rid`, async (request, reply) => {
    const context = await contextFor(request as never);
    const { rid } = request.params as { rid: string };

    const flow = await platform.auth.describeFlow(rid);
    if (!flow) {
      return reply
        .status(404)
        .send(failure([apiError('not_found', 'No such flow', 'That link has expired. Start again.')], { requestId: context.requestId }));
    }

    return success(flow, { requestId: context.requestId });
  });

  /**
   * Confirming an address.
   *
   * No session is required, but the link alone confirms nothing: it takes the
   * session or the password of the account that signed up. A guess at that
   * password is a guess like any other, and is limited like one.
   */
  app.post(`/${API_VERSION}/auth/verify-email`, async (request) => {
    const context = await contextFor(request as never);
    const body = (request.body ?? {}) as Record<string, unknown>;

    const token = String(body.token ?? '');
    const password = typeof body.password === 'string' && body.password !== '' ? body.password : undefined;
    if (password) {
      const guess = createHash('sha256').update(token).digest('hex').slice(0, 16);
      await platform.rateLimiter.enforce(`auth:confirm:${guess}`, rateLimitBuckets.authPerAccount);
    }
    const result = await platform.verification.verifyEmail({
      token,
      password,
      signedInAs: context.userId as UserId | null,
    });
    return success({ verified: true, userId: result.userId }, { requestId: context.requestId });
  });

  /**
   * The link sent to a store's address. Whoever holds the mailbox may have no
   * account, so it needs no session. It names the store it is for, and counts
   * for no other. Looking spends nothing: mail programs follow links by themselves.
   */
  for (const step of ['look', 'confirm'] as const) {
    app.post(`/${API_VERSION}/auth/store-email/${step}`, async (request) => {
      const context = await contextFor(request as never);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const service = platform.storeEmailFor(String(body.store ?? ''));
      return success(await service[step](String(body.token ?? '')), { requestId: context.requestId });
    });
  }

  /**
   * Starting a password reset.
   *
   * ALWAYS the same answer, whether or not the address is registered. This page
   * is reachable by anyone with no flow and no session, so a "no such account"
   * here is a plain enumeration oracle. The person who mistyped is told to check
   * their inbox and finds nothing, which is also the right outcome for them.
   */
  app.post(`/${API_VERSION}/auth/forgot-password`, async (request) => {
    const context = await contextFor(request as never);
    const body = (request.body ?? {}) as Record<string, unknown>;

    const email = String(body.email ?? '');
    await platform.verification.admitPasswordReset(email);
    // Not waited for: looking an address up, and writing to it, take longer for
    // one that exists, and the clock would say what the answer does not.
    void platform.verification.requestPasswordReset(email).catch((error: unknown) => {
      console.error('[auth] a password reset was not started', error);
    });
    return success(
      { sent: true, message: 'If that address has an account, a reset link is on its way.' },
      { requestId: context.requestId },
    );
  });

  /** What a reset link will do, for the page it opens. The link is not spent. */
  app.get(`/${API_VERSION}/auth/reset-password/preview`, async (request) => {
    const context = await contextFor(request as never);
    const token = String((request.query as Record<string, unknown>).token ?? '');
    return success(await platform.verification.previewReset(token), { requestId: context.requestId });
  });

  /** Completing a reset. Ends every other session — see the service. */
  app.post(`/${API_VERSION}/auth/reset-password`, async (request) => {
    const context = await contextFor(request as never);
    const body = (request.body ?? {}) as Record<string, unknown>;

    const result = await platform.verification.resetPassword({
      token: String(body.token ?? ''),
      password: String(body.password ?? ''),
      locale: typeof body.locale === 'string' ? body.locale : null,
      choice: addressChoice(body.choice),
    });
    return success({ reset: true, userId: result.userId, toReview: result.toReview }, { requestId: context.requestId });
  });

  /**
   * Sending another confirmation link.
   *
   * Requires a SESSION rather than an address, so it cannot be used to mail
   * somebody else — an endpoint that takes an email and sends to it is a way to
   * send mail from our domain to an arbitrary inbox.
   */
  app.post(`/${API_VERSION}/auth/resend-verification`, async (request, reply) => {
    const context = await contextFor(request as never);
    if (context.userId === null) {
      return reply
        .status(401)
        .send(
          failure([apiError('unauthenticated', 'Sign in first', 'Sign in to resend a confirmation.')], {
            requestId: context.requestId,
          }),
        );
    }

    await platform.verification.sendVerification(context.userId);
    return success({ sent: true }, { requestId: context.requestId });
  });

  /**
   * The developer mailbox — what would have been sent.
   *
   * The memory transport delivers nowhere, so without this a verification link
   * exists only in a log line nobody is watching, and testing the flow locally
   * means standing up an SMTP server to read one URL.
   *
   * NOT THERE unless the process says it is for development and nothing is
   * really being sent, and then only for callers on this machine. It returns
   * password-reset links to whoever asks: on a server other people can reach
   * it is a way to take over every account, the operator's included. Not a
   * permission, because a permission can be granted by mistake.
   */
  if (mailboxExists(process.env.NODE_ENV, platform.mailer.mode)) {
    app.get(`/${API_VERSION}/dev/mail`, async (request, reply) => {
      const context = await contextFor(request as never);

      if (!isLocalCaller(request.socket.remoteAddress, request.headers['x-forwarded-for'])) {
        return reply.status(404).send(
          failure(
            [
              apiError(
                'not_found',
                'Not available',
                'The developer mailbox answers only to this machine.',
              ),
            ],
            { requestId: context.requestId },
          ),
        );
      }

      const origin = localOrigin(request.headers.origin);
      if (origin) void reply.header('access-control-allow-origin', origin).header('vary', 'origin');

      const query = (request.query ?? {}) as Record<string, string | undefined>;
      const limit = Math.min(Number(query.limit ?? 25) || 25, 100);

      return success(
        {
          transport: platform.mailer.mode,
          messages: platform.mailer.recent(limit).map((delivery) => ({
            id: delivery.id,
            to: delivery.to,
            subject: delivery.subject,
            status: delivery.status,
            createdAt: delivery.createdAt.toISOString(),
            metadata: delivery.metadata,
            text: delivery.text,
            html: delivery.html,
            /**
             * Pulled out because it is the only part anybody wants. Reading a
             * link out of an html body by eye is the friction this exists to
             * remove.
             */
            links: [...new Set(Array.from(delivery.text.matchAll(/https?:\/\/\S+/g), (m) => m[0]))],
          })),
        },
        { requestId: context.requestId },
      );
    });
  }

  app.post(`/${API_VERSION}/auth/logout`, async (request, reply) => {
    const context = await contextFor(request as never);
    const sessionId = openSessionCookie(platform.sessionSecret, cookieFrom(
      (request.headers.cookie as string | undefined) ?? null,
    ));

    if (sessionId) await auth.signOut(sessionId);
    setSessionCookie(reply, '', new Date(0));
    return success({ signedOut: true }, { requestId: context.requestId });
  });

  /**
   * The person, as opposed to the session.
   *
   * `/auth/session` answers "what can this token do" — scopes, permissions,
   * stores. This answers "who is this" — the name, the address, whether it is
   * confirmed, whether two-step is on. They are different questions and a
   * screen that changes the second should not have to read the first and hope
   * the session was minted recently enough to be right.
   */
  app.get(`/${API_VERSION}/auth/me`, async (request, reply) => {
    const context = await contextFor(request as never);
    if (context.userId === null) {
      return reply
        .status(401)
        .send(
          failure([apiError('unauthenticated', 'Sign in first', 'Sign in to read your account.')], {
            requestId: context.requestId,
          }),
        );
    }

    const user = await platform.identity.findUserById(context.userId as UserId);
    if (!user) {
      return reply
        .status(404)
        .send(
          failure([apiError('not_found', 'No such account', 'That account no longer exists.')], {
            requestId: context.requestId,
          }),
        );
    }

    return success(
      {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        // A timestamp on the wire as well as the boolean: a screen showing
        // "confirmed" often wants to say when.
        emailVerified: user.emailVerifiedAt !== null,
        emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
        mfaEnabled: user.mfaEnabled,
        locale: user.locale,
        locales: ADMIN_LOCALES,
        timeZone: user.timeZone,
        // Others with access wait for this person's word: see `AccessReviewService`.
        accessToReview: await platform.accessReview.isWaiting(user.id, organizationRefuses(request)),
        accessPaused: await platform.accessReview.pausedFor(user.id),
      },
      { requestId: context.requestId },
    );
  });

  /** These two routes are the person's own and span organizations, so each is asked about its own part. */
  const organizationRefuses = (request: FastifyRequest) => async (organizationId: string) => {
    const arrival = known.get(request)?.arrival;
    return arrival ? platform.organizationSecurity.refusal(organizationId, arrival) : null;
  };

  /**
   * Who and what else could reach the stores of somebody who kept an account
   * they had never confirmed. Each reader gets their own list, so no permission
   * is asked: for anybody else it is empty.
   */
  app.get(`/${API_VERSION}/auth/access-review`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    return success(await platform.accessReview.list(context.userId as string, organizationRefuses(request)), {
      requestId: context.requestId,
    });
  });

  app.post(`/${API_VERSION}/auth/access-review`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const decided = await actingAs(context, () =>
      platform.accessReview.decide(
        context.userId as string,
        Array.isArray(body.ids) ? body.ids.map(String) : [],
        // Only a plain yes opens anything.
        body.allow === true,
        organizationRefuses(request),
      ),
    );
    return success(decided, { requestId: context.requestId });
  });

  /** A person's own name and language. Nobody else's: there is no id to name. */
  app.patch(`/${API_VERSION}/auth/me`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const body = (request.body ?? {}) as Record<string, unknown>;
    const text = (key: string) =>
      body[key] === undefined ? undefined : body[key] === null ? null : String(body[key]);
    await platform.account.update(context.userId as UserId, {
      firstName: text('firstName'),
      lastName: text('lastName'),
      locale: text('locale') ?? undefined,
    });
    return success({ saved: true }, { requestId: context.requestId });
  });

  const refusedStore = (request: FastifyRequest) => {
    const refused = known.get(request)?.refused;
    return refused ? { storeId: refused.storeId, reason: refused.error.reason, params: refused.error.params, byPartner: refused.byPartner } : null;
  };

  /** Who am I, and which stores may I open. */
  app.get(`/${API_VERSION}/auth/session`, async (request) => {
    const context = await contextFor(request as never);
    if (context.userId === null) {
      return success(null, { requestId: context.requestId });
    }

    return success(
      {
        userId: context.userId,
        storeId: context.storeId,
        organizationId: context.organizationId,
        permissions: context.permissions,
        roleKeys: context.roleKeys,
        /**
         * The admin's language for this person.
         *
         * Their stored preference first, the request's `accept-language`
         * second. The context carries only the header, which is the browser's
         * opinion — fine for a shopper who has never told us anything, wrong
         * for a merchant who set their language in their own account and would
         * otherwise see it ignored on every machine they borrow.
         */
        locale:
          (await platform.identity.findUserById(context.userId as UserId))?.locale ??
          context.locale,
        stores: await platform.storesFor(context.userId),
        /** The store this session is in and is not let into, and the reason. */
        refused: refusedStore(request),
      },
      { requestId: context.requestId },
    );
  });

  /**
   * From which of their stores this person may open another one.
   *
   * For the list of stores right after signing in: no store is open yet, so the
   * session holds none of the rights a store gives. This grants nothing. The
   * way there enters that store, and `POST /stores` asks for the right again.
   */
  app.get(`/${API_VERSION}/auth/new-store`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const from = await platform.opensStoresFrom(context);
    return success(from, { requestId: context.requestId });
  });

  /**
   * Switching store rescopes the SESSION rather than issuing a new one — the
   * person has not changed, only which of their stores they are looking at.
   */
  app.post(`/${API_VERSION}/auth/switch-store`, async (request, reply) => {
    const context = await contextFor(request as never);
    const sessionId = openSessionCookie(platform.sessionSecret, cookieFrom(
      (request.headers.cookie as string | undefined) ?? null,
    ));

    if (!sessionId || context.userId === null) {
      return reply.status(401).send(
        failure([apiError('unauthenticated', 'Not signed in', 'Sign in first.')], {
          requestId: context.requestId,
        }),
      );
    }

    const body = request.body as Record<string, unknown>;
    await auth.switchStore(sessionId, String(body.storeId ?? '') as StoreId);
    const now = await platform.resolveSession(sessionId);
    if (now?.organizationId !== context.organizationId) await entered(request, now);
    return success({ storeId: body.storeId }, { requestId: context.requestId });
  });

  // --- the partner surface --------------------------------------------------
  //
  // These belong to no store, so they cannot go through the store-scoped
  // controller loop: a partner listing its clients is precisely a question that
  // spans stores, and answering it inside one store's context would be
  // answering the wrong question. Authorisation here is the partner seat, which
  // the service checks against the acting user on every call.

  /** A signed-in person's partner accounts, for the dashboard's picker. */
  /**
   * A signed-in PERSON, acting as themselves.
   *
   * The actor check is not redundant with the user check, and assuming it was
   * is a real hole this had: an ONLINE app token carries the user id of whoever
   * authorised it, so `userId !== null` was true for an app, and an app holding
   * nothing but `read_products` could list that person's partner accounts and
   * create new ones as them.
   *
   * Scope mapping happened to block the worst of it — no scope grants
   * `store.apps.manage`, so an app could not consent on its own behalf — but
   * that is luck rather than design, and it would evaporate the first time
   * somebody wrote a scope that granted it. These routes are the human surface:
   * the partner dashboard, the app registry, the consent decision. An app is
   * never the person, however it got its token.
   */
  /** Nobody at all, rather than somebody who has not chosen a store. */
  const signedOut = (context: RequestContext): boolean =>
    context.userId === null && context.actorType === 'user';
  const notSignedIn = (context: RequestContext) =>
    failure([apiError('unauthenticated', 'Not signed in', 'Sign in first.')], {
      requestId: context.requestId,
    });

  const requireUser = async (
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<RequestContext | null> => {
    const context = await contextFor(request as never);

    /**
     * A CI token is allowed here, but only on paths automation may touch AND
     * only for the capability it was issued with.
     *
     * Two gates, in that order. The path check is coarse on purpose, so a route
     * added later is refused by default rather than reachable because nobody
     * thought about it. The capability check is the one the token's whole
     * design rests on — and it was missing: `capabilities` was stored, shown on
     * the partner's screen and validated at issue, and then no route ever asked
     * for it, so a token issued to push a VERSION could deploy a WebAssembly
     * module that runs inside every installed merchant's checkout.
     */
    if (context.actorType === 'system' && context.partnerId) {
      const needed = capabilityFor(matchedRoute(request) ?? '');
      const automation = (request as { deserveAutomation?: AutomationToken }).deserveAutomation;

      if (needed !== null && automation && can(automation, needed)) {
        await assertOwnApp(request, automation);
        return context;
      }

      reply.status(403).send(
        failure(
          [
            needed !== null && automation
              ? apiError(
                  'forbidden',
                  'Not in this token',
                  `This automation token does not carry "${needed}". It holds ` +
                    `${automation.capabilities.join(', ') || 'nothing'}. Issue a token with the ` +
                    'capability rather than widening this one, so a leak stays worth what it was.',
                )
              : apiError(
                  'forbidden',
                  'Not available to automation',
                  'An automation token can deploy versions and functions. It cannot read store ' +
                    'data, and there is no capability that would let it.',
                ),
          ],
          { requestId: context.requestId },
        ),
      );
      return null;
    }

    if (context.actorType === 'app') {
      reply.status(403).send(
        failure(
          [
            apiError(
              'forbidden',
              'Not available to apps',
              'This endpoint acts on behalf of a person. An app token cannot use it, ' +
                'whichever person authorised the app.',
            ),
          ],
          { requestId: context.requestId },
        ),
      );
      return null;
    }

    if (context.userId === null) {
      reply.status(401).send(notSignedIn(context));
      return null;
    }
    const { partnerId } = (request.params ?? {}) as { partnerId?: string };
    // A token was judged by its partner when it was read.
    if (partnerId && known.has(request)) await admitToPartner(request, partnerId);
    if (context.organizationId) actors.set(request, { organizationId: context.organizationId, userId: context.userId });
    return context;
  };

  /**
   * A token is for one app. Asked here, for every address it may touch: another
   * app of the same partner is as unknown to it as one of somebody else.
   */
  const assertOwnApp = async (request: FastifyRequest, token: AutomationToken): Promise<void> => {
    const { partnerId, appId, versionId } = (request.params ?? {}) as Record<string, string | undefined>;
    const app = appId ?? (versionId ? (await platform.appRegistry.findVersion(versionId))?.appId : undefined);
    if (partnerId !== token.partnerId || app !== token.appId) throw new AppNotFoundError();
  };

  /** A partner's stores and apps belong to its organization, whichever store the session is in. */
  const admitToPartner = (request: FastifyRequest, partnerId: string): Promise<void> =>
    platform.organizationSecurity.admitToPartner(partnerId, known.get(request)!.arrival);

  /** Who asked, for the activity of their organization. Written once it is done. */
  const actors = new WeakMap<object, { readonly organizationId: string; readonly userId: string }>();
  const subjects = new WeakMap<object, string>();
  app.addHook('onResponse', async (request, reply) => {
    const actor = actors.get(request);
    if (!actor || reply.statusCode >= 300) return;
    const done = activityOf({
      method: request.method, route: matchedRoute(request),
      body: (request.body ?? {}) as Record<string, unknown>, params: (request.params ?? {}) as Record<string, string>,
    }, API_VERSION);
    if (!done) return;
    const subject = subjects.get(request) ?? ('text' in done.subject
      ? done.subject.text
      : (await platform.identity.findUserById(done.subject.userId as UserId))?.email ?? null);
    await platform.organizationSecurity.record({
      organizationId: actor.organizationId, actorId: actor.userId, action: done.action, subject,
      address: request.ip ?? null, device: deviceLabelFor(request.headers['user-agent'] ?? null),
    });
  });

  /**
   * Two-step authentication, from account settings.
   *
   * Every one of these requires a SESSION — this is somebody changing their own
   * security, not signing in. The step that verifies a code at LOGIN is part of
   * the login flow and lives on /auth/login with the rest of it.
   *
   * Placed after `requireUser` rather than beside the other auth routes,
   * because that helper already exists here and a second one would be a second
   * answer to "is this a real person".
   */
  app.post(`/${API_VERSION}/auth/mfa/begin`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const result = await platform.mfa.beginEnrolment(context.userId as never);
    /**
     * The secret is returned as well as the URI, because somebody whose camera
     * cannot read the QR — or who is setting this up on the same device that
     * shows it — has to be able to type it in.
     */
    return success(result, { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/auth/mfa/confirm`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const body = (request.body ?? {}) as Record<string, unknown>;

    const result = await actingAs(context, () =>
      platform.mfa.confirmEnrolment(
        context.userId as never,
        String(body.code ?? ''),
        ownSession(context).sessionId,
      ),
    );
    // The only time these are ever readable. The screen has to say so.
    return success(result, { requestId: context.requestId });
  });

  const bothFactors = (body: Record<string, unknown>) => ({
    password: typeof body.password === 'string' ? body.password : '',
    given: {
      kind: body.useRecoveryCode === true ? ('recovery' as const) : ('authenticator' as const),
      code: typeof body.code === 'string' ? body.code : '',
    },
  });

  /** Asks a signed-in person's password. An unlocked computer is no place to guess it. */
  const passwordAgainBucket = (userId: string) => `auth:password-again:${userId}`;
  const withPasswordAgain = async <T>(userId: string, work: () => Promise<T>): Promise<T> => {
    const bucket = passwordAgainBucket(userId);
    await platform.rateLimiter.enforce(bucket, rateLimitBuckets.passwordAgain);
    const result = await work();
    await platform.rateLimiter.refund(bucket, rateLimitBuckets.passwordAgain);
    return result;
  };

  app.post(`/${API_VERSION}/auth/mfa/disable`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const body = (request.body ?? {}) as Record<string, unknown>;

    const userId = context.userId as UserId;
    await withPasswordAgain(userId, () =>
      actingAs(context, () => platform.mfa.disable(userId, bothFactors(body))),
    );
    return success({ enabled: false }, { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/auth/mfa/recovery-codes`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const body = (request.body ?? {}) as Record<string, unknown>;

    const userId = context.userId as UserId;
    const result = await withPasswordAgain(userId, () =>
      actingAs(context, () => platform.mfa.regenerateRecoveryCodes(userId, bothFactors(body))),
    );
    return success(result, { requestId: context.requestId });
  });


  /**
   * Where this person is signed in, and a new password while signed in.
   *
   * `requireUser` lets in nobody but a person with a session, so there is one.
   */
  const ownSession = (context: RequestContext) => ({
    userId: context.userId as UserId,
    sessionId: (credentialOf(context) as { readonly sessionId: string }).sessionId,
  });

  app.get(`/${API_VERSION}/auth/sessions`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const { userId, sessionId } = ownSession(context);
    return success(await platform.devices.list(userId, sessionId), { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/auth/sessions/:id/revoke`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const { userId, sessionId } = ownSession(context);
    const { id } = request.params as { id: string };
    await actingAs(context, () => platform.devices.signOut(userId, sessionId, id));
    return success({ revoked: true }, { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/auth/sessions/revoke-others`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const { userId, sessionId } = ownSession(context);
    const revoked = await actingAs(context, () => platform.devices.signOutOthers(userId, sessionId));
    return success({ revoked }, { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/auth/me/password`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const text = (key: string) => (typeof body[key] === 'string' ? body[key] : '');

    const changed = await actingAs(context, () =>
      platform.devices.changePassword(
        { ...ownSession(context), current: text('currentPassword'), next: text('newPassword') },
        // Never given back, also when it was right: each change sends a letter.
        () => platform.rateLimiter.enforce(passwordAgainBucket(context.userId as string), rateLimitBuckets.passwordAgain),
      ),
    );
    setSessionCookie(reply, platform.sealSession(changed.sessionId), changed.expiresAt);
    return success({ revoked: changed.revoked }, { requestId: context.requestId });
  });

  /**
   * Creating a store.
   *
   * The endpoint `stores.create` has always described and nothing provided —
   * every store on this platform came from the seed, which is why the partner
   * flow could never be finished.
   *
   * A partner passes their id and gets a development store that is theirs to
   * work in without asking anybody, in an organisation of the partner's own. The
   * seat decides: naming somebody else's partner does not make it theirs.
   */
  app.post(`/${API_VERSION}/stores`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const body = request.body as Record<string, unknown>;
    const partnerId = typeof body.partnerId === 'string' ? body.partnerId : null;

    /**
     * A person's FIRST store is a special case, and not recognising it made the
     * product impossible to start using.
     *
     * `stores.create` is a store-scoped permission, so asserting it demands an
     * active store context — which somebody with no stores can never have. The
     * check therefore refused exactly the people it exists to serve: a brand
     * new account could not create a store, could not therefore get a store
     * context, and could not therefore create a store. Every seeded account
     * already had one, so nothing caught it.
     *
     * Somebody with no membership anywhere has nothing to escalate to and
     * nobody else's data to reach, so their first store needs no permission —
     * only a session. Every store after that goes through the normal check.
     */
    const memberships = await platform.identity.membershipsFor(context.userId as UserId);
    const isFirstStore = memberships.length === 0;

    let organizationId: OrganizationId | null = null;
    let ownerUserId: UserId | undefined;
    if (partnerId) {
      await admitToPartner(request, partnerId);
      // The partner's organisation, whoever's the session is in: a partner seat
      // is no permission there. Without a seat that may create, this refuses.
      ({ organizationId, ownerUserId } = await actingAs(context, () =>
        platform.partners.homeForNewStore(
          partnerId as PartnerId,
          context.userId as UserId,
        ),
      ));
    } else if (!isFirstStore) {
      await platform.access.assert({
        context,
        permission: 'stores.create',
        moduleId: 'auth',
      });
      organizationId = context.organizationId;
    }

    /**
     * From the session, never from the body. The body's was believed when the
     * session had none, which is every new account: anybody who had just signed
     * up could name somebody else's organisation, get a store inside it, and
     * read that company's profile from there.
     *
     * And from the session only once `stores.create` was asked for there. A
     * partner's store and a first store skip that check, so neither may use it.
     *
     * A first store brings its own organisation.
     *
     * Every store belongs to one, and somebody signing up has none — so the
     * alternative to creating it here is asking a person who wants to open a
     * shop to first create an abstraction they have not heard of.
     */
    if (!organizationId && !isFirstStore) {
      return reply.status(400).send(
        failure(
          [apiError('validation_failed', 'No organization', 'A store belongs to an organization.')],
          { requestId: context.requestId },
        ),
      );
    }

    const store = await withRequestContext(context, async () =>
      platform.storeProvisioning.create({
        organizationId,
        ownerUserId,
        createdByUserId: context.userId as UserId,
        handle: String(body.handle ?? ''),
        name: String(body.name ?? ''),
        type: body.type === 'development' ? 'development' : 'live',
        baseCurrency: typeof body.baseCurrency === 'string' ? body.baseCurrency : undefined,
        // From the account, not the session: signing up sets it a moment before.
        language: (await platform.identity.findUserById(context.userId as UserId))?.locale,
        partnerId,
      }),
    );

    return reply.status(201).send(
      success(
        {
          id: store.id,
          handle: store.handle,
          name: store.name,
          type: store.type,
          status: store.status,
        },
        { requestId: context.requestId },
      ),
    );
  });

  app.get(`/${API_VERSION}/partners`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const entries = await platform.partners.partnersFor(context.userId as UserId);

    /**
     * Every partner-scoped permission the installed modules declare.
     *
     * Read per request rather than snapshotted at boot: a module enabled later
     * declares permissions later, and a menu composed against a stale list is a
     * feature that is installed but invisible.
     */
    const declared = platform.registry
      .permissions()
      .filter((entry) => entry.item.categories.includes('partner'))
      .map((entry) => entry.item.key);

    return success(
      entries.map(({ partner, organizationId, member }) => ({
        id: partner.id,
        name: partner.name,
        status: partner.status,
        organizationId,
        role: member.role,
        // Sent so the shell draws only what this seat can open. The client is
        // never the one deciding — this is the server's answer, and the service
        // checks the seat again on every call regardless.
        permissions: partnerPermissionsFor(member.role, declared),
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/partners`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const body = request.body as Record<string, unknown>;
    const partner = await platform.partners.create({
      ownerUserId: context.userId as UserId,
      name: String(body.name ?? ''),
      payoutCurrency: typeof body.payoutCurrency === 'string' ? body.payoutCurrency : null,
      websiteUrl: typeof body.websiteUrl === 'string' ? body.websiteUrl : null,
      profile: (body.profile as Record<string, unknown> | null | undefined) ?? undefined,
      agreed: body.agreed === true,
    });

    return reply.status(201).send(
      success(
        { id: partner.id, name: partner.name, status: partner.status, version: partner.version },
        { requestId: context.requestId },
      ),
    );
  });

  app.get(`/${API_VERSION}/partners/:partnerId`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    const partner = await platform.partners.get(partnerId as PartnerId, context.userId as UserId);
    // Null for a seat that may not change these settings.
    const about = await platform.partners.profile(partnerId as PartnerId, context.userId as UserId);
    return success(
      {
        id: partner.id,
        name: partner.name,
        status: partner.status,
        payoutCurrency: partner.payoutCurrency,
        websiteUrl: partner.websiteUrl,
        profile: about?.profile ?? null,
        agreedAt: about?.agreedAt ?? null,
        version: partner.version,
      },
      { requestId: context.requestId },
    );
  });

  app.patch(`/${API_VERSION}/partners/:partnerId`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    const body = request.body as Record<string, unknown>;
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.manage');
    const partner = await platform.partners.update(
      partnerId as PartnerId,
      context.userId as UserId,
      {
        name: typeof body.name === 'string' ? body.name : undefined,
        payoutCurrency:
          body.payoutCurrency === undefined ? undefined : (body.payoutCurrency as string | null),
        websiteUrl: body.websiteUrl === undefined ? undefined : (body.websiteUrl as string | null),
        profile: (body.profile as Record<string, unknown> | null | undefined) ?? undefined,
        version: wholeVersion(body.version),
      },
    );
    return success({ id: partner.id, version: partner.version }, { requestId: context.requestId });
  });

  app.get(`/${API_VERSION}/partners/:partnerId/staff`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    const staff = await platform.partners.staff(partnerId as PartnerId, context.userId as UserId);
    return success(staff, { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/partners/:partnerId/staff`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    const body = request.body as Record<string, unknown>;
    const member = await platform.partners.inviteStaff(
      partnerId as PartnerId,
      context.userId as UserId,
      { userId: String(body.userId ?? '') as UserId, role: body.role as 'admin' | 'member' },
    );
    return reply.status(201).send(success(member, { requestId: context.requestId }));
  });

  app.delete(`/${API_VERSION}/partners/:partnerId/staff/:staffId`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, staffId } = request.params as { partnerId: string; staffId: string };
    await actingAs(context, () =>
      platform.partners.removeStaff(partnerId as PartnerId, context.userId as UserId, staffId),
    );
    return success({ id: staffId, removed: true }, { requestId: context.requestId });
  });

  app.get(`/${API_VERSION}/partners/:partnerId/stores`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    const links = await platform.partners.stores(partnerId as PartnerId, context.userId as UserId);
    return success(
      links.map(({ link, storeName, storeHandle }) => ({
        id: link.id,
        storeId: link.storeId,
        storeName,
        storeHandle,
        status: link.status,
        accessLevel: link.accessLevel,
        permissions: link.permissions,
        createdByPartner: link.createdByPartner,
        // Approved, and not since taken back by a pause or by a new limit.
        confirmed: link.createdByPartner || Boolean(link.confirmedAt),
        requestedAt: link.requestedAt.toISOString(),
        decidedAt: link.decidedAt?.toISOString() ?? null,
        revokedReason: link.revokedReason,
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/partners/:partnerId/stores`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    const body = request.body as Record<string, unknown>;
    const link = await platform.partners.requestStoreAccess(
      partnerId as PartnerId,
      context.userId as UserId,
      {
        /**
         * Either identifier. The service resolves and validates; passing both
         * through untouched keeps that decision in one place rather than
         * splitting it between the transport and the service.
         */
        storeId: body.storeId ? (String(body.storeId) as StoreId) : undefined,
        storeHandle: body.storeHandle ? String(body.storeHandle) : undefined,
        accessLevel: (body.accessLevel as 'full' | 'limited') ?? 'limited',
        permissions: Array.isArray(body.permissions) ? (body.permissions as string[]) : [],
      },
    );
    return reply.status(201).send(
      success({ id: link.id, status: link.status }, { requestId: context.requestId }),
    );
  });

  /** What may be asked of a store, in the words of the modules this install has. */
  app.get(`/${API_VERSION}/partners/:partnerId/requestable-permissions`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);
    const askable = new Set(platform.partners.requestable());
    return success(
      platform.registry.permissions()
        .filter(({ item }) => askable.has(item.key))
        .map(({ item }) => ({ key: item.key, label: item.label, description: item.description ?? '' })),
      { requestId: context.requestId },
    );
  });

  /** One store on this organization's list. Where it is and whom to write to are said only of its own. */
  app.get(`/${API_VERSION}/partners/:partnerId/stores/:storeId`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, storeId } = request.params as { partnerId: string; storeId: string };
    const store = await platform.partners.store(partnerId as PartnerId, context.userId as UserId, storeId as StoreId);
    if (!store) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No such store.')], { requestId: context.requestId }),
      );
    }
    const { link } = store;
    const own = link.createdByPartner;
    const may = await platform.partners.partnerAccessTo(context.userId as UserId, storeId as StoreId);
    const mine = (await platform.storesFor(String(context.userId))).some(({ id }) => id === storeId);
    const theirs = link.status === 'active' && (own || Boolean(link.confirmedAt));
    const [apps, installed] = await Promise.all([
      platform.apps.appsForPartner(partnerId),
      theirs ? platform.appRegistry.appsInstalledOn(storeId as StoreId) : ([] as readonly string[]),
    ]);
    return success(
      {
        storeId,
        name: store.name,
        handle: store.handle,
        type: store.type,
        address: platform.storefrontOriginOf(store.handle),
        country: own ? store.country : null,
        email: own ? store.email : null,
        createdAt: own ? store.createdAt.toISOString() : null,
        createdByPartner: own,
        status: link.status,
        confirmed: own || Boolean(link.confirmedAt),
        permissions: link.permissions,
        requestedAt: link.requestedAt.toISOString(),
        decidedAt: link.decidedAt?.toISOString() ?? null,
        /** Whether this person, not just their organization, has a way in. */
        mayEnter: mine || may?.partnerId === partnerId,
        apps: apps.filter(({ id }) => installed.includes(id)).map(({ id, name }) => ({ id, name })),
      },
      { requestId: context.requestId },
    );
  });

  /** Takes a question back, or gives up what a client allowed. */
  app.delete(`/${API_VERSION}/partners/:partnerId/stores/:storeId/access`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, storeId } = request.params as { partnerId: string; storeId: string };
    await platform.partners.leaveStore(partnerId as PartnerId, context.userId as UserId, storeId as StoreId);
    return success({ storeId, left: true }, { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/partners/:partnerId/stores/:storeId/transfer`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, storeId } = request.params as { partnerId: string; storeId: string };
    const link = await platform.partners.transferStore(
      partnerId as PartnerId,
      context.userId as UserId,
      storeId as StoreId,
    );
    return success({ id: link.id, status: link.status }, { requestId: context.requestId });
  });

  // --- OAuth, and the partner's app registry ---------------------------------
  //
  // The token endpoint is the only route on the platform that is authenticated
  // by a client secret rather than a session, because the caller is a server
  // somewhere else with no browser and no cookie. It is deliberately the ONLY
  // one: every other app request arrives as a bearer token, which `contextFor`
  // turns back into an ordinary caller with permissions.

  app.get(`/${API_VERSION}/oauth/authorize`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.storeId === null) {
      return reply.status(400).send(
        failure(
          [apiError('validation_failed', 'No store selected', 'Choose a store before installing an app.')],
          { requestId: context.requestId },
        ),
      );
    }

    const query = new URL(request.url, 'http://internal').searchParams;
    const preview = await platform.apps.beginAuthorization({
      clientId: query.get('client_id') ?? '',
      redirectUri: query.get('redirect_uri') ?? '',
      scopes: (query.get('scope') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      storeId: context.storeId,
      userId: context.userId as string,
    });

    // Describes the consent, and grants nothing. Opening a link is not consent.
    return success(
      {
        app: {
          id: preview.app.id,
          name: preview.app.name,
          handle: preview.app.handle,
          appUrl: preview.app.appUrl,
        },
        scopes: preview.scopes,
        alreadyInstalled: preview.alreadyInstalled,
        rightsMissing: preview.rightsMissing,
        // Echoed straight back so the consent screen can hand them to the POST
        // without having to parse the query string a second time.
        redirectUri: query.get('redirect_uri') ?? '',
        state: query.get('state'),
        codeChallenge: query.get('code_challenge'),
        codeChallengeMethod: query.get('code_challenge_method'),
      },
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/oauth/authorize`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.storeId === null) {
      return reply.status(400).send(
        failure(
          [apiError('validation_failed', 'No store selected', 'Choose a store before installing an app.')],
          { requestId: context.requestId },
        ),
      );
    }

    // The merchant's own permission. Installing software that can read the
    // customer list is not something every staff account should be able to do.
    await platform.access.assert({
      context,
      permission: 'store.apps.manage',
      moduleId: 'apps',
    });

    const body = request.body as Record<string, unknown>;

    /**
     * Runs INSIDE the request context, unlike the read above.
     *
     * Granting consent writes store-scoped rows — the installation, and the
     * app's own webhook endpoint — and every one of those asks the ambient
     * context which store it is in. Resolving the context without entering it
     * left them with none, and the install failed with a tenant-guard error
     * that named neither the route nor the reason.
     */
    const granted = await withRequestContext(context, () =>
      platform.apps.grantAuthorization({
        clientId: String(body.clientId ?? ''),
        redirectUri: String(body.redirectUri ?? ''),
        scopes: Array.isArray(body.scopes) ? (body.scopes as string[]) : [],
        storeId: context.storeId as StoreId,
        userId: context.userId as string,
        tokenType: body.tokenType === 'online' ? 'online' : 'offline',
        state: typeof body.state === 'string' ? body.state : null,
        codeChallenge: typeof body.codeChallenge === 'string' ? body.codeChallenge : null,
        codeChallengeMethod:
          typeof body.codeChallengeMethod === 'string' ? body.codeChallengeMethod : null,
      }),
    );

    return success(granted, { requestId: context.requestId });
  });

  /**
   * The token exchange. No session — the caller is the app's own server.
   *
   * Errors here are returned, never redirected: sending an error to a URI we
   * have not verified is the same disclosure as sending a code there.
   */
  app.post(`/${API_VERSION}/oauth/token`, async (request, reply) => {
    const body = request.body as Record<string, unknown>;

    /**
     * Limited per client id, and per source address when there is none.
     *
     * The token endpoint is the one place a client SECRET is presented, so it
     * is the one place guessing one is possible. Unlimited, an attacker with a
     * client id has an offline problem made online. Keyed on the client id so
     * one noisy integrator cannot lock out everybody else's exchanges.
     */
    const limitKey = String(body.client_id ?? body.clientId ?? request.ip ?? 'unknown');
    await platform.rateLimiter.enforce(`oauth:token:${limitKey}`, {
      refillPerSecond: 1,
      capacity: 10,
    });

    const issued = await platform.apps.exchangeCode({
      clientId: String(body.client_id ?? body.clientId ?? ''),
      clientSecret: String(body.client_secret ?? body.clientSecret ?? ''),
      code: String(body.code ?? ''),
      redirectUri: String(body.redirect_uri ?? body.redirectUri ?? ''),
      codeVerifier:
        typeof (body.code_verifier ?? body.codeVerifier) === 'string'
          ? String(body.code_verifier ?? body.codeVerifier)
          : null,
    });

    return reply.send({
      access_token: issued.accessToken,
      token_type: 'Bearer',
      scope: issued.scopes.join(','),
      expires_at: issued.expiresAt?.toISOString() ?? null,
    });
  });

  /** Every scope any installed module exposes, for the app registration form. */
  app.get(`/${API_VERSION}/oauth/scopes`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    return success(platform.scopeCatalog(), { requestId: context.requestId });
  });

  /**
   * What the partner top bar finds.
   *
   * The rules and the reading live in `PartnerSearchService`; this is the five
   * lines of transport around them. No module id appears in the path because no
   * single module owns the question — a partner searching asks about their
   * stores, their apps and their catalogs at once.
   */
  /**
   * The organisation, as its own settings screen reads it.
   *
   * `organizationPaths` has contracted these URLs since the reference map was
   * written with nothing behind them — the scope the reference calls
   * first-class had no screen at all.
   *
   * It serves the CALLER'S organisation, taken from the session, rather than an
   * id in the path. An organisation is not a tenant a caller may name: there is
   * exactly one they belong to, the session already knows which, and accepting
   * an id here would be a lookup somebody could walk.
   */
  app.get(`/${API_VERSION}/auth/organization`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    if (context.organizationId === null) {
      return reply.status(404).send(
        failure(
          [apiError('not_found', 'Not found', 'This session does not belong to an organisation.')],
          { requestId: context.requestId },
        ),
      );
    }

    // Every store, legal entity and head count: not for somebody who runs one store.
    await platform.access.assert({ context, permission: 'organization.read', moduleId: 'auth' });

    const profile = await platform.organizations.profile(context.organizationId);
    if (!profile) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No such organisation.')], {
          requestId: context.requestId,
        }),
      );
    }

    return success(profile, { requestId: context.requestId });
  });

  /**
   * Renaming the organisation.
   *
   * Guarded by `organization.manage`, which the permission catalogue has
   * declared since it was written. Optimistic on the version, like every other
   * write here: a rename that lost a race is refused rather than quietly
   * overwriting whoever won it.
   */
  app.patch(`/${API_VERSION}/auth/organization`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    if (context.organizationId === null) {
      return reply.status(404).send(
        failure(
          [apiError('not_found', 'Not found', 'This session does not belong to an organisation.')],
          { requestId: context.requestId },
        ),
      );
    }

    await platform.access.assert({
      context,
      permission: 'organization.manage',
      moduleId: 'auth',
    });

    const body = request.body as Record<string, unknown>;
    const name = String(body.name ?? '').trim();
    if (name === '') {
      return reply.status(422).send(
        failure(
          [
            apiError(
              'validation_failed',
              'Refused',
              'An organisation needs a name — it is what staff see above every store.',
              'name',
            ),
          ],
          { requestId: context.requestId },
        ),
      );
    }

    const renamed = await platform.organizations.rename(
      context.organizationId,
      name,
      Number(body.version ?? -1),
    );
    if (!renamed) {
      return reply.status(409).send(
        failure(
          [
            apiError(
              'conflict',
              'Modified by someone else',
              'This organisation changed while you were editing it. Reload and try again.',
            ),
          ],
          { requestId: context.requestId },
        ),
      );
    }

    const profile = await platform.organizations.profile(context.organizationId);
    return success(profile, { requestId: context.requestId });
  });

  /**
   * Whoever may see, or change, who works here.
   *
   * Two permissions open it: managing the organisation's users, and managing
   * the staff of the store this session is in. This is only the door. WHICH
   * people, stores and roles is decided against stored seats, per store, by
   * `StaffAccessService`, and never from what the session says it holds.
   */
  const requireStaffAccess = async (
    request: FastifyRequest,
    reply: FastifyReply,
    organizationPermission: 'organization.users.read' | 'organization.users.manage',
  ): Promise<(RequestContext & { organizationId: OrganizationId; userId: UserId }) | null> => {
    const context = await requireUser(request, reply);
    if (!context) return null;
    if (context.organizationId === null || context.userId === null) {
      reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
          requestId: context.requestId,
        }),
      );
      return null;
    }
    await platform.access.assert({
      context,
      permission: context.permissions.includes(organizationPermission)
        ? organizationPermission
        : 'store.staff.manage',
      moduleId: 'auth',
    });
    return context as RequestContext & { organizationId: OrganizationId; userId: UserId };
  };

  const storeIdsIn = (request: FastifyRequest, key: 'storeIds' | 'leaveStoreIds'): string[] => {
    const ids = ((request.body ?? {}) as Record<string, unknown>)[key];
    return Array.isArray(ids) ? ids.map(String) : [];
  };
  /** What the dialog showed when it was opened, when it says so. */
  const accessSeen = (request: FastifyRequest) => {
    const { seen } = (request.body ?? {}) as { seen?: { storeIds?: unknown; wholeOrganization?: unknown } };
    return seen && Array.isArray(seen.storeIds)
      ? { storeIds: seen.storeIds.map(String), wholeOrganization: seen.wholeOrganization === true }
      : undefined;
  };
  /** Which role, and where. Read strictly: only `true` is the whole organisation. */
  const accessChoice = (request: FastifyRequest) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    return {
      roleId: String(body.roleId ?? ''),
      storeIds: storeIdsIn(request, 'storeIds'),
      wholeOrganization: body.wholeOrganization === true,
    };
  };

  /** Everybody who works here, who has been invited, and what the reader may hand out. */
  app.get(`/${API_VERSION}/auth/organization/users`, async (request, reply) => {
    const context = await requireStaffAccess(request, reply, 'organization.users.read');
    if (!context) return reply;
    return success(await platform.staffAccess.overview(context.organizationId, context.userId), {
      requestId: context.requestId,
    });
  });

  app.post(`/${API_VERSION}/auth/organization/invitations`, async (request, reply) => {
    const context = await requireStaffAccess(request, reply, 'organization.users.manage');
    if (!context) return reply;
    const invited = await actingAs(context, () =>
      platform.invitations.invite({
        organizationId: context.organizationId,
        invitedBy: context.userId,
        email: String((request.body as { email?: unknown } | null)?.email ?? ''),
        choice: accessChoice(request),
      }),
    );
    return reply.status(201).send(success(invited, { requestId: context.requestId }));
  });

  app.post(
    `/${API_VERSION}/auth/organization/invitations/:membershipId/revoke`,
    async (request, reply) => {
      const context = await requireStaffAccess(request, reply, 'organization.users.manage');
      if (!context) return reply;
      await actingAs(context, () =>
        platform.invitations.revoke({
          organizationId: context.organizationId,
          actorId: context.userId,
          membershipId: (request.params as { membershipId: string }).membershipId,
        }),
      );
      return success({ revoked: true }, { requestId: context.requestId });
    },
  );

  // The one whose email came back, to the corrected address.
  app.post(
    `/${API_VERSION}/auth/organization/invitations/:membershipId/resend`,
    async (request, reply) => {
      const context = await requireStaffAccess(request, reply, 'organization.users.manage');
      if (!context) return reply;
      const invited = await actingAs(context, () =>
        platform.invitations.resend({
          organizationId: context.organizationId,
          invitedBy: context.userId,
          membershipId: (request.params as { membershipId: string }).membershipId,
          email: String((request.body as { email?: unknown } | null)?.email ?? ''),
        }),
      );
      return reply.status(201).send(success(invited, { requestId: context.requestId }));
    },
  );

  /**
   * Roles an organisation writes for itself, and what may go in one.
   *
   * The grantable list is served alongside, because a permission chooser is
   * useless without it — and it is filtered to what a merchant's role may carry
   * before it leaves the building, so the screen cannot offer more than the
   * server would accept.
   */
  app.get(`/${API_VERSION}/auth/organization/roles`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.organizationId === null) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
          requestId: context.requestId,
        }),
      );
    }

    await platform.access.assert({
      context,
      permission: 'organization.users.read',
      moduleId: 'auth',
    });

    return success(
      {
        roles: await platform.roles.list(context.organizationId),
        grantable: await platform.roles.grantable(context.organizationId),
        /**
         * What the CALLER may add to a role. The screen disables what they cannot grant
         * rather than letting them tick it and be refused — the server refuses
         * it either way.
         */
        holding: await platform.roles.mayAdd(context.organizationId, {
          actorId: context.userId as string,
          actingPermissions: context.permissions,
        }),
      },
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/auth/organization/roles`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.organizationId === null) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
          requestId: context.requestId,
        }),
      );
    }

    await platform.access.assert({
      context,
      permission: 'organization.users.manage',
      moduleId: 'auth',
    });

    const body = request.body as Record<string, unknown>;
    const { organizationId } = context;
    const created = await actingAs(context, () =>
      platform.roles.create({
        organizationId,
        name: String(body.name ?? ''),
        description: body.description === undefined ? null : String(body.description),
        permissions: Array.isArray(body.permissions) ? body.permissions.map(String) : [],
        actorId: context.userId as string,
        actingPermissions: context.permissions,
      }),
    );

    return reply.status(201).send(success(created, { requestId: context.requestId }));
  });

  app.post(`/${API_VERSION}/auth/organization/roles/:roleId`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.organizationId === null) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
          requestId: context.requestId,
        }),
      );
    }

    await platform.access.assert({
      context,
      permission: 'organization.users.manage',
      moduleId: 'auth',
    });

    const { roleId } = request.params as { roleId: string };
    const body = request.body as Record<string, unknown>;
    const { organizationId } = context;
    await actingAs(context, () =>
      platform.roles.update({
        organizationId,
        roleId,
        name: String(body.name ?? ''),
        ...(body.description === undefined ? {} : { description: String(body.description) }),
        permissions: Array.isArray(body.permissions) ? body.permissions.map(String) : [],
        // The same ceiling as creating one, and it is not this store's: people may
        // hold the role in others, or in the whole organisation.
        actorId: context.userId as string,
        actingPermissions: context.permissions,
      }),
    );

    return success({ roles: await platform.roles.list(context.organizationId) }, {
      requestId: context.requestId,
    });
  });

  app.post(`/${API_VERSION}/auth/organization/roles/:roleId/delete`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.organizationId === null) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
          requestId: context.requestId,
        }),
      );
    }

    await platform.access.assert({
      context,
      permission: 'organization.users.manage',
      moduleId: 'auth',
    });

    const { roleId } = request.params as { roleId: string };
    const { organizationId } = context;
    await actingAs(context, () =>
      platform.roles.remove(organizationId, roleId, {
        actorId: context.userId as string,
        actingPermissions: context.permissions,
      }),
    );
    return success({ roles: await platform.roles.list(context.organizationId) }, {
      requestId: context.requestId,
    });
  });

  /** Giving a colleague a role in the chosen stores, or changing the one they have. */
  app.post(`/${API_VERSION}/auth/organization/members/:userId/access`, async (request, reply) => {
    const context = await requireStaffAccess(request, reply, 'organization.users.manage');
    if (!context) return reply;
    await actingAs(context, () =>
      platform.staffAccess.setAccess({
        organizationId: context.organizationId,
        actorId: context.userId,
        userId: (request.params as { userId: string }).userId,
        choice: accessChoice(request),
        leaveStoreIds: storeIdsIn(request, 'leaveStoreIds'),
        seen: accessSeen(request),
      }),
    );
    return success({ changed: true }, { requestId: context.requestId });
  });

  /**
   * Taking one store away from a colleague, or every store.
   *
   * POSTs to their own paths rather than a DELETE on the membership: what
   * happens is larger than deleting a row. The role goes, and every session the
   * person has in that store ends.
   */
  app.post(
    `/${API_VERSION}/auth/organization/members/:userId/stores/:storeId/remove`,
    async (request, reply) => {
      const context = await requireStaffAccess(request, reply, 'organization.users.manage');
      if (!context) return reply;
      const { userId, storeId } = request.params as { userId: string; storeId: string };
      const removed = await actingAs(context, () =>
        platform.staffAccess.removeFromStore({
          organizationId: context.organizationId,
          actorId: context.userId,
          userId,
          storeId,
        }),
      );
      return success(removed, { requestId: context.requestId });
    },
  );

  app.post(`/${API_VERSION}/auth/organization/members/:userId/remove`, async (request, reply) => {
    const context = await requireStaffAccess(request, reply, 'organization.users.manage');
    if (!context) return reply;
    const removed = await actingAs(context, () =>
      platform.staffAccess.remove({
        organizationId: context.organizationId,
        actorId: context.userId,
        userId: (request.params as { userId: string }).userId,
      }),
    );
    return success(removed, { requestId: context.requestId });
  });

  /** Out of every store of this organisation, on every device. What they may do stays. */
  app.post(`/${API_VERSION}/auth/organization/members/:userId/end-sessions`, async (request, reply) => {
    const context = await requireStaffAccess(request, reply, 'organization.users.manage');
    if (!context) return reply;
    const ended = await actingAs(context, () =>
      platform.staffAccess.endSessions({
        organizationId: context.organizationId,
        actorId: context.userId,
        userId: (request.params as { userId: string }).userId,
      }),
    );
    return success(ended, { requestId: context.requestId });
  });

  /** The letter "Forgot password" sends, to the person's own address. Whoever asks sees nothing of it. */
  app.post(`/${API_VERSION}/auth/organization/members/:userId/password-letter`, async (request, reply) => {
    const context = await requireStaffAccess(request, reply, 'organization.users.manage');
    if (!context) return reply;
    const email = await actingAs(context, () =>
      platform.staffAccess.addressOf({
        organizationId: context.organizationId,
        actorId: context.userId,
        userId: (request.params as { userId: string }).userId,
      }),
    );
    await platform.verification.admitPasswordReset(email);
    await platform.verification.requestPasswordReset(email);
    return success({ sent: true }, { requestId: context.requestId });
  });

  /** What this organisation asks of whoever comes in: declared in auth, judged there. */
  for (const route of organizationSecurityRoutes(platform.organizationSecurity)) {
    app.route({
      method: route.method,
      url: `/${API_VERSION}/auth/organization${route.path}`,
      handler: async (request, reply) => {
        const context = await requireUser(request, reply);
        if (!context) return reply;
        if (context.organizationId === null || context.userId === null) {
          return reply.status(404).send(
            failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
              requestId: context.requestId,
            }),
          );
        }
        await platform.access.assert({
          context,
          permission: route.permissions.find((key) => context.permissions.includes(key)) ?? route.permissions[0]!,
          moduleId: 'auth',
        });
        const query = new URL(request.url, 'http://internal').searchParams;
        // The page was one organisation's, and another tab has opened a store of another since.
        const meant = query.get('organization');
        if (meant !== null && meant !== context.organizationId) {
          throw Object.assign(new Error('Another organization is open now.'), {
            status: 409, code: 'conflict', reason: 'orgSecurity.error.otherOrganization',
          });
        }
        const { data, subject } = await actingAs(context, () =>
          route.handle({
            actor: securityActor(
              context as RequestContext & { organizationId: OrganizationId; userId: UserId },
              request.ip ?? null,
              known.get(request)?.arrival.secondStep ?? 'off',
            ),
            params: (request.params ?? {}) as Record<string, string>,
            body: (request.body ?? {}) as Record<string, unknown>,
            query,
          }),
        );
        if (subject) subjects.set(request, subject);
        return success(data, { requestId: context.requestId });
      },
    });
  }

  /**
   * Accepting one.
   *
   * Deliberately NOT behind a session. The person accepting has, by definition,
   * no seat yet — requiring them to sign in first would mean the link only works
   * for somebody who already has what the link is offering. The token is the
   * credential, it is single-use, and it expires.
   */
  app.post(`/${API_VERSION}/auth/invitations/accept`, async (request, reply) => {
    const body = request.body as Record<string, unknown>;
    const text = (key: string) => (body[key] === undefined ? undefined : String(body[key]));
    const accepted = await platform.invitations.accept({
      token: String(body.token ?? ''),
      password: text('password'),
      firstName: text('firstName'),
      lastName: text('lastName'),
      locale: text('locale'),
      choice: addressChoice(body.choice),
    });
    return reply.status(200).send(success(accepted, { requestId: 'req-invite' }));
  });

  /**
   * What an invitation link is, without spending it.
   *
   * The landing page needs to know whether to ask for a password before it
   * consumes anything — accepting on sight would burn the token to render a
   * form, and somebody who closed the tab would come back to "already used"
   * holding an account they cannot sign into.
   */
  app.get(`/${API_VERSION}/auth/invitations/preview`, async (request, reply) => {
    const token = String((request.query as Record<string, unknown>).token ?? '');
    const preview = await platform.invitations.preview(token);
    return reply.status(200).send(success(preview, { requestId: 'req-invite' }));
  });

  /**
   * Adding a legal entity.
   *
   * `organization.entities.manage` — its own permission, and a restricted one,
   * because the company that invoices a customer is not something a member who
   * can rename the organisation should also be able to invent.
   */
  app.post(`/${API_VERSION}/auth/organization/entities`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.organizationId === null) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
          requestId: context.requestId,
        }),
      );
    }

    await platform.access.assert({
      context,
      permission: 'organization.entities.manage',
      moduleId: 'auth',
    });

    const body = request.body as Record<string, unknown>;
    const text = (value: unknown) => {
      if (value === undefined || value === null) return null;
      const trimmed = String(value).trim();
      return trimmed === '' ? null : trimmed;
    };

    const draft = {
      id: randomUUID(),
      name: String(body.name ?? '').trim(),
      countryCode: String(body.countryCode ?? '').trim().toUpperCase(),
      companyType: text(body.companyType),
      taxRegistrationId: text(body.taxRegistrationId),
    };

    assertBusinessEntityValid(draft);
    await platform.organizations.addEntity(context.organizationId, draft);

    const profile = await platform.organizations.profile(context.organizationId);
    return reply.status(201).send(success(profile, { requestId: context.requestId }));
  });

  /**
   * Archiving or restoring one.
   *
   * Refused while a store still trades as it: the assignment would be left
   * pointing at a company the organisation says it no longer uses, and the
   * store would keep invoicing under it regardless. Naming the count is what
   * lets the operator go and fix the stores first.
   */
  app.post(`/${API_VERSION}/auth/organization/entities/:entityId/archive`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    if (context.organizationId === null) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No organisation on this session.')], {
          requestId: context.requestId,
        }),
      );
    }

    await platform.access.assert({
      context,
      permission: 'organization.entities.manage',
      moduleId: 'auth',
    });

    const { entityId } = request.params as { entityId: string };
    const archived = (request.body as Record<string, unknown>).archived !== false;

    if (archived) {
      const inUse = await platform.organizations.storesUsingEntity(context.organizationId, entityId);
      if (inUse > 0) {
        return reply.status(422).send(
          failure(
            [
              apiError(
                'validation_failed',
                'Refused',
                `${inUse} ${inUse === 1 ? 'store trades' : 'stores trade'} as this entity. ` +
                  'Move them to another one first.',
              ),
            ],
            { requestId: context.requestId },
          ),
        );
      }
    }

    const changed = await platform.organizations.setEntityArchived(
      context.organizationId,
      entityId,
      archived,
    );
    if (!changed) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No such business entity.')], {
          requestId: context.requestId,
        }),
      );
    }

    const profile = await platform.organizations.profile(context.organizationId);
    return success(profile, { requestId: context.requestId });
  });

  /** Which modules the partner area has. Any seat: it says what exists, not what they may do. */
  app.get(`/${API_VERSION}/partners/:partnerId/module-access`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);
    return success(
      await partnerModuleAccess(platform.registry, (id) => platform.moduleState.isEnabledPlatformWide(id)),
      { requestId: context.requestId },
    );
  });

  app.get(`/${API_VERSION}/partners/:partnerId/search`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    // Proves the caller works at this partner before anything is returned.
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);

    const term = String((request.query as { q?: string }).q ?? '');
    const result = await platform.partnerSearch.search(partnerId, term);

    return success(result, { requestId: context.requestId });
  });

  app.get(`/${API_VERSION}/partners/:partnerId/apps`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    // Proves the caller works at this partner before anything is returned.
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);

    const registered = await platform.apps.appsForPartner(partnerId);
    return success(
      registered.map((entry) => ({
        id: entry.id,
        name: entry.name,
        handle: entry.handle,
        status: entry.status,
        distribution: entry.distribution,
        appUrl: entry.appUrl,
        webhookUrl: entry.webhookUrl,
        redirectUris: entry.redirectUris,
        requestedScopes: entry.requestedScopes,
        clientId: entry.clientId,
        // The secret is not here, and there is no endpoint that returns it.
        version: entry.version,
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/partners/:partnerId/apps`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId } = request.params as { partnerId: string };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    const body = request.body as Record<string, unknown>;
    const { app: registered, clientSecret, webhookSecret } = await platform.apps.register({
      partnerId,
      name: String(body.name ?? ''),
      handle: String(body.handle ?? ''),
      appUrl: typeof body.appUrl === 'string' ? body.appUrl : null,
      redirectUris: Array.isArray(body.redirectUris) ? (body.redirectUris as string[]) : [],
      requestedScopes: Array.isArray(body.requestedScopes) ? (body.requestedScopes as string[]) : [],
      // Not said is not chosen: the distribution screen asks for it.
      distribution: body.distribution === 'custom' || body.distribution === 'public' ? body.distribution : undefined,
      webhookUrl: typeof body.webhookUrl === 'string' && body.webhookUrl ? body.webhookUrl : null,
    });

    return reply.status(201).send(
      success(
        {
          id: registered.id,
          name: registered.name,
          handle: registered.handle,
          clientId: registered.clientId,
          // Both shown once, here, and never again.
          clientSecret,
          webhookSecret,
          version: registered.version,
        },
        { requestId: context.requestId },
      ),
    );
  });

  /**
   * One app's API health, for the partner who owns it.
   *
   * Behind the partner seat rather than a platform permission: this is the
   * app author's own data, and making them ask an operator to see whether their
   * own integration is failing would be absurd.
   */
  /**
   * Every extension point the installed modules declare (§22.3).
   *
   * Read off the manifests rather than listed, so a module exposing a new
   * decision is offerable the day it declares one — and a point the form offers
   * that nothing calls is a function an author waits forever to see run.
   */
  app.get(`/${API_VERSION}/partners/:partnerId/apps/:appId/automation-tokens`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);

    const tokens = await platform.automation.listFor(appId, partnerId);
    return success(
      tokens.map((token) => ({
        id: token.id,
        name: token.name,
        capabilities: token.capabilities,
        lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
        expiresAt: token.expiresAt?.toISOString() ?? null,
        revokedAt: token.revokedAt?.toISOString() ?? null,
        // The secret is never here. It was shown once, at creation.
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/partners/:partnerId/apps/:appId/automation-tokens`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    const body = request.body as Record<string, unknown>;
    const { token, secret } = await actingAs(context, () =>
      platform.automation.issue({
        appId,
        partnerId,
        issuedBy: context.userId as string,
        name: String(body.name ?? ''),
        capabilities: Array.isArray(body.capabilities)
          ? (body.capabilities as never)
          : (['versions.write', 'functions.write'] as never),
        expiresAt: typeof body.expiresAt === 'string' ? new Date(body.expiresAt) : null,
      }),
    );

    return reply.status(201).send(
      success(
        { id: token.id, name: token.name, capabilities: token.capabilities, secret },
        { requestId: context.requestId },
      ),
    );
  });

  app.delete(`/${API_VERSION}/partners/:partnerId/apps/:appId/automation-tokens/:id`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId, id } = request.params as {
      partnerId: string; appId: string; id: string;
    };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    await platform.automation.revoke(id, appId, partnerId);
    return success({ id, revoked: true }, { requestId: context.requestId });
  });

  /**
   * The generated reference, for the explorer to read.
   *
   * The same document `platform docs:api` writes and CI checks, served rather
   * than re-derived — an explorer describing a different API from the reference
   * would be worse than no explorer, and the only way to guarantee it does not
   * is to have one source.
   */
  app.get(`/${API_VERSION}/platform/api-reference`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    return success(generateOpenApi(API_VERSION, ''), { requestId: context.requestId });
  });

  app.get(`/${API_VERSION}/functions/points`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    return success(
      platform.registry.all().flatMap((entry) =>
        (entry.manifest.functionPoints ?? []).map((point) => ({
          key: point.key,
          label: point.label,
          description: point.description,
          onFailure: point.onFailure,
          inputExample: point.inputExample,
          moduleId: entry.manifest.id,
        })),
      ),
      { requestId: context.requestId },
    );
  });

  app.get(`/${API_VERSION}/partners/:partnerId/apps/:appId/functions`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);

    const owned = await platform.apps.appsForPartner(partnerId);
    if (!owned.some((entry) => entry.id === appId)) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No such app.')], {
          requestId: context.requestId,
        }),
      );
    }

    const deployed = await platform.functions.forApp(appId);
    return success(
      deployed.map((entry) => ({
        id: entry.id,
        point: entry.point,
        name: entry.name,
        status: entry.status,
        disabledReason: entry.disabledReason,
        timeoutMs: entry.timeoutMs,
        memoryPages: entry.memoryPages,
        // The artefact itself is never returned — it is somebody's compiled
        // source, and a list screen has no use for megabytes of it.
        sizeBytes: Math.floor((entry.wasmBase64.length * 3) / 4),
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/partners/:partnerId/apps/:appId/functions`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    const owned = await platform.apps.appsForPartner(partnerId);
    if (!owned.some((entry) => entry.id === appId)) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No such app.')], {
          requestId: context.requestId,
        }),
      );
    }

    const body = request.body as Record<string, unknown>;
    const wasm = Buffer.from(String(body.wasmBase64 ?? ''), 'base64');

    /**
     * Refused here rather than at first run.
     *
     * `deploy` compiles the module and reads its import table before storing
     * anything, so an author learns their module wants a filesystem while they
     * are looking at the deploy screen — not weeks later inside a merchant's
     * checkout.
     */
    const deployment = await platform.functions.deploy({
      appId,
      point: String(body.point ?? ''),
      name: String(body.name ?? ''),
      wasm: new Uint8Array(wasm),
      limits: {
        ...(typeof body.timeoutMs === 'number' ? { timeoutMs: body.timeoutMs } : {}),
        ...(typeof body.memoryPages === 'number' ? { memoryPages: body.memoryPages } : {}),
      },
    });

    return reply.status(201).send(
      success({ id: deployment.id, point: deployment.point, name: deployment.name }, {
        requestId: context.requestId,
      }),
    );
  });

  app.post(`/${API_VERSION}/partners/:partnerId/apps/:appId/functions/:id/disable`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId, id } = request.params as {
      partnerId: string;
      appId: string;
      id: string;
    };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    const body = request.body as Record<string, unknown>;
    await platform.functions.disable(id, appId, String(body.reason ?? 'Disabled by the partner.'));

    return success({ id, disabled: true }, { requestId: context.requestId });
  });

  app.get(`/${API_VERSION}/partners/:partnerId/apps/:appId/versions`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);

    const versions = await platform.appVersions.list(appId, partnerId);
    return success(
      versions.map((version) => ({
        id: version.id,
        name: version.name,
        message: version.message,
        status: version.status,
        scopes: version.scopes,
        redirectUris: version.redirectUris,
        appUrl: version.appUrl,
        webhookApiVersion: version.webhookApiVersion,
        releasedAt: version.releasedAt?.toISOString() ?? null,
        createdAt: version.createdAt?.toISOString() ?? null,
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/partners/:partnerId/apps/:appId/versions`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    // Automation is already bound to one partner by its token; a person has to
    // prove their seat. Two ways in, one of which cannot be spoofed by a URL.
    if (context.actorType !== 'system') {
      await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');
    } else if (context.partnerId !== partnerId) {
      throw new AppRuleError('partnerId', 'this token belongs to another partner');
    }

    const body = request.body as Record<string, unknown>;
    const version = await platform.appVersions.draft(appId, partnerId, versionInput(body), context.userId);

    return reply.status(201).send(
      success({ id: version.id, name: version.name, status: version.status }, {
        requestId: context.requestId,
      }),
    );
  });

  app.patch(`/${API_VERSION}/partners/:partnerId/versions/:versionId`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, versionId } = request.params as { partnerId: string; versionId: string };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    const body = request.body as Record<string, unknown>;
    const version = await platform.appVersions.update(versionId, partnerId, versionInput(body));

    return success({ id: version.id, status: version.status }, { requestId: context.requestId });
  });

  app.post(`/${API_VERSION}/partners/:partnerId/versions/:versionId/release`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, versionId } = request.params as { partnerId: string; versionId: string };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    const released = await platform.appVersions.release(versionId, partnerId, context.userId);
    return success(
      { id: released.id, status: released.status, releasedAt: released.releasedAt?.toISOString() },
      { requestId: context.requestId },
    );
  });

  app.get(`/${API_VERSION}/partners/:partnerId/apps/:appId/health`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    await platform.partners.get(partnerId as PartnerId, context.userId as UserId);

    const owned = await platform.apps.appsForPartner(partnerId);
    if (!owned.some((entry) => entry.id === appId)) {
      // Same answer as a missing app: a partner should not learn other app ids
      // exist by probing this.
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No such app.')], {
          requestId: context.requestId,
        }),
      );
    }

    const days = Number((request.query as { days?: string }).days ?? 7);
    const since = new Date(Date.now() - days * 86_400_000);
    // Flushed first, so an author who just made a call sees it. Without this
    // the page is up to a minute behind and reads as broken.
    await platform.appRequestLogger.flush();

    const logs = await platform.appRegistry.logsFor(appId, since);
    const summary = summarise(logs);

    return success(
      {
        days,
        ...summary,
        headline: headline(summary),
        recent: logs.slice(0, 50).map((log) => ({
          type: log.type,
          method: log.method,
          path: log.path,
          status: log.status,
          durationMs: log.durationMs,
          deprecation: log.deprecation,
          at: log.at.toISOString(),
        })),
      },
      { requestId: context.requestId },
    );
  });

  app.patch(`/${API_VERSION}/partners/:partnerId/apps/:appId`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;

    const { partnerId, appId } = request.params as { partnerId: string; appId: string };
    await platform.partners.assertHolds(partnerId as PartnerId, context.userId as UserId, 'partner.apps.manage');

    const body = request.body as Record<string, unknown>;
    const updated = await platform.apps.updateApp(appId, partnerId, {
      name: typeof body.name === 'string' ? body.name : undefined,
      status: body.status === undefined ? undefined : String(body.status),
      appUrl: body.appUrl === undefined ? undefined : (body.appUrl as string | null),
      redirectUris: Array.isArray(body.redirectUris) ? (body.redirectUris as string[]) : undefined,
      requestedScopes: Array.isArray(body.requestedScopes)
        ? (body.requestedScopes as string[])
        : undefined,
      version: wholeVersion(body.version),
    });

    return success({ id: updated.id, version: updated.version }, { requestId: context.requestId });
  });

  // --- platform reflection (§36.1) -----------------------------------------

  app.get('/health', async () => ({ status: 'ok', version: API_VERSION }));

  /**
   * Four addresses describe how this install is built: its modules, extension
   * points, routes and permissions. They ask for the operator. A store reads its
   * own settings further down, and the published API description stays open.
   */
  app.get(`/${API_VERSION}/platform/modules`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    const meta = { requestId: context.requestId };
    return success(
      platform.registry.all().map((entry) => ({
        id: entry.manifest.id,
        version: entry.manifest.version,
        label: entry.manifest.label,
        enabled: entry.enabled,
        degradedReason: entry.degradedReason,
        capabilities: entry.manifest.capabilities,
      })),
      meta,
    );
  });

  /**
   * The hook catalogue (§4.11.1) — every extension point, and who holds it.
   *
   * Queryable for the same reason the route registry below is: a platform whose
   * extension points are discoverable only by reading its source is one where
   * every integrator guesses. It also makes the tier visible, which is the part
   * a developer most needs to know before writing anything — a partner reading
   * this sees that no key accepts partner-tier registration and that their path
   * is Functions, UI extensions, webhooks and metafields.
   */
  app.get(`/${API_VERSION}/platform/hooks`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    return success(
      platform.hooks.declared().map((declaration) => ({
        key: declaration.key,
        kind: declaration.kind,
        description: declaration.description,
        tiers: declaration.tiers ?? ['platform'],
        handlers: platform.hooks.handlersFor(declaration.key),
      })),
      { requestId: context.requestId },
    );
  });

  /** The queryable route registry (§24.2) — every route, and who owns it. */
  app.get(`/${API_VERSION}/platform/routes`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    return context ? success(platform.routes, { requestId: context.requestId }) : reply;
  });

  /** What a store has: released, switched on, and in its plan. */
  const moduleAccess = (storeId: StoreId) =>
    moduleAccessFor(
      platform.registry,
      storeId,
      async (id, moduleId) =>
        (await platform.moduleState.isEnabledForStore(id, moduleId)) &&
        (await platform.entitlements.isModuleEnabled(id, moduleId)),
    );


  /**
   * The composed admin navigation — manifests first, then hooks (**B-HOOK-001**).
   *
   * `?shell=store|partner|developer` narrows the answer to one rail. Before
   * this, the endpoint returned every module's contribution to every caller and
   * each of the three shells filtered the list in the browser — three copies of
   * one rule, and the store shell carries a comment about the day one of them
   * was missing: partner entries rendered in a merchant's admin, linking to
   * `/partners/:partnerId/…` with the placeholder never substituted.
   *
   * The narrowing is a registered `admin.menu` filter rather than an `if` here,
   * because that is the seam §4.11 exists for: a module that needs to refine
   * the menu at runtime — by store, by role, by state a manifest cannot know —
   * registers beside core's own handler instead of editing this array.
   * Omitting `shell` returns everything, so a caller written before this keeps
   * the answer it had.
   */
  app.get(`/${API_VERSION}/platform/navigation`, async (request) => {
    const context = await contextFor(request as never);
    const shell = (request.query as Record<string, string> | undefined)?.shell;

    /**
     * `permitted` answers the question the rail could only be rendered to
     * answer: can THIS seat open this entry?
     *
     * The shells already filter by permission in the browser, so the menu a
     * person sees was knowable only by being that person. That cost a real
     * defect: an Add menu shipped with four permissions no role grants and
     * rendered two of its twelve rows, with every test green, because an
     * unknown permission is indistinguishable from an ungranted one from the
     * outside (**B82-007**). Saying it here makes the difference visible to
     * support and to an app developer without a login.
     *
     * Nothing is removed. The list stays complete and each entry carries its
     * own answer, because a caller asking what the platform declares and a
     * caller asking what one seat sees are both legitimate.
     */
    const held = new Set(context.permissions);
    // A module this store does not have contributes no rows. Unlike a missing
    // permission that is removed, not annotated: there is nothing to grant.
    const available = await platform.moduleState.availableModules(context.storeId);
    const entries = platform.registry
      .navigation()
      .filter((entry) => available.has(entry.moduleId))
      .map((entry) => ({
        moduleId: entry.moduleId,
        ...entry.item,
        permitted: held.has(entry.item.permission),
      }));

    /**
     * `?handle=` adds the CORE rail — the twelve rows a merchant looks at most.
     *
     * Those are declared in the navigation model, which lived in the design
     * system until **B82-013** and so could not be read here at all: the answer
     * covered every entry a MODULE contributes and none of Home, Orders,
     * Products, Customers, Growth, Discounts, Content, Markets, Finance,
     * Analytics, Sales channels or Apps. An operator asking "what can this seat
     * see?" got the smaller half of the rail.
     *
     * A handle rather than the session's store because the model builds real
     * paths and a store id does not spell one. Absent, the answer is exactly
     * what it was before, so the admin's existing call is untouched.
     *
     * `describeNavigation` rather than `composeNavigation`: the composer REMOVES
     * what the seat cannot open, and this endpoint deliberately returns
     * everything annotated. Calling the composer here would quietly undo the
     * completeness **B82-007** was fixed to give it.
     */
    const handle = (request.query as Record<string, string> | undefined)?.handle;
    const core = handle
      ? describeNavigation(
          handle,
          held,
          context.storeId ? availableModuleIds(await moduleAccess(context.storeId)) : undefined,
        )
      : null;

    /**
     * The filter still sees the contributed ARRAY it has always seen. A handler
     * registered against `admin.menu` refines module entries; handing it a
     * different shape because a query parameter was present would break it for
     * the one caller that passes one.
     */
    const contributed = await platform.hooks.applyFilters('admin.menu', entries, {
        surface: 'admin',
        storeId: context.storeId ?? null,
        userId: context.userId ?? null,
        ...(shell ? { data: { shell } } : {}),
      });

    return success(core ? { core, contributed } : contributed, {
      requestId: context.requestId,
    });
  });

  /**
   * The permission vocabulary, and which of it this seat holds.
   *
   * Every permission any loaded module declares, plus the caller's own grants —
   * and `undeclared`, the grants held that no module declares. That last list
   * should always be empty; it is here because the inverse mistake is the one
   * that bites. A permission string that matches nothing fails CLOSED and
   * silently: no error, no log, just a control that never appears for anybody.
   * **B82-007** was exactly that, four times over, and it took a browser to see
   * it. One request now answers it.
   */
  app.get(`/${API_VERSION}/platform/permissions`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    const declared = platform.registry.permissions().map((entry) => ({
      moduleId: entry.moduleId,
      key: entry.item.key,
      label: entry.item.label,
      categories: entry.item.categories,
    }));
    const declaredKeys = new Set(declared.map((entry) => entry.key));

    return success(
      {
        declared,
        held: [...context.permissions].sort(),
        undeclared: [...context.permissions].filter((key) => !declaredKeys.has(key)).sort(),
      },
      { requestId: context.requestId },
    );
  });

  /**
   * A file's bytes.
   *
   * Deliberately OUTSIDE the versioned API and deliberately unauthenticated: a
   * media library exists so a merchant can paste a URL into a page and have a
   * shopper's browser fetch it. Requiring a session would make every uploaded
   * image invisible on the storefront, which is the whole point of the feature.
   *
   * What protects a file is that its key is unguessable — a v4 uuid leads every
   * one — and that the store id is part of the path the provider resolves
   * under, so a key from one store cannot address another's object even if
   * somebody rewrote the URL. The provider itself refuses any path that climbs
   * out of the store's own directory. What the bytes may do once they arrive is
   * decided by the headers they carry (`files/domain/serving.ts`).
   *
   * In production this route is what a CDN sits in front of; `STORAGE_PUBLIC_URL`
   * is how the URLs stop pointing here.
   */
  app.get('/files/:storeId/*', async (request, reply) => {
    const params = request.params as Record<string, string>;
    const answer = await platform.storage.delivery.deliver({
      storeId: params.storeId ?? '',
      key: params['*'] ?? '',
      query: new URL(request.url, 'http://internal').searchParams,
      accept: request.headers.accept,
      ifNoneMatch: request.headers['if-none-match'],
      range: request.headers.range,
    });
    return reply.status(answer.status).headers(answer.headers).send(answer.body ?? undefined);
  });

  /**
   * The API reference, built from the same declarations the routes come from.
   * Served as well as committed: an integrator asks the deployment they are
   * actually calling, not a file in a repository they cannot see.
   */
  app.get(`/${API_VERSION}/platform/openapi.json`, async (request) => {
    void request;
    return generateOpenApi(API_VERSION, PUBLIC_API_URL);
  });

  // --- platform administration ----------------------------------------------
  // The first control: a platform admin turns a module off for every store at
  // once, and no store can put it back. Deliberately NOT store-scoped — these
  // routes have no X-Store-Id and are guarded by a platform permission.

  /**
   * A platform OPERATOR, acting on every store at once.
   *
   * Three checks, and the first two are the ones that were missing. Holding the
   * permission was treated as sufficient, which meant two separate ways in:
   *
   *   - a merchant, because `platform.*` was declared in the `organization`
   *     category and the seed granted every declared permission to the store
   *     owner, so one merchant could disable a module for every store
   *   - an app, because nothing checked the actor — the same hole `requireUser`
   *     had, and no scope grants a platform permission today only by luck
   *
   * Both are closed at their source as well as here. This is the backstop, and
   * a backstop that only re-checks what the source already guarantees is not
   * one.
   */
  /**
   * An app's request budget, per app AND per store.
   *
   * Per store as well as per app because an app installed on a thousand stores
   * would otherwise share one allowance and the busiest merchant would starve
   * the rest. A person's requests are not limited here: a merchant clicking
   * around their own admin is self-limiting, and a runaway integration is what
   * this exists for.
   *
   * A function rather than two copies because there are two ways into the data
   * — module controllers and the generic read surface — and I put this on the
   * controller loop alone first. Eighty concurrent calls sailed through, because
   * every list endpoint a merchant's data actually lives behind is on the other
   * one. A limit that covers half the API is not a limit.
   */
  /**
   * The refusal a CI token gets on any store-scoped route.
   *
   * Returned as a body rather than thrown, so both callers can send it. There
   * are two ways into store data — the controller loop and the generic read
   * surface — and I have now been caught twice putting a cross-cutting concern
   * on only one of them.
   */
  const automationRefusal = (context: RequestContext) =>
    context.actorType === 'system' && context.partnerId
      ? failure(
          [
            apiError(
              'forbidden',
              'Not available to automation',
              'An automation token can deploy versions and functions. It cannot read store ' +
                'data, and there is no capability that would let it.',
            ),
          ],
          { requestId: context.requestId },
        )
      : null;

  /**
   * A missing permission, in a form a screen can translate (**B77-001**).
   *
   * The platform guard sent `This action needs "…"` and the access evaluator
   * sent `No assigned role grants "…"` — two English sentences for one fact,
   * neither with a key. They share `access.denied.permissionMissing` now: what
   * a person needs to know is which permission is missing, and that is the
   * PARAM. The identifier travels because a merchant can quote it to whoever
   * administers their roles; the sentence around it is the catalogue's
   * (**B58-005**).
   */
  const permissionRefusal = (permission: string) =>
    apiError(
      'forbidden',
      'Access denied',
      denialDetail('access.denied.permissionMissing', { permission }),
      undefined,
      'access.denied.permissionMissing',
      { permission },
    );

  const enforceAppBudget = async (context: RequestContext, moduleId: string) => {
    if (context.actorType !== 'app') return;
    await platform.rateLimiter.enforce(
      `app:${context.appId}:${moduleId}:${context.storeId}`,
      { refillPerSecond: 4, capacity: 40 },
    );
  };

  const platformGuard = async (
    request: { headers: Record<string, unknown>; id: string },
    reply: { status(code: number): { send(body: unknown): unknown } },
    permission: string,
  ) => {
    // Not `contextFor`: no organization's rule keeps an operator from the platform.
    const context = await arrivalFor(request);

    if (context.actorType === 'app') {
      reply.status(403).send(
        failure(
          [
            apiError(
              'forbidden',
              'Not available to apps',
              'Platform administration acts on every store. No app token can reach it.',
            ),
          ],
          { requestId: context.requestId },
        ),
      );
      return null;
    }

    if (context.accessType !== 'platform') {
      // Deliberately the same answer as a missing permission: telling a merchant
      // that the endpoint exists and they are the wrong KIND of caller is more
      // than they need, and maps the operator surface for anyone probing it.
      reply.status(403).send(
        failure([permissionRefusal(permission)], { requestId: context.requestId }),
      );
      return null;
    }

    if (!context.permissions.includes(permission)) {
      reply.status(403).send(
        failure([permissionRefusal(permission)], { requestId: context.requestId }),
      );
      return null;
    }
    return context;
  };

  /**
   * The review queue: apps asking for a restricted scope nobody has answered on.
   *
   * Behind `platformGuard`, so a merchant and an app are both refused whatever
   * they hold. Reviewing an app is a decision about every store at once.
   */
  /**
   * An app removing itself.
   *
   * Not on the module controller surface, because that authorises by store
   * PERMISSION and no app scope grants one that would fit. Inventing a scope so
   * an app could delete its own row would be vocabulary for its own sake.
   *
   * The authority here is the token itself: it names one app and one store, so
   * an app can only ever remove its own install from the store it was issued
   * for. A person reaching this is refused and pointed at the merchant's
   * endpoint, which names the app rather than inferring it.
   *
   * It exists because a customer cancelling a subscription should not have to
   * ask their merchant to tidy up afterwards.
   */
  /**
   * An app asking a merchant to pay, and recording what they used.
   *
   * Authorised by the token rather than a store permission: it names one app
   * and one store, so an app can only ever raise a charge against the store it
   * was installed on. Asking is not taking — the charge is `pending` and worth
   * nothing until the merchant approves it on their own screen.
   */
  const appBilling = async (
    request: FastifyRequest,
    reply: FastifyReply,
    run: (appId: string, storeId: StoreId) => Promise<unknown>,
  ) => {
    const context = await contextFor(request as never);
    if (context.actorType !== 'app' || !context.appId || context.storeId === null) {
      return reply.status(403).send(
        failure(
          [apiError('forbidden', 'For apps only', 'Only an installed app can raise a charge.')],
          { requestId: context.requestId },
        ),
      );
    }

    await platform.access.assertModule('apps', context.storeId);
    await platform.access.assertModule('billing', context.storeId);

    const payload = await withRequestContext(context, () =>
      run(context.appId as string, context.storeId as StoreId),
    );
    return success(payload, { requestId: context.requestId });
  };

  app.post(`/${API_VERSION}/billing/charges`, async (request, reply) =>
    appBilling(request, reply, async (appId, storeId) => {
      const body = request.body as Record<string, unknown>;
      const priceIn = (body.price ?? {}) as Record<string, unknown>;
      const price = moneyFromDecimalString(
        String(priceIn.amount ?? '0'),
        String(priceIn.currency ?? 'USD'),
      );
      const capIn = body.cappedAmount as Record<string, unknown> | undefined;

      const charge = await platform.billing.create({
        appId,
        storeId,
        kind: (body.kind as 'recurring' | 'usage' | 'one_time') ?? 'recurring',
        name: String(body.name ?? ''),
        price,
        interval: (body.interval as 'every_30_days' | 'annual' | null) ?? null,
        cappedAmount: capIn
          ? moneyFromDecimalString(
              String(capIn.amount ?? '0'),
              String(capIn.currency ?? price.currency),
            )
          : null,
        trialDays: Number(body.trialDays ?? 0),
        isTest: body.isTest === true,
      });

      return { id: charge.id, name: charge.name, status: charge.status };
    }),
  );

  app.post(`/${API_VERSION}/billing/charges/:id/usage`, async (request, reply) =>
    appBilling(request, reply, async (appId) => {
      const body = request.body as Record<string, unknown>;
      const amountIn = (body.amount ?? {}) as Record<string, unknown>;
      const { id } = request.params as { id: string };

      const charge = await platform.billing.recordUsage(
        id,
        appId,
        moneyFromDecimalString(String(amountIn.amount ?? '0'), String(amountIn.currency ?? 'USD')),
      );

      return {
        id: charge.id,
        balanceUsed: toDecimalString(charge.balanceUsed),
        currency: charge.balanceUsed.currency,
      };
    }),
  );

  /**
   * What an app is told about on the store it is calling for.
   *
   * Authorised by the token, as billing is: it names one app and one store.
   * What may be asked for follows from the scopes the merchant agreed to.
   */
  const appOwnNotices = async (
    request: FastifyRequest,
    reply: FastifyReply,
    run: (appId: string, storeId: StoreId) => Promise<unknown>,
  ) => {
    const context = await contextFor(request as never);
    if (context.actorType !== 'app' || !context.appId || context.storeId === null) {
      return reply.status(403).send(
        failure(
          [apiError('forbidden', 'For apps only', 'Only an installed app can choose what it is told about.')],
          { requestId: context.requestId },
        ),
      );
    }
    await platform.access.assertModule('apps', context.storeId);
    await enforceAppBudget(context, 'platform');
    const payload = await withRequestContext(context, () =>
      run(context.appId as string, context.storeId as StoreId),
    );
    return success(payload, { requestId: context.requestId });
  };

  const OWN_WEBHOOKS = `/${API_VERSION}/apps/installations/self/webhooks`;
  app.get(OWN_WEBHOOKS, async (request, reply) =>
    appOwnNotices(request, reply, (appId, storeId) => platform.appNotices.offered(storeId, appId)),
  );
  app.post(OWN_WEBHOOKS, async (request, reply) =>
    appOwnNotices(request, reply, async (appId, storeId) => {
      const { eventType } = (request.body ?? {}) as { eventType?: unknown };
      await platform.appNotices.subscribe(storeId, appId, String(eventType ?? ''));
      return platform.appNotices.offered(storeId, appId);
    }),
  );
  app.delete(`${OWN_WEBHOOKS}/:eventType`, async (request, reply) =>
    appOwnNotices(request, reply, async (appId, storeId) => {
      await platform.appNotices.unsubscribe(storeId, appId, (request.params as { eventType: string }).eventType);
      return platform.appNotices.offered(storeId, appId);
    }),
  );

  app.delete(`/${API_VERSION}/apps/installations/self`, async (request, reply) => {
    const context = await contextFor(request as never);

    if (context.actorType !== 'app' || !context.appId || context.storeId === null) {
      return reply.status(403).send(
        failure(
          [
            apiError(
              'forbidden',
              'For apps only',
              'This endpoint removes the calling app. A person should use the store\'s own apps settings.',
            ),
          ],
          { requestId: context.requestId },
        ),
      );
    }

    await withRequestContext(context, () =>
      platform.apps.uninstall(context.appId as string, context.storeId as StoreId),
    );

    return success(
      { appId: context.appId, uninstalled: true },
      { requestId: context.requestId },
    );
  });

  /** Every app on the platform, for the operator's list. */
  /**
   * The operator's queue: campaign requests waiting on an answer.
   *
   * Behind `ads.decide`, a PLATFORM permission — a partner deciding their own
   * request would be a marketplace with no gatekeeper. Deliberately not on the
   * partner-scoped controller, which would mount it under the organisation
   * whose request is being judged.
   */
  app.get(`/${API_VERSION}/platform/ad-campaigns`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'ads.decide');
    if (!context) return reply;

    const waiting = await platform.adCampaigns.submittedForOperator();
    return success(
      waiting.map((entry) => ({
        id: entry.id,
        organizationId: entry.organizationId,
        organizationName: entry.organizationName,
        name: entry.name,
        appId: entry.appId,
        placement: entry.placement,
        startsOn: entry.startsOn?.toISOString() ?? null,
        endsOn: entry.endsOn?.toISOString() ?? null,
        note: entry.note,
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/platform/ad-campaigns/:id/decide`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'ads.decide');
    if (!context) return reply;

    const { id } = request.params as { id: string };
    const body = request.body as Record<string, unknown>;

    /**
     * The organisation comes from the ROW, not the request.
     *
     * An operator decides across partners, so there is no organisation in
     * scope; taking one from the body would let a caller name somebody else's
     * and have the service look up a campaign that is not the one they meant.
     */
    const waiting = await platform.adCampaigns.submittedForOperator();
    const found = waiting.find((entry) => entry.id === id);
    if (!found) {
      return reply.status(404).send(
        failure([apiError('not_found', 'Not found', 'No request is waiting with that id.')], {
          requestId: context.requestId,
        }),
      );
    }

    const decided = await platform.ads.decide({
      organizationId: found.organizationId,
      id,
      accept: body.accept === true,
      reason: body.reason === undefined || body.reason === null ? null : String(body.reason),
    });

    return success(
      { id: decided.id, status: decided.status, decisionReason: decided.decisionReason },
      { requestId: context.requestId },
    );
  });

  app.get(`/${API_VERSION}/platform/apps`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.apps.suspend');
    if (!context) return reply;

    const all = await platform.appRegistry.allApps();
    return success(
      all.map((entry) => ({
        id: entry.id,
        name: entry.name,
        handle: entry.handle,
        status: entry.status,
        distribution: entry.distribution,
        partnerId: entry.partnerId,
        requestedScopes: entry.requestedScopes,
        suspendedReason: entry.suspendedReason,
        installCount: entry.installCount,
      })),
      { requestId: context.requestId },
    );
  });

  app.get(`/${API_VERSION}/platform/app-reviews`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.apps.review');
    if (!context) return reply;

    const queue = await platform.appReview.queue();
    return success(
      queue.map((item) => ({
        appId: item.app.id,
        name: item.app.name,
        handle: item.app.handle,
        status: item.app.status,
        partnerId: item.app.partnerId,
        requested: item.requested.map((scope) => ({
          key: scope.key,
          label: scope.label,
          description: scope.description,
          restricted: scope.restricted,
        })),
        decisions: item.decisions,
      })),
      { requestId: context.requestId },
    );
  });

  app.post(`/${API_VERSION}/platform/app-reviews/:appId`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.apps.review');
    if (!context) return reply;

    const { appId } = request.params as { appId: string };
    const body = request.body as Record<string, unknown>;

    await platform.appReview.decide({
      appId,
      scope: String(body.scope ?? ''),
      approve: body.approve === true,
      operatorId: context.userId as string,
      reason: typeof body.reason === 'string' ? body.reason : null,
    });

    return success({ appId, scope: body.scope, approved: body.approve === true }, {
      requestId: context.requestId,
    });
  });

  app.post(`/${API_VERSION}/platform/apps/:appId/suspension`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.apps.suspend');
    if (!context) return reply;

    const { appId } = request.params as { appId: string };
    const body = request.body as Record<string, unknown>;
    const app = await platform.appSuspension.setSuspended({
      appId,
      suspend: body.suspend === true,
      reason: typeof body.reason === 'string' ? body.reason : null,
    });

    return success(
      { id: app.id, status: app.status, suspendedReason: app.suspendedReason },
      { requestId: context.requestId },
    );
  });

  /** Stores, people and partners' leads, declared by their modules and mounted behind the same guard. */
  for (const route of [
    ...platformTenancyRoutes(platform.tenancy), ...signupPolicyRoutes(platform.signupPolicy),
    ...platformLeadRoutes(platform.partnerLeads), organizationRecoveryRoute(platform.organizationSecurity),
  ]) {
    app.route({
      method: route.method,
      url: `/${API_VERSION}/platform${route.path}`,
      handler: async (request, reply) => {
        const context = await platformGuard(request as never, reply as never, route.permission);
        if (!context) return reply;
        const answer = await route.handle({
          params: (request.params ?? {}) as Record<string, string>,
          body: (request.body ?? {}) as Record<string, unknown>,
          query: new URL(request.url, 'http://internal').searchParams,
          context,
        });
        const meta = { requestId: context.requestId };
        return 'page' in answer ? paginated(answer.page, meta) : success(answer.data, meta);
      },
    });
  }

  /**
   * The scheduler's own state — what is healthy, what is failing, what gave up.
   *
   * This is the half of the `maxAttempts` fix that keeps it from being a second
   * defect. The runner now stops a job that has failed its declared number of
   * times, and a job that silently STOPS is no better than one that silently
   * retries: before this there was no way, from outside the process, to tell a
   * job that gave up at 09:03 from one that was simply not due. Each entry
   * carries the count, the ceiling it was measured against, and the error that
   * caused it, so the state answers the next question too.
   *
   * Guarded by `platform.modules.manage`, like `/platform/module-states`: a job
   * key and a database error message are an operator's business and nobody
   * else's. `platformGuard` refuses apps outright, so no installed app can read
   * the platform's internals through it.
   */
  app.get(`/${API_VERSION}/platform/jobs`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    return success(platform.jobs.states, { requestId: context.requestId });
  });

  /**
   * What became of the emails this platform sent, newest first.
   *
   * `?status=failed` answers "why did nobody get their link?". Addresses are
   * masked and the message is not here at all: it holds a working link, and an
   * operator who could read it could become whoever it was sent to.
   */
  app.get(`/${API_VERSION}/platform/mail-messages`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;

    const query = request.query as Record<string, string | undefined>;
    const status = query.status || undefined;
    if (status !== undefined && !MAIL_STATUSES.includes(status as MailStatus)) {
      return reply.status(422).send(
        failure(
          [apiError('validation_failed', 'Unknown status', `Use one of: ${MAIL_STATUSES.join(', ')}.`, 'status')],
          { requestId: context.requestId },
        ),
      );
    }
    const asked = Math.trunc(Number(query.limit));
    const limit = asked >= 1 ? Math.min(asked, 100) : 50;
    return success(
      await platform.mailMessages.recent({ status: status as MailStatus | undefined, limit }),
      { requestId: context.requestId },
    );
  });

  /**
   * Putting a dead job back in the schedule.
   *
   * The ceiling has to be recoverable without a deploy. Three consecutive
   * failures of a job that runs every minute is three minutes of a database
   * being unreachable, and a platform whose page publishing stays off until
   * somebody restarts the process has swapped "retries forever" for "stops
   * forever". This exists so the answer to a dead job is an operator action and
   * not a release.
   *
   * It also means `revive` has a caller. An escape hatch nothing can reach is
   * the same dead control as a ceiling nothing reads.
   */
  app.post(`/${API_VERSION}/platform/jobs/:key/revive`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;

    const { key } = request.params as { key: string };
    if (!platform.jobs.revive(key)) {
      // A key nothing registered is a 404 rather than a cheerful success, so a
      // typed job key does not read as a job that was brought back.
      return reply.status(404).send(
        failure(
          [apiError('not_found', 'Not found', `No job is registered under "${key}".`, 'key')],
          { requestId: context.requestId },
        ),
      );
    }

    return success(
      platform.jobs.states.find((job) => job.key === key) ?? null,
      { requestId: context.requestId },
    );
  });

  // --- module releases: off, selected stores, or public ---------------------
  const moduleReleases = new ModuleReleaseController(platform.moduleState, platform.registry);

  app.get(`/${API_VERSION}/platform/module-states`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    return success(await moduleReleases.list(), { requestId: context.requestId });
  });

  app.put(`/${API_VERSION}/platform/module-states/:moduleId`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    const { moduleId } = request.params as { moduleId: string };
    const body = (request.body ?? {}) as Record<string, unknown>;
    return success(await moduleReleases.release(moduleId, body, context.userId), {
      requestId: context.requestId,
    });
  });

  app.get(`/${API_VERSION}/platform/module-states/:moduleId/stores`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    const { moduleId } = request.params as { moduleId: string };
    const { searchParams } = new URL(request.url, 'http://internal');
    return paginated(await moduleReleases.stores(moduleId, searchParams), {
      requestId: context.requestId,
    });
  });

  app.get(`/${API_VERSION}/platform/module-states/:moduleId/history`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    const { moduleId } = request.params as { moduleId: string };
    const { searchParams } = new URL(request.url, 'http://internal');
    return paginated(await moduleReleases.history(moduleId, searchParams), {
      requestId: context.requestId,
    });
  });

  app.put(`/${API_VERSION}/platform/module-states/:moduleId/stores`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.modules.manage');
    if (!context) return reply;
    const { moduleId } = request.params as { moduleId: string };
    const body = (request.body ?? {}) as Record<string, unknown>;
    return success(await moduleReleases.changeStores(moduleId, body, context.userId), {
      requestId: context.requestId,
    });
  });

  app.put(`/${API_VERSION}/platform/settings/:key`, async (request, reply) => {
    const context = await platformGuard(request as never, reply as never, 'platform.settings.manage');
    if (!context) return reply;

    const { key } = request.params as { key: string };
    const body = request.body as Record<string, unknown>;
    await platform.settings.setForPlatform(key, body.value);
    return success(await platform.settings.get(key, null), { requestId: context.requestId });
  });

  /**
   * The guard for CORE's own store-scoped routes.
   *
   * Module endpoints do not use this — they declare a permission and the
   * registration loop applies it, with the module id taken from the controller.
   * These few are Core's, so the module is Core's, stated rather than derived.
   */
  const withStore = async <T>(
    request: { headers: Record<string, unknown>; id: string },
    reply: { status(code: number): { send(body: unknown): unknown } },
    permission: string,
    handler: (storeId: StoreId, context: RequestContext) => Promise<T>,
  ) => {
    const context = await contextFor(request);
    if (context.storeId === null) {
      if (signedOut(context)) return reply.status(401).send(notSignedIn(context));
      return reply.status(400).send(
        failure(
          [
            apiError(
              'validation_failed',
              'No store selected',
              // It said "Set the X-Store-Id header", which has not chosen the
              // store since authority moved into the session — so the one
              // instruction the platform gave here could not work.
              'This session is not scoped to a store. Choose one, or call POST /auth/switch-store.',
            ),
          ],
          { requestId: context.requestId },
        ),
      );
    }

    await platform.access.assert({ context, permission, moduleId: 'platform' });
    return withRequestContext(context, () => handler(context.storeId as StoreId, context));
  };

  // --- store-level module state and settings ---------------------------------

  app.get(`/${API_VERSION}/platform/store-modules`, async (request, reply) =>
    withStore(request as never, reply as never, 'store.settings.read', async (storeId, context) => {
      const states = await Promise.all(
        platform.registry.all().map(async (entry) => ({
          moduleId: entry.manifest.id,
          label: entry.manifest.label,
          ...availabilityForStore(await platform.moduleState.availability(storeId, entry.manifest.id)),
        })),
      );
      return success(states, { requestId: context.requestId });
    }),
  );

  app.get(`/${API_VERSION}/platform/module-access`, async (request, reply) =>
    withStore(request as never, reply as never, 'store.read', async (storeId, context) =>
      success(
        await moduleAccess(storeId),
        { requestId: context.requestId },
      ),
    ),
  );

  /** What somebody about to open a store will find in it. Asked before there is one. */
  app.get(`/${API_VERSION}/platform/new-store-modules`, async (request, reply) => {
    const context = await requireUser(request, reply);
    if (!context) return reply;
    return success(await platform.moduleState.modulesForNewStores(), {
      requestId: context.requestId,
    });
  });

  app.put(`/${API_VERSION}/platform/store-modules/:moduleId`, async (request, reply) =>
    withStore(request as never, reply as never, 'store.settings.manage', async (storeId, context) => {
      const { moduleId } = request.params as { moduleId: string };
      const body = request.body as Record<string, unknown>;
      await platform.moduleState.setStoreState(storeId, moduleId, body.enabled === true);
      return success(availabilityForStore(await platform.moduleState.availability(storeId, moduleId)), {
        requestId: context.requestId,
      });
    }),
  );

  const storeSettings = async (storeId: StoreId) =>
    settingsForStore(platform.registry.settings(), await moduleAccess(storeId));

  /** What a store may set, for its settings screen. */
  app.get(`/${API_VERSION}/platform/settings`, async (request, reply) =>
    withStore(request as never, reply as never, 'store.settings.read', async (storeId, context) =>
      success(await storeSettings(storeId), { requestId: context.requestId }),
    ),
  );

  app.get(`/${API_VERSION}/platform/effective-settings`, async (request, reply) =>
    withStore(request as never, reply as never, 'store.settings.read', async (storeId, context) => {
      const own = new Set((await storeSettings(storeId)).map((setting) => setting.key));
      // Each value carries the level that supplied it. A settings screen that
      // hides that is how somebody "changes" a value that was never theirs.
      const values = await platform.settings.all(storeId);
      return success(values.filter((value) => own.has(value.key)), { requestId: context.requestId });
    }),
  );

  app.put(`/${API_VERSION}/platform/effective-settings/:key`, async (request, reply) =>
    withStore(request as never, reply as never, 'store.settings.manage', async (storeId, context) => {
      const { key } = request.params as { key: string };
      const body = request.body as Record<string, unknown>;

      // An explicit null clears the store's choice so it inherits again, which
      // is a different act from setting it to nothing.
      if (body.value === null && body.clear === true) {
        await platform.settings.clearForStore(storeId, key);
      } else {
        await platform.settings.setForStore(storeId, key, body.value);
      }
      return success(await platform.settings.get(key, storeId), { requestId: context.requestId });
    }),
  );

  app.get(`/${API_VERSION}/platform/dashboard/:slot`, async (request, reply) =>
    withStore(request as never, reply as never, 'store.read', async (storeId, context) => {
      const { slot } = request.params as { slot: string };
      const widgets = await platform.dashboard.compose(
        slot,
        storeId,
        new Set(context.permissions),
      );
      return success(widgets, { requestId: context.requestId });
    }),
  );

  // --- outbound webhooks -----------------------------------------------------
  // Registered by the store, delivered by the platform (§31.9).

  // --- generic read surface -------------------------------------------------
  // Every REST-exposed resource gets list and get from its declaration alone.
  // Writes stay module-owned: a generic writer would be a way around the domain.

  const bindings = bindResources(platform.registry);
  const reader = new GenericReader(platform.executor, platform.dialect, platform.listRefinements);

  for (const [key, binding] of bindings) {
    const moduleId = key.split(':')[0]!;
    const base = `/${API_VERSION}/${moduleId}/${binding.resource.urlSegment}`;

    const guardStore = async (request: never, reply: { status(code: number): { send(body: unknown): unknown } }) => {
      const context = await contextFor(request);

      const refusedAutomation = automationRefusal(context);
      if (refusedAutomation) {
        reply.status(403).send(refusedAutomation);
        return null;
      }

      if (context.storeId === null && signedOut(context)) {
        reply.status(401).send(notSignedIn(context));
        return null;
      }
      if (context.storeId === null) {
        reply
          .status(400)
          .send(
            failure(
              [
                apiError(
                  'validation_failed',
                  'No store selected',
                  'This session is not scoped to a store. Choose one first.',
                ),
              ],
              { requestId: context.requestId },
            ),
          );
        return null;
      }
      return context;
    };

    const mounted = { config: { asks: binding.moduleId } };
    app.get(base, mounted, async (request, reply) => {
      const context = await guardStore(request as never, reply as never);
      if (!context) return reply;

      await enforceAppBudget(context, binding.moduleId);
      await platform.access.assert({
        context,
        permission: binding.resource.permissions.read,
        moduleId: binding.moduleId,
      });

      return withRequestContext(context, async () => {
        const query = new URL(request.url, 'http://internal').searchParams;
        const connection = await reader.list(binding, parseListQuery(query));
        return paginated(
          { ...connection, nodes: connection.nodes.map((row) => serializeRow(binding.resource, row)) },
          { requestId: context.requestId },
        );
      });
    });

    /**
     * The values this resource can be filtered by (**B28-STD-003**).
     *
     * Registered BEFORE `/:id`, because `/facets` would otherwise be read as an
     * id and answer 404 — the route table is ordered, and a literal segment
     * that collides with a parameter has to win.
     *
     * Same permission as reading the list: the values are drawn from rows the
     * caller may already read, so a separate permission would be ceremony that
     * protects nothing.
     */
    app.get(`${base}/facets`, mounted, async (request, reply) => {
      const context = await guardStore(request as never, reply as never);
      if (!context) return reply;

      await enforceAppBudget(context, binding.moduleId);
      await platform.access.assert({
        context,
        permission: binding.resource.permissions.read,
        moduleId: binding.moduleId,
      });

      return withRequestContext(context, async () =>
        success(await reader.facets(binding), { requestId: context.requestId }),
      );
    });

    app.get(`${base}/:id`, mounted, async (request, reply) => {
      const context = await guardStore(request as never, reply as never);
      if (!context) return reply;
      const { id } = request.params as { id: string };

      await enforceAppBudget(context, binding.moduleId);
      await platform.access.assert({
        context,
        permission: binding.resource.permissions.read,
        moduleId: binding.moduleId,
      });

      return withRequestContext(context, async () => {
        const row = await reader.get(binding, id);
        if (!row) {
          return reply
            .status(404)
            .send(failure([apiError('not_found', 'Not found', `No ${binding.resource.name} "${id}" in this store.`)], { requestId: context.requestId }));
        }
        return success(serializeRow(binding.resource, row), { requestId: context.requestId });
      });
    });
  }

  // --- module endpoints -----------------------------------------------------
  // Every hand-written endpoint used to live in this file, each repeating the
  // same five-line preamble: resolve context, require a store, assert the
  // permission, enter the tenant scope, wrap the result. Five lines that are
  // easy to write and easy to write wrong — and one of them WAS wrong, deriving
  // the entitlement check's module from the permission prefix, so every route
  // on the platform asked whether `catalog` was enabled.
  //
  // Modules now return route DEFINITIONS and this loop is the only place that
  // knows about HTTP. The module id comes from the controller that owns the
  // route, so it cannot be guessed at.

  /**
   * Partner-scoped module routes.
   *
   * The loop below serves modules that own a STORE's data. This one serves
   * modules that own an ORGANISATION's — catalogs today — and it exists so
   * those endpoints live in their module rather than growing here, which is
   * what `transport-is-thin` refuses and what happened the first time catalogs
   * were written.
   *
   * The preamble is the same shape and written once: prove the caller works at
   * the organisation, then check the permission against what that seat actually
   * holds. `platform.partners.get` throws if they do not, so a stranger never
   * reaches a handler.
   */
  for (const moduleController of platform.partnerControllers ?? []) {
    for (const route of moduleController.routes) {
      const url = `/${API_VERSION}/partners/:partnerId/${moduleController.moduleId}${route.path}`;

      const handler = async (request: FastifyRequest, reply: FastifyReply) => {
        const context = await requireUser(request as never, reply as never);
        if (!context) return reply;
        await platform.access.assertModule(moduleController.moduleId);

        const { partnerId } = request.params as { partnerId: string };

        /**
         * The seat, which proves membership and carries the role in one read.
         * Not on the staff list is indistinguishable from the organisation not
         * existing, on purpose — a different answer for each would let a
         * stranger discover real organisation ids.
         */
        const seats = await platform.partners.partnersFor(context.userId as UserId);
        const seat = seats.find((entry) => entry.partner.id === partnerId);
        if (!seat) {
          return reply.status(404).send(
            failure(
              [apiError('not_found', 'Not found', 'That organisation does not exist.')],
              { requestId: context.requestId },
            ),
          );
        }

        const declared = platform.registry
          .permissions()
          .filter((entry) => entry.item.categories.includes('partner'))
          .map((entry) => entry.item.key);
        const held = partnerPermissionsFor(seat.member.role, declared);

        if (!held.includes(route.permission)) {
          return reply.status(403).send(
            failure(
              [
                apiError(
                  'forbidden',
                  'Access denied',
                  `Your seat at this organisation does not grant "${route.permission}".`,
                  undefined,
                  'partner.error.roleCannot',
                ),
              ],
              { requestId: context.requestId },
            ),
          );
        }

        return withRequestContext(context, async () => {
          const payload = await route.handle({
            params: (request.params ?? {}) as Record<string, string>,
            body: (request.body ?? {}) as Record<string, unknown>,
            query: new URL(request.url, 'http://internal').searchParams,
            context,
            organizationId: partnerId,
            held,
          });

          const body = success(payload, { requestId: context.requestId });
          return route.status && route.status !== 200
            ? reply.status(route.status).send(body)
            : body;
        });
      };

      const options = {
        ...(route.bodyLimit ? { bodyLimit: route.bodyLimit } : {}),
        config: { asks: moduleController.moduleId },
      };

      switch (route.method) {
        case 'GET': app.get(url, options, handler); break;
        case 'POST': app.post(url, options, handler); break;
        case 'PATCH': app.patch(url, options, handler); break;
        case 'PUT': app.put(url, options, handler); break;
        case 'DELETE': app.delete(url, options, handler); break;
      }
    }
  }

  const largeBodies = new LargeBodies();
  const places = new WeakMap<
    FastifyRequest,
    { readonly context: RequestContext & { storeId: StoreId }; readonly leave: () => void; working: boolean }
  >();

  for (const moduleController of platform.controllers) {
    for (const route of moduleController.routes) {
      const url = `/${API_VERSION}/${moduleController.moduleId}${route.path}`;

      /** Who is asking and for which store, or null when the refusal is sent. */
      const allowed = async (request: FastifyRequest, reply: FastifyReply): Promise<(RequestContext & { storeId: StoreId }) | null> => {
        const context = await contextFor(request as never);

        /**
         * Automation is refused here with the real reason.
         *
         * It has no store by construction, so it would otherwise fall into the
         * branch below and be told to "choose a store" — sending somebody
         * debugging a CI pipeline to look for a setting that does not exist for
         * them. The same misleading-fallthrough this file had for bad tokens.
         */
        const refusedAutomation = automationRefusal(context);
        if (refusedAutomation) {
          reply.status(403).send(refusedAutomation);
          return null;
        }

        if (context.storeId === null) {
          if (signedOut(context)) reply.status(401).send(notSignedIn(context));
          else reply.status(400).send(
            failure(
              [
              apiError(
                'validation_failed',
                'No store selected',
                'This session is not scoped to a store. Choose one first.',
              ),
            ],
              { requestId: context.requestId },
            ),
          );
          return null;
        }

        await enforceAppBudget(context, moduleController.moduleId);

        // Authorisation before anything else runs, and the module is the one
        // that owns the route — so the platform kill switch, the store toggle
        // and the plan are all checked against the right module.
        await platform.access.assert({
          context,
          permission: route.permission,
          moduleId: moduleController.moduleId,
        });

        return { ...context, storeId: context.storeId as StoreId };
      };

      /**
       * A large body, asked about before any of it is read. Its place is given
       * back when the work is done, or when the connection closes before any
       * work began.
       */
      const admit = async (request: FastifyRequest, reply: FastifyReply) => {
        const weight = largeBodyWeight(route, request.headers);
        if (weight === 0) return;
        const context = await allowed(request, reply);
        if (context === null) return reply;
        const account = context.appId ?? context.userId ?? 'unknown';
        const place = { context, leave: largeBodies.enter({ account, store: context.storeId }, weight), working: false };
        const gone = () => {
          if (!place.working) place.leave();
        };
        reply.raw.once('close', gone);
        // After the place, so that waiting for one does not use up the rate.
        await platform.rateLimiter.enforce(`large-body:${account}`, rateLimitBuckets.largeBody);
        // Closed while we were still asking who it is: nobody would say so again.
        if (reply.raw.destroyed || request.raw.destroyed) gone();
        places.set(request, place);
        endIfTooSlow(request.raw);
      };

      const handler = async (request: FastifyRequest, reply: FastifyReply) => {
        const place = places.get(request);
        if (!place) return answer(request, reply, await allowed(request, reply));
        place.working = true;
        try {
          return await answer(request, reply, place.context);
        } finally {
          place.leave();
        }
      };

      const answer = async (
        request: FastifyRequest,
        reply: FastifyReply,
        context: (RequestContext & { storeId: StoreId }) | null,
      ) => {
        if (context === null) return reply;
        return withRequestContext(context, async () => {
          const payload = await route.handle({
            params: (request.params ?? {}) as Record<string, string>,
            body: (route.streams ? {} : (request.body ?? {})) as Record<string, unknown>,
            ...(route.streams ? { stream: streamedBody(request.body) } : {}),
            query: new URL(request.url, 'http://internal').searchParams,
            context,
            storeId: context.storeId,
          });

          if (payload instanceof FileResult) {
            return reply
              .type(payload.contentType)
              .header('content-disposition', `attachment; filename="${payload.filename}"`)
              .header('x-content-type-options', 'nosniff')
              .send(Readable.from(payload.pieces));
          }

          const body =
            payload instanceof PagedResult
              ? paginated(payload.connection, { requestId: context.requestId })
              : success(payload, { requestId: context.requestId });
          return route.status && route.status !== 200
            ? reply.status(route.status).send(body)
            : body;
        });
      };

      // Only a route that says it receives a file gets a larger body; the
      // rest keep Fastify's own default, which is the point of asking.
      const options = {
        ...(route.bodyLimit ? { bodyLimit: route.bodyLimit } : {}),
        config: { asks: moduleController.moduleId, ...(route.streams ? { streams: true } : {}) },
        ...(route.streams || route.bodyLimit ? { onRequest: admit } : {}),
      };

      switch (route.method) {
        case 'GET':
          app.get(url, options, handler);
          break;
        case 'POST':
          app.post(url, options, handler);
          break;
        case 'PATCH':
          app.patch(url, options, handler);
          break;
        case 'PUT':
          app.put(url, options, handler);
          break;
        case 'DELETE':
          app.delete(url, options, handler);
          break;
      }
    }
  }

  // --- error shape ----------------------------------------------------------

  app.setErrorHandler((error: unknown, request, reply) => {
    const requestId = requestIdFrom(request.headers['x-request-id'], request.id);
    const status = errorStatusOf(error);
    const name = (error as { name?: string }).name ?? 'Error';
    const message = (error as { message?: string }).message ?? 'Unknown error';

    if (isTooLongToStore(error)) {
      return reply.status(422).send(
        failure([apiError('validation_failed', 'Too long', 'One of those texts is too long to save.', undefined, 'error.tooLongToStore')], { requestId }),
      );
    }

    /**
     * Rate limiting, with the one header that makes it actionable.
     *
     * This fell through to the generic mapper, which returned the right STATUS
     * with the wrong code — and a client library branches on the code. Without
     * `Retry-After` a throttled caller retries immediately, which is how a
     * limit designed to shed load becomes a source of it.
     */
    if (name === 'RateLimitedError') {
      const retryAfter = (error as { decision?: { retryAfterSeconds?: number } }).decision
        ?.retryAfterSeconds;
      if (typeof retryAfter === 'number') reply.header('retry-after', String(Math.ceil(retryAfter)));
      return reply
        .status(429)
        .send(
          failure(
            [
              apiError('rate_limited', 'Too many requests', message, undefined, 'error.rateLimited', {
                seconds: Math.max(1, Math.ceil(retryAfter ?? 1)),
              }),
            ],
            { requestId },
          ),
        );
    }

    if (error instanceof BusyError) {
      return reply
        .status(503)
        .header('retry-after', String(error.retryAfterSeconds))
        .send(
          failure(
            [apiError('internal_error', 'Busy', message, undefined, 'error.busy', { seconds: error.retryAfterSeconds })],
            { requestId },
          ),
        );
    }

    if (name === 'InvalidTokenError') {
      return reply
        .status(401)
        .send(failure([apiError('invalid_token', 'Invalid access token', message)], { requestId }));
    }

    if (name === 'AppGrantError') {
      const refused = error as { reason: string; params: Record<string, string> };
      return reply
        .status(403)
        .send(
          failure(
            [apiError('forbidden', 'Access denied', message, undefined, refused.reason, refused.params)],
            { requestId },
          ),
        );
    }

    // OAuth errors carry their own code, which is what an integrator's client
    // library switches on. Flattening them to "validation_failed" would make
    // every failure in the flow look the same from the outside.
    if (name === 'OAuthError') {
      return reply
        .status((error as { status?: number }).status ?? 400)
        .send(
          failure(
            [apiError(
              (error as { code: ErrorCode }).code, 'Authorization failed', message, undefined,
              (error as { reason?: string }).reason, (error as { params?: Record<string, string> }).params,
            )],
            { requestId },
          ),
        );
    }

    /**
     * A broken rule, said as a sentence.
     *
     * This used to fall through to the generic mapper, which sent the error's
     * own message — "email: is not a valid address" — straight to the screen.
     * The field still travels separately so a form can mark the right input.
     */
    /**
     * Invitation refusals carry their own sentence already.
     *
     * Unlike `IdentityRuleError`, which names a rule that `sentenceFor` turns
     * into merchant-facing copy, these messages were written for the person
     * reading them — so passing them through the rule table would replace a
     * clear sentence with "That value is not accepted".
     */
    /**
     * A URL asking for a field that cannot be sorted or filtered.
     *
     * This was reaching the catch-all and coming back as a 500 "An unexpected
     * error occurred", which made the LIST render empty with no explanation —
     * so a shared link carrying a sort from before a column was renamed looked
     * like a store with no products. It is a bad request, and the field is
     * named because that is the only thing that makes it fixable.
     */
    if (name === 'UnknownSortFieldError' || name === 'UnknownFilterFieldError') {
      const rule = error as { field?: string };
      /**
       * `validation_failed` rather than a new code: the set is closed on
       * purpose (an undocumented code is an API surface nobody promised), and
       * this IS a rejected request parameter.
       */
      return reply
        .status(422)
        .send(
          failure(
            [
              apiError('validation_failed', 'Cannot sort or filter by that', message, rule.field, 'error.listQuery', {
                field: rule.field ?? '',
              }),
            ],
            { requestId },
          ),
        );
    }

    /**
     * A refused discount, in a form a screen can translate (**B66-005**).
     *
     * Split out of the branch below in Batch 70. It shared that branch on the
     * grounds that "the message was written for the reader" — which was true,
     * and was the problem: the message was written for an ENGLISH reader, at
     * the throw site, so a French merchant creating a code read English and the
     * catalogue had nothing to key off. The sentence still travels as `detail`
     * for a log and for any client that has not migrated; what a merchant
     * reads now comes from `reason` (§4.9.4 / R32).
     */
    if (name === 'DiscountRuleError') {
      const rule = error as { field?: string; reason?: string; params?: Record<string, string | number> };
      return reply
        .status(422)
        .send(
          failure(
            [apiError('validation_failed', 'Refused', message, rule.field, rule.reason, rule.params)],
            { requestId },
          ),
        );
    }

    // Same treatment as InvitationError, and for the same reason: the message
    // was written for the reader, not looked up from a rule table.
    if (name === 'InvitationError' || name === 'RoleRuleError' || name === 'AuthRuleError') {
      const rule = error as { field?: string; reason?: string; params?: Record<string, string | number> };
      return reply
        .status(422)
        .send(
          failure([apiError('validation_failed', 'Refused', message, rule.field, rule.reason, rule.params)], {
            requestId,
          }),
        );
    }

    if (name === 'IdentityRuleError') {
      const rule = error as { field: string; detail: string };
      return reply
        .status(422)
        .send(
          failure(
            [
              apiError(
                'validation_failed',
                'Refused',
                sentenceFor(rule.field, rule.detail),
                rule.field,
                reasonFor(rule.field, rule.detail),
                rule.field === 'password' ? PASSWORD_LIMITS : undefined,
              ),
            ],
            { requestId },
          ),
        );
    }

    if (name === 'AppRuleError') {
      const refused = error as { field?: string; reason?: string; params?: Record<string, string> };
      return reply
        .status(422)
        .send(failure([apiError('validation_failed', 'Refused', message, refused.field, refused.reason, refused.params)], { requestId }));
    }

    if (error instanceof AccessDeniedError) {
      /**
       * The key travels with the status (§4.9.4 / **B77-001**).
       *
       * This branch sent `message` alone — the operator's sentence — so a
       * merchant read `No assigned role grants "giftCards.read".` under a
       * French heading, and the screen had nothing to translate. The status
       * still comes from `decision.reason` (an entitlement failure is a billing
       * problem, not an authorisation one); the WORDS come from `reason`.
       */
      const code = error.decision.reason === 'not-entitled' ? 'not_entitled' : 'forbidden';
      return reply
        .status(error.status)
        .send(
          failure(
            [apiError(code, 'Access denied', message, undefined, error.reason ?? undefined, { ...error.params })],
            { requestId },
          ),
        );
    }

    // A lost update is a conflict the client can resolve by reloading, not a
    // server fault — it must not look like one.
    if (name === 'StaleWriteError') {
      return reply
        .status(409)
        .send(failure([apiError('conflict', 'Modified by someone else', message, undefined, 'state.staleWrite')], { requestId }));
    }

    if (error instanceof ProductInvariantError) {
      return reply
        .status(422)
        .send(failure([apiError('validation_failed', 'Invalid product', message, error.field)], { requestId }));
    }

    if (error instanceof CustomerInvariantError) {
      return reply
        .status(422)
        .send(failure([apiError('validation_failed', 'Invalid customer', message, error.field)], { requestId }));
    }

    if (name === 'CustomerNotFoundError') {
      return reply
        .status(404)
        .send(failure([apiError('not_found', 'Not found', message)], { requestId }));
    }

    if (name === 'DuplicateCustomerError') {
      return reply
        .status(409)
        .send(failure([apiError('conflict', 'Already exists', message)], { requestId }));
    }

    if (error instanceof CollectionInvariantError) {
      return reply
        .status(422)
        .send(failure([apiError('validation_failed', 'Invalid collection', message, error.field)], { requestId }));
    }

    if (name === 'CollectionNotFoundError') {
      return reply
        .status(404)
        .send(failure([apiError('not_found', 'Not found', message)], { requestId }));
    }

    if (name === 'ModuleStateError' || name === 'SettingsError') {
      const rule = error as {
        status?: number; field?: string; reason?: string; params?: Record<string, string | number>;
      };
      const [status, code, title] =
        rule.status === 409
          ? ([409, 'conflict', 'Modified by someone else'] as const)
          : ([422, 'validation_failed', 'Refused'] as const);
      return reply
        .status(status)
        .send(
          failure([apiError(code, title, message, rule.field, rule.reason, rule.params)], { requestId }),
        );
    }

    if (error instanceof ContentInvariantError) {
      return reply.status(422).send(
        failure(
          [
            apiError(
              'validation_failed',
              'Invalid content',
              message,
              error.field,
              // R32: present on the refusals that have been migrated, absent on
              // the ones that predate it — and absent is visible (**B54-002**).
              error.reason,
              error.params,
            ),
          ],
          { requestId },
        ),
      );
    }

    if (name === 'HandleTakenError') {
      const refused = error as { reason?: string; params?: Record<string, string | number> };
      return reply
        .status(409)
        .send(
          failure([apiError('conflict', 'Already exists', message, 'handle', refused.reason, refused.params)], {
            requestId,
          }),
        );
    }

    /**
     * Grouped with the content 404 rather than given its own branch: to a
     * merchant "that version is gone" and "that page is gone" are the same
     * answer, and the class name is ours, not theirs.
     */
    if (name === 'ContentNotFoundError' || name === 'PageRevisionNotFoundError') {
      return reply
        .status(404)
        .send(failure([apiError('not_found', 'Not found', message)], { requestId }));
    }

    if (error instanceof InventoryInvariantError) {
      return reply
        .status(422)
        .send(failure([apiError('validation_failed', 'Invalid inventory change', message, error.field)], { requestId }));
    }

    if (name === 'InventoryNotFoundError') {
      return reply
        .status(404)
        .send(failure([apiError('not_found', 'Not found', message)], { requestId }));
    }

    if (error instanceof RequestInvariantError) {
      return reply.status(422).send(
        failure(
          [
            apiError(
              'validation_failed',
              'Cannot do that',
              message,
              error.field,
              // R32: the specific refusal and its values travel beside the
              // sentence, so a screen can say this in its own language.
              error.code,
              error.params,
            ),
          ],
          { requestId },
        ),
      );
    }

    if (name === 'RequestNotFoundError') {
      return reply
        .status(404)
        .send(failure([apiError('not_found', 'Not found', message)], { requestId }));
    }

    if (name === 'ProductNotFoundError') {
      return reply
        .status(404)
        .send(failure([apiError('not_found', 'Not found', message)], { requestId }));
    }

    if (isDatabaseUnavailable(error)) {
      console.error(`[error] request ${requestId}:`, message);
      return reply
        .status(503)
        // Short enough for the admin to repeat a read by itself.
        .header('retry-after', '2')
        .send(
          failure(
            [apiError('internal_error', 'Unavailable', 'Try again in a moment.', undefined, 'error.serverFailed')],
            { requestId },
          ),
        );
    }

    if (brokenOff(error, request.raw)) {
      // The path is cut short: its sender chose it.
      console.info(`[request] broken off by its sender: ${request.method} ${askedText(request).path.slice(0, 120)}`);
      // Nobody is left to read it.
      return reply.status(499).send();
    }

    // Internal detail never reaches the client; the log keeps it.
    const detail = status >= 500 ? 'An unexpected error occurred.' : message;
    // eslint-disable-next-line no-console
    if (status >= 500) console.error(`[error] request ${requestId}:`, error);

    /**
     * An error's own `code`, when it set one.
     *
     * Some refusals are not interchangeable to a caller: a conflict means
     * reload, a validation failure means fix the value. The theme editor
     * attaches `code: 'conflict'` for exactly that reason and its comment says
     * the code travels to the client — it did not, because this branch labelled
     * everything below 500 `validation_failed`. The editor's conflict banner
     * could never appear.
     *
     * Only a client-facing refusal carries its own code. A 500's code stays
     * `internal_error` whatever the error called itself, because an internal
     * name is not something to hand out.
     */
    const named = (error as { code?: unknown }).code;
    const code: ErrorCode =
      status >= 500 ? 'internal_error' : isErrorCode(named) ? named : 'validation_failed';

    /**
     * One error per problem, when the error carries a list.
     *
     * `errors` is an array in the envelope precisely so a validation failure
     * can report several at once. A theme archive with four unacceptable files
     * should produce four lines a developer can fix in one pass — collapsing
     * them into a count turns packaging a theme into a conversation where each
     * fix reveals the next complaint.
     *
     * The summary stays first, so a client showing only `errors[0]` still says
     * something true.
     */
    const problems = status >= 500 ? null : (error as { problems?: unknown }).problems;
    const detailed = Array.isArray(problems)
      ? problems
          .filter((problem): problem is { path?: unknown; reason?: unknown; suggestion?: unknown; key?: unknown; params?: unknown } =>
            !!problem && typeof problem === 'object',
          )
          .map((problem) =>
            apiError(
              code,
              name,
              `${String(problem.reason ?? '')} ${String(problem.suggestion ?? '')}`.trim(),
              typeof problem.path === 'string' ? problem.path : undefined,
              // The same sentence as a catalogue key, for a reader in another language.
              typeof problem.key === 'string' ? problem.key : undefined,
              problem.params as Readonly<Record<string, string>> | undefined,
            ),
          )
      : [];

    /**
     * The field the error is about, when it named one.
     *
     * The envelope has carried `pointer` "for validation failures" since it was
     * written and this path dropped it, so every handler that threw
     * `{ status, code, pointer }` — the SEO validator, the store profile — sent
     * a message with nothing to attach it to, and a form could only show it as
     * a banner. The named branches above pass `error.field`; this is the same
     * thing for the generic ones.
     */
    const pointer = (error as { pointer?: unknown }).pointer;

    /**
     * The refusal's own code and values, for handlers that are not classes
     * (**B54**, §4.9.4 / §9.24).
     *
     * `RequestInvariantError` has passed these since R32 landed because it has
     * a branch of its own above. Everything that throws a plain
     * `{ status, code, reason, params }` — the translation panel's refusals,
     * and every one migrated after it — fell through here and had them
     * DROPPED, so a screen could only show the platform's English sentence. It
     * is precisely the `pointer` defect this branch already fixed once, one
     * field along, and it is fixed the same way rather than by giving every
     * refusal a class.
     */
    const reason =
      named === 'FST_ERR_CTP_BODY_TOO_LARGE' ? 'error.requestTooLarge' : (error as { reason?: unknown }).reason;
    const params = (error as { params?: unknown }).params;

    return reply.status(status).send(
      failure(
        [
          apiError(
            code,
            // A class name is an internal detail too.
            status >= 500 ? 'Something went wrong' : name,
            detail,
            typeof pointer === 'string' ? pointer : undefined,
            typeof reason === 'string' ? reason : undefined,
            typeof params === 'object' && params !== null
              ? (params as Readonly<Record<string, string | number>>)
              : undefined,
          ),
          ...detailed,
        ],
        { requestId },
      ),
    );
  });

  /**
   * `API_PORT` first, then `PORT`.
   *
   * Two servers run side by side in development and both would otherwise read
   * the same `PORT` — whichever started second would fail to bind, or worse,
   * the admin would call itself. The generic name is kept as a fallback because
   * hosting platforms set it and cannot be told otherwise.
   */
  const port = Number(process.env.API_PORT ?? process.env.PORT ?? 4000);
  const host = listenHost(process.env);
  // Before the first request, so no theme is ever rendered on this thread.
  await platform.rendering.start();
  await app.listen({ port, host });

  // eslint-disable-next-line no-console
  console.log(
    `API listening on ${host}:${port} — ${platform.registry.enabled().length} modules, ${platform.routes.length} routes, ${platform.dialect.name}`,
  );

  /**
   * Sends what is due, every few seconds.
   *
   * It does not wait for the drain before it: one slow receiver would hold up
   * everybody's. Each delivery is claimed before it is sent, so drains that
   * overlap, here or on several nodes, do not send one twice.
   */
  /**
   * The scheduler starts here and nowhere else.
   *
   * Building the platform must not begin publishing things — a CLI command or
   * a test constructs the same object. Starting is the transport's decision,
   * and this is the only place that makes it.
   */
  platform.jobs.start();

  let draining: Promise<unknown> = Promise.resolve();
  const drainTimer = setInterval(() => {
    void platform.appRequestLogger.flush().catch(() => {
      // Already reported by the logger's own error hook.
    });
    const drain = platform.drainWebhooks().catch((error: unknown) => {
      // eslint-disable-next-line no-console
      console.error('[webhooks] drain failed', error);
    });
    draining = Promise.all([draining, drain]);
  }, 5_000);
  drainTimer.unref();

  let work: Promise<boolean>;
  const stop = gracefulStop(
    [
      {
        name: () => `${openRequests.atWork} request(s) to end`,
        run: async () => {
          clearInterval(drainTimer);
          // At once: from here a new request is refused, and nothing new begins.
          const closed = app.close();
          work = endsWithin(Promise.all([platform.finishWork(), draining]), FINISH_MS);
          const cut = await openRequests.finish(FINISH_MS);
          // eslint-disable-next-line no-console
          if (cut > 0) console.warn(`[stop] cut off ${cut} request(s) that did not end in ${FINISH_MS / 1000} s`);
          await closed;
        },
      },
      {
        name: () => 'jobs, emails and webhooks under way',
        run: async () => {
          // eslint-disable-next-line no-console
          if (!(await work)) console.warn(`[stop] left a job, email or webhook that did not end in ${FINISH_MS / 1000} s`);
        },
      },
      {
        name: () => 'the request log to be written',
        run: () => platform.appRequestLogger.flush().catch(() => {}),
      },
      { name: () => 'the render threads and the database', run: () => platform.shutdown() },
    ],
    // eslint-disable-next-line no-console
    { log: (line) => console.warn(line), exit: (code) => process.exit(code) },
  );
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

start().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start:', error instanceof DatabaseAddressError ? error.message : error);
  process.exit(1);
});
