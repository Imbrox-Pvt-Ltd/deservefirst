/**
 * Auth · domain/session.ts
 * Session and token rules (§4.4). Access tokens are short-lived and verified
 * statelessly so the hot path never touches the database; refresh tokens are
 * opaque, stored hashed, and rotated on every use.
 * Layer: domain (pure).
 */

import type { OrganizationId, StoreId, UserId } from '@deservefirst/contracts';

/** Short enough that a stolen token's blast radius is minutes, not days. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
/** A login attempt must complete within this window before its `rid` expires. */
export const LOGIN_FLOW_TTL_SECONDS = 10 * 60;

export interface Session {
  readonly id: string;
  readonly userId: UserId;
  /** The store this session is currently scoped to; switching stores rescopes it. */
  readonly storeId: StoreId | null;
  readonly organizationId: OrganizationId | null;
  readonly refreshTokenHash: string;
  readonly deviceLabel: string;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  /** Whether a second step was given in this very session, at sign-in or when it was set up. */
  readonly secondStep?: boolean;
  /** Organizations that signed this person out while the session was elsewhere. It opens none of their stores. */
  readonly signedOutOf?: readonly string[];
}

export interface AccessTokenClaims {
  readonly sub: UserId;
  readonly sid: string;
  readonly storeId: StoreId | null;
  readonly organizationId: OrganizationId | null;
  readonly roles: readonly string[];
  /** Lets the gateway short-circuit entitlement checks without a lookup (§4.4). */
  readonly entitlementsHash: string | null;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

export function isExpired(session: Pick<Session, 'expiresAt' | 'revokedAt'>, now: Date): boolean {
  if (session.revokedAt !== null) return true;
  return session.expiresAt.getTime() <= now.getTime();
}

export function buildClaims(input: {
  session: Session;
  roles: readonly string[];
  entitlementsHash: string | null;
  now: Date;
}): AccessTokenClaims {
  const issuedAt = Math.floor(input.now.getTime() / 1000);
  return {
    sub: input.session.userId,
    sid: input.session.id,
    storeId: input.session.storeId,
    organizationId: input.session.organizationId,
    roles: input.roles,
    entitlementsHash: input.entitlementsHash,
    issuedAt,
    expiresAt: issuedAt + ACCESS_TOKEN_TTL_SECONDS,
  };
}

/**
 * The multi-step login flow (§4.5). `rid` correlates every step, so a partial
 * attempt is resumable, auditable, and cannot be spliced with another attempt.
 */
/**
 * What the flow is WAITING FOR — the screen the person is looking at.
 *
 * Deliberately not "the step just completed". This value is returned by the API
 * and rendered by the client, so storing the other meaning made one field mean
 * two things. See `assertAwaiting` for what that cost.
 */
export type LoginStep =
  | 'lookup'
  | 'password'
  | 'signup'
  | 'mfa'
  | 'store-select'
  | 'complete';

/**
 * What the flow was opened to do (ADR 0005).
 *
 * The same signup screen serves both and renders differently — a store gets
 * "Start your free trial" and a country, a partner gets "Create an account" and
 * a name. Which one is settled ONCE, when the flow is created, and stored here.
 * Re-reading it from the URL on every step would let a visitor switch it
 * halfway through and get a screen they were never sent to.
 */
export type FlowIntent = 'store' | 'partner';

export interface LoginFlow {
  readonly rid: string;
  readonly step: LoginStep;
  readonly intent: FlowIntent;
  readonly email: string | null;
  readonly userId: UserId | null;
  /** Where to land once the flow completes; round-tripped from ?returnPath. */
  readonly returnPath: string | null;
  readonly attempts: number;
  readonly startedAt: Date;
  readonly expiresAt: Date;
  /** A code was given on the way. The session keeps it. */
  readonly secondStep?: boolean;
}

export const MAX_LOGIN_ATTEMPTS = 5;

export class LoginFlowError extends Error {
  readonly status = 400;
  /** The detail names the flow, for a log. A person can only start again. */
  readonly reason = 'auth.error.startAgain';
  constructor(
    readonly rid: string,
    detail: string,
  ) {
    super(`Login flow ${rid}: ${detail}`);
    this.name = 'LoginFlowError';
  }
}

export function assertFlowUsable(flow: LoginFlow, now: Date): void {
  if (flow.expiresAt.getTime() <= now.getTime()) {
    throw new LoginFlowError(flow.rid, 'has expired — start again');
  }
  if (flow.attempts >= MAX_LOGIN_ATTEMPTS) {
    throw new LoginFlowError(flow.rid, 'has too many failed attempts');
  }
}

/**
 * What may follow what.
 *
 * Read as: a flow WAITING FOR the key may next wait for one of the values.
 *
 * `lookup` forks — an address we know goes to a password, one we do not goes to
 * signup — and that fork is the whole reason lookup is its own state rather
 * than being folded into the password step. Both `password` and `signup` land
 * in the same place afterwards, because the person is authenticated either way
 * and two endings would mean two paths to a session.
 */
const NEXT_STEPS: Readonly<Record<LoginStep, readonly LoginStep[]>> = {
  lookup: ['password', 'signup'],
  password: ['mfa', 'store-select', 'complete'],
  signup: ['store-select', 'complete'],
  mfa: ['store-select', 'complete'],
  'store-select': ['complete'],
  complete: [],
};

/**
 * The flow must be waiting for the step being answered.
 *
 * This is the check that was missing, and its absence is worth recording. The
 * step field had come to mean two different things: `submitPassword` read it as
 * "the step just completed" and asserted a move TO password, while the lookup
 * step wrote "the step now awaited". One field, two meanings — so a real login
 * died with "cannot move from password to password", and only on the one path
 * that had not been driven end to end.
 *
 * There is now one meaning: `step` is what the flow is WAITING FOR. It is also
 * what the API returns and what the client renders, so the stored state and the
 * published contract cannot drift apart again.
 */
export function assertAwaiting(flow: LoginFlow, expected: LoginStep): void {
  if (flow.step !== expected) {
    throw new LoginFlowError(flow.rid, `is waiting for ${flow.step}, not ${expected}`);
  }
}

/**
 * A flow may only move forward along a declared path. Without this, a client
 * could post straight to the completion step and skip the MFA challenge.
 */
export function assertAdvance(from: LoginStep, to: LoginStep, rid: string): void {
  if (!NEXT_STEPS[from].includes(to)) {
    throw new LoginFlowError(rid, `cannot move from ${from} to ${to}`);
  }
}

/** What a device is called on the sessions screen: null where we do not know. */
export interface Device {
  readonly browser: string | null;
  readonly system: string | null;
}

/** The first that matches, so a name that others also carry comes after them. */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(?:A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/(?:Firefox|FxiOS)\//, 'Firefox'],
  [/(?:Chrome|CriOS)\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  // An iPhone says it is "like Mac OS X", and Android that it is Linux.
  [/iPhone|iPod/, 'iOS'],
  [/iPad/, 'iPadOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Macintosh|Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

/** Names from our own lists only: what a browser says about itself is anybody's text. */
export function deviceOf(userAgent: string | null): Device {
  const named = (list: typeof BROWSERS) => list.find(([pattern]) => pattern.test(userAgent ?? ''))?.[1] ?? null;
  return { browser: named(BROWSERS), system: named(SYSTEMS) };
}

export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const { browser, system } = deviceOf(userAgent);
  return `${browser ?? 'Browser'} on ${system ?? 'Unknown OS'}`;
}
