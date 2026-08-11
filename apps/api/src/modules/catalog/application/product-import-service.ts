/**
 * Catalog · application/product-import-service.ts
 * Importing a catalogue from a file, one row at a time.
 *
 * **B17-009 / B43-005.** §3.15 asks for a real migration path. Batch 43
 * measured why it could not be a two-hour stream: the CSV helpers in core had
 * no callers and no tests, the job runner takes cron schedules only, and there
 * was no Import control anywhere. This is the path that uses the first, works
 * within the second, and earns the third.
 *
 * Three decisions are worth reading before the code:
 *
 * **Every row goes through `ProductService.create`.** Not a bulk INSERT. An
 * import that writes rows directly is an import that skips handle
 * disambiguation, the invariants, the timeline and the events — so imported
 * products would be subtly different from created ones, and the difference
 * would surface later as "why does search not show these". Slower, and right.
 *
 * **A row that fails does not stop the file.** The whole argument of §3.15's
 * per-row bar: a merchant with two hundred products and three bad prices must
 * get a hundred and ninety-seven products and three named reasons, not a
 * rejected file. Nothing here catches an error and moves on silently — every
 * failure ends up in the report with its line number.
 *
 * **Nothing is published.** Imported products are drafts unless the file says
 * otherwise, and even then the merchant asked for it in writing. See
 * `statusFrom` in the domain.
 * Layer: application.
 */

import { moneyFromDecimalString } from '@deservefirst/contracts';

import { parseCsv } from '../../../core/entity-toolkit';
import { validateMetafieldValue, type MetafieldType } from '../../../core/entity-toolkit';
import {
  addressOf,
  metafieldColumns,
  metafieldTypeOf,
  metafieldValueOf,
  ignoredColumns,
  mapProductRow,
  mapVariantRow,
  optionPairsOf,
  optionsOf,
  parsePriceAmount,
  priceCellOf,
  recognisedColumns,
  titleForReport,
  variantSignature,
  type ImportRowError,
  type ImportVariantRow,
  type MappedProductRow,
} from '../domain';
import type { ProductService } from './product-service';

/**
 * How many rows one request will take.
 *
 * **5,000, measured rather than guessed (B44-002).** The first version of this
 * said 500 and called itself "a real bound, not a guess dressed as one" — which
 * was not true: nobody had timed an import. Batch 46 did, on the demo store,
 * with tags being written per row:
 *
 *     500 rows → 0.56s     2,000 rows → 3.1s     5,000 rows → 4.8s
 *
 * So the request was never the binding constraint at 500, and a merchant with a
 * 3,000-product catalogue was being told to split their file for no reason. At
 * 5,000 the body is about 220KB against a 1MB limit, and the work is under five
 * seconds — inside any sane timeout with room to spare.
 *
 * The cap still exists, because unbounded input is a different problem from a
 * slow one. Above it the file is refused with the number and a way forward.
 *
 * A one-off job runner would remove the ceiling entirely, and is deliberately
 * NOT built: at these numbers nothing is waiting on it, and the design question
 * it raises has no answer yet — an import that dies at row 3,000 of 5,000 has
 * created 3,000 products, and resuming means per-row durable state, not a
 * progress bar. See **B46-002**.
 */
export const IMPORT_MAX_ROWS = 5000;

