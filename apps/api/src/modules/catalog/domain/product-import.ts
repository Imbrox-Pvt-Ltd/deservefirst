/**
 * Catalog · domain/product-import.ts
 * Turning one row of a merchant's spreadsheet into a product, or into a reason.
 *
 * **B17-009 / B43-005.** §3.15 asks for a real migration path rather than an
 * Import button, and the sentence in the bar that matters is "per-row refusal":
 * a file of two hundred products where three rows are wrong must import
 * a hundred and ninety-seven and say exactly what was wrong with the other
 * three. The failure modes this is written against are both worse than an
 * error:
 *
 *   - **Silent skip.** A row that vanishes is a product a merchant believes
 *     they imported. They find out when a customer cannot buy it.
 *   - **All-or-nothing.** One bad price rejects the file, so the merchant edits
 *     a spreadsheet blind and uploads again, five times.
 *
 * Everything here is pure and per row. It knows nothing about how the file
 * arrived, what the store's currency is, or whether the handle it proposes is
 * already taken — that last one belongs to `ProductService.create`, which
 * already disambiguates, and re-deciding it here would be a second answer.
 * Layer: domain (pure).
 */

import { metafieldColumns } from './product-import-metafields';

/** Where a value came from, so an error can name the cell and not just the row. */
export interface ImportRowError {
  /** The 1-based line in the file, header included — what the merchant sees. */
  readonly line: number;
  readonly column: string;
  readonly message: string;
}

/**
 * A row that will become a product.
 *
 * The price is carried as the STRING the merchant wrote plus the store's
 * currency, not as a number. `moneyFromDecimalString` knows that "24.50" is
 * 2450 and that JPY has no minor unit; multiplying by 100 here would be a
 * second implementation of money, and it would be wrong for two currencies out
 * of the box.
 */
export interface MappedProductRow {
  readonly line: number;
  readonly title: string;
  readonly description: string;
  readonly handle: string | null;
  readonly vendor: string | null;
  readonly productType: string | null;
  readonly priceAmount: string;
  readonly status: 'draft' | 'active';
  /**
   * The path this product lived at in the store it came from (**B17-009**).
   *
   * The reason a migration is more than a data copy: every link, every ad and
   * every search result still points at the old address. Optional — a merchant
   * starting fresh has none — and one per row rather than a separate map file,
   * because a map that travels separately from the products is a map that goes
   * out of date on the first re-export.
   */
  readonly redirectFrom: string | null;
  /** Free-form tags. The storefront already filters a collection page by these. */
  readonly tags: readonly string[];
  /** Manual collections this product joins, by handle or title. */
  readonly collections: readonly string[];
  /** The product's photograph on the old store, if the file names one. */
  readonly imageSrc: string | null;
}

export type ImportRowOutcome =
  | { readonly ok: true; readonly row: MappedProductRow }
  | { readonly ok: false; readonly errors: readonly ImportRowError[] };

/**
 * The columns understood, and the names a real export is likely to use.
 *
 * Aliases rather than one canonical spelling, because a merchant exports from
 * somewhere else and gets `Title`/`Body (HTML)`/`Variant Price`, and telling
 * them to rename their columns first is how an import becomes a chore they do
 * not finish. Matching is case-insensitive and ignores spaces and underscores,
 * so `Product Type`, `product_type` and `producttype` are one column.
 */
const COLUMNS = {
  title: ['title', 'name', 'productname'],
  description: ['description', 'bodyhtml', 'body'],
  handle: ['handle', 'slug', 'urlhandle'],
  vendor: ['vendor', 'brand'],
  productType: ['producttype', 'type', 'category'],
  price: ['price', 'variantprice', 'unitprice'],
  status: ['status', 'published'],
  redirectFrom: ['redirectfrom', 'oldurl', 'oldpath', 'previousurl'],
  /**
   * Carried since Batch 46 (**B44-001**).
   *
   * Both are comma-separated lists, because that is what every export writes
   * for a repeating value — and it is why `parseCsv` quoting matters: a cell
   * reading `"Sale, Linen"` is one field with two values, and a naive split on
   * the FILE's commas would have made it two columns long ago.
   */
  tags: ['tags', 'tag'],
  /**
   * Where the product's photograph lives on the store being left (**B47-002**).
   *
   * A URL on somebody else's server, which is why fetching it is a security
   * decision rather than a mapping one — see `core/net/fetch-remote-file`.
   */
  imageSrc: ['imagesrc', 'image', 'imageurl', 'featuredimage'],
  /**
   * `category` is deliberately NOT an alias here — `productType` already claims
   * it. One header must mean one thing: a file with a `Category` column would
   * otherwise set the product's type AND create a collection of the same name,
   * and a merchant would find a collection they never asked for.
   */
  collections: ['collections', 'collection'],
} as const;

/**
 * A header reduced to letters and digits.
 *
 * Everything else goes, not just spaces and underscores — and that is a fix,
 * not a flourish. The first version stripped `[\s_-]` only, so `Body (HTML)`
 * normalised to `body(html)`, matched no alias, and the description was
 * dropped. The import reported the row as **created**, because it was: the
 * product existed with an empty description, and nothing in the response said
 * a column had been ignored. It was found by reading the table.
 *
 * `Body (HTML)` is not an unusual header. It is what the most common product
 * export in this industry writes, which means the failure would have been the
 * default experience.
 */
