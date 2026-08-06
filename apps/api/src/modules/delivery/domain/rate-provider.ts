/**
 * Delivery · domain/rate-provider.ts
 * An app that answers "what would it cost to send this, and how long?"
 *
 * The same extension model as a payment provider, on purpose: an app registers
 * a callback URL, the platform reaches it at a moment the platform decides, and
 * the answer arrives in a shape defined here. A carrier integration and a
 * payment integration are the same kind of thing — a third party asked a
 * question mid-checkout — and giving them two different mechanisms would mean
 * two sets of retry rules, two failure stories and two things to learn.
 *
 * What makes this different from payments is the failure posture. A payment
 * provider that does not answer means one payment method is missing. A shipping
 * provider that does not answer can mean NO shipping options, which is a
 * checkout nobody can complete — so everything here is built to lose as little
 * as possible when a provider misbehaves:
 *
 *   · one malformed rate is dropped, not the whole response
 *   · one failing provider does not remove another's rates
 *   · a rate that would mislead a customer is dropped rather than shown
 *
 * Layer: domain (pure).
 */

/** What a provider is asked, and what it must be able to answer from. */
export interface RateRequest {
  readonly currency: string;
  readonly destination: {
    readonly countryCode: string;
    readonly postalCode?: string | null;
    readonly province?: string | null;
    readonly city?: string | null;
  };
  readonly items: readonly {
    readonly variantId: string;
    readonly quantity: number;
    readonly grams: number;
    readonly priceMinor: number;
  }[];
}

/**
 * One option a customer can choose.
 *
 * `code` is the identity, not the name. A merchant renames "Express" to
 * "Next day" and a customer's chosen rate must survive it — matching on the
 * name would silently reselect a different service, or none.
 */
export interface ShippingRate {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  /** Minor units, as all money is here. */
  readonly totalMinor: number;
  readonly currency: string;
  readonly phoneRequired: boolean;
  /** ISO dates, when the carrier is willing to commit to them. */
  readonly minDeliveryDate: string | null;
  readonly maxDeliveryDate: string | null;
}

export interface RateProviderRegistration {
  readonly id: string;
  readonly appId: string;
  readonly name: string;
  /** Where the platform asks. HTTPS only — see `assertRateProviderValid`. */
  readonly callbackUrl: string;
  readonly active: boolean;
}

export class RateProviderInvalidError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(`${field} ${detail}`);
    this.name = 'RateProviderInvalidError';
  }
}

export function assertRateProviderValid(provider: RateProviderRegistration): void {
  if (provider.name.trim() === '') {
    throw new RateProviderInvalidError('name', 'is required — a merchant has to recognise it.');
  }
  if (provider.appId.trim() === '') {
    throw new RateProviderInvalidError('appId', 'is required — a provider with no app cannot be reached.');
  }

  let url: URL;
  try {
    url = new URL(provider.callbackUrl);
  } catch {
    throw new RateProviderInvalidError('callbackUrl', 'is not a URL.');
  }

  /**
   * HTTPS, for the same reason payments require it: the request carries a
   * customer's address and what they are buying.
   */
  if (url.protocol !== 'https:') {
    throw new RateProviderInvalidError('callbackUrl', 'must be https — the request carries an address.');
  }
}

/** An ISO date, or null for anything that is not one. */
function isoDateOrNull(value: unknown): string | null {
  const given = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(given)) return null;
  const parsed = new Date(given);
  return Number.isNaN(parsed.getTime()) ? null : given.slice(0, 10);
}

/**
 * One rate from a provider, or null if it cannot be shown to a customer.
 *
 * Null rather than a thrown error, because the caller drops the rate and keeps
 * the rest. One carrier returning a broken "Saturday delivery" must not cost a
 * customer the three good options beside it.
 *
 * Every rejection below is a rate that would mislead somebody:
 *
 *   · no code — the choice cannot be matched back on the next request, so the
 *     customer's selection silently becomes a different service or none
 *   · no name — an unlabelled radio button in a checkout
 *   · a price that is not a whole number of minor units — money that cannot be
 *     charged, and a total that will not reconcile
 *   · a negative price — a carrier paying the customer to take the parcel
 *   · a currency that is not the one being charged — a £5 rate shown on a
 *     €40 order, which a customer reads as five euros
 */
export function narrowRate(raw: unknown, expected: { currency: string }): ShippingRate | null {
  if (!raw || typeof raw !== 'object') return null;
  const rate = raw as Record<string, unknown>;

  const code = String(rate.code ?? rate.service_code ?? '').trim();
  const name = String(rate.name ?? rate.service_name ?? '').trim();
  if (code === '' || name === '') return null;

  const currency = String(rate.currency ?? '').trim().toUpperCase();
  if (currency !== expected.currency.trim().toUpperCase()) return null;

  const total = Number(rate.totalMinor ?? rate.total_price);
  if (!Number.isFinite(total) || !Number.isInteger(total) || total < 0) return null;

  const min = isoDateOrNull(rate.minDeliveryDate ?? rate.min_delivery_date);
  const max = isoDateOrNull(rate.maxDeliveryDate ?? rate.max_delivery_date);

  return {
    code,
    name,
    description: String(rate.description ?? '').trim(),
    totalMinor: total,
    currency,
    phoneRequired: rate.phoneRequired === true || rate.phone_required === true,
    /**
     * A window that ends before it starts is dropped on both ends.
     *
     * "Arrives between Friday and Tuesday" read backwards is a promise the
     * carrier did not make, and showing no estimate is better than showing a
     * wrong one a customer plans their week around.
     */
    minDeliveryDate: min !== null && max !== null && min > max ? null : min,
    maxDeliveryDate: min !== null && max !== null && min > max ? null : max,
  };
}

/**
 * Everything usable in one provider's answer.
 *
 * Duplicate codes are collapsed to the FIRST occurrence rather than the
 * cheapest: a provider sending the same code twice is confused about its own
 * catalogue, and picking between them would hide that while making the
 * customer's saved choice ambiguous.
 */
export function narrowRates(raw: unknown, expected: { currency: string }): readonly ShippingRate[] {
  if (!Array.isArray(raw)) return [];

  const seen = new Set<string>();
  const rates: ShippingRate[] = [];

  for (const entry of raw) {
    const rate = narrowRate(entry, expected);
    if (!rate || seen.has(rate.code)) continue;
    seen.add(rate.code);
    rates.push(rate);
  }

  return rates;
}