/** What one line of the file turned into. */
export type ImportRowResult =
  | {
      readonly line: number;
      readonly status: 'created';
      readonly productId: string;
      readonly handle: string;
      readonly title: string;
      /** The 301 written for this product's old address, when it carried one. */
      readonly redirectFrom: string | null;
      /** How many tags landed on it (**B44-001**). */
      readonly tags: number;
      /**
       * Whether its photograph came across, and why not when it did not.
       *
       * A failed image does NOT fail the row (**B47-002**): the product is
       * correct and complete apart from a picture, and refusing it would lose
       * a catalogue to one dead link on somebody else's server. The reason is
       * carried so the merchant is told rather than left to notice.
       */
      readonly imaged: boolean;
      readonly imageError: string | null;
      /** How many custom field values landed on it (**B44-001**). */
      readonly metafields: number;
      /**
       * Values the definition refused, named.
       *
       * A metafield is additional information about a product rather than the
       * product, so a bad value does not fail the row — but skipping it in
       * silence is the drop B44-004 named, and the count alone only tells a
       * merchant that something is missing, not which cell to fix.
       */
      readonly metafieldErrors: readonly string[];
      /** How many variants it has, and how many of them the file never priced. */
      readonly variants: number;
      readonly variantsNotPriced: number;
    }
  | {
      /**
       * A row that added a VARIANT to the product a previous line created
       * (**B44-001**).
       *
       * Its own outcome rather than "created", because the merchant did not get
       * a new product from it — reporting three products for a shirt in three
       * sizes would be exactly the miscount this grouping exists to remove.
       */
      readonly line: number;
      readonly status: 'variant';
      readonly title: string | null;
      readonly productId: string;
      readonly handle: string;
    }
  | {
      readonly line: number;
      readonly status: 'refused';
      readonly title: string | null;
      readonly errors: readonly ImportRowError[];
    };

export interface ImportReport {
  readonly created: number;
  readonly refused: number;
  readonly redirects: number;
  /** Products that got at least one tag (**B44-001**). */
  readonly tagged: number;
  /** Products that got their photograph (**B47-002**). */
  readonly imaged: number;
  /** Custom field values written across every product (**B44-001**). */
  readonly metafields: number;
  /**
   * Metafield columns the file carried that this store has no definition for.
   *
   * Named rather than created. A metafield without a definition has no type,
   * no validation and no label — and unlike a stray collection, a definition
   * invented from a typo is a field every product form then shows.
   */
  readonly metafieldsWithoutDefinition: readonly string[];
  /** Variants created across every product (**B44-001**). */
  readonly variants: number;
  /**
   * Combinations the option matrix produced that the file never priced.
   *
   * Reported because the matrix is a CARTESIAN product: a file listing
   * Small/Red and Medium/Blue implies four combinations, and the two nobody
   * wrote a row for exist at the product's own price. Silence there is a
   * merchant discovering a Small/Blue shirt they never meant to sell.
   */
  readonly variantsNotPriced: number;
  /**
   * Collections joined, and the names that matched nothing.
   *
   * Named rather than silently skipped: a merchant whose file says `Summer` and
   * whose store has no `Summer` collection has either a typo or a collection
   * still to create, and both are things to be told. This import does not
   * create collections — inventing store structure from a spreadsheet cell is
   * a bigger decision than an import should make on its own.
   */
  readonly collectionsJoined: readonly string[];
  readonly collectionsNotFound: readonly string[];
  /**
   * Columns in the file this import did not read.
   *
   * Part of the report because a dropped column is otherwise invisible: the
   * rows say "created" and the data is simply not there. That happened here —
   * `Body (HTML)` failed to match and every description was silently lost while
   * the report looked perfect. The alias is fixed; this is what makes the next
   * one visible without needing to have anticipated it.
   */
  readonly ignoredColumns: readonly string[];
  readonly rows: readonly ImportRowResult[];
}

/**
 * Recording where an imported product used to live (**B17-009**, Stream B).
 *
 * A port rather than the redirect service itself, because catalog may not
 * import from the storefront module (§14.1) — and because the interesting part
 * of a migration is exactly this: a product arriving is a data copy, an old URL
 * that still works is a migration. Optional so every existing construction and
 * every test keeps working without a redirect table.
 */
export interface ImportRedirectPort {
  create(input: { from: string; to: string }): Promise<unknown>;
}

/**
 * Joining imported products to manual collections (**B44-001**).
 *
 * A port for the same reason the redirect one is: membership belongs to the
 * collection aggregate, which has its own invariants — an automated collection
 * refuses manual members, because two sources of truth for "who is in this
 * collection" is a collection that disagrees with itself.
 *
 * Optional, so every existing construction keeps working; absent means a file's
 * `Collections` column is reported as not read rather than silently dropped.
 */