const normalise = (header: string): string => header.toLowerCase().replace(/[^a-z0-9]/g, '');

/** The value for a logical column, or `''` when the file does not carry it. */
function valueOf(row: Record<string, string>, aliases: readonly string[]): string {
  for (const [header, value] of Object.entries(row)) {
    if (aliases.includes(normalise(header))) return (value ?? '').trim();
  }
  return '';
}

/** Which header a merchant actually wrote, for an error that names their column. */
function headerOf(row: Record<string, string>, aliases: readonly string[], fallback: string): string {
  for (const header of Object.keys(row)) {
    if (aliases.includes(normalise(header))) return header;
  }
  return fallback;
}

/**
 * A price a merchant could plausibly have typed, or a reason it was refused.
 *
 * A currency symbol and thousands separators are accepted, because a
 * spreadsheet column formatted as currency exports as `$1,299.00` and refusing
 * that would refuse most real files. A comma is accepted ONLY where it groups
 * thousands exactly — `1,299.00`, `12,000` — and refused everywhere else.
 *
 * That refusal is the point. `12,50` is twelve-fifty in half the world and
 * twelve thousand five hundred in the other half, and there is nothing in a CSV
 * to say which. Guessing turns a €12.50 candle into €1,250 on a live
 * storefront, or the reverse, and the merchant finds out from an order. A
 * refused row costs them one edit; a guessed one can cost them the sale or the
 * margin, and they never learn why.
 */
export function parsePriceAmount(raw: string): { amount: string } | { error: string } {
  const text = raw.trim();
  if (text === '') return { error: 'is missing' };
  // Before anything reads it: a cell of a megabyte took twelve seconds.
  if (text.length > 64) return { error: 'is too long to be a price' };

  // Symbols and codes at either end: `$12.00`, `12.00 USD`, `€12.00`.
  const bare = text.replace(/^[^\d.,-]+/, '').replace(/[^\d.,-]+$/, '').trim();

  if (bare.includes(',') && !/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(bare)) {
    return {
      error:
        'uses a comma this import will not guess at — write it as 1299.00, because "12,50" means ' +
        'twelve-fifty in some places and twelve thousand five hundred in others',
    };
  }

  const digits = bare.replace(/,/g, '');
  if (digits.startsWith('-')) return { error: 'cannot be negative' };
  if (!/^\d+(\.\d+)?$/.test(digits)) return { error: `is not a number: "${text}"` };

  return { amount: digits };
}

/**
 * Whether an imported product goes live.
 *
 * **Draft unless the file says otherwise, and a blank is a draft.** An import
 * that publishes by default puts products a merchant has never looked at onto
 * a live storefront, at prices a mapping mistake may have changed by a factor
 * of a hundred. The same decision the partner-catalog adoption path already
 * makes, for the same reason.
 */
function statusFrom(raw: string): 'draft' | 'active' {
  const text = raw.trim().toLowerCase();
  return text === 'active' || text === 'published' || text === 'true' ? 'active' : 'draft';
}

/**
 * A redirect source from the old store, or null.
 *
 * Only a path is accepted. A full URL carries a host, and a redirect on this
 * storefront pointing FROM another host is not a rule this store can honour —
 * the old site has to send people here, which is DNS, not a row in a table.
 * Refused with that reason rather than silently dropped, because a merchant who
 * pasted their old URLs would otherwise believe the links were preserved.
 */
function redirectFrom(raw: string): { path: string | null } | { error: string } {
  const text = raw.trim();
  if (text === '') return { path: null };
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith('//')) {
    return {
      error: 'must be a path on this store, like /products/old-handle — not a full web address',
    };
  }
  return { path: text.startsWith('/') ? text : `/${text}` };
}

/**
 * Maps one parsed CSV row.
 *
 * Every problem with the row is collected rather than returned at the first
 * one: a merchant fixing a spreadsheet wants all of it in one pass, and
 * returning early means three uploads to learn three things.
 */
export function mapProductRow(row: Record<string, string>, line: number): ImportRowOutcome {
  const errors: ImportRowError[] = [];

  const title = valueOf(row, COLUMNS.title);
  if (title === '') {
    errors.push({
      line,
      column: headerOf(row, COLUMNS.title, 'title'),
      message: 'is missing — a product needs a title',
    });
  }

  const price = parsePriceAmount(valueOf(row, COLUMNS.price));
  if ('error' in price) {
    errors.push({ line, column: headerOf(row, COLUMNS.price, 'price'), message: price.error });
  }

  const redirect = redirectFrom(valueOf(row, COLUMNS.redirectFrom));
  if ('error' in redirect) {
    errors.push({
      line,
      column: headerOf(row, COLUMNS.redirectFrom, 'redirect from'),
      message: redirect.error,
    });
  }

  if (errors.length > 0) return { ok: false, errors };

  const handle = valueOf(row, COLUMNS.handle);
  const vendor = valueOf(row, COLUMNS.vendor);
  const productType = valueOf(row, COLUMNS.productType);

  return {
    ok: true,
    row: {
      line,
      title,
      description: valueOf(row, COLUMNS.description),
      handle: handle === '' ? null : handle,
      vendor: vendor === '' ? null : vendor,
      productType: productType === '' ? null : productType,
      priceAmount: (price as { amount: string }).amount,
      status: statusFrom(valueOf(row, COLUMNS.status)),
      redirectFrom: (redirect as { path: string | null }).path,
      tags: listOf(valueOf(row, COLUMNS.tags)),
      collections: listOf(valueOf(row, COLUMNS.collections)),
      imageSrc: valueOf(row, COLUMNS.imageSrc) || null,
    },
  };
}

