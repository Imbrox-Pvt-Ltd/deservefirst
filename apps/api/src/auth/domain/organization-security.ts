/**
 * Auth · domain/organization-security.ts
 * What an organization asks of whoever comes in: a second step at sign-in, and
 * an address it knows.
 *
 * Both are judged on every request, by the session or the token it came with,
 * so a rule saved now holds for everybody who is signed in already.
 *
 * An address is always the one the transport worked out from TRUSTED_PROXIES.
 * Nothing here reads a header, and an address nobody could work out is refused.
 * Layer: domain (pure).
 */

import { BlockList, isIP } from 'node:net';

import { AuthRuleError } from './refusal';

export const POLICY_AUDIENCES = ['apps', 'people', 'everyone'] as const;
/** Whose requests a policy judges: the apps', the people's, or both. */
export type PolicyAudience = (typeof POLICY_AUDIENCES)[number];

/** `proved`: this very session gave a code. `on`: the account has it, the session is older. */
export type SecondStep = 'off' | 'on' | 'proved';

export interface NetworkPolicy {
  readonly id: string;
  readonly name: string;
  readonly addresses: readonly string[];
  readonly appliesTo: PolicyAudience;
  readonly enabled: boolean;
  readonly version: number;
}

export interface OrganizationRules {
  readonly requireSecureSignIn: boolean;
  readonly policies: readonly Pick<NetworkPolicy, 'addresses' | 'appliesTo' | 'enabled'>[];
}

export type Arrival =
  | {
      readonly as: 'person';
      readonly address: string | null;
      readonly secondStep: SecondStep;
      /** Organizations that ended this very session while it was in somebody else's store. */
      readonly signedOutOf: readonly string[];
    }
  /** `actsFor`: a token in the name of a person, who has no session to look at. */
  | { readonly as: 'app'; readonly address: string | null; readonly actsFor: SecondStep | null };

const DETAIL = {
  'access.denied.signedOut': 'this organization has signed the person out, and this session is older than that',
  'access.denied.secureSignIn': 'this organization requires two-step sign-in, and the account has none',
  'access.denied.secureSignInAgain': 'this organization requires two-step sign-in, and this session gave no code',
  'access.denied.networkAddress': 'no network policy of this organization allows the address',
} as const;

export type OrganizationRefusal = keyof typeof DETAIL;

/** Shaped for the transport's generic mapper: status, code, key, values. */
export class OrganizationRefusedError extends Error {
  readonly status = 403;
  readonly code = 'forbidden';
  constructor(
    readonly reason: OrganizationRefusal,
    readonly params: Readonly<Record<string, string>> = {},
  ) {
    super(DETAIL[reason]);
    this.name = 'OrganizationRefusedError';
  }
}

/** Named for the form, which says it beside the field. */
export class RuleFieldError extends AuthRuleError {
  get pointer(): string {
    return this.field;
  }
}

export const POLICY_LIMITS = { policies: 20, addresses: 100, name: 100 } as const;

/** `::ffff:10.0.0.1` is how a dual-stack socket writes 10.0.0.1. */
const plain = (address: string): string => address.replace(/^::ffff:(?=\d+\.)/i, '');
const family = (address: string) => (isIP(address) === 6 ? 'ipv6' : 'ipv4');

/** One address or range as it is stored, or null for what is neither. */
export function readAddress(written: string): string | null {
  const [from = '', length, ...rest] = written.trim().split('/');
  const address = plain(from);
  const kind = isIP(address);
  // A zone (`fe80::1%en0`) is a name for a cable of one computer.
  if (kind === 0 || rest.length > 0 || address.includes('%')) return null;
  if (length === undefined) return address.toLowerCase();
  // `/0` is everybody, which is what having no policy means.
  if (address !== from || !/^\d{1,3}$/.test(length)) return null;
  const bits = Number(length);
  return bits >= 1 && bits <= (kind === 6 ? 128 : 32) ? `${address.toLowerCase()}/${bits}` : null;
}