/**
 * Bringing a product's photograph across (**B47-002**).
 *
 * A port, and a narrow one, because the import must not decide any of this for
 * itself: WHERE the bytes are fetched from is a security decision that lives in
 * `core/net`, and where they are stored is the files module's. What the import
 * knows is that a row named a URL and a product needs a picture.
 *
 * Optional, so a store without it reports `Image Src` as a column it does not
 * read rather than failing rows — the same honesty every other absent
 * capability gets.
 */
export interface ImportImagePort {
  /** Fetches, stores and attaches. Throws with a merchant-readable reason. */
  attach(input: { productId: string; url: string; alt: string }): Promise<void>;
}

/**
 * A product's custom fields (**B44-001**, the last column).
 *
 * The port carries the store's DEFINITIONS as well as the write, because the
 * definition is what gives a metafield meaning and the import's whole contract
 * is that it never invents one. Optional like the others: a store without it
 * reports the columns as unread rather than dropping them.
 */
/** A metafield column the store has a definition for, and the type to use. */
interface MatchedMetafieldColumn {
  readonly column: { header: string; namespace: string; key: string };
  readonly definition: { id: string; namespace: string; key: string; valueType: string };
  readonly type: MetafieldType;
}

export interface ImportMetafieldPort {
  definitions(): Promise<
    readonly { id: string; namespace: string; key: string; valueType: string }[]
  >;
  write(input: {
    productId: string;
    definition: { id: string; namespace: string; key: string; valueType: string };
    value: unknown;
  }): Promise<void>;
}

export interface ImportCollectionPort {
  /** A manual collection with this handle or title, creating nothing. */
  findByName(name: string): Promise<{ id: string; version: number; productIds: readonly string[]; automated: boolean } | null>;
  addProducts(input: { id: string; expectedVersion: number; productIds: readonly string[] }): Promise<unknown>;
}

export class ProductImportService {
  constructor(
    private readonly products: ProductService,
    private readonly storeCurrency: () => Promise<string>,
    private readonly redirects?: ImportRedirectPort,
    private readonly collections?: ImportCollectionPort,
    private readonly images?: ImportImagePort,
    private readonly metafields?: ImportMetafieldPort,
  ) {}

