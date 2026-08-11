/**
 * Catalog · domain/product-import-variants.ts
 * Several rows that are one product (**B44-001**).
 *
 * A shirt in three sizes is **three rows** in every catalogue export this
 * industry produces: one carries the product — title, description, vendor — and
 * the rest carry only the handle and their own option value, price and SKU. An
 * importer that treats a row as a product turns that shirt into three products
 * called "Linen Shirt", "" and "", of which two are refused for having no
 * title. Batch 46 named this as still dropped; this is the grouping that fixes
 * it.
 *
 * The interesting decisions are all about what a group MEANS:
 *
 * **The first row wins the product.** Later rows in a group may repeat the
 * title or leave it blank; either way their product fields are ignored rather
 * than merged. Merging would let row 7 quietly change the description a
 * merchant wrote in row 2, and no cell in a spreadsheet says "this one is
 * authoritative".
 *
 * **A row with neither a title nor a handle belongs to nothing.** It is refused
 * where it stands rather than attached to whatever came before, because
 * "whatever came before" is a guess that gets a price onto the wrong product.
 *
 * **Options come from the file, not from a schema.** `Option1 Name` /
 * `Option1 Value` is how the export writes them, and the distinct values across
 * a group are the option's values.
 * Layer: domain (pure).
 */

import type { ImportRowError, MappedProductRow } from './product-import';

/** One variant line: its option values and what the file says about it. */
export interface ImportVariantRow {
  readonly line: number;
  /** Option name → value, e.g. `{ Size: 'Small', Colour: 'Red' }`. */
  readonly optionValues: Readonly<Record<string, string>>;
  readonly priceAmount: string | null;
  readonly sku: string | null;
  readonly inventoryQuantity: number | null;
}

/** The rows that together are one product. */
export interface ImportProductGroup {
  /** The row that carries the product's own fields. */
  readonly lead: MappedProductRow;
  /**
   * Its variant lines, including the lead's own when it names options.
   *
   * Empty when the file gives the product no options at all, which is the
   * single-row case every earlier batch handled — a product with no variants.
   */
  readonly variants: readonly ImportVariantRow[];
}

/**
 * Option columns, in the shape a real export writes them.
 *
 * Numbered because a product may have up to three options and a CSV has no
 * nesting. `Option1 Name` is repeated on every row of a group in most exports,
 * which is redundant and harmless — the name is read from whichever row has it.
 */
const OPTION_SLOTS = [1, 2, 3] as const;

const normalise = (header: string): string => header.toLowerCase().replace(/[^a-z0-9]/g, '');

function cell(row: Record<string, string>, aliases: readonly string[]): string {
  for (const [header, value] of Object.entries(row)) {
    if (aliases.includes(normalise(header))) return (value ?? '').trim();
  }
  return '';
}

const VARIANT_COLUMNS = {
  sku: ['variantsku', 'sku'],
  inventory: ['variantinventoryqty', 'inventoryqty', 'inventoryquantity', 'quantity', 'stock'],
} as const;

/** The option name/value pairs a row carries, in slot order. */
export function optionPairsOf(row: Record<string, string>): { name: string; value: string }[] {
  const pairs: { name: string; value: string }[] = [];

  for (const slot of OPTION_SLOTS) {
    const name = cell(row, [`option${slot}name`, `option${slot}`]);
    const value = cell(row, [`option${slot}value`]);
    // A name with no value is a column the export always writes and this row
    // does not use — the second option on a product that only has one.
    if (name !== '' && value !== '') pairs.push({ name, value });
  }

  return pairs;
}

/** Whether a file uses option columns at all — for the ignored-column report. */
export function hasOptionColumns(headers: readonly string[]): boolean {
  const seen = headers.map(normalise);
  return OPTION_SLOTS.some((slot) => seen.includes(`option${slot}value`));
}

/**
 * A whole number of units, or a reason.
 *
 * Refused rather than rounded: `12.5` in a stock column means the file is not
 * what this import thinks it is, and quietly storing 12 would put a number
 * nobody wrote onto a shelf.
 */
export function parseInventory(raw: string): { quantity: number } | { error: string } | null {
  const text = raw.trim();
  if (text === '') return null;

  if (!/^-?\d+$/.test(text)) return { error: `is not a whole number: "${text}"` };

  const quantity = Number(text);
  if (quantity < 0) return { error: 'cannot be negative' };
  return { quantity };
}

/** What the file says about one variant, or the reasons it does not. */
export function mapVariantRow(
  row: Record<string, string>,
  line: number,
  priceAmount: string | null,
): { ok: true; variant: ImportVariantRow } | { ok: false; errors: ImportRowError[] } {
  const pairs = optionPairsOf(row);
  const errors: ImportRowError[] = [];

  const inventory = parseInventory(cell(row, VARIANT_COLUMNS.inventory));
  if (inventory && 'error' in inventory) {
    errors.push({ line, column: 'inventory', message: inventory.error });
  }

  if (errors.length > 0) return { ok: false, errors };

  const sku = cell(row, VARIANT_COLUMNS.sku);
  return {
    ok: true,
    variant: {
      line,
      optionValues: Object.fromEntries(pairs.map((pair) => [pair.name, pair.value])),
      priceAmount,
      sku: sku === '' ? null : sku,
      inventoryQuantity: inventory && 'quantity' in inventory ? inventory.quantity : null,
    },
  };
}

/**
 * The options a group implies: each name, with the values the file used.
 *
 * Order is the order of first appearance, both for names and for values, so a
 * merchant who wrote Small / Medium / Large gets them in that order rather than
 * alphabetically — the matrix is generated from this, and the order is what
 * they will see on the product screen.
 *
 * Duplicate values are collapsed. `buildVariantMatrix` refuses an option that
 * repeats a value, and a repeat here is not a mistake in the file: it is what
 * a full matrix looks like, where `Small` appears once per colour.
 */
export function optionsOf(variants: readonly ImportVariantRow[]): { name: string; values: string[] }[] {
  const options = new Map<string, string[]>();

  for (const variant of variants) {
    for (const [name, value] of Object.entries(variant.optionValues)) {
      const values = options.get(name) ?? [];
      if (!values.includes(value)) values.push(value);
      options.set(name, values);
    }
  }

  return [...options].map(([name, values]) => ({ name, values }));
}

/** The signature a variant is matched by: its option values, in option order. */
export function variantSignature(
  optionNames: readonly string[],
  optionValues: Readonly<Record<string, string>>,
): string {
  return optionNames.map((name) => (optionValues[name] ?? '').toLowerCase()).join(' / ');
}
