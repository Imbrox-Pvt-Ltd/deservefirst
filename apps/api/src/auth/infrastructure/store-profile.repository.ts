/**
 * Auth · infrastructure/store-profile.repository.ts
 * Reading and writing the store record's own identity.
 *
 * `stores` is organisation-scoped rather than store-scoped — the row IS the
 * store — so the usual `store_id = ?` guard is written as `id = ?` here. That is
 * the same isolation, spelled the only way it can be for this table: a caller
 * can only ever name the store its request is already scoped to, because the id
 * comes from the request context and not from the body.
 * Layer: infrastructure.
 */

import type { StoreAddress, StoreProfile } from '../domain/store-profile';

import { parseEnabledLocales } from '../../core/entity-toolkit/translations';
import { add, as, col, compare, now, type Query } from '../../core/query';

interface Row extends Record<string, unknown> {}

export class SqlStoreProfileRepository {
  constructor(private readonly query: Query) {}

  /**
   * The profile, plus the organisation the store belongs to.
   *
   * Joined rather than fetched separately because the settings rail shows the
   * organisation above the store and had the name HARDCODED — correct for the
   * seed data, and wrong for every other install, which is the kind of thing
   * that survives review precisely because it looks right on screen.
   *
   * `scope: 'none'` because `stores` is the table that DEFINES a store rather
   * than one scoped by it, and the id is the argument. The adapter would have
   * nothing sensible to inject here, and saying so is better than a predicate
   * that reads as tenancy and is not.
   */
  async get(storeId: string): Promise<(StoreProfile & { organizationName: string }) | null> {
    const row = await this.query
      .table<Row>('stores', { scope: 'none', alias: 's' })
      .select(
        as(col('s.name'), 'name'),
        as(col('s.contact_email'), 'contact_email'),
        as(col('s.contact_phone'), 'contact_phone'),
        as(col('s.time_zone'), 'time_zone'),
        as(col('s.default_locale'), 'default_locale'),
        as(col('s.locales'), 'locales'),
        as(col('s.base_currency'), 'base_currency'),
        as(col('s.address_line1'), 'address_line1'),
        as(col('s.address_line2'), 'address_line2'),
        as(col('s.address_city'), 'address_city'),
        as(col('s.address_province'), 'address_province'),
        as(col('s.address_postal_code'), 'address_postal_code'),
        as(col('s.address_country_code'), 'address_country_code'),
        as(col('o.name'), 'organization_name'),
      )
      .leftJoin('organizations', compare(col('o.id'), '=', col('s.organization_id')), 'o')
      .where('s.id', storeId)
      .whereNull('s.deleted_at')
      .first();

    if (!row) return null;

    const text = (value: unknown) =>
      value === null || value === undefined || String(value).trim() === '' ? null : String(value);

    return {
      name: String(row.name ?? ''),
      contactEmail: text(row.contact_email),
      contactPhone: text(row.contact_phone),
      /**
       * Defaults applied on READ, not stored on every row.
       *
       * A store created before these columns existed has nulls, and a settings
       * screen that renders an empty time zone invites somebody to "fix" it by
       * picking whatever is first in the list. Answering with what the platform
       * actually behaves as is the honest reading.
       */
      timeZone: String(row.time_zone ?? 'UTC'),
      defaultLocale: String(row.default_locale ?? 'en-US'),
      /**
       * The same read for a store that has never opened the languages card and
       * one that has (**B51-004**): a null column means "the default only",
       * which is what such a store publishes in.
       */
      locales: parseEnabledLocales(row.locales, String(row.default_locale ?? 'en-US')),
      baseCurrency: String(row.base_currency ?? 'USD'),
      organizationName: String(row.organization_name ?? ''),
      address: {
        line1: text(row.address_line1),
        line2: text(row.address_line2),
        city: text(row.address_city),
        province: text(row.address_province),
        postalCode: text(row.address_postal_code),
        countryCode: text(row.address_country_code),
      } satisfies StoreAddress,
    };
  }

  async put(storeId: string, profile: StoreProfile): Promise<void> {
    await this.query
      .table('stores', { scope: 'none' })
      .where('id', storeId)
      .whereNull('deleted_at')
      .update({
        name: profile.name,
        contact_email: profile.contactEmail,
        contact_phone: profile.contactPhone,
        time_zone: profile.timeZone,
        default_locale: profile.defaultLocale,
        // JSON text, because the column is JSON — the reader parses a string
        // and accepts an array, so both dialects' drivers land somewhere it
        // understands.
        locales: JSON.stringify([...profile.locales]),
        base_currency: profile.baseCurrency,
        address_line1: profile.address.line1,
        address_line2: profile.address.line2,
        address_city: profile.address.city,
        address_province: profile.address.province,
        address_postal_code: profile.address.postalCode,
        address_country_code: profile.address.countryCode,
        updated_at: now(),
        version: add(col('version'), 1),
      });
  }
}
