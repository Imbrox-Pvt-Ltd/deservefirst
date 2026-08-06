/**
 * Payments · domain/provider.ts
 * What an app has to tell us before it can take money.
 *
 * A payment provider is an installed app that answers a callback. That is the
 * whole extension model, and it is deliberately the same shape a shipping-rate
 * provider uses: the platform reaches a URL the app registered, at a moment the
 * platform decides, and waits for an answer in a shape we define.
 *
 * Everything here exists to answer one question before a customer ever sees a
 * payment option: **can this provider actually take THIS payment?** A provider
 * offered at checkout that then refuses the currency is worse than one that was
 * never offered — the customer has already committed by the time they find out.
 *
 * So the registration is a set of claims we can check cheaply and up front:
 * which currencies, which countries, which methods, and whether it is live.
 * Layer: domain (pure).
 */

/**
 * The families of payment a provider can present.
 *
 * A closed set, because a checkout renders these — an unknown family has no
 * icon, no copy and no flow, so accepting one would mean showing a customer a
 * button nobody designed.
 */
export type PaymentMethodKind =
  | 'card'
  | 'wallet'
  | 'bank_transfer'
  | 'bank_debit'
  | 'offline'
  | 'deferred';

const METHOD_KINDS: readonly PaymentMethodKind[] = [
  'card', 'wallet', 'bank_transfer', 'bank_debit', 'offline', 'deferred',
];

export function isPaymentMethodKind(value: unknown): value is PaymentMethodKind {
  return typeof value === 'string' && (METHOD_KINDS as readonly string[]).includes(value);
}

export interface ProviderRegistration {
  readonly id: string;
  /** The app that installed it. A provider with no app cannot be reached. */
  readonly appId: string;
  /** What a merchant sees in their settings, and a customer at checkout. */
  readonly name: string;
  readonly methodKinds: readonly PaymentMethodKind[];
  /** ISO 4217, upper case. Empty means "ask" — see `supports`. */
  readonly currencies: readonly string[];
  /** ISO 3166-1 alpha-2, upper case. Empty means "ask". */
  readonly countries: readonly string[];
  /**
   * Where the platform opens a session.
   *
   * HTTPS only, and checked when it is registered rather than when it is used:
   * a payment session opened over plain HTTP puts an amount and an order
   * reference on the wire for anyone on the path to read and alter.
   *
   * Absent for an OFFLINE method, which the platform fulfils itself — cash on
   * delivery has nobody to call. Requiring a URL there would mean requiring one
   * that is never fetched, and a merchant would reasonably assume it does
   * something.
   */
  readonly sessionUrl?: string | null;
  /**
   * A provider in test mode takes no real money.
   *
   * Kept as a flag on the registration rather than inferred from a key prefix,
   * because every provider spells their test credentials differently and
   * guessing wrong means either refusing real payments or taking fake ones.
   */
  readonly testMode: boolean;
  readonly active: boolean;
}

/** Why a provider cannot be offered for a particular payment. */
export type UnsupportedReason = 'inactive' | 'currency' | 'country' | 'method';

/**
 * Whether this provider may be offered for this payment.
 *
 * An empty currency or country list means the provider did not restrict itself,
 * not that it supports nothing. That reading matters: a provider registering
 * with no list is the common case — most take whatever the store takes — and
 * treating an empty list as "supports nothing" would hide every one of them.
 *
 * Returns the REASON rather than a boolean, because a merchant looking at a
 * checkout with no payment options needs to be told which claim excluded it.
 */
export function supports(
  provider: ProviderRegistration,
  payment: { currency: string; country?: string | null; methodKind?: PaymentMethodKind | null },
): { readonly ok: true } | { readonly ok: false; readonly reason: UnsupportedReason } {
  if (!provider.active) return { ok: false, reason: 'inactive' };

  const currency = payment.currency.trim().toUpperCase();
  if (provider.currencies.length > 0 && !provider.currencies.includes(currency)) {
    return { ok: false, reason: 'currency' };
  }

  const country = (payment.country ?? '').trim().toUpperCase();
  if (provider.countries.length > 0 && country !== '' && !provider.countries.includes(country)) {
    return { ok: false, reason: 'country' };
  }

  if (payment.methodKind && !provider.methodKinds.includes(payment.methodKind)) {
    return { ok: false, reason: 'method' };
  }

  return { ok: true };
}

export class ProviderInvalidError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(`${field} ${detail}`);
    this.name = 'ProviderInvalidError';
  }
}

/**
 * Checks a registration before it is stored.
 *
 * Rejecting here rather than at checkout is the point: a provider registered
 * with a broken claim would otherwise be discovered by a customer, mid-purchase,
 * as a checkout that offers a payment method and then cannot complete it.
 */
export function assertProviderValid(provider: ProviderRegistration): void {
  if (provider.name.trim() === '') {
    throw new ProviderInvalidError('name', 'is required — a merchant has to recognise it.');
  }

  if (provider.appId.trim() === '') {
    throw new ProviderInvalidError('appId', 'is required — a provider with no app cannot be reached.');
  }

  if (provider.methodKinds.length === 0) {
    throw new ProviderInvalidError('methodKinds', 'must name at least one kind of payment.');
  }

  for (const kind of provider.methodKinds) {
    if (!isPaymentMethodKind(kind)) {
      throw new ProviderInvalidError('methodKinds', `does not recognise "${kind}".`);
    }
  }

  /**
   * An offline method is fulfilled by the platform, so it has nowhere to call.
   *
   * Refused rather than ignored if one is given: a merchant who sets a URL here
   * would reasonably expect it to be reached, and silently dropping it is how a
   * store ends up believing it has an integration it does not have.
   */
  // Checked AFTER the list is known non-empty: `every` on an empty array is
  // true, so an unchecked empty list would read as "offline" and skip the URL.
  const offlineOnly = provider.methodKinds.every((kind) => kind === 'offline');
  const url = (provider.sessionUrl ?? '').trim();

  if (offlineOnly) {
    if (url !== '') {
      throw new ProviderInvalidError(
        'sessionUrl',
        'is not used by an offline method — the platform fulfils it, so nothing is called.',
      );
    }
  } else {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new ProviderInvalidError('sessionUrl', 'is not a URL.');
    }

    /**
     * HTTPS, with no exception for localhost.
     *
     * A development convenience here would be one somebody eventually ships,
     * and the thing on the wire is a payment amount and an order reference.
     */
    if (parsed.protocol !== 'https:') {
      throw new ProviderInvalidError('sessionUrl', 'must be https — a session carries an amount.');
    }
  }

  for (const currency of provider.currencies) {
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new ProviderInvalidError('currencies', `expects ISO 4217 codes; got "${currency}".`);
    }
  }

  for (const country of provider.countries) {
    if (!/^[A-Z]{2}$/.test(country)) {
      throw new ProviderInvalidError('countries', `expects ISO 3166-1 alpha-2 codes; got "${country}".`);
    }
  }
}
