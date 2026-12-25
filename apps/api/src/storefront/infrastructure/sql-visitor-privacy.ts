/**
 * Storefront · infrastructure/sql-visitor-privacy.ts
 * The one row of privacy settings a store has, and its custom pixels.
 *
 * Scoped to a store named by the caller, like `sql-preferences.ts`: the public
 * storefront reads both, having resolved its store from a hostname.
 * Layer: infrastructure.
 */

import type { QueryExecutor } from '../../core/list-engine';
import type { SqlDialect } from '../../core/list-engine/dialect';
import { now, Query } from '../../core/query';
import { purposesOf, type Pixel, type PixelCard } from '../domain/pixels';
import {
  BANNER_POSITIONS,
  BANNER_SCHEMES,
  regionsOf,
  type VisitorPrivacy,
} from '../domain/visitor-privacy';

interface Row extends Record<string, unknown> {}

const PRIVACY = 'storefront_privacy';
const PIXELS = 'storefront_pixels';

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
/** One driver hands a JSON column over as text, another as the value. */
const json = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};
const isOn = (value: unknown) => value === true || Number(value) === 1;

abstract class OfStore {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect, protected readonly storeId: string) {
    this.query = new Query(executor, dialect, { storeScopedTables: [PRIVACY, PIXELS] });
  }

  protected rows(table: string) {
    return this.query.forStore(this.storeId).table<Row>(table);
  }
}

export class SqlVisitorPrivacy extends OfStore {
  async read(): Promise<VisitorPrivacy | null> {
    const row = await this.rows(PRIVACY)
      .select(
        'banner_on', 'banner_regions', 'banner_title', 'banner_text', 'banner_position', 'banner_scheme',
        'opt_out_on', 'opt_out_regions', 'opt_out_text', 'version',
      )
      .where('id', this.storeId)
      .first();
    if (!row) return null;
    return {
      banner: {
        on: isOn(row.banner_on),
        regions: regionsOf(json(row.banner_regions)) ?? [],
        title: text(row.banner_title),
        text: text(row.banner_text),
        position: BANNER_POSITIONS.find((one) => one === row.banner_position) ?? 'bottom',
        scheme: BANNER_SCHEMES.find((one) => one === row.banner_scheme) ?? 'light',
      },
      optOut: {
        on: isOn(row.opt_out_on),
        regions: regionsOf(json(row.opt_out_regions)) ?? [],
        text: text(row.opt_out_text),
      },
      version: Number(row.version),
    };
  }

  /** Writes only over the version before `next`; false when somebody else has. */
  async write({ banner, optOut, version }: VisitorPrivacy): Promise<boolean> {
    const values = {
      banner_on: banner.on,
      banner_regions: JSON.stringify(banner.regions),
      banner_title: banner.title,
      banner_text: banner.text,
      banner_position: banner.position,
      banner_scheme: banner.scheme,
      opt_out_on: optOut.on,
      opt_out_regions: JSON.stringify(optOut.regions),
      opt_out_text: optOut.text,
      version,
      updated_at: now(),
    };
    if (version > 1) {
      const changed = await this.rows(PRIVACY).where('id', this.storeId).where('version', version - 1).update(values);
      return changed > 0;
    }
    try {
      await this.rows(PRIVACY).insert([{ id: this.storeId, created_at: now(), ...values }]);
      return true;
    } catch (error) {
      // Two first saves at once: the primary key let one of them in.
      if (await this.read()) return false;
      throw error;
    }
  }
}

export class SqlPixels extends OfStore {
  private static readonly CARD = ['id', 'purposes', 'sells_data', 'version'] as const;

  async all(): Promise<readonly Pixel[]> {
    const rows = await this.rows(PIXELS).select(...SqlPixels.CARD, 'name', 'code', 'connected', 'partner_ids').orderBy('created_at', 'ASC').orderBy('id', 'ASC').get();
    return rows.map(pixel);
  }

  async byId(id: string): Promise<Pixel | null> {
    const row = await this.rows(PIXELS).select(...SqlPixels.CARD, 'name', 'code', 'connected', 'partner_ids').where('id', id).first();
    return row ? pixel(row) : null;
  }

  /** Which ones each partner added or changed. */
  async byPartner(): Promise<ReadonlyMap<string, readonly Pick<Pixel, 'id' | 'name' | 'connected'>[]>> {
    const rows = await this.rows(PIXELS).select('id', 'name', 'connected', 'partner_ids').whereNotNull('partner_ids').orderBy('name', 'ASC').get();
    const found = new Map<string, Pick<Pixel, 'id' | 'name' | 'connected'>[]>();
    for (const row of rows) {
      for (const partnerId of partnersIn(row)) {
        found.set(partnerId, [...(found.get(partnerId) ?? []), { id: String(row.id), name: String(row.name), connected: isOn(row.connected) }]);
      }
    }
    return found;
  }

  /** What a page has to know, without the code. */
  async connected(): Promise<readonly PixelCard[]> {
    const rows = await this.rows(PIXELS).select(...SqlPixels.CARD).where('connected', true).orderBy('created_at', 'ASC').orderBy('id', 'ASC').get();
    return rows.map(card);
  }

  async insert(next: Pixel): Promise<void> {
    await this.rows(PIXELS).insert([{ id: next.id, created_at: now(), ...columns(next) }]);
  }

  async update(next: Pixel): Promise<boolean> {
    const changed = await this.rows(PIXELS).where('id', next.id).where('version', next.version - 1).update(columns(next));
    return changed > 0;
  }

  async remove(id: string): Promise<void> {
    await this.rows(PIXELS).where('id', id).delete();
  }
}

const columns = (next: Pixel) => ({
  name: next.name,
  code: next.code,
  connected: next.connected,
  purposes: JSON.stringify(next.purposes),
  sells_data: next.sellsData,
  partner_ids: next.partnerIds?.length ? JSON.stringify(next.partnerIds) : null,
  version: next.version,
  updated_at: now(),
});

const partnersIn = (row: Row): readonly string[] => {
  const ids = json(row.partner_ids);
  return Array.isArray(ids) ? ids.map(String) : [];
};

const card = (row: Row): PixelCard => ({
  id: String(row.id),
  // Unreadable is treated as asking for everything, never as asking for nothing.
  purposes: purposesOf(json(row.purposes)) ?? ['preferences', 'analytics', 'marketing'],
  sellsData: isOn(row.sells_data),
  version: Number(row.version),
});

const pixel = (row: Row): Pixel => ({
  ...card(row),
  name: String(row.name),
  code: text(row.code) ?? '',
  connected: isOn(row.connected),
  partnerIds: partnersIn(row),
});
