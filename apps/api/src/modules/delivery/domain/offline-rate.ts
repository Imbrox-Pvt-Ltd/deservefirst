/**
 * Delivery · domain/offline-rate.ts
 * Flat rate, free over £50, collect in store — the rates a merchant sets
 * themselves.
 *
 * The platform works these out; there is no carrier to ask. Like cash on
 * delivery on the payments side, that makes them the shipping methods that can
 * be built and proven without an account anywhere — and the ones most stores
 * actually launch with, before anybody integrates a courier.
 *
 * They produce the SAME `ShippingRate` a carrier callback produces, and that is
 * the point of putting them here rather than special-casing them at checkout. A
 * checkout that had to merge "our rates" with "their rates" would branch on the
 * source of every option, and the day a merchant uses both — flat rate at home,
 * a courier abroad — that branch is where the bug lives.
 *
 * When UPS or FedEx arrives it registers as a rate provider and its rates join
 * this list. Nothing downstream learns the difference.
 * Layer: domain (pure).
 */

import type { RateRequest, ShippingRate } from './rate-provider';

/**
 * How a merchant decided what to charge.
 *
 * A closed set, because each one is a different sum and a different thing to
 * explain to a customer. "Weight based" and "price based" look similar and are
 * not: one is decided by what a parcel weighs, the other by what is in it, and
 * a store selling feathers and anvils needs to say which.
 */
export type OfflineRateBasis = 'flat' | 'free' | 'price_based' | 'weight_based' | 'pickup';

export interface OfflineRate {
  readonly id: string;
  /**
   * The zone this rate belongs to, as a list of country codes.
   *
   * Empty means everywhere — the "Rest of world" zone every store needs so a
   * customer from an unlisted country is quoted something rather than told
   * there is no delivery.
   *
   * Rates are grouped into zones because a merchant charges differently by
   * destination and nothing else about the rate changes: £4.99 at home and £12
   * abroad is one rate with two prices, not two unrelated ones. Without this a
   * store can only have a single set of prices for the whole world.
   */
  readonly countries: readonly string[];
  /** The service code a customer's choice is remembered by. */
  readonly code: string;
  /** What a customer sees — "Standard delivery", "Collect in store". */
  readonly name: string;
  readonly description: string;
  readonly basis: OfflineRateBasis;
  /** Minor units. Zero is free, and free is a rate rather than the absence of one. */
  readonly priceMinor: number;
  /**
   * The band this rate applies within, in minor units or grams depending on the
   * basis. Null means unbounded on that end.
   *
   * Both ends inclusive, because a merchant writing "free over £50" and a
   * customer spending exactly £50 disagree about `>` versus `>=` in a way that
   * always resolves against the shop.
   */
  readonly min: number | null;
  readonly max: number | null;
  readonly active: boolean;
}

export class OfflineRateInvalidError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
  ) {
    super(`${field} ${detail}`);
    this.name = 'OfflineRateInvalidError';
  }
}

export function assertOfflineRateValid(rate: OfflineRate): void {
  if (rate.name.trim() === '') {
    throw new OfflineRateInvalidError('name', 'is required — a customer chooses it by name.');
  }

  /**
   * A code is required even though a merchant never types one in most UIs.
   *
   * It is the identity a customer's chosen rate is remembered by, so renaming
   * "Standard" to "Economy" must not silently reselect a different service.
   */
  if (rate.code.trim() === '') {
    throw new OfflineRateInvalidError('code', 'is required — a saved choice is matched on it.');
  }

  if (!Number.isInteger(rate.priceMinor) || rate.priceMinor < 0) {
    throw new OfflineRateInvalidError('priceMinor', 'must be a whole number of minor units, not negative.');
  }

  // "Free" that charges is a mislabelled rate, and the label is what a customer
  // reads before choosing.
  if (rate.basis === 'free' && rate.priceMinor !== 0) {
    throw new OfflineRateInvalidError('priceMinor', 'must be zero for a free rate.');
  }

  if (rate.min !== null && rate.min < 0) {
    throw new OfflineRateInvalidError('min', 'cannot be negative.');
  }

  for (const country of rate.countries) {
    if (!/^[A-Z]{2}$/.test(country)) {
      throw new OfflineRateInvalidError(
        'countries',
        `expects ISO 3166-1 alpha-2 codes; got "${country}".`,
      );
    }
  }

  /**
   * A band that ends before it begins matches nothing.
   *
   * Refused rather than silently never applying: a merchant who typed the two
   * numbers the wrong way round would otherwise see a rate they configured
   * simply never appear, with nothing to explain it.
   */
  if (rate.min !== null && rate.max !== null && rate.min > rate.max) {
    throw new OfflineRateInvalidError('max', 'is below min — this band would match nothing.');
  }
}

/** What the band is measured against, for this basis. */
function measureFor(rate: OfflineRate, request: RateRequest): number | null {
  switch (rate.basis) {
    case 'price_based':
      return request.items.reduce((total, item) => total + item.priceMinor * item.quantity, 0);
    case 'weight_based':
      return request.items.reduce((total, item) => total + item.grams * item.quantity, 0);
    default:
      // Flat, free and pickup apply regardless of what is in the basket.
      return null;
  }
}

/**
 * Whether this rate applies to this order.
 *
 * Both ends inclusive — see the note on `min`/`max`. A merchant writing "free
 * over £50" means a £50 order too, and the customer certainly does.
 */
export function applies(rate: OfflineRate, request: RateRequest): boolean {
  if (!rate.active) return false;

  /**
   * The destination decides the zone before anything else is considered.
   *
   * An unknown destination matches only the unrestricted rates, which is why an
   * empty list has to mean "everywhere": a store whose zones all name countries
   * would otherwise quote nothing at all to a customer it has not thought
   * about, and a checkout with no delivery option cannot be completed.
   */
  if (rate.countries.length > 0) {
    const destination = request.destination.countryCode.trim().toUpperCase();
    if (destination === '' || !rate.countries.includes(destination)) return false;
  }

  const measure = measureFor(rate, request);
  if (measure === null) return true;

  if (rate.min !== null && measure < rate.min) return false;
  if (rate.max !== null && measure > rate.max) return false;
  return true;
}

/**
 * The rate as a customer-facing option.
 *
 * Deliberately the same shape a carrier returns, so a checkout never learns
 * where an option came from.
 */
export function toShippingRate(rate: OfflineRate, currency: string): ShippingRate {
  return {
    code: rate.code,
    name: rate.name,
    description: rate.description,
    totalMinor: rate.priceMinor,
    currency: currency.trim().toUpperCase(),
    /**
     * Collection needs a phone number; delivery does not.
     *
     * A shop ringing to say "your order is ready" has no way to do it
     * otherwise, and finding that out after the customer has left is too late.
     */
    phoneRequired: rate.basis === 'pickup',
    // A merchant setting their own rates is not committing to a carrier's
    // delivery window, and inventing one would be a promise nobody made.
    minDeliveryDate: null,
    maxDeliveryDate: null,
  };
}

/**
 * Every rate a merchant has configured that applies to this order.
 *
 * Cheapest first, because that is the order a customer reads them in and the
 * one they expect the default to be in. Ties keep their configured order, so a
 * merchant who put "Standard" above "Economy" at the same price keeps that.
 */
export function offlineRatesFor(
  rates: readonly OfflineRate[],
  request: RateRequest,
): readonly ShippingRate[] {
  return rates
    .filter((rate) => applies(rate, request))
    .map((rate) => toShippingRate(rate, request.currency))
    .sort((a, b) => a.totalMinor - b.totalMinor);
}
