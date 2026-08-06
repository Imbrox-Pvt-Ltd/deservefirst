/**
 * Payments · api/payments.controller.ts
 * Where a merchant sets how they take money themselves.
 *
 * Only the OFFLINE methods. A provider that an app installs registers through
 * the app, not through here — a merchant editing another company's payment
 * integration by hand is how a store ends up with credentials nobody can
 * account for.
 *
 * Instructions are required by the domain and that requirement is the point of
 * this screen: a customer who chooses bank transfer and is shown nothing has no
 * way to pay, the order sits waiting for money that never arrives, and neither
 * side knows why.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../../core/http/controller';
import { assertOfflineMethodValid, type OfflineMethod } from '../domain';

export interface PaymentsServices {
  offlineMethodServiceFor(storeId: string): OfflineMethodService;
}

export interface OfflineMethodService {
  list(): Promise<readonly OfflineMethod[]>;
  get(id: string): Promise<OfflineMethod | null>;
  create(method: Omit<OfflineMethod, 'id'>): Promise<OfflineMethod>;
  update(id: string, method: Omit<OfflineMethod, 'id'>): Promise<OfflineMethod>;
  remove(id: string): Promise<void>;
}

function methodFrom(request: RouteRequest, existing: OfflineMethod | null): Omit<OfflineMethod, 'id'> {
  const { body } = request;

  return {
    name: String(body.name ?? existing?.name ?? '').trim(),
    instructions: String(body.instructions ?? existing?.instructions ?? ''),
    requiresApproval:
      body.requiresApproval === undefined
        ? (existing?.requiresApproval ?? false)
        : body.requiresApproval === true,
    active: body.active === undefined ? (existing?.active ?? true) : body.active === true,
  };
}

const toDto = (method: OfflineMethod) => ({ ...method });

export function paymentsController(services: PaymentsServices): ModuleController {
  const methods = (request: RouteRequest) => services.offlineMethodServiceFor(request.storeId);

  return controller('payments', [
    {
      method: 'POST',
      path: '/payment-methods',
      permission: 'payments.write',
      status: 201,
      handle: async (request) => {
        const draft = methodFrom(request, null);
        assertOfflineMethodValid({ id: 'pending', ...draft });
        return toDto(await methods(request).create(draft));
      },
    },
    {
      method: 'PATCH',
      path: '/payment-methods/:id',
      permission: 'payments.write',
      handle: async (request) => {
        const service = methods(request);
        const existing = await service.get(request.params.id as string);
        if (!existing) return { status: 404, body: { message: 'No such payment method.' } };

        /**
         * Merged, not replaced — a merchant turning a method off sends only
         * `active`, and clearing their instructions in the process would leave
         * a method that cannot be turned back on without retyping them.
         */
        const draft = methodFrom(request, existing);
        assertOfflineMethodValid({ id: existing.id, ...draft });
        return toDto(await service.update(existing.id, draft));
      },
    },
    {
      /**
       * Deactivating and deleting are different acts and both are offered.
       *
       * A merchant pausing cash on delivery for a week wants it back with its
       * instructions intact; one removing it permanently does not. Only
       * offering delete would make the common case destructive.
       */
      method: 'DELETE',
      path: '/payment-methods/:id',
      permission: 'payments.write',
      status: 204,
      handle: async (request) => {
        await methods(request).remove(request.params.id as string);
        return null;
      },
    },
  ]);
}
