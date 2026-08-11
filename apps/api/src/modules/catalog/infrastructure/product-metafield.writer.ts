/**
 * Catalog · infrastructure/product-metafield.writer.ts
 * A product's custom fields, and the definitions that give them meaning.
 *
 * **B44-001, the last column.** `products_metafields` is the fourth table in
 * this family with the shape the SEO satellites, `products_tags` and
 * `product_images` all had: the storefront reads it, the theme filters on it,
 * and nothing in the API ever wrote a row. A merchant importing a catalogue
 * with a `Care guide` column lost it silently.
 *
 * The definition is the whole point. A metafield without one has no type, no
 * validation and no label — so this reads the store's definitions first and
 * writes nothing it cannot describe.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import type { StoreId } from '@deservefirst/contracts';

import { validateMetafieldValue } from '../../../core/entity-toolkit';
import { metafieldTypeOf, metafieldValueOf } from '../domain';
import { Query } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';

const TABLE = 'products_metafields';
const DEFINITIONS = 'metafield_definitions';

/** A definition as the import needs it: what it is called and what it holds. */
export interface MetafieldDefinitionRow {
  readonly id: string;
  readonly namespace: string;
  readonly key: string;
  /** As stored — `single_line_text_field`. Mapped by the domain, not here. */
  readonly valueType: string;
  /**
   * What the merchant called it, and what they wrote about it.
   *
   * Read for the screen (**B49-003**): a panel labelled `directions` is a panel
   * showing this platform's storage key, and the merchant already named the
   * field "Care guide" when they defined it.
   */
  readonly name?: string;
  readonly description?: string | null;
}

export class ProductMetafieldWriter {
  private readonly query: Query;

  constructor(executor: QueryExecutor, dialect: SqlDialect) {
    this.query = new Query(executor, dialect, { storeScopedTables: [TABLE, DEFINITIONS] });
  }

  /**
   * Every Product metafield definition this store has.
   *
   * Read once per import rather than per row: a five-thousand-row file would
   * otherwise ask the same question five thousand times, and the answer cannot
   * change mid-import because this import never creates one.
   */
  async definitions(): Promise<MetafieldDefinitionRow[]> {
    const rows = await this.query
      .table<{
        id: string;
        namespace: string;
        metafield_key: string;
        value_type: string;
        name: string | null;
        description: string | null;
      }>(DEFINITIONS)
      .select('id', 'namespace', 'metafield_key', 'value_type', 'name', 'description')
      .where('owner_entity', 'Product')
      .whereNull('deleted_at')
      .get();

    return rows.map((row) => ({
      id: String(row.id),
      namespace: String(row.namespace),
      key: String(row.metafield_key),
      valueType: String(row.value_type),
      name: String(row.name ?? row.metafield_key),
      description: (row.description as string | null) ?? null,
    }));
  }

  /**
   * The values a product holds, keyed by `namespace.key` (**B49-003**).
   *
   * Read alongside the definitions rather than joined onto them: a value whose
   * definition has since been deleted still exists in the table, and a join
   * would hide it. The screen shows the definitions, so such a value is simply
   * not offered — but it is not destroyed either, which is what makes deleting
   * a definition survivable.
   */
  async valuesOf(productId: string): Promise<Record<string, string>> {
    const rows = await this.query
      .table<{ namespace: string; metafield_key: string; value: string | null }>(TABLE)
      .select('namespace', 'metafield_key', 'value')
      .where('owner_id', productId)
      .get();

    return Object.fromEntries(
      rows.map((row) => [`${row.namespace}.${row.metafield_key}`, String(row.value ?? '')]),
    );
  }

  /**
   * Removes a value.
   *
   * Clearing a field is a real thing a merchant does, and it is not the same as
   * storing an empty string: the storefront's reader would hand a theme `''`
   * and the theme would render an empty label rather than skipping the field.
   * Absent means absent.
   */
  async clear(productId: string, namespace: string, key: string): Promise<void> {
    await this.query
      .table(TABLE)
      .where('owner_id', productId)
      .where('namespace', namespace)
      .where('metafield_key', key)
      .delete();
  }

