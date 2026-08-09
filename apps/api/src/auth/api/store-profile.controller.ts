/**
 * Auth · api/store-profile.controller.ts
 * The store's own identity, which the General settings screen edits.
 *
 * Not the layered-settings endpoint, deliberately. `PUT /platform/effective-settings/{key}`
 * serves values a module DECLARED and the platform may hold a default for; a
 * store's name, contact address and base currency are none of those. The General
 * screen used to post them there anyway, and the API refused every one with
 * "No module declares a setting called …" — six fields that looked editable, took
 * typing, and could not be saved.
 * Layer: api.
 */

import { controller, type ModuleController, type RouteRequest } from '../../core/http/controller';
import {
  applyStoreProfile,
  assertStoreProfileValid,
  CURRENCIES,
  LOCALES,
  StoreProfileInvalid,
  TIME_ZONES,
  type StoreProfile,
} from '../domain/store-profile';

export interface StoreProfileServices {
  get(storeId: string): Promise<StoreProfile | null>;
  put(storeId: string, profile: StoreProfile): Promise<void>;
}

export interface StaffServices {
  forStore(storeId: string): Promise<readonly unknown[]>;
}

const notFound = () =>
  Object.assign(new Error('This store is no longer here.'), { status: 404, code: 'not_found' });

/**
 * The choices travel with the values.
 *
 * The screen renders a select per field and the valid options are decided by
 * the domain, so shipping the list from here keeps the two from drifting — a
 * dropdown offering a zone the API refuses is a form that fails on save for a
 * reason the merchant cannot see.
 */
const CHOICES = { timeZones: TIME_ZONES, locales: LOCALES, currencies: CURRENCIES };

export function storeProfileController(
  services: StoreProfileServices,
  staff?: StaffServices,
): ModuleController {
  return controller('auth', [
    {
      /**
       * Who can get into this store, and as what.
       *
       * Read-only. Inviting somebody is an invitation flow with an email and an
       * acceptance, and half of that — a form that adds a row nobody can sign in
       * with — would be worse than the honest absence the screen states.
       */
      method: 'GET',
      path: '/staff',
      permission: 'store.settings.read',
      handle: async (request: RouteRequest) =>
        staff ? staff.forStore(request.storeId as string) : [],
    },
    {
      method: 'GET',
      path: '/store-profile',
      permission: 'store.settings.read',
      handle: async (request: RouteRequest) => {
        const profile = await services.get(request.storeId as string);
        if (!profile) throw notFound();
        return { ...profile, choices: CHOICES };
      },
    },
    {
      method: 'PATCH',
      path: '/store-profile',
      permission: 'store.settings.manage',
      handle: async (request: RouteRequest) => {
        const current = await services.get(request.storeId as string);
        if (!current) throw notFound();

        const { body } = request;
        const field = (key: string): string | null | undefined => {
          if (!(key in body)) return undefined;
          const value = body[key];
          return value === null ? null : String(value);
        };

        const next = applyStoreProfile(current, {
          name: field('name'),
          contactEmail: field('contactEmail'),
          contactPhone: field('contactPhone'),
          timeZone: field('timeZone'),
          defaultLocale: field('defaultLocale'),
          baseCurrency: field('baseCurrency'),
        });

        try {
          assertStoreProfileValid(next);
        } catch (error) {
          if (error instanceof StoreProfileInvalid) {
            throw Object.assign(new Error(error.message), {
              status: 422,
              code: 'validation_failed',
              pointer: error.field,
            });
          }
          throw error;
        }

        await services.put(request.storeId as string, next);
        return { ...next, choices: CHOICES };
      },
    },
  ]);
}