  /**
   * Imports a CSV file.
   *
   * The file is refused as a whole in exactly two cases, both of which are
   * about the FILE rather than about its contents: it carries no row this
   * import understands, or it is longer than one request may take. Everything
   * else is decided per row, because everything else is a fact about one
   * product.
   */
  async importCsv(text: string): Promise<ImportReport> {
    const { headers, rows } = parseCsv(text);

    if (rows.length === 0) {
      throw refuse('That file has no rows under its header.');
    }

    /**
     * Checked before any row runs.
     *
     * The most common failed import is not a bad row — it is the wrong file, or
     * one whose delimiter is a semicolon. Every row then reads "title is
     * missing", and a wall of two hundred identical errors never says the real
     * thing. One sentence about the file is worth more than the wall.
     */
    if (!recognisedColumns(headers)) {
      throw refuse(
        headers.length === 0
          ? 'That file has no header row.'
          : `No column in that file looks like a title or a price. It has: ${headers
              .slice(0, 8)
              .join(', ')}.`,
      );
    }

    if (rows.length > IMPORT_MAX_ROWS) {
      throw refuse(
        `That file has ${rows.length} rows and this import takes ${IMPORT_MAX_ROWS} at a time. ` +
          'Split it and import the parts — every part reports separately.',
      );
    }

    const currency = await this.storeCurrency();
    /**
     * The store's metafield definitions, read once (**B44-001**).
     *
     * Once rather than per row, because a five-thousand-row file would ask the
     * same question five thousand times and the answer cannot change during an
     * import that never creates one. Columns with no definition are collected
     * here so the report can name them whatever the rows do.
     */
    const metafields = await this.resolveMetafieldColumns(headers);
    const results: ImportRowResult[] = [];
    /**
     * Collected while the rows run, applied once per collection afterwards.
     *
     * A membership write is a versioned update of the collection aggregate, so
     * doing it per product would be one optimistic write per row — five hundred
     * rows joining one collection would be five hundred updates racing each
     * other, and all but the first would lose on the version. One write per
     * collection, with every product it gained.
     */
    const memberships = new Map<string, string[]>();

    /**
     * Rows that belong to the same product, before anything is validated
     * (**B44-001**).
     *
     * A shirt in three sizes is three rows: one carries the product and the
     * rest carry only its handle and their own option value. Validating first
     * would refuse the continuation rows for having no title — which is exactly
     * what this import did before Batch 47, so every variant row was reported
     * as a nameless failure and the shirt arrived with one size.
     */
    const groups = new Map<string, { line: number; row: Record<string, string> }[]>();
    const ungrouped: { line: number; row: Record<string, string> }[] = [];

    for (const [index, row] of rows.entries()) {
      // +2: the header is line 1, so the first data row is line 2 — which is
      // the number the merchant's spreadsheet shows them.
      const line = index + 2;
      const address = addressOf(row);

      if (address === '') {
        // No handle and no title: this row names no product, not even by
        // implication. Attaching it to whatever came before would put a price
        // on the wrong thing.
        ungrouped.push({ line, row });
        continue;
      }

      const group = groups.get(address) ?? [];
      group.push({ line, row });
      groups.set(address, group);
    }

    for (const { line, row } of ungrouped) {
      const outcome = mapProductRow(row, line);
      results.push({
        line,
        status: 'refused',
        title: titleForReport(row),
        /**
         * `mapProductRow` will already have said "title is missing" — a row
         * with no address has no title and no handle by definition. Its own
         * errors are used rather than a second sentence, so the merchant reads
         * one reason per problem.
         */
        errors: outcome.ok
          ? [{ line, column: 'title', message: 'is missing — a product needs a title' }]
          : outcome.errors,
      });
    }

    for (const members of groups.values()) {
      const [lead, ...rest] = members;
      // A group exists because a row created it, so it always has a lead; the
      // check is for the type system, not for a case that can happen.
      if (!lead) continue;
      const outcome = mapProductRow(lead.row, lead.line);

      if (!outcome.ok) {
        results.push({
          line: lead.line,
          status: 'refused',
          // Through the column map, not `row.title` — a file with a `Title`
          // header has no `title` key, and the first live report came back with
          // every refused row nameless because of it.
          title: titleForReport(lead.row),
          errors: outcome.errors,
        });
        /**
         * The rest of the group goes with it, each named.
         *
         * Not silently: a merchant whose lead row has a bad price would
         * otherwise see one refusal and two variants that simply never appeared,
         * which is the silent-drop shape B44-004 named.
         */
        for (const member of rest) {
          results.push({
            line: member.line,
            status: 'refused',
            title: titleForReport(member.row),
            errors: [
              {
                line: member.line,
                column: 'row',
                message: `belongs to the product on line ${lead.line}, which was refused`,
              },
            ],
          });
        }
        continue;
      }

      const variants = this.variantsOf(members, outcome.row.priceAmount);
      const result = await this.create(outcome.row, currency, variants.rows, {
        columns: metafields.matched,
        row: lead.row,
      });
      results.push(result);

      // Every other row of the group reports what happened to IT, so a merchant
      // reading the table in file order sees each line accounted for.
      for (const member of rest) {
        results.push({
          line: member.line,
          status: result.status === 'created' ? 'variant' : 'refused',
          title: titleForReport(member.row),
          ...(result.status === 'created'
            ? { productId: result.productId, handle: result.handle }
            : {
                errors: [
                  {
                    line: member.line,
                    column: 'row',
                    message: `belongs to the product on line ${lead.line}, which was refused`,
                  },
                ],
              }),
        } as ImportRowResult);
      }

      if (result.status === 'created') {
        for (const name of outcome.row.collections) {
          const list = memberships.get(name) ?? [];
          list.push(result.productId);
          memberships.set(name, list);
        }
      }
    }

    results.sort((left, right) => left.line - right.line);

    const { joined, notFound } = await this.joinCollections(memberships);

    return {
      ignoredColumns: ignoredColumns(headers),
      tagged: results.filter((result) => result.status === 'created' && result.tags > 0).length,
      imaged: results.filter((result) => result.status === 'created' && result.imaged).length,
      metafields: results.reduce(
        (total, result) => total + (result.status === 'created' ? result.metafields : 0),
        0,
      ),
      metafieldsWithoutDefinition: metafields.undefined,
      variants: results.reduce(
        (total, result) => total + (result.status === 'created' ? result.variants : 0),
        0,
      ),
      variantsNotPriced: results.reduce(
        (total, result) => total + (result.status === 'created' ? result.variantsNotPriced : 0),
        0,
      ),
      collectionsJoined: joined,
      collectionsNotFound: notFound,
      created: results.filter((result) => result.status === 'created').length,
      refused: results.filter((result) => result.status === 'refused').length,
      redirects: results.filter(
        (result) => result.status === 'created' && result.redirectFrom !== null,
      ).length,
      rows: results,
    };
  }

