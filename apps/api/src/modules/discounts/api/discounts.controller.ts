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
import { DiscountRuleError, type Discount, type DiscountStatus } from '../domain';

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

/**
 * A date the browser sent, refused loudly rather than silently dropped.
 *
 * Refused as a `DiscountRuleError` rather than a hand-rolled 422 (**B66-005**).
 * The old throw carried an English sentence with the field name inside it, so
 * it was merchant-visible copy no catalogue could reach — and it sat two
 * functions away from the rules that had just been migrated. The FIELD is the
 * pointer, so the sentence does not have to name it and no English identifier
 * has to be interpolated into French (**B58-005**).
 */
function dateOf(value: unknown, field: string): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const at = new Date(String(value));
  if (Number.isNaN(at.getTime())) {
    throw new DiscountRuleError(field, 'discount.rule.dateUnreadable');
  }
  return at;
}

function intOf(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
}

/**
 * A usage limit the merchant sent.
 *
 * Empty still means unlimited. Anything else is handed to the domain as a
 * number it can refuse: `intOf` used to turn `"ten"` into `null`, and `null`
 * means without limit — so a typo silently created an unlimited code. A
 * fraction is left as a fraction for the same reason: truncating `1.9` to
 * `1` stored a limit the merchant did not type.
 */
function usageLimitOf(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    if (/^[+-]?\d+$/.test(trimmed)) return Number(trimmed);
    return Number.NaN;
  }
  if (typeof value === 'number') return value;
  return Number.NaN;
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
            usageLimit: usageLimitOf(body.usageLimit),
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
          // A key rather than a sentence, same as every other refusal this
          // module can raise (**B66-005**).
          throw new DiscountRuleError('status', 'discount.rule.statusUnknown');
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
