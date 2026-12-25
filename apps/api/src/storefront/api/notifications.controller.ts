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

const isPartner = (request: RouteRequest): boolean => request.context.accessType === 'partner';

/** Who hears from the store, and of what, is for its own people: it would go on after a partner has left. */
const ownPeopleOnly = <T>(handle: (request: RouteRequest) => T) => (request: RouteRequest): T => {
  if (isPartner(request)) {
    throw Object.assign(new Error('A partner cannot choose who gets the store\u2019s emails.'), {
      status: 403, code: 'forbidden', reason: 'partner.error.storeEmail',
    });
  }
  return handle(request);
};

export function notificationsController(services: NotificationServices): ModuleController {
  const of = (request: RouteRequest) => services.notificationsFor(request.storeId);
  const name = (request: RouteRequest) => String(request.params.name);
  return controller('storefront', [
    {
      method: 'GET',
      path: '/notifications',
      permission: READ,
      handle: (request) => of(request).overview(request.context.permissions.includes(MANAGE), isPartner(request)),
    },
    {
      // Takes no address: it writes to the one the store has saved.
      method: 'POST',
      path: '/store-email/confirmation',
      permission: MANAGE,
      handle: ownPeopleOnly((request) => services.storeEmailFor(request.storeId).ask()),
    },
    {
      method: 'POST',
      path: '/notification-recipients',
      permission: MANAGE,
      status: 201,
      handle: ownPeopleOnly((request) => of(request).addRecipient(request.body.userId)),
    },
    {
      method: 'DELETE',
      path: '/notification-recipients/:userId',
      permission: MANAGE,
      handle: ownPeopleOnly((request) => of(request).removeRecipient(String(request.params.userId))),
    },
    {
      method: 'PATCH',
      path: '/notifications/:name',
      permission: MANAGE,
      handle: ownPeopleOnly((request) => of(request).setEnabled(name(request), request.body.enabled)),
    },
    { method: 'GET', path: '/notifications/:name/template', permission: READ, handle: (request) => of(request).template(name(request), isPartner(request)) },
    { method: 'PUT', path: '/notifications/:name/template', permission: MANAGE, bodyLimit: TEMPLATE_BYTES, handle: (request) => of(request).save(name(request), request.body, isPartner(request)) },
    {
      // Puts the platform's words back. Not a DELETE, because it says over which version.
      method: 'POST',
      path: '/notifications/:name/template/revert',
      permission: MANAGE,
      handle: (request) => of(request).revert(name(request), request.body.version, isPartner(request)),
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