export function admits(addresses: readonly string[], address: string | null): boolean {
  const asked = plain(address ?? '');
  if (isIP(asked) === 0) return false;
  const list = new BlockList();
  for (const entry of addresses) {
    const [from = '', bits] = entry.split('/');
    if (isIP(from) === 0) continue;
    if (bits === undefined) list.addAddress(from, family(from));
    else list.addSubnet(from, Number(bits), family(from));
  }
  return list.check(asked, family(asked));
}

/** Several policies add up: an address one of them allows is allowed. */
export function addressAllowed(
  policies: OrganizationRules['policies'],
  who: 'apps' | 'people',
  address: string | null,
): boolean {
  const judging = policies.filter(({ enabled, appliesTo }) => enabled && (appliesTo === who || appliesTo === 'everyone'));
  return judging.length === 0 || judging.some(({ addresses }) => admits(addresses, address));
}

/** The version that was read, which a change names. Anything but a whole number is no version. */
export function versionFrom(sent: unknown): number {
  if (typeof sent === 'number' && Number.isSafeInteger(sent) && sent >= 0) return sent;
  throw new RuleFieldError('version', 'Name the version that was read, a whole number.', 'network.error.version');
}

/** Null when they may come in. */
export function refusalFor(rules: OrganizationRules, arrival: Arrival): OrganizationRefusedError | null {
  const secondStep = arrival.as === 'person' ? arrival.secondStep : arrival.actsFor;
  if (rules.requireSecureSignIn && secondStep !== null) {
    if (secondStep === 'off') return new OrganizationRefusedError('access.denied.secureSignIn');
    // A token was given out by a session, which was judged then.
    if (secondStep === 'on' && arrival.as === 'person') {
      return new OrganizationRefusedError('access.denied.secureSignInAgain');
    }
  }
  return addressAllowed(rules.policies, arrival.as === 'app' ? 'apps' : 'people', arrival.address)
    ? null
    : new OrganizationRefusedError('access.denied.networkAddress', { address: plain(arrival.address ?? '') || '?' });
}

export type PolicyDraft = Pick<NetworkPolicy, 'name' | 'addresses' | 'appliesTo' | 'enabled'>;

/** What was sent, as it will be stored, or a refusal that names the field. */
export function policyFrom(body: Readonly<Record<string, unknown>>): PolicyDraft {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name === '') throw new RuleFieldError('name', 'A policy needs a name.', 'network.error.name');
  if (name.length > POLICY_LIMITS.name) {
    throw new RuleFieldError('name', 'That name is too long.', 'network.error.nameLong', { max: POLICY_LIMITS.name });
  }
  const appliesTo = POLICY_AUDIENCES.find((entry) => entry === body.appliesTo);
  if (!appliesTo) throw new RuleFieldError('appliesTo', 'Say whose requests it judges.', 'network.error.appliesTo');
  if (typeof body.enabled !== 'boolean') {
    throw new RuleFieldError('enabled', 'Say whether the policy is on.', 'network.error.enabled');
  }

  const written = (Array.isArray(body.addresses) ? body.addresses : [])
    .map((entry) => String(entry).trim())
    .filter(Boolean);
  const wrong = written.find((entry) => readAddress(entry) === null);
  if (wrong !== undefined) {
    throw new RuleFieldError('addresses', `"${wrong}" is no address or range.`, 'network.error.address', {
      address: wrong.slice(0, 60),
    });
  }
  const addresses = [...new Set(written.map((entry) => readAddress(entry)!))];
  if (addresses.length === 0) throw new RuleFieldError('addresses', 'Name an address.', 'network.error.noAddress');
  if (addresses.length > POLICY_LIMITS.addresses) {
    throw new RuleFieldError('addresses', 'Too many addresses.', 'network.error.tooMany', { max: POLICY_LIMITS.addresses });
  }
  return { name, addresses, appliesTo, enabled: body.enabled };
}