/**
 * The address a row claims: its handle, or the slug of its title.
 *
 * The grouping key (**B44-001**). Two rows of a real export belong to one
 * product when they name the same handle — which is how a variant row, whose
 * title cell is empty, finds the product it belongs to.
 */
export function addressOf(row: Record<string, string>): string {
  const handle = valueOf(row, COLUMNS.handle);
  const source = handle !== '' ? handle : valueOf(row, COLUMNS.title);
  return source
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The price cell a row carries, unparsed — the grouping reads it per variant. */
export function priceCellOf(row: Record<string, string>): string {
  return valueOf(row, COLUMNS.price);
}

/**
 * A comma-separated cell as a list.
 *
 * Empty entries are dropped rather than stored: `Sale, ,Linen` is two tags and
 * a typo, and an empty tag would show up as a blank chip in the filter that a
 * merchant cannot click or remove. Order is kept and duplicates are left to the
 * writer, which de-duplicates against what is already there.
 */
function listOf(raw: string): string[] {
  return raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value !== '');
}

/**
 * The title in a row, whatever the file calls that column — for the report.
 *
 * A refused row is reported by line number AND by title, because a merchant
 * looking at a spreadsheet finds "Brass Bookmark" faster than "line 5", and
 * because rows move when they edit. Reading `row.title` directly does not do
 * this: a file with a `Title` header has no `title` key, so every refused row
 * came back nameless — which was the first thing the live report got wrong.
 */
export function titleForReport(row: Record<string, string>): string | null {
  const title = valueOf(row, COLUMNS.title);
  return title === '' ? null : title;
}

/**
 * The columns in the file that this import does not read.
 *
 * Reported rather than ignored, and the reason is a bug this had: `Body (HTML)`
 * failed to match, so descriptions were dropped and every row still said
 * **created**. The alias is fixed — but the class is not fixable by adding
 * aliases, because a merchant's file can carry any column at all, and the ones
 * that matter to them (`SEO Description`, `Tags`, `Image Src`) are precisely
 * the ones this import does not handle yet.
 *
 * So the report says which columns were not read. A merchant who sees
 * "Image Src was not imported" knows to add photos; a merchant who sees
 * nothing assumes the import did everything the file described.
 */
export function ignoredColumns(headers: readonly string[]): string[] {
  const known = new Set(Object.values(COLUMNS).flat() as readonly string[]);

  /**
   * The variant columns live in their own module because they are read per
   * ROW-GROUP rather than per product (**B44-001**), and they must not be
   * reported as ignored now that Batch 47 reads them. Listed by their
   * normalised spelling, which is what `normalise` produces for
   * `Option1 Name`, `Variant SKU` and `Variant Inventory Qty`.
   */
  const variantColumns = new Set([
    'option1name', 'option1value', 'option2name', 'option2value', 'option3name', 'option3value',
    'option1', 'option2', 'option3',
    'variantsku', 'sku',
    'variantinventoryqty', 'inventoryqty', 'inventoryquantity', 'quantity', 'stock',
  ]);

  /**
   * Metafield columns are never "ignored" (**B44-001**).
   *
   * They are read when the store has a definition and reported by name in
   * `metafieldsWithoutDefinition` when it does not — so listing them here as
   * well made the report contradict itself: three values written and the same
   * three columns called ignored in the next line. A report that disagrees with
   * itself is worse than one that says less.
   */
  const metafieldHeaders = new Set(metafieldColumns(headers).map((column) => column.header));

  return headers.filter(
    (header) =>
      header.trim() !== '' &&
      !known.has(normalise(header)) &&
      !variantColumns.has(normalise(header)) &&
      !metafieldHeaders.has(header),
  );
}

/**
 * Whether a file carries anything this import understands.
 *
 * Checked before any row runs, because the most common failed import is not a
 * bad row — it is the wrong file, or a file whose delimiter is a semicolon, at
 * which point every row is "title is missing" and the report is a wall of
 * identical errors that never says the real thing.
 */
export function recognisedColumns(headers: readonly string[]): boolean {
  const seen = headers.map(normalise);
  return (
    seen.some((header) => COLUMNS.title.includes(header as never)) ||
    seen.some((header) => COLUMNS.price.includes(header as never))
  );
}
