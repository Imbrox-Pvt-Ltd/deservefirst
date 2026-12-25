/**
 * Auth · api/organization-security.controller.ts
 * An organization's security screens, as route definitions, and which finished
 * requests go into its activity.
 *
 * The organization is the one of the session, never one named in an address or
 * a body. The transport mounts these behind `requireUser`, so no app and no
 * build server gets here. Who may change a rule is judged by the service, by
 * what the person holds in the whole organization.
 * Layer: api.
 */

import type { RequestContext } from '@deservefirst/contracts';

import {
  MANAGES_SECURITY,
  type OrganizationSecurityService,
  type SecurityActor,
} from '../application/organization-security-service';
import type { PlatformRoute } from './platform-tenancy.controller';

export interface SecurityRouteRequest {
  readonly actor: SecurityActor;
  readonly params: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, unknown>>;
  readonly query: URLSearchParams;
}

export interface SecurityRoute {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Relative to `/{version}/auth/organization`. */
  readonly path: string;
  /** Asked of the session as well; `any` of them opens it. */
  readonly permissions: readonly string[];
  /** `subject` is what the activity says it was done to. */
  handle(request: SecurityRouteRequest): Promise<{ readonly data: unknown; readonly subject?: string }>;
}

export function organizationSecurityRoutes(security: OrganizationSecurityService): readonly SecurityRoute[] {
  const manage = [MANAGES_SECURITY];
  return [
    {
      method: 'GET', path: '/security', permissions: [MANAGES_SECURITY, 'organization.users.read'],
      handle: async ({ actor }) => ({ data: await security.overview(actor) }),
    },
    {
      method: 'PATCH', path: '/security', permissions: manage,
      handle: async ({ actor, body }) => {
        await security.setSecureSignIn(actor, body.requireSecureSignIn);
        return { data: await security.overview(actor) };
      },
    },
    {
      method: 'GET', path: '/activity', permissions: manage,
      handle: async ({ actor, query }) => ({ data: await security.activity(actor, query.get('before')) }),
    },
    {
      method: 'GET', path: '/network-policies', permissions: manage,
      handle: async ({ actor }) => ({ data: await security.networkPolicies(actor) }),
    },
    {
      method: 'POST', path: '/network-policies', permissions: manage,
      handle: async ({ actor, body }) => {
        const { id, name } = await security.addPolicy(actor, body);
        return { data: { id }, subject: name };
      },
    },
    {
      method: 'PATCH', path: '/network-policies/:policyId', permissions: manage,
      handle: async ({ actor, params, body }) => {
        const { id, name } = await security.changePolicy(actor, params.policyId as string, body);
        return { data: { id }, subject: name };
      },
    },
    {
      method: 'DELETE', path: '/network-policies/:policyId', permissions: manage,
      handle: async ({ actor, params }) => {
        const { name } = await security.removePolicy(actor, params.policyId as string);
        return { data: { removed: true }, subject: name };
      },
    },
  ];
}

/** The operator's way to let an organization back in, on the record of one of its stores. */
export const organizationRecoveryRoute = (security: OrganizationSecurityService): PlatformRoute => ({
  method: 'POST',
  path: '/stores/:id/lift-organization-rules',
  permission: 'platform.stores.manage',
  handle: async ({ params, body, context }) => ({
    data: await security.lift({
      storeId: params.id as string, actorId: context.userId as string, reason: body.reason,
    }),
  }),
});

/**
 * Where a refused person may still go: to who they are, to their own second
 * step, and to another store. The session holds no store there and no right.
 */
const PERSONAL = new Set([
  '/auth/access-review', '/auth/flow/:rid', '/auth/forgot-password', '/auth/login', '/auth/logout', '/auth/me',
  '/auth/me/password', '/auth/methods', '/auth/mfa/begin', '/auth/mfa/confirm', '/auth/mfa/disable',
  '/auth/mfa/recovery-codes', '/auth/new-store', '/auth/resend-verification', '/auth/reset-password',
  '/auth/reset-password/preview', '/auth/session', '/auth/sessions', '/auth/sessions/:id/revoke',
  '/auth/sessions/revoke-others', '/auth/switch-store', '/auth/verify-email', '/dev/mail',
  // What a partner's own screens are made of; whose partner it is has rules of its own.
  '/functions/points', '/oauth/scopes', '/partners', '/platform/navigation',
]);

export function isPersonal(route: string | null, version: string): boolean {
  if (!route?.startsWith(`/${version}/`)) return false;
  const path = route.slice(version.length + 1);
  // Judged by the partner in the address, in `requireUser`.
  return PERSONAL.has(path) || path.startsWith('/partners/:partnerId');
}

interface Finished {
  readonly body: Readonly<Record<string, unknown>>;
  readonly params: Readonly<Record<string, string>>;
}

/** Whom it was done to: an address that was typed, or a person whose address is looked up. */
type Subject = { readonly text: string | null } | { readonly userId: string };
const typed = (key: string) => ({ body }: Finished): Subject => ({ text: typeof body[key] === 'string' ? body[key] : null });
const member = ({ params }: Finished): Subject => ({ userId: params.userId ?? '' });
const nobody = (): Subject => ({ text: null });

const RECORDED: Readonly<Record<string, readonly [action: string, subject: (request: Finished) => Subject]>> = {
  'POST /auth/organization/invitations': ['invited', typed('email')],
  'POST /auth/organization/invitations/:membershipId/revoke': ['invitationWithdrawn', nobody],
  'POST /auth/organization/invitations/:membershipId/resend': ['invited', typed('email')],
  'POST /auth/organization/members/:userId/access': ['accessChanged', member],
  'POST /auth/organization/members/:userId/stores/:storeId/remove': ['removedFromStore', member],
  'POST /auth/organization/members/:userId/remove': ['removed', member],
  'POST /auth/organization/members/:userId/end-sessions': ['sessionsEnded', member],
  'POST /auth/organization/members/:userId/password-letter': ['passwordLetter', member],
  'POST /auth/organization/roles': ['roleAdded', typed('name')],
  'POST /auth/organization/roles/:roleId': ['roleChanged', typed('name')],
  'POST /auth/organization/roles/:roleId/delete': ['roleRemoved', nobody],
  'POST /auth/organization/network-policies': ['policyAdded', typed('name')],
  'PATCH /auth/organization/network-policies/:policyId': ['policyChanged', typed('name')],
  'DELETE /auth/organization/network-policies/:policyId': ['policyRemoved', nobody],
  'POST /auth/mfa/confirm': ['secondStepOn', nobody],
  'POST /auth/mfa/disable': ['secondStepOff', nobody],
};

/** What a request that has succeeded is called in the organization's activity, or null. */
export function activityOf(
  request: Finished & { readonly method: string; readonly route: string | null },
  version: string,
): { readonly action: string; readonly subject: Subject } | null {
  const path = request.route?.slice(version.length + 1) ?? '';
  if (request.method === 'PATCH' && path === '/auth/organization/security') {
    return { action: request.body.requireSecureSignIn === true ? 'secureSignInOn' : 'secureSignInOff', subject: { text: null } };
  }
  const entry = RECORDED[`${request.method} ${path}`];
  return entry ? { action: entry[0], subject: entry[1](request) } : null;
}

/** The person behind a request, as the rules see them. */
export const securityActor = (
  context: RequestContext & { organizationId: string; userId: string },
  address: string | null,
  secondStep: SecurityActor['secondStep'],
): SecurityActor => ({ organizationId: context.organizationId, userId: context.userId, address, secondStep });
