/**
 * Web · lib/organization-security.ts
 * An organization's security rules, as the API answers them, and which of
 * their pages an address names.
 *
 * The same pages stand in a store's settings and in the organization's own, so
 * neither the reading nor the components know which: they are told where the
 * two sections are.
 * Layer: web/lib.
 */

export type SecondStep = 'off' | 'on' | 'proved';

export interface SecurityOverviewDto {
  readonly requireSecureSignIn: boolean;
  readonly people: number;
  readonly withSecondStep: number;
  /** The reader's own session. */
  readonly you: SecondStep;
  readonly canManage: boolean;
}

export type PolicyAudience = 'apps' | 'people' | 'everyone';

export interface NetworkPolicyDto {
  readonly id: string;
  readonly name: string;
  readonly addresses: readonly string[];
  readonly appliesTo: PolicyAudience;
  readonly enabled: boolean;
  readonly version: number;
}

export interface NetworkPoliciesDto {
  readonly policies: readonly NetworkPolicyDto[];
  /** Where the reader is, as the API sees it. */
  readonly address: string | null;
  /** False on a server that cannot tell its visitors apart. */
  readonly addressesKnown: boolean;
}

export interface ActivityEntryDto {
  readonly id: string;
  readonly action: string;
  readonly subject: string | null;
  readonly address: string | null;
  readonly device: string | null;
  readonly at: string;
  readonly actor: { readonly email: string; readonly name: string | null } | null;
}

export interface ActivityDto {
  readonly entries: readonly ActivityEntryDto[];
  readonly more: boolean;
}

export type SecurityView =
  | { readonly page: 'security'; readonly security: SecurityOverviewDto }
  | { readonly page: 'activity'; readonly activity: ActivityDto }
  | { readonly page: 'policies'; readonly network: NetworkPoliciesDto }
  | { readonly page: 'policy'; readonly network: NetworkPoliciesDto; readonly policy: NetworkPolicyDto | null };

/** Where the two sections are, in a store's settings or in the organization's own. */
export interface SecurityPlaces {
  readonly organizationId: string;
  readonly security: string;
  readonly policies: string;
}

export const activityPath = (places: SecurityPlaces): string => `${places.security}/activity`;
export const policyPath = (places: SecurityPlaces, id: string): string =>
  `${places.policies}/${encodeURIComponent(id)}`;

type Read = <T>(path: string) => Promise<T>;

/** `rest` is what follows the section in the address. Undefined when there is no such page. */
export async function readSecurityView(
  section: 'security' | 'network-policies',
  [record, ...deeper]: readonly string[],
  read: Read,
): Promise<SecurityView | undefined> {
  if (deeper.length > 0) return undefined;
  if (section === 'security') {
    if (record === undefined) return { page: 'security', security: await read('/auth/organization/security') };
    if (record !== 'activity') return undefined;
    return { page: 'activity', activity: await read('/auth/organization/activity') };
  }
  const network = await read<NetworkPoliciesDto>('/auth/organization/network-policies');
  if (record === undefined) return { page: 'policies', network };
  if (record === 'new') return { page: 'policy', network, policy: null };
  const policy = network.policies.find(({ id }) => id === record);
  return policy && { page: 'policy', network, policy };
}

/** What was typed, one address a line. Commas are how a list is often pasted. */
export const addressLines = (text: string): string[] => text.split(/[\s,;]+/).filter(Boolean);