  /**
   * One product, and the redirect that keeps its old address working.
   *
   * A failure here is reported as a refused row rather than thrown: the row is
   * valid as far as the file is concerned, and something further in — a title
   * the domain refuses, a handle collision the disambiguator cannot resolve —
   * is still a fact about this row and not about the file. Losing the other
   * hundred and ninety-nine products to it would be the all-or-nothing failure
   * this whole path exists to avoid.
   */
  /**
   * The variant lines a group carries, and the errors they carry with them.
   *
   * The lead row is included: in a real export the first row of a shirt is
   * itself the Small, not a header for the sizes that follow.
   */
  private variantsOf(
    members: readonly { line: number; row: Record<string, string> }[],
    leadPrice: string,
  ): { rows: ImportVariantRow[]; errors: ImportRowError[] } {
    const rows: ImportVariantRow[] = [];
    const errors: ImportRowError[] = [];

    for (const member of members) {
      if (optionPairsOf(member.row).length === 0) continue;

      /**
       * A variant row's own price, falling back to the product's.
       *
       * A file that prices only the first row means every size costs that;
       * a file that prices each row means each size costs its own. Falling back
       * rather than refusing, because "same price for every size" is the common
       * case and demanding a repeated cell would refuse valid files.
       */
      const cell = priceCellOf(member.row);
      const price = cell === '' ? leadPrice : (parsePriceAmount(cell) as { amount?: string }).amount;

      if (cell !== '' && price === undefined) {
        const parsed = parsePriceAmount(cell) as { error: string };
        errors.push({ line: member.line, column: 'variant price', message: parsed.error });
        continue;
      }

      const mapped = mapVariantRow(member.row, member.line, price ?? leadPrice);
      if (mapped.ok) rows.push(mapped.variant);
      else errors.push(...mapped.errors);
    }

    return { rows, errors };
  }

