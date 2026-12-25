/**
 * Storefront · infrastructure/sql-editor-content.ts
 * Content types, their entries and custom fields, for the theme editor's pickers.
 *
 * Everything the store has is offered, and what visitors cannot see is marked:
 * a section naming a draft shows nothing until it is published, and the person
 * choosing it should know that. A field themes may not read is not offered at
 * all, because connecting to it could never show anything.
 * Layer: infrastructure.
 */

import { fieldFits, holdsEntries, isFieldOwner, plainKind, publishesPages, type FieldOwner } from '@deservefirst/contracts';

import { as, caseWhen, col, like, lower, or, type Condition, type Query } from '../../core/query';
import {
  normaliseSearchTerm,
  SEARCH_LIMIT,
  type ContentPick,
  type ContentPickType,
  type ResourceMatch,
} from '../domain';
import { LIVE_ENTRY, TYPE_OF_ENTRY } from './sql-custom-data';
import { entriesOnceNamed } from './sql-setting-names';

type Row = Record<string, unknown>;

/** Every field a type or a kind of record can have fits in one answer. */
const MOST_FIELDS = 256;

const OWNERS: Readonly<Record<FieldOwner, string>> = { article: 'Article', page: 'Page', blog: 'Blog', shop: 'Store' };

const flag = (value: unknown): boolean => value === 1 || value === true || value === '1';
const json = (value: unknown): unknown => (typeof value === 'string' ? JSON.parse(value) : value);

interface Field {
  readonly key: string;
  readonly name: string;
  readonly type: string;
  /** The content type its entries are of. */
  readonly contentTypeId: string | null;
}

export class SqlEditorContent {
  constructor(
    private readonly query: Query,
    private readonly storeId: string,
  ) {}

  /** What fits these words, the first twenty by name. */
  async search(type: ContentPickType, pick: ContentPick, words: string): Promise<readonly ResourceMatch[]> {
    if (type === 'content_field') return this.fields(pick, words);
    // Said in one case on both sides: Postgres tells capitals apart.
    const pattern = `%${normaliseSearchTerm(words).toLowerCase()}%`;
    const saying = (...columns: readonly string[]) =>
      words.trim() === '' ? null : or(...columns.map((column) => like(lower(col(column)), pattern)));
    return type === 'content_type'
      ? this.types(saying('d.name', 'd.type'))
      : this.entries(pick, saying('e.display_name', 'e.handle'));
  }

  /** What a setting names already, in its order. One that is gone is left out. */
  async resolve(type: ContentPickType, pick: ContentPick, names: readonly string[]): Promise<readonly ResourceMatch[]> {
    if (names.length === 0) return [];
    const found = new Map((await this.named(type, pick, names)).map((match) => [match.handle, match]));
    if (type !== 'entry') return names.flatMap((name) => found.get(name) ?? []);

    // Renamed since: answered under the name the setting holds, as pages and posts are.
    const full = (name: string) => (pick.of === null ? name : `${pick.of}/${name}`);
    const missing = names.filter((name) => !found.has(name));
    const once = await entriesOnceNamed(this.query, this.storeId, missing.map(full));
    const now = new Map(
      missing.flatMap((name) => {
        const entry = once.get(full(name));
        return entry ? [[name, pick.of === null ? `${name.split('/')[0]}/${entry.handle}` : entry.handle] as const] : [];
      }),
    );
    const renamed = now.size === 0 ? [] : await this.named(type, pick, [...now.values()]);
    return names.flatMap((name) => {
      const match = found.get(name) ?? renamed.find(({ handle }) => handle === now.get(name));
      if (!match) return [];
      return match.handle === name ? [match] : [{ ...match, handle: name, now: match.handle }];
    });
  }

  private named(type: ContentPickType, pick: ContentPick, names: readonly string[]): Promise<readonly ResourceMatch[]> {
    if (type === 'content_field') return this.fields(pick, '');
    if (type === 'content_type') return this.types(null, names);
    return this.entries(pick, null, names);
  }

  private async types(saying: Condition | null, names?: readonly string[]): Promise<readonly ResourceMatch[]> {
    const query = this.query
      .table<Row>('metaobject_definitions', { scope: 'none', alias: 'd' })
      .select(as(col('d.type'), 'type'), as(col('d.name'), 'name'), as(col('d.on_storefront'), 'on_storefront'))
      .where('d.store_id', this.storeId)
      .whereNull('d.deleted_at')
      .orderBy('d.name', 'ASC')
      .orderBy('d.id', 'ASC')
      .limit(names ? names.length : SEARCH_LIMIT);
    if (saying) query.whereCondition(saying);
    if (names) query.whereIn('d.type', [...names]);
    return (await query.get()).map((row) => ({
      handle: String(row.type),
      title: String(row.name),
      subtitle: null,
      published: row.on_storefront === null || flag(row.on_storefront),
    }));
  }

