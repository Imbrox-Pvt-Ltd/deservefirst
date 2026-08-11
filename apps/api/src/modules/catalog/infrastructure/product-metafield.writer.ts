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
      .table<{ id: string; namespace: string; metafield_key: string; value_type: string }>(DEFINITIONS)
      .select('id', 'namespace', 'metafield_key', 'value_type')
      .where('owner_entity', 'Product')
      .whereNull('deleted_at')
      .get();

    return rows.map((row) => ({
      id: String(row.id),
      namespace: String(row.namespace),
      key: String(row.metafield_key),
      valueType: String(row.value_type),
    }));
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