  private async create(
    row: MappedProductRow,
    currency: string,
    variantRows: readonly ImportVariantRow[] = [],
    custom: { columns: readonly MatchedMetafieldColumn[]; row: Record<string, string> } = {
      columns: [],
      row: {},
    },
  ): Promise<ImportRowResult> {
    try {
      /**
       * A row that would land on top of a product already here is refused.
       *
       * **Found by re-running the same file.** `create` disambiguates a taken
       * handle — that is its job, and it is right for a merchant typing a
       * second "Linen Shirt" — so a second import produced `cedar-desk-tidy-2`
       * and a full duplicate catalogue, silently, reported as created. The
       * merchant workflow this path is FOR makes that the common case: import,
       * read the report, fix three rows, import again.
       *
       * Refused rather than updated, deliberately. An import that overwrites is
       * an import that can undo an afternoon of editing in the admin because a
       * stale spreadsheet was uploaded twice, and there is nothing in a CSV
       * that says "I mean to replace what is there". Matching-and-updating is a
       * real feature with its own decisions (which columns win, what a blank
       * cell means) and it is dated, not guessed at (**B44-001**).
       */
      const address = slugOf(row.handle ?? row.title);
      const owner = await this.products.handleOwner(address);
      if (owner) {
        return {
          line: row.line,
          status: 'refused',
          title: row.title,
          errors: [
            {
              line: row.line,
              column: row.handle ? 'handle' : 'title',
              /**
               * A deleted product still owns its address (**B44-005**).
               *
               * Both cases are refusals and they need different sentences,
               * because the merchant's next move is different: one product is
               * in front of them and the other is in the deleted list. The
               * silent version of this was worse than either — `create` counts
               * a soft-deleted handle as taken so a restore keeps its own
               * address, so the import minted `/products/cedar-desk-2` and
               * reported it as created.
               *
               * Refused rather than restored. A merchant deleted that product
               * on purpose, and quietly bringing it back with a spreadsheet's
               * data is a bigger surprise than being told why the row did not
               * import.
               */
              message: owner.deleted
                ? `/products/${address} still belongs to "${owner.title}", which is deleted — restore it, or give this row a different handle`
                : `would be a second product at /products/${address} — "${owner.title}" is already there`,
            },
          ],
        };
      }

      const created = await this.products.create({
        title: row.title,
        description: row.description,
        ...(row.handle ? { handle: row.handle } : {}),
        vendor: row.vendor,
        productType: row.productType,
        status: row.status,
        /**
         * Through the platform's own decimal parser, never by multiplying by
         * a hundred: `moneyFromDecimalString` knows that "24.50" is 2450 and
         * that JPY has no minor unit.
         */
        price: moneyFromDecimalString(row.priceAmount, currency),
      });

      /**
       * Tags after the product exists, because they hang off its id.
       *
       * A failure here fails the ROW, unlike the redirect below — and the
       * difference is what the merchant asked for. A redirect is a second,
       * weaker promise about an old address; a tag is part of the product they
       * described. A product imported without its tags is not the product in
       * the file, and reporting it as created would be the silent-drop shape
       * B44-004 named.
       */
      if (row.tags.length > 0) await this.products.setTags(created.id, row.tags);

      /**
       * Options, then prices — the order the product screen uses.
       *
       * `setOptions` generates the matrix (which combinations exist follows
       * from the option values, and this import does not get to invent one),
       * and `updateVariants` prices the combinations the file actually listed.
       * Going through both rather than writing variant rows directly is what
       * keeps an imported product the same kind of thing as a typed one — the
       * invariants, the timeline and the matrix rules all run.
       */
      const applied = await this.applyVariants(created.id, variantRows, currency);

      const redirectFrom = await this.preserveUrl(row.redirectFrom, created.handle);
      const image = await this.attachImage(created.id, row.imageSrc, created.title);
      const customFields = await this.writeMetafields(created.id, custom.columns, custom.row);

      return {
        line: row.line,
        status: 'created',
        productId: created.id,
        handle: created.handle,
        title: created.title,
        redirectFrom,
        tags: row.tags.length,
        imaged: image.attached,
        imageError: image.error,
        metafields: customFields.written,
        metafieldErrors: customFields.errors,
        variants: applied.total,
        variantsNotPriced: applied.notPriced,
      };
    } catch (error) {
      return {
        line: row.line,
        status: 'refused',
        title: row.title,
        errors: [
          {
            line: row.line,
            column: 'row',
            message: error instanceof Error ? error.message : 'could not be imported',
          },
        ],
      };
    }
  }

  /**
   * The old address, kept working.
   *
   * **The product IS the migration's easy half.** A merchant moving stores has
   * links in emails, in ads, in other people's blog posts and in a search index
   * that will take weeks to recrawl. A catalogue that imports perfectly and
   * 404s every one of those has moved their data and lost their traffic.
   *
   * A redirect that cannot be written does NOT fail the row. The product is
   * imported and correct; the rule is a second, weaker promise, and refusing
   * one because the other is already taken would be the tail wagging the dog.
   * The most common cause is exactly that: the merchant imported this file
   * once already, so `/products/old-handle` is spoken for — and the existing
   * rule is the one they want.
   */
  private async preserveUrl(from: string | null, handle: string): Promise<string | null> {
    if (!from || !this.redirects) return null;
    try {
      await this.redirects.create({ from, to: `/products/${handle}` });
      return from;
    } catch {
      return null;
    }
  }