  /**
   * Converts a raw cell, validates it, and stores it (**B49-003**).
   *
   * One implementation for both callers. The import had this logic inline and
   * the product screen would have needed it too — two copies of "what does
   * `12.50` mean for a `number_decimal`" is two answers the first time one of
   * them is edited. The refusals are the platform's own: the type map for a
   * definition this platform cannot validate, and `validateMetafieldValue` for
   * a value the definition itself refuses.
   */
  async save(
    productId: string,
    definition: MetafieldDefinitionRow,
    raw: string,
  ): Promise<void> {
    const type = metafieldTypeOf(definition.valueType);
    if (!type) {
      throw Object.assign(
        new Error(`"${definition.namespace}.${definition.key}" has a type this platform cannot validate.`),
        { status: 422, code: 'validation_failed' },
      );
    }

    const parsed = metafieldValueOf(type, raw);
    if ('error' in parsed) {
      throw Object.assign(new Error(parsed.error), {
        status: 422,
        code: 'validation_failed',
        pointer: `${definition.namespace}.${definition.key}`,
      });
    }

    validateMetafieldValue(
      {
        id: definition.id,
        storeId: '' as never,
        ownerEntity: 'Product',
        namespace: definition.namespace,
        key: definition.key,
        name: definition.key,
        description: null,
        type,
        validation: {},
        storefrontAccess: 'none',
        adminAccess: 'read_write',
        translatable: false,
      } as never,
      parsed.value,
    );

    await this.write({ productId, definition, value: parsed.value });
  }

  /**
   * Writes one metafield value against its definition.
   *
   * **The stored shape is the one the READER expects, not the one that looks
   * tidiest.** The storefront's `metafieldValue` returns `String(raw)` for
   * every type except `json` and `list.*`, so a JSON-encoded string would reach
   * a theme with its quotation marks still on — `"Wash cool."` rendered
   * literally on a product page. The seed rows agree: they hold
   * `Wash cool, dry flat.` and `1200`, not JSON.
   *
   * The first version of this writer `JSON.stringify`d everything and would
   * have shipped that. It was caught by reading the reader — the same class as
   * B47-001, where the catalog wrote an object and the storefront read an
   * array.
   */
  async write(input: {
    productId: string;
    definition: MetafieldDefinitionRow;
    value: unknown;
  }): Promise<void> {
    const storeId = requireStoreContext('catalog.productMetafields').storeId as StoreId;

    /**
     * Replace rather than append: a product has one value per definition, and
     * a second import of a corrected file must not leave the old value beside
     * the new one.
     */
    await this.query
      .table(TABLE)
      .where('owner_id', input.productId)
      .where('namespace', input.definition.namespace)
      .where('metafield_key', input.definition.key)
      .delete();

    await this.query.table(TABLE).insert([
      {
        id: randomUUID(),
        store_id: storeId,
        owner_id: input.productId,
        definition_id: input.definition.id,
        namespace: input.definition.namespace,
        metafield_key: input.definition.key,
        value_type: input.definition.valueType,
        value: serialiseValue(input.definition.valueType, input.value),
      },
    ]);
  }
}

/**
 * A value in the shape `metafieldValue` will read back.
 *
 * JSON only for the types the reader parses as JSON; everything else is stored
 * as the text a theme will print. `String()` rather than a cast, so a number
 * lands as `12.5` and a boolean as `true` — which is what a Liquid filter then
 * formats.
 */
function serialiseValue(valueType: string, value: unknown): string {
  const type = valueType.trim().toLowerCase();
  if (type.startsWith('json') || type.startsWith('list.')) return JSON.stringify(value);
  return String(value);
}
