/**
 * Gift cards · api/gift-cards.controller.ts
 * The gift card endpoints, owned by the module rather than the transport.
 *
 * Store-scoped: these mount under `/{version}/gift-cards` and the platform
 * guarantees a store and the permission before any handler runs.
 *
 * The DTO is the security boundary. `toDto` cannot leak a code because it is
 * built from a `GiftCard`, and a `GiftCard` has never held one — the only
 * response in the platform carrying a code is the 201 from `POST ''`, and it is
 * assembled separately so that it is impossible to add by accident.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import type { GiftCardService } from '../application';
import type { GiftCard } from '../domain';

export interface GiftCardsServices {
  giftCards: GiftCardService;
}

const toDto = (card: GiftCard) => ({
  id: card.id,
  /**
   * The last four, never the code. A merchant matching a card to a customer's
   * email has enough; anybody reading a response body does not.
   */
  lastFour: card.lastFour,
  initialBalanceMinor: card.initialBalanceMinor,
  balanceMinor: card.balanceMinor,
  currency: card.currency,
  status: card.status,
  expiresAt: card.expiresAt?.toISOString() ?? null,
  customerId: card.customerId,
  note: card.note,
  version: card.version,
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

const textOf = (value: unknown): string | null =>
  value === undefined || value === null || String(value).trim() === '' ? null : String(value).trim();

export function giftCardsController(services: GiftCardsServices): ModuleController {
  /**
   * `gift-cards`, matching the manifest id, because this one string is three
   * things at once: the mount path, the key the access evaluator looks the
   * module up by, and the event context. An underscore would have read better
   * in the URL and is not a legal event context — and a name that did not match
   * the manifest made every request 403 "disabled platform-wide", because the
   * evaluator was looking for a module nobody had declared.
   *
   * The MERCHANT-facing address is unaffected: the admin screen lives at
   * `/store/{handle}/gift_cards`, the reference's own URL, which is what the
   * resource's `urlSegment` records.
   */
  return controller('gift-cards', [
    {
      method: 'GET',
      path: '',
      permission: 'giftCards.read',
      handle: async () => (await services.giftCards.list()).map(toDto),
    },
    {
      method: 'GET',
      path: '/:id',
      permission: 'giftCards.read',
      handle: async (request: RouteRequest) => toDto(await services.giftCards.get(request.params.id!)),
    },
    {
      /**
       * The one response in the platform that carries a code.
       *
       * It is spread onto the DTO here, deliberately visible, rather than added
       * to `toDto` behind a flag — a flag is something somebody flips, and this
       * has to stay the only place it can happen.
       */
      method: 'POST',
      path: '',
      permission: 'giftCards.manage',
      status: 201,
      handle: async (request: RouteRequest) => {
        const { body } = request;
        const issued = await services.giftCards.issue({
          initialBalanceMinor: Number(body.initialBalanceMinor ?? 0),
          currency: String(body.currency ?? ''),
          expiresAt: dateOf(body.expiresAt, 'expiresAt'),
          customerId: textOf(body.customerId),
          note: textOf(body.note),
        });

        return {
          ...toDto(issued.card),
          code: issued.code,
          /**
           * Said in the payload, not just in a screen's copy. A client that
           * stores this response and shows it later is the failure mode, and
           * the response itself should tell whoever wrote that client.
           */
          codeShownOnce: true,
        };
      },
    },
    {
      method: 'POST',
      path: '/:id/disabled',
      permission: 'giftCards.manage',
      handle: async (request: RouteRequest) =>
        toDto(
          await services.giftCards.setDisabled(request.params.id!, request.body.disabled === true),
        ),
    },
    {
      method: 'POST',
      path: '/:id/balance',
      permission: 'giftCards.manage',
      handle: async (request: RouteRequest) =>
        toDto(
          await services.giftCards.adjustBalance(
            request.params.id!,
            Number(request.body.balanceMinor ?? 0),
          ),
        ),
    },
    {
      /**
       * What a card would pay towards an amount — a quote, and nothing is taken.
       *
       * Behind `giftCards.read` because it is the admin's own preview; a
       * shopper's card is checked through the checkout, which carries no staff
       * permission at all.
       */
      method: 'POST',
      path: '/quote',
      permission: 'giftCards.read',
      handle: async (request: RouteRequest) => {
        const { body } = request;
        return services.giftCards.quote({
          code: String(body.code ?? ''),
          amountDueMinor: Number(body.amountDueMinor ?? 0),
          currency: String(body.currency ?? 'USD'),
        });
      },
    },
  ]);
}
