/**
 * Delivery · api/delivery.controller.ts
 * Where a merchant sets what delivery costs.
 *
 * Writes, deliberately separate from the generic read surface a resource
 * declaration gives for free. A rate is validated by the domain before it is
 * stored — `assertOfflineRateValid` refuses a band typed the wrong way round, a
 * "free" rate that charges, and a country code that is not one — because every
 * one of those is a rate a merchant would configure, watch never appear at
 * checkout, and have nothing to explain it.
 *
 * The code is generated from the name when a merchant does not supply one. It
 * is the identity a customer's chosen rate is matched on, so it must exist and
 * must not change when the rate is renamed — a merchant should not have to know
 * that to add "Standard delivery".
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import { assertOfflineRateValid, type OfflineRate } from '../domain';

export interface DeliveryServices {
  rateServiceFor(storeId: string): OfflineRateService;
}

/** What the controller needs of storage, so it does not depend on a repository. */
export interface OfflineRateService {
  list(): Promise<readonly OfflineRate[]>;
  get(id: string): Promise<OfflineRate | null>;
  create(rate: Omit<OfflineRate, 'id'>): Promise<OfflineRate>;
  update(id: string, rate: Omit<OfflineRate, 'id'>): Promise<OfflineRate>;
  remove(id: string): Promise<void>;
}

/**
 * A URL-safe code from a merchant's chosen name.
 *
 * Only used when they did not supply one. Renaming later keeps the original
 * code, because changing it would silently reselect a different service for
 * every customer who had already chosen this one.
 */
function codeFrom(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug === '' ? 'rate' : slug;
}

/** Country codes from whatever the form sent, ignoring anything that is not one. */
function countriesFrom(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : String(value ?? '')
        .split(',')
        .filter(Boolean);

  const seen = new Set<string>();
  for (const entry of raw) {
    const code = String(entry ?? '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code)) seen.add(code);
  }
  return [...seen];
}

/** A whole number of minor units, or NaN so the domain refuses it by name. */
function minorFrom(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  return Number(value);
}

function optionalNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  return Number(value);
}

function rateFrom(request: RouteRequest, existing: OfflineRate | null): Omit<OfflineRate, 'id'> {
  const { body } = request;
  const name = String(body.name ?? existing?.name ?? '').trim();

  return {
    name,
    // Kept from the existing rate on an edit — see `codeFrom`.
    code: String(body.code ?? existing?.code ?? codeFrom(name)).trim(),
    description: String(body.description ?? existing?.description ?? '').trim(),
    basis: String(body.basis ?? existing?.basis ?? 'flat') as OfflineRate['basis'],
    priceMinor: minorFrom(body.priceMinor ?? existing?.priceMinor),
    countries:
      body.countries === undefined ? (existing?.countries ?? []) : countriesFrom(body.countries),
    min: body.min === undefined ? (existing?.min ?? null) : optionalNumber(body.min),
    max: body.max === undefined ? (existing?.max ?? null) : optionalNumber(body.max),
    active: body.active === undefined ? (existing?.active ?? true) : body.active === true,
  };
}

const toDto = (rate: OfflineRate) => ({ ...rate });

export function deliveryController(services: DeliveryServices): ModuleController {
  const rates = (request: RouteRequest) => services.rateServiceFor(request.storeId);

  return controller('delivery', [
    {
      method: 'POST',
      path: '/shipping-rates',
      permission: 'delivery.write',
      status: 201,
      handle: async (request) => {
        const draft = rateFrom(request, null);
        // Refused here rather than at checkout, where a customer would find it.
        assertOfflineRateValid({ id: 'pending', ...draft });
        return toDto(await rates(request).create(draft));
      },
    },
    {
      method: 'PATCH',
      path: '/shipping-rates/:id',
      permission: 'delivery.write',
      handle: async (request) => {
        const service = rates(request);
        const existing = await service.get(request.params.id as string);
        if (!existing) return { status: 404, body: { message: 'No such delivery rate.' } };

        /**
         * Merged with what is already stored, not replaced.
         *
         * A merchant editing only the price sends only the price; treating the
         * absent fields as cleared would silently empty their zone and their
         * threshold, and the rate would start applying everywhere.
         */
        const draft = rateFrom(request, existing);
        assertOfflineRateValid({ id: existing.id, ...draft });
        return toDto(await service.update(existing.id, draft));
      },
    },
    {
      method: 'DELETE',
      path: '/shipping-rates/:id',
      permission: 'delivery.write',
      status: 204,
      handle: async (request) => {
        await rates(request).remove(request.params.id as string);
        return null;
      },
    },
  ]);
}
