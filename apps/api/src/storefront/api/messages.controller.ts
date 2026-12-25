/**
 * Storefront · api/messages.controller.ts
 * Triaging contact messages: a status, the unread count, and deleting one. And
 * the subscribers kept beside them, as a file.
 *
 * Reading them is not here, because the generic surface serves that from the
 * resource declaration. Writing a list endpoint here would be a second way
 * into the same rows, and the two would eventually disagree about filtering.
 *
 * Changing a status IS module-owned, though, and the reason is the transition
 * rules below rather than the update itself.
 *
 * Whoever reads messages also marks them. Deleting one, and taking the
 * subscribers' addresses away as a file, need `store.messages.manage`.
 * Layer: api.
 */

import type { RequestContext } from '@deservefirst/contracts';

import { controller, FileResult, type ModuleController, type RouteRequest } from '../../core/http/controller';

export type MessageStatus = 'new' | 'read' | 'replied' | 'spam';

const STATUSES: readonly MessageStatus[] = ['new', 'read', 'replied', 'spam'];

export interface MessageServices {
  unread(): Promise<number>;
  remove(id: string): Promise<{ id: string }>;
  setStatus(id: string, status: MessageStatus): Promise<{ id: string; status: MessageStatus }>;
}

export interface SubscriberServices {
  lastExport(storeId: string, forPartner?: boolean): Promise<{ at: string; by: string | null } | null>;
  export(context: RequestContext, language: 'en' | 'fr'): Promise<AsyncIterable<string>>;
}

export function messagesController(
  services: MessageServices,
  subscribers: SubscriberServices,
): ModuleController {
  return controller('storefront', [
    {
      method: 'GET',
      path: '/contact-messages/unread',
      permission: 'store.messages.read',
      handle: async () => ({ unread: await services.unread() }),
    },
    {
      method: 'GET',
      path: '/contact-messages/subscribers/last-export',
      permission: 'store.messages.read',
      handle: async (request: RouteRequest) => ({ lastExport: await subscribers.lastExport(request.storeId, request.context.accessType === 'partner') }),
    },
    {
      method: 'GET',
      path: '/contact-messages/subscribers.csv',
      permission: 'store.messages.manage',
      handle: async (request: RouteRequest) =>
        new FileResult(
          'text/csv; charset=utf-8',
          'subscribers.csv',
          await subscribers.export(request.context, request.query.get('language') === 'fr' ? 'fr' : 'en'),
        ),
    },
    {
      method: 'DELETE',
      path: '/contact-messages/:id',
      permission: 'store.messages.manage',
      handle: (request: RouteRequest) => services.remove(request.params.id as string),
    },
    {
      method: 'PATCH',
      path: '/contact-messages/:id',
      permission: 'store.messages.read',
      handle: async (request: RouteRequest) => {
        const status = String(request.body.status ?? '');

        if (!STATUSES.includes(status as MessageStatus)) {
          /**
           * Named rather than a bare 400.
           *
           * The valid values are a closed set a caller cannot guess from a
           * refusal, and an integration triaging messages from a helpdesk needs
           * to know them without reading our source.
           */
          throw Object.assign(
            new Error(`"${status}" is not a message status. Use one of: ${STATUSES.join(', ')}.`),
            // `status`, which is what the transport's error handler reads —
            // `statusCode` falls through and is served as a 500.
            { status: 422 },
          );
        }

        return services.setStatus(request.params.id as string, status as MessageStatus);
      },
    },
  ]);
}
