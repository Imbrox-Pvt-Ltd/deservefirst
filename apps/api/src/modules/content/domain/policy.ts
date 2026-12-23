/**
 * Content · domain/policy.ts
 * The legal pages a store is expected to have.
 *
 * A closed set, and that is the point: a theme asks for `shop.refund_policy` by
 * name, so a merchant inventing a seventh kind would write a record nothing can
 * ever render. Which policies EXIST is the platform's decision; writing them is
 * the merchant's.
 *
 * The handle is derived rather than entered for the same reason. A policy is
 * reached at `/policies/{handle}` on the storefront, and the addresses are
 * conventional across the whole industry — a merchant who renamed
 * `refund-policy` to `our-promise` would break every inbound link and every
 * checkout that points at it, in exchange for nothing.
 * Layer: domain (pure).
 */

export const POLICY_KINDS = [
  'refund',
  'privacy',
  'terms_of_service',
  'shipping',
  'subscription',
  'contact',
] as const;

export type PolicyKind = (typeof POLICY_KINDS)[number];

interface PolicyShape {
  readonly label: string;
  readonly handle: string;
  /** What this one is for, in the words a merchant would use. */
  readonly purpose: string;
}

export const POLICY_SHAPES: Readonly<Record<PolicyKind, PolicyShape>> = {
  refund: {
    label: 'Refund policy',
    handle: 'refund-policy',
    purpose: 'When you accept returns, how long a customer has, and who pays the postage.',
  },
  privacy: {
    label: 'Privacy policy',
    handle: 'privacy-policy',
    purpose: 'What you collect about customers, why, and what you do with it.',
  },
  terms_of_service: {
    label: 'Terms of service',
    handle: 'terms-of-service',
    purpose: 'The agreement a customer accepts by buying from you.',
  },
  shipping: {
    label: 'Shipping policy',
    handle: 'shipping-policy',
    purpose: 'Where you ship, how long it takes, and what it costs.',
  },
  subscription: {
    label: 'Subscription policy',
    handle: 'subscription-policy',
    purpose: 'How a recurring order renews, and how a customer stops one.',
  },
  contact: {
    label: 'Contact information',
    handle: 'contact-information',
    purpose: 'How a customer reaches a person. Some payment providers require this.',
  },
};

export interface Policy {
  readonly id: string;
  readonly policyType: PolicyKind;
  readonly title: string;
  readonly handle: string;
  readonly body: string;
  readonly version: number;
}

export class PolicyInvalidError extends Error {
  readonly status = 422;
  constructor(
    message: string,
    /** The catalogue key, on the refusals somebody writing a policy can meet. */
    readonly reason?: string,
  ) {
    super(message);
    this.name = 'PolicyInvalidError';
  }
}

export const isPolicyKind = (value: unknown): value is PolicyKind =>
  typeof value === 'string' && (POLICY_KINDS as readonly string[]).includes(value);

/**
 * Whether the storefront will show this one.
 *
 * An empty body is "not written", and the storefront leaves those out of the
 * footer entirely rather than linking to a blank page. Saying so on the screen
 * is the difference between a merchant thinking they are done and knowing they
 * are not.
 */
export const isPolicyPublished = (policy: Pick<Policy, 'body'>) => policy.body.trim() !== '';

export function assertPolicyValid(policy: Policy): void {
  if (!isPolicyKind(policy.policyType)) {
    throw new PolicyInvalidError(`"${policy.policyType}" is not a policy this platform knows.`);
  }
  if (policy.title.trim() === '') {
    throw new PolicyInvalidError('A policy needs a title — it is the heading customers see.', 'content.error.titleRequired');
  }
  if (policy.handle !== POLICY_SHAPES[policy.policyType].handle) {
    // Not a merchant-facing message: reaching this means code changed a handle,
    // and the addresses are what themes and checkouts point at.
    throw new PolicyInvalidError(
      `A ${policy.policyType} policy must live at "${POLICY_SHAPES[policy.policyType].handle}".`,
    );
  }
}

/** The empty policy of a kind, for a store that has never written one. */
export function blankPolicy(kind: PolicyKind): Omit<Policy, 'id' | 'version'> {
  return {
    policyType: kind,
    title: POLICY_SHAPES[kind].label,
    handle: POLICY_SHAPES[kind].handle,
    body: '',
  };
}
