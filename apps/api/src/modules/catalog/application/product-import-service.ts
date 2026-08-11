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
import {
  ignoredColumns,
  mapProductRow,
  recognisedColumns,
  titleForReport,
  type ImportRowError,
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

    for (const [index, row] of rows.entries()) {
      // +2: the header is line 1, so the first data row is line 2 — which is
      // the number the merchant's spreadsheet shows them.
      const line = index + 2;
      const outcome = mapProductRow(row, line);

      if (!outcome.ok) {
        results.push({
          line,
          status: 'refused',
          // Through the column map, not `row.title` — a file with a `Title`
          // header has no `title` key, and the first live report came back with
          // every refused row nameless because of it.
          title: titleForReport(row),
          errors: outcome.errors,
        });
        continue;
      }

      const result = await this.create(outcome.row, currency);
      results.push(result);

      if (result.status === 'created') {
        for (const name of outcome.row.collections) {
          const list = memberships.get(name) ?? [];
          list.push(result.productId);
          memberships.set(name, list);
        }
      }
    }

    const { joined, notFound } = await this.joinCollections(memberships);

    return {
      ignoredColumns: ignoredColumns(headers),
      tagged: results.filter((result) => result.status === 'created' && result.tags > 0).length,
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
  private async create(row: MappedProductRow, currency: string): Promise<ImportRowResult> {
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

      const redirectFrom = await this.preserveUrl(row.redirectFrom, created.handle);

      return {
        line: row.line,
        status: 'created',
        productId: created.id,
        handle: created.handle,
        title: created.title,
        redirectFrom,
        tags: row.tags.length,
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
