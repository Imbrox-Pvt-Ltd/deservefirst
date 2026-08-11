/**
 * Catalog · domain/product-import-metafields.ts
 * Custom fields a merchant's export carries (**B44-001**, the last column).
 *
 * The export writes `Metafield: custom.fabric` — one column per field, the
 * namespace and key in the header — and the value in every row. Importing them
 * is the last of the columns Batch 44 named, and the reason it waited is that
 * it is the only one whose meaning is defined by the STORE rather than by the
 * file: a metafield without a definition has no type, no validation and nothing
 * to render it, so a value written without one is a string in a table nobody
 * reads.
 *
 * The contract this batch settles, and it is the same one collections got:
 * **the import never creates a definition.** A column whose definition does not
 * exist is reported by name and not written. Creating one would let a typo in a
 * spreadsheet header add a field to a merchant's schema — and unlike a stray
 * collection, a stray definition is a thing every product form then shows.
 * Layer: domain (pure).
 */

import type { MetafieldType } from '../../../core/entity-toolkit';

/** A metafield column in the file: which field it names, and its header. */
export interface MetafieldColumn {
  readonly header: string;
  readonly namespace: string;
  readonly key: string;
}

/**
 * The metafield columns a header row declares.
 *
 * Two spellings, because two exports write them differently: the explicit
 * `Metafield: custom.fabric` and the bare `custom.fabric`. The bare form is
 * only read when it has exactly one dot and neither half collides with a column
 * this import already understands — `Body (HTML)` must never be read as
 * namespace `Body (HTML` with key `…`, and a file whose headers are ordinary
 * words must not sprout metafields.
 */
export function metafieldColumns(headers: readonly string[]): MetafieldColumn[] {
  const columns: MetafieldColumn[] = [];

  for (const header of headers) {
    const explicit = /^\s*metafields?\s*[:.]\s*([a-z0-9_]+)\.([a-z0-9_]+)\s*$/i.exec(header);
    if (explicit?.[1] && explicit[2]) {
      columns.push({ header, namespace: explicit[1].toLowerCase(), key: explicit[2].toLowerCase() });
      continue;
    }

    const bare = /^\s*([a-z][a-z0-9_]*)\.([a-z][a-z0-9_]*)\s*$/.exec(header);
    if (bare?.[1] && bare[2]) {
      columns.push({ header, namespace: bare[1], key: bare[2] });
    }
  }

  return columns;
}

/**
 * The domain's type for a definition's stored `value_type`.
 *
 * **Two vocabularies for one column, and this is the one place that knows it.**
 * The seed, the storefront and the metafield tests all use the `*_field`
 * spelling — `single_line_text_field`, `number_decimal` — because that is what
 * the reference platform's API uses and what a merchant's export carries. The
 * core domain's `MetafieldType`, which owns the validation, uses the short
 * form. Neither is wrong and both are load-bearing; what would be wrong is a
 * second mapping somewhere else, so this is exported and the import is its only
 * caller.
 *
 * Null for a type this platform cannot validate. The import refuses those
 * rather than writing a value nothing checked — an unvalidated metafield is a
 * string that will fail the first time a screen tries to render it as a date.
 */
export function metafieldTypeOf(storedType: string): MetafieldType | null {
  const known: Record<string, MetafieldType> = {
    single_line_text_field: 'single_line_text',
    multi_line_text_field: 'multi_line_text',
    rich_text_field: 'rich_text',
    number_integer: 'integer',
    number_decimal: 'decimal',
    boolean: 'boolean',
    date: 'date',
    date_time: 'date_time',
    money: 'money',
    dimension: 'dimension',
    volume: 'volume',
    weight: 'weight',
    rating: 'rating',
    url: 'url',
    json: 'json',
    file_reference: 'file_reference',
    metaobject_reference: 'metaobject_reference',
    // The short spellings too, so a definition written by this platform's own
    // domain vocabulary is understood without a round trip through the other.
    single_line_text: 'single_line_text',
    multi_line_text: 'multi_line_text',
    rich_text: 'rich_text',
    integer: 'integer',
    decimal: 'decimal',
  };

  return known[storedType.trim().toLowerCase()] ?? null;
}

/**
 * A cell parsed into the shape its type expects.
 *
 * A CSV has one type — text — and a metafield has seventeen. The conversion is
 * deliberately narrow: numbers, booleans and JSON become their own kinds and
 * everything else stays the string the merchant wrote, because guessing beyond
 * that is how `1.0` becomes a number in a text field a theme is formatting.
 *
 * Returns a reason instead of a value when the cell cannot BE that type — the
 * platform's own validator then never sees a value it would have to reject
 * with a less specific message.
 */
export function metafieldValueOf(
  type: MetafieldType,
  raw: string,
): { value: unknown } | { error: string } {
  const text = raw.trim();

  switch (type) {
    case 'integer': {
      if (!/^-?\d+$/.test(text)) return { error: `"${text}" is not a whole number` };
      return { value: Number(text) };
    }
    case 'decimal':
    case 'rating':
    case 'money':
    case 'dimension':
    case 'volume':
    case 'weight': {
      if (!/^-?\d+(\.\d+)?$/.test(text)) return { error: `"${text}" is not a number` };
      return { value: Number(text) };
    }
    case 'boolean': {
      const lowered = text.toLowerCase();
      if (['true', 'yes', '1'].includes(lowered)) return { value: true };
      if (['false', 'no', '0'].includes(lowered)) return { value: false };
      return { error: `"${text}" is not true or false` };
    }
    case 'json':
    case 'list.single_line_text':
    case 'list.metaobject_reference': {
      try {
        return { value: JSON.parse(text) };
      } catch {
        return { error: `"${text}" is not valid JSON` };
      }
    }
    default:
      return { value: text };
  }
}