  /** Entries of one type, or of every type with `type/handle` for a name. */
  private async entries(
    { of }: ContentPick,
    saying: Condition | null,
    names?: readonly string[],
  ): Promise<readonly ResourceMatch[]> {
    const full = of === null;
    const query = this.query
      .table<Row>('metaobject_entries', { scope: 'none', alias: 'e' })
      .select(
        as(col('e.handle'), 'handle'),
        as(col('e.display_name'), 'display_name'),
        as(col('d.type'), 'type'),
        as(col('d.name'), 'type_name'),
        as(caseWhen([{ when: LIVE_ENTRY(), then: 1 }], 0), 'published'),
      )
      .join('metaobject_definitions', TYPE_OF_ENTRY(), 'd')
      .where('e.store_id', this.storeId)
      .whereNull('e.deleted_at')
      .whereNotNull('e.handle')
      .orderBy('e.display_name', 'ASC')
      .orderBy('e.id', 'ASC');
    if (!full) query.where('d.type', of);
    if (saying) query.whereCondition(saying);
    if (names) query.whereIn('e.handle', names.map((name) => name.split('/').pop()!));
    // The same handle may be in several types; what is asked for is picked out by its full name.
    else query.limit(SEARCH_LIMIT);
    return (await query.get()).map((row) => ({
      handle: full ? `${String(row.type)}/${String(row.handle)}` : String(row.handle),
      title: String(row.display_name ?? '') || String(row.handle),
      subtitle: full ? String(row.type_name) : null,
      published: flag(row.published),
    }));
  }

  /** The fields of a type, or those a store added to its posts, pages or blogs. */
  private async fields(pick: ContentPick, words: string): Promise<readonly ResourceMatch[]> {
    const said = words.trim().toLowerCase();
    const owner = pick.record !== null && isFieldOwner(pick.record) ? pick.record : null;
    const fields = owner ? await this.ofRecords(owner) : pick.of ? await this.ofType(pick.of) : [];
    const entryType = pick.entryType === null ? null : await this.idOfType(pick.entryType);
    return fields
      .filter(({ type }) => pick.fits === null || fieldFits(pick.fits, type))
      .filter(({ type }) => pick.kinds.length === 0 || pick.kinds.includes(type))
      .filter(({ type, contentTypeId }) => pick.entryType === null || !holdsEntries(type) || contentTypeId === entryType)
      .filter(({ key, name }) => said === '' || key.includes(said) || name.toLowerCase().includes(said))
      .map(({ key, name, type }) => ({ handle: key, title: name, subtitle: type, published: true }));
  }

  private async ofType(type: string): Promise<readonly Field[]> {
    const row = await this.typeRow(type);
    const fields = row ? json(row.fields) : null;
    return (Array.isArray(fields) ? fields : []).map((field: Row) => ({
      key: String(field.key),
      name: String(field.name),
      type: String(field.type),
      contentTypeId: typeof field.contentTypeId === 'string' ? field.contentTypeId : null,
    }));
  }

  private async ofRecords(owner: FieldOwner): Promise<readonly Field[]> {
    const rows = await this.query
      .table<Row>('metafield_definitions', { scope: 'none' })
      .select('namespace', 'metafield_key', 'name', 'value_type', 'validation')
      .where('store_id', this.storeId)
      .where('owner_entity', OWNERS[owner])
      .where('storefront_access', 'public_read')
      .whereNull('deleted_at')
      .orderBy('name', 'ASC')
      .limit(MOST_FIELDS)
      .get();
    return rows.map((row) => {
      const held = (json(row.validation) ?? {}) as Row;
      return {
        key: `${String(row.namespace)}.${String(row.metafield_key)}`,
        name: String(row.name),
        type: plainKind(String(row.value_type)),
        contentTypeId: typeof held.metaobjectDefinitionId === 'string' ? held.metaobjectDefinitionId : null,
      };
    });
  }

  private async idOfType(type: string): Promise<string | null> {
    const row = await this.typeRow(type);
    return row ? String(row.id) : null;
  }

  private typeRow(type: string): Promise<Row | null> {
    return this.query
      .table<Row>('metaobject_definitions', { scope: 'none' })
      .select('id', 'fields')
      .where('store_id', this.storeId)
      .where('type', type)
      .whereNull('deleted_at')
      .first()
      .then((row) => row ?? null);
  }

  /**
   * The entry somebody chose to see a template with, published or not.
   * One without a page of its own, or that is gone, is not one to see.
   */
  async sample(
    type: string,
    handle: string,
  ): Promise<{ readonly id: string; readonly address: string; readonly handle: string; readonly published: boolean } | null> {
    const row = await this.query
      .table<Row>('metaobject_entries', { scope: 'none', alias: 'e' })
      .select(
        as(col('e.id'), 'id'),
        as(col('d.address'), 'address'),
        as(col('d.has_pages'), 'has_pages'),
        as(col('d.on_storefront'), 'on_storefront'),
        as(caseWhen([{ when: LIVE_ENTRY(), then: 1 }], 0), 'published'),
      )
      .join('metaobject_definitions', TYPE_OF_ENTRY(), 'd')
      .where('e.store_id', this.storeId)
      .where('d.type', type)
      .where('e.handle', handle)
      .whereNull('e.deleted_at')
      .first();
    if (!row) {
      const name = `${type}/${handle}`;
      const once = (await entriesOnceNamed(this.query, this.storeId, [name])).get(name);
      return once && once.handle !== handle ? this.sample(type, once.handle) : null;
    }
    const settings = {
      hasPages: flag(row.has_pages),
      address: typeof row.address === 'string' ? row.address : null,
      onStorefront: row.on_storefront === null || flag(row.on_storefront),
    };
    if (!publishesPages(settings)) return null;
    return { id: String(row.id), address: settings.address, handle, published: flag(row.published) };
  }
}