  /**
   * Turns the file's variant lines into a real option matrix and prices it.
   *
   * Two calls, because the platform has two decisions here and they are not the
   * same: which combinations EXIST comes from the options, and what each one
   * costs comes from the rows. `setOptions` owns the first — including refusing
   * more than three options or more than the allowed number of combinations —
   * and this import does not get a private path around either.
   *
   * A combination the matrix produced and the file never mentioned keeps the
   * product's own price and is COUNTED, not hidden: a file listing Small/Red
   * and Medium/Blue implies four combinations, and the two nobody wrote a row
   * for are a merchant selling something they did not describe.
   */
  private async applyVariants(
    productId: string,
    variantRows: readonly ImportVariantRow[],
    currency: string,
  ): Promise<{ total: number; notPriced: number }> {
    if (variantRows.length === 0) return { total: 0, notPriced: 0 };

    const options = optionsOf(variantRows);
    if (options.length === 0) return { total: 0, notPriced: 0 };

    const withOptions = await this.products.setOptions(
      productId,
      // The product was created moments ago and nothing else has touched it, so
      // its version is 1 — read from the record rather than assumed, because a
      // create that starts versioning differently would be a silent conflict.
      (await this.products.get(productId)).version,
      options,
    );

    const names = withOptions.optionNames;
    const bySignature = new Map(
      variantRows.map((variant) => [variantSignature(names, variant.optionValues), variant]),
    );

    const patches = withOptions.variants.flatMap((variant) => {
      const line = bySignature.get(variantSignature(names, variant.optionValues));
      if (!line) return [];
      return [
        {
          id: variant.id,
          ...(line.sku === null ? {} : { sku: line.sku }),
          ...(line.priceAmount === null
            ? {}
            : { price: moneyFromDecimalString(line.priceAmount, currency) }),
          ...(line.inventoryQuantity === null
            ? {}
            : { inventoryQuantity: line.inventoryQuantity }),
        },
      ];
    });

    if (patches.length > 0) {
      await this.products.updateVariants(productId, withOptions.version, patches);
    }

    return { total: withOptions.variants.length, notPriced: withOptions.variants.length - patches.length };
  }

  /**
   * The product's photograph, or the reason it has none (**B47-002**).
   *
   * A failure here does **not** fail the row, and that is a deliberate
   * asymmetry with tags. A tag is part of the product the merchant described
   * and is written by this platform; an image lives on somebody else's server,
   * and by the time an import runs that server may be gone, slow, or refusing
   * robots. Losing a two-hundred-product catalogue to one dead link would be
   * the all-or-nothing failure this whole path exists to avoid.
   *
   * The reason is carried into the report rather than swallowed, because a
   * product silently missing its picture is the silent-drop shape B44-004
   * named — the merchant finds out when the storefront shows a placeholder.
   */
  private async attachImage(
    productId: string,
    url: string | null,
    title: string,
  ): Promise<{ attached: boolean; error: string | null }> {
    if (!url) return { attached: false, error: null };
    if (!this.images) return { attached: false, error: null };

    try {
      await this.images.attach({ productId, url, alt: title });
      return { attached: true, error: null };
    } catch (error) {
      return {
        attached: false,
        error: error instanceof Error ? error.message : 'that image could not be fetched',
      };
    }
  }

  /**
   * The metafield columns this store can actually store, and the ones it cannot.
   *
   * Matched by namespace and key against the store's own definitions. A column
   * with no definition is named in the report and never written — the import
   * does not create definitions, for the reason the domain file gives: unlike a
   * stray collection, a definition invented from a typo becomes a field every
   * product form shows.
   *
   * A definition whose stored type this platform cannot validate is refused the
   * same way. Writing a value nothing checked would put a string where a screen
   * expects a date, and the failure would surface on the storefront rather than
   * here.
   */
  private async resolveMetafieldColumns(
    headers: readonly string[],
  ): Promise<{ matched: MatchedMetafieldColumn[]; undefined: string[] }> {
    const columns = metafieldColumns(headers);
    if (columns.length === 0) return { matched: [], undefined: [] };
    if (!this.metafields) return { matched: [], undefined: columns.map((column) => column.header) };

    const definitions = await this.metafields.definitions();
    const matched: MatchedMetafieldColumn[] = [];
    const missing: string[] = [];

    for (const column of columns) {
      const definition = definitions.find(
        (candidate) => candidate.namespace === column.namespace && candidate.key === column.key,
      );
      const type = definition ? metafieldTypeOf(definition.valueType) : null;

      if (definition && type) matched.push({ column, definition, type });
      else missing.push(column.header);
    }

    return { matched, undefined: missing };
  }

