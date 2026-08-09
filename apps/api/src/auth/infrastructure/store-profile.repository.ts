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

import { Binder, writerFor } from '../../core/database/bind';
import type { QueryExecutor } from '../../core/list-engine';
import { postgresDialect, type SqlDialect } from '../../core/list-engine/dialect';
import type { StoreAddress, StoreProfile } from '../domain/store-profile';

interface Row extends Record<string, unknown> {}

export class SqlStoreProfileRepository {
  constructor(
    private readonly executor: QueryExecutor,
    private readonly dialect: SqlDialect = postgresDialect,
  ) {}

  private q(name: string): string {
    return this.dialect.quoteIdentifier(name);
  }

  /**
   * The profile, plus the organisation the store belongs to.
   *
   * Joined rather than fetched separately because the settings rail shows the
   * organisation above the store and had the name HARDCODED — correct for the
   * seed data, and wrong for every other install, which is the kind of thing
   * that survives review precisely because it looks right on screen.
   */
  async get(storeId: string): Promise<(StoreProfile & { organizationName: string }) | null> {
    const bind = new Binder(this.dialect);
    const sql = `SELECT s.${this.q('name')} AS ${this.q('name')},
            s.${this.q('contact_email')} AS ${this.q('contact_email')},
            s.${this.q('contact_phone')} AS ${this.q('contact_phone')},
            s.${this.q('time_zone')} AS ${this.q('time_zone')},
            s.${this.q('default_locale')} AS ${this.q('default_locale')},
            s.${this.q('base_currency')} AS ${this.q('base_currency')},
            s.${this.q('address_line1')} AS ${this.q('address_line1')},
            s.${this.q('address_line2')} AS ${this.q('address_line2')},
            s.${this.q('address_city')} AS ${this.q('address_city')},
            s.${this.q('address_province')} AS ${this.q('address_province')},
            s.${this.q('address_postal_code')} AS ${this.q('address_postal_code')},
            s.${this.q('address_country_code')} AS ${this.q('address_country_code')},
            o.${this.q('name')} AS ${this.q('organization_name')}
        FROM ${this.q('stores')} s
        LEFT JOIN ${this.q('organizations')} o ON o.${this.q('id')} = s.${this.q('organization_id')}
        WHERE s.${this.q('id')} = ${bind.add(storeId)}
          AND s.${this.q('deleted_at')} IS NULL
        LIMIT 1`;
    const statement = bind.finish(sql);
    const rows = await this.executor.query<Row>(statement.sql, statement.parameters);
    const row = rows[0];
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
    const writer = writerFor(this.executor, 'saving the store profile');
    const bind = new Binder(this.dialect);

    const sql = `UPDATE ${this.q('stores')}
        SET ${this.q('name')} = ${bind.add(profile.name)},
            ${this.q('contact_email')} = ${bind.add(profile.contactEmail)},
            ${this.q('contact_phone')} = ${bind.add(profile.contactPhone)},
            ${this.q('time_zone')} = ${bind.add(profile.timeZone)},
            ${this.q('default_locale')} = ${bind.add(profile.defaultLocale)},
            ${this.q('base_currency')} = ${bind.add(profile.baseCurrency)},
            ${this.q('address_line1')} = ${bind.add(profile.address.line1)},
            ${this.q('address_line2')} = ${bind.add(profile.address.line2)},
            ${this.q('address_city')} = ${bind.add(profile.address.city)},
            ${this.q('address_province')} = ${bind.add(profile.address.province)},
            ${this.q('address_postal_code')} = ${bind.add(profile.address.postalCode)},
            ${this.q('address_country_code')} = ${bind.add(profile.address.countryCode)},
            ${this.q('updated_at')} = CURRENT_TIMESTAMP(3),
            ${this.q('version')} = ${this.q('version')} + 1
        WHERE ${this.q('id')} = ${bind.add(storeId)}
          AND ${this.q('deleted_at')} IS NULL`;

    const statement = bind.finish(sql);
    await writer.execute(statement.sql, statement.parameters);
  }
}
