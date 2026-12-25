/**
 * Auth · api/partner.controller.ts
 * The merchant's half of the partner gate.
 *
 * Only the store-scoped side lives here, because only the store-scoped side can:
 * every route mounted this way runs inside a store's context and is authorised
 * against that store. The partner's own routes — listing its clients, asking for
 * access — belong to no store at all and are mounted separately on the platform
 * surface, where a partner-scoped context is what identifies the caller.
 *
 * Splitting them is not tidiness. A route that answers "which partners may work
 * here" must be answerable by the merchant and nobody else, and putting it on
 * the same surface as the partner's own routes is how that gets confused.
 * Layer: api.
 */

import { controller, type ModuleController } from '../../core/http/controller';
import type { UserId } from '@deservefirst/contracts';
import type { PartnerService } from '../application/partner-service';

export interface PartnerControllerDeps {
  readonly partners: PartnerService;
  /** The custom pixels each partner added or changed in this store, by partner. */
  readonly pixelsByPartner: (
    storeId: string,
  ) => Promise<ReadonlyMap<string, readonly { id: string; name: string; connected: boolean }[]>>;
  /** Store permissions a merchant may hand to a partner, of the modules this store can use. */
  readonly grantablePermissions: () => Promise<readonly { key: string; label: string; description: string }[]>;
}

export function partnerController(deps: PartnerControllerDeps): ModuleController {
  return controller('auth', [
    {
      method: 'GET',
      path: '/partner-access',
      // The merchant's own permission, not one of the partner's. Reading who has
      // keys to your store is a store concern.
      permission: 'store.partners.manage',
      async handle({ storeId, context }) {
        const [entries, pixels] = await Promise.all([
          deps.partners.partnersForStore(storeId, context.userId as UserId), deps.pixelsByPartner(storeId),
        ]);
        return entries.map(({ partnerId, partnerName, link, readerWorksThere }) => ({
          id: link.id,
          partnerId,
          partnerName,
          status: link.status,
          accessLevel: link.accessLevel,
          permissions: link.permissions,
          createdByPartner: link.createdByPartner,
          partnerOwnsStore: link.partnerOwnsStore === true,
          requestedAt: link.requestedAt.toISOString(),
          decidedAt: link.decidedAt?.toISOString() ?? null,
          revokedReason: link.revokedReason,
          // Approved before there was a limit, or paused since: it opens nothing until it is approved again.
          confirmed: link.createdByPartner || Boolean(link.confirmedAt),
          // Then somebody else has to decide about it.
          readerWorksThere,
          // Code of theirs that goes on running for visitors when their access ends.
          pixels: pixels.get(partnerId) ?? [],
        }));
      },
    },

    {
      method: 'GET',
      path: '/grantable-permissions',
      permission: 'store.partners.manage',
      /**
       * What the merchant can choose from when narrowing a partner's access.
       *
       * Read off the registry rather than written down in the screen, so a
       * permission a module adds is offerable the day it exists — the
       * alternative is a checkbox list that quietly falls behind the platform.
       */
      async handle() {
        const offered = new Set(deps.partners.requestable());
        return (await deps.grantablePermissions()).filter(({ key }) => offered.has(key));
      },
    },

    {
      method: 'POST',
      path: '/partner-access/:id/decide',
      permission: 'store.partners.manage',
      /**
       * Approve, narrow, or remove.
       *
       * The list comes from the body — the merchant's answer — and not from what
       * the partner asked for. Whoever answers gives only what they hold here.
       */
      async handle({ storeId, params, body, context }) {
        const link = await deps.partners.decideStoreAccess(storeId, params.id as string, {
          grant: body.grant === true,
          accessLevel: body.accessLevel as 'full' | 'limited' | undefined,
          permissions: Array.isArray(body.permissions) ? (body.permissions as string[]) : undefined,
          reason: typeof body.reason === 'string' ? body.reason : undefined,
        }, { by: { userId: context.userId as UserId, held: context.permissions } });

        return {
          id: link.id,
          status: link.status,
          accessLevel: link.accessLevel,
          permissions: link.permissions,
          decidedAt: link.decidedAt?.toISOString() ?? null,
          revokedReason: link.revokedReason,
        };
      },
    },

    {
      method: 'POST',
      path: '/partner-access/:id/ask-again',
      permission: 'store.partners.manage',
      /** Takes a refused or removed partner off the list, so that they may ask anew. It gives nothing. */
      async handle({ storeId, params, context }) {
        await deps.partners.letAskAgain(storeId, params.id as string, context.userId as UserId);
        return { id: params.id };
      },
    },
  ]);
}