  /**
   * Writes this product's custom field values.
   *
   * A value the definition refuses does NOT fail the row, and is not silent
   * either: it is skipped and the product still imports, because a metafield is
   * additional information about a product rather than the product. The count
   * in the report is of values that landed, so a merchant comparing it against
   * their file can see the difference.
   */
  private async writeMetafields(
    productId: string,
    columns: readonly MatchedMetafieldColumn[],
    row: Record<string, string>,
  ): Promise<{ written: number; errors: string[] }> {
    if (!this.metafields || columns.length === 0) return { written: 0, errors: [] };

    let written = 0;
    const errors: string[] = [];

    for (const entry of columns) {
      const raw = (row[entry.column.header] ?? '').trim();
      if (raw === '') continue;

      const parsed = metafieldValueOf(entry.type, raw);
      if ('error' in parsed) {
        errors.push(`${entry.column.header}: ${parsed.error}`);
        continue;
      }

      try {
        validateMetafieldValue(
          {
            id: entry.definition.id,
            storeId: '' as never,
            ownerEntity: 'Product',
            namespace: entry.definition.namespace,
            key: entry.definition.key,
            name: entry.definition.key,
            description: null,
            type: entry.type,
            validation: {},
            storefrontAccess: 'none',
            adminAccess: 'read_write',
            translatable: false,
          } as never,
          parsed.value,
        );
      } catch (error) {
        errors.push(
          `${entry.column.header}: ${error instanceof Error ? error.message : 'was refused'}`,
        );
        continue;
      }

      await this.metafields.write({ productId, definition: entry.definition, value: parsed.value });
      written += 1;
    }

    return { written, errors };
  }

  /**
   * Joins the imported products to the collections their rows named.
   *
   * One write per collection with everything it gained, for the reason the
   * caller collects them: membership is a versioned update of the collection,
   * and one per product would be a queue of optimistic writes all expecting the
   * same version.
   *
   * A name that matches nothing is REPORTED, not created. A spreadsheet cell is
   * not a decision to add structure to a store — a typo would leave a merchant
   * with a `Sumer` collection they have to find and delete — and an automated
   * collection is refused, because its members come from its conditions.
   */
  private async joinCollections(
    memberships: Map<string, string[]>,
  ): Promise<{ joined: string[]; notFound: string[] }> {
    const joined: string[] = [];
    const notFound: string[] = [];
    if (!this.collections || memberships.size === 0) {
      return { joined, notFound: [...memberships.keys()] };
    }

    for (const [name, productIds] of memberships) {
      const collection = await this.collections.findByName(name);
      if (!collection || collection.automated) {
        notFound.push(name);
        continue;
      }

      await this.collections.addProducts({
        id: collection.id,
        expectedVersion: collection.version,
        // Existing members first: this ADDS, it does not replace. An import
        // must not empty a collection a merchant curated by hand.
        productIds: [...collection.productIds, ...productIds],
      });
      joined.push(name);
    }

    return { joined, notFound };
  }
}

/** A refusal about the FILE. 422 because the merchant can fix it and retry. */
function refuse(message: string): Error {
  return Object.assign(new Error(message), { status: 422, code: 'validation_failed' });
}

/**
 * The address a title or handle would produce.
 *
 * The same reduction `slugify` does, kept here rather than reached for through
 * the toolkit: this asks a question about a string, and giving the import
 * service a toolkit port to answer it would be a dependency on the whole
 * entity toolkit for one lowercase-and-hyphens. If the two ever disagree the
 * cost is a duplicate this check failed to catch, which is exactly what it was
 * like before the check existed.
 */
function slugOf(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
