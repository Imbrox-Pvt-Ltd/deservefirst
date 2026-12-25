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
  COUNTRIES,
  CURRENCIES,
  LOCALES,
  StoreProfileInvalid,
  TIME_ZONES,
  type StoreAddress,
  type StoreProfile,
} from '../domain/store-profile';

export interface StoreProfileServices {
  get(storeId: string): Promise<StoreProfile | null>;
  put(storeId: string, profile: StoreProfile): Promise<void>;
}

export interface StaffServices {
  forStore(storeId: string): Promise<readonly unknown[]>;
}

/** Who hears from the store is for its own people: it would go on after a partner has left. */
const isPartner = (request: RouteRequest): boolean => request.context.accessType === 'partner';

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
const CHOICES = {
  timeZones: TIME_ZONES,
  locales: LOCALES,
  currencies: CURRENCIES,
  countries: COUNTRIES,
};

export function storeProfileController(
  services: StoreProfileServices,
  staff?: StaffServices,
  /** Writes in the store's history which fields changed. */
  record?: (storeId: string, changed: readonly string[]) => Promise<void>,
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
      handle: async (request: RouteRequest) => {
        // Their addresses and roles are for the store's own people.
        if (isPartner(request)) {
          throw Object.assign(new Error('A partner does not see who works in this store.'), {
            status: 403, code: 'forbidden', reason: 'partner.error.notStaff',
          });
        }
        return staff ? staff.forStore(request.storeId as string) : [];
      },
    },
    {
      method: 'GET',
      path: '/store-profile',
      permission: 'store.settings.read',
      handle: async (request: RouteRequest) => {
        const profile = await services.get(request.storeId as string);
        if (!profile) throw notFound();
        return { ...profile, choices: CHOICES, emailLocked: isPartner(request) };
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

        /**
         * The address arrives as its own object, and its keys follow the same
         * rule as the profile's: a key that is not present is left alone, and
         * an explicit null clears it. Saving the "Store details" card must not
         * blank an address nobody touched.
         */
        const addressBody =
          typeof request.body.address === 'object' && request.body.address !== null
            ? (request.body.address as Record<string, unknown>)
            : null;
        const addressField = (key: keyof StoreAddress): string | null | undefined => {
          if (!addressBody || !(key in addressBody)) return undefined;
          const value = addressBody[key];
          return value === null ? null : String(value);
        };

        /**
         * The languages card sends the whole list (**B51-004**).
         *
         * A list, not a string, so it cannot go through `field` — and absent
         * still has to mean "leave them alone", or saving the store's address
         * would drop every language but the default. Non-strings are dropped
         * here rather than stringified: `["fr-CA", 42]` is a client bug, and
         * `"42"` is a locale nothing will ever read back.
         */
        const locales = Array.isArray(body.locales)
          ? (body.locales as unknown[]).filter(
              (entry): entry is string => typeof entry === 'string',
            )
          : undefined;

        const next = applyStoreProfile(current, {
          locales,
          name: field('name'),
          contactEmail: field('contactEmail'),
          contactPhone: field('contactPhone'),
          timeZone: field('timeZone'),
          defaultLocale: field('defaultLocale'),
          baseCurrency: field('baseCurrency'),
          address: addressBody
            ? {
                line1: addressField('line1'),
                line2: addressField('line2'),
                city: addressField('city'),
                province: addressField('province'),
                postalCode: addressField('postalCode'),
                countryCode: addressField('countryCode'),
              }
            : undefined,
        });

        if (isPartner(request) && next.contactEmail !== current.contactEmail) {
          throw Object.assign(new Error('A partner cannot change where the store is written to.'), {
            status: 403, code: 'forbidden', pointer: 'contactEmail', reason: 'partner.error.storeEmail',
          });
        }

        try {
          /**
           * Validated against what is already stored (**B52-003**).
           *
           * A closed list applies to what the merchant is CHANGING. Without
           * `current` here, a store whose data predates one of these lists —
           * the demo store's bare `en` — is refused on every save of every
           * other field, pointing at something the request never sent.
           */
          assertStoreProfileValid(next, current);
        } catch (error) {
          if (error instanceof StoreProfileInvalid) {
            throw Object.assign(new Error(error.message), {
              status: 422,
              code: 'validation_failed',
              pointer: error.field,
              reason: error.reason,
              params: error.params,
            });
          }
          throw error;
        }

        await services.put(request.storeId as string, next);
        const changed = (Object.keys(next) as (keyof StoreProfile)[]).filter(
          (key) => JSON.stringify(next[key]) !== JSON.stringify(current[key]),
        );
        if (changed.length > 0) await record?.(request.storeId as string, changed);
        return { ...next, choices: CHOICES, emailLocked: isPartner(request) };
      },
    },
  ]);
}
