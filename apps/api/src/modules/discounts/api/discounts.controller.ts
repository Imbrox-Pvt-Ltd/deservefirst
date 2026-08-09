/**
 * Discounts · api/discounts.controller.ts
 * The discount endpoints, owned by the module rather than the transport.
 *
 * Store-scoped: these mount under `/{version}/discounts` and the platform
 * guarantees a store and the permission before any handler runs.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import type { DiscountService } from '../application';
import type { Discount, DiscountStatus } from '../domain';

export interface DiscountsServices {
  discounts: DiscountService;
}

const toDto = (discount: Discount) => ({
  id: discount.id,
  code: discount.code,
  kind: discount.kind,
  value: discount.value,
  currency: discount.currency,
  status: discount.status,
  startsAt: discount.startsAt?.toISOString() ?? null,
  endsAt: discount.endsAt?.toISOString() ?? null,
  minimumSubtotalMinor: discount.minimumSubtotalMinor,
  usageLimit: discount.usageLimit,
  usageCount: discount.usageCount,
  version: discount.version,
});

/** A date the browser sent, refused loudly rather than silently dropped. */
function dateOf(value: unknown, field: string): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const at = new Date(String(value));
  if (Number.isNaN(at.getTime())) {
    throw Object.assign(new Error(`${field} is not a date this platform can read`), {
      status: 422,
      code: 'validation_failed',
      pointer: field,
    });
  }
  return at;
}

function intOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

const isStatus = (value: unknown): value is DiscountStatus =>
  value === 'draft' || value === 'active' || value === 'archived';

export function discountsController(services: DiscountsServices): ModuleController {
  return controller('discounts', [
    {
      method: 'GET',
      path: '',
      permission: 'discounts.read',
      handle: async () => (await services.discounts.list()).map(toDto),
    },
    {
      method: 'GET',
      path: '/:id',
      permission: 'discounts.read',
      handle: async (request: RouteRequest) => toDto(await services.discounts.get(request.params.id!)),
    },
    {
      method: 'POST',
      path: '',
      permission: 'discounts.manage',
      status: 201,
      handle: async (request: RouteRequest) => {
        const { body } = request;
        return toDto(
          await services.discounts.create({
            code: String(body.code ?? ''),
            kind: String(body.kind ?? ''),
            value: Number(body.value ?? 0),
            currency: body.currency === undefined || body.currency === null ? null : String(body.currency),
            startsAt: dateOf(body.startsAt, 'startsAt'),
            endsAt: dateOf(body.endsAt, 'endsAt'),
            minimumSubtotalMinor: intOf(body.minimumSubtotalMinor),
            usageLimit: intOf(body.usageLimit),
          }),
        );
      },
    },
    {
      method: 'POST',
      path: '/:id/status',
      permission: 'discounts.manage',
      handle: async (request: RouteRequest) => {
        const wanted = request.body.status;
        if (!isStatus(wanted)) {
          throw Object.assign(new Error('That is not a status a discount can have'), {
            status: 422,
            code: 'validation_failed',
            pointer: 'status',
          });
        }
        return toDto(await services.discounts.setStatus(request.params.id!, wanted));
      },
    },
    {
      /**
       * What a code takes off a basket — the endpoint that makes this a
       * product rather than a list. Behind `discounts.read` because it is the
       * admin's own preview; the storefront asks through the checkout, which
       * carries no staff permission at all.
       */
      method: 'POST',
      path: '/evaluate',
      permission: 'discounts.read',
      handle: async (request: RouteRequest) => {
        const { body } = request;
        return services.discounts.evaluateCode({
          code: String(body.code ?? ''),
          subtotalMinor: Number(body.subtotalMinor ?? 0),
          currency: String(body.currency ?? 'USD'),
        });
      },
    },
  ]);
}
