/**
 * Storefront · api/notifications.controller.ts
 * The emails a store sends: on or off, who gets them, and what they say.
 *
 * The storefront's, because it sends them: a store without it has none, and the
 * module's own switch says so here too.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import type { StoreEmailService } from '../application/store-email-service';
import type { NotificationService } from '../application/notification-service';

const READ = 'store.settings.read';
const MANAGE = 'store.settings.manage';
/** The longest text allowed, in the characters that take the most bytes. */
const TEMPLATE_BYTES = 128 * 1024;

export interface NotificationServices {
  notificationsFor(storeId: string): NotificationService;
  storeEmailFor(storeId: string): StoreEmailService;
}

export function notificationsController(services: NotificationServices): ModuleController {
  const of = (request: RouteRequest) => services.notificationsFor(request.storeId);
  const name = (request: RouteRequest) => String(request.params.name);
  return controller('storefront', [
    {
      method: 'GET',
      path: '/notifications',
      permission: READ,
      handle: (request) => of(request).overview(request.context.permissions.includes(MANAGE)),
    },
    {
      // Takes no address: it writes to the one the store has saved.
      method: 'POST',
      path: '/store-email/confirmation',
      permission: MANAGE,
      handle: (request) => services.storeEmailFor(request.storeId).ask(),
    },
    {
      method: 'POST',
      path: '/notification-recipients',
      permission: MANAGE,
      status: 201,
      handle: (request) => of(request).addRecipient(request.body.userId),
    },
    {
      method: 'DELETE',
      path: '/notification-recipients/:userId',
      permission: MANAGE,
      handle: (request) => of(request).removeRecipient(String(request.params.userId)),
    },
    {
      method: 'PATCH',
      path: '/notifications/:name',
      permission: MANAGE,
      handle: (request) => of(request).setEnabled(name(request), request.body.enabled),
    },
    { method: 'GET', path: '/notifications/:name/template', permission: READ, handle: (request) => of(request).template(name(request)) },
    { method: 'PUT', path: '/notifications/:name/template', permission: MANAGE, bodyLimit: TEMPLATE_BYTES, handle: (request) => of(request).save(name(request), request.body) },
    {
      // Puts the platform's words back. Not a DELETE, because it says over which version.
      method: 'POST',
      path: '/notifications/:name/template/revert',
      permission: MANAGE,
      handle: (request) => of(request).revert(name(request), request.body.version),
    },
    {
      method: 'POST',
      path: '/notifications/:name/template/preview',
      permission: MANAGE,
      bodyLimit: TEMPLATE_BYTES,
      handle: (request) => of(request).preview(name(request), request.body),
    },
  ]);
}
