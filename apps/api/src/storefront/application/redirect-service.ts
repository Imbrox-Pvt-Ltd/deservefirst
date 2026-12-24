/**
 * Storefront · application/redirect-service.ts
 * Deciding where an old link leads.
 *
 * The domain already knows which rules misbehave — loops, chains, targets on
 * somebody else's host — and the storefront already refuses them when it
 * compiles the table on each request. That refusal is invisible: the rule sits
 * in the list looking saved and simply never fires. This is where the same
 * check runs at the moment a merchant asks for it, so the answer arrives while
 * they can still act on it.
 *
 * Reading is not here. The generic surface serves the list from the resource
 * declaration, and a second list would be a second answer to one question.
 * Layer: application.
 */

import { csvCell, parseCsv } from '../../core/entity-toolkit';
import type { RedirectRecord, SqlUrlRedirects } from '../infrastructure/sql-redirects';
import { resolveLocalePath, type StoreLanguages } from '../domain/locale-path';
import {
  assertRedirectValid,
  compileRedirects,
  externalTargetOf,
  normaliseRedirectTarget,
  MAX_REDIRECT_CHAIN,
  MAX_REDIRECT_PATH,
  isReservedPath,
  normaliseRedirectPath,
  refusalDetail,
  RedirectError,
  type RedirectRefusal,
  type RedirectRefusalParams,
} from '../domain/redirects';
import {
  missingTargetReason,
  redirectTargetOf,
  type RedirectTarget,
  type StaleReason,
} from '../domain/stale-redirects';

/**
 * A refusal on its way to a merchant, carrying the key it will be READ from.
 *
 * `code` decides the status; `reason` decides the words. They are separate
 * because two refusals with the same status say different things — a source
 * already redirected and a target on another host are both "no", and a merchant
 * can only act on the difference (**B74-002**, §4.9.4).
 *
 * `reason` is required, not optional. The discounts module made the same call
 * for the same arithmetic: this file has ten throw sites, so mandatory costs
 * one batch and means a throw with no key cannot compile — rather than being
 * noticed a year later by a merchant reading English.
 */
export class RedirectRefused extends Error {
  readonly params: RedirectRefusalParams;

  constructor(
    readonly code: 'invalid' | 'taken' | 'not_found',
    readonly reason: RedirectRefusal,
    params: RedirectRefusalParams = {},
    /** Which input to mark on the form. A key says WHY, a pointer says WHERE. */
    readonly pointer?: 'from' | 'to' | 'csv',
    message?: string,
  ) {
    // The operator's sentence, from one place. Never rendered to a merchant.
    super(message ?? refusalDetail(reason, params));
    this.name = 'RedirectRefused';
    this.params = params;
  }
}

/** Emitting is optional so a test can build the service without a bus. */
export type EmitRedirectEvent = (
  type: 'storefront.redirect.created',
  payload: Record<string, unknown>,
) => Promise<void> | void;

export class RedirectService {
  constructor(
    private readonly redirects: SqlUrlRedirects,
    private readonly emit?: EmitRedirectEvent,
    /**
     * How to ask whether a target still resolves (**B41-003**).
     *
     * Optional because creating and removing a rule do not need it, and every
     * existing construction of this service predates the report. Absent means
     * `stale()` answers with an empty list — which is honest: no lookup, no
     * finding. It is NOT the shape B42-002 refused, because this is a read; a
     * writer that cannot write must say so, a reader with nothing to read has
     * a true answer.
     */
    private readonly storefront?: RedirectTargetLookup,
  ) {}

  async create(input: {
    from: string;
    to: string;
    /**
     * Written by the platform rather than typed by a merchant (**B58-007**).
     *
     * The redirects screen labels these "Automatic" and counts them separately,
     * because "I did not write this rule, where did it come from" is the first
     * question a merchant asks about one. A handle rename — in the source
     * language or a translated one — is the platform keeping an old address
     * alive, so it says so.
     */
    bySystem?: boolean;
  }): Promise<RedirectRecord> {
    const { from, to } = await this.checked(input);
    const created = await this.redirects.create(from, to, input.bySystem ?? false);
    await this.emit?.('storefront.redirect.created', {
      redirectId: created.id,
      from: created.from,
      to: created.to,
    });
    return created;
  }

  /** Changes a rule, refusing everything `create` refuses. */
  async update(
    id: string,
    input: { from: string; to: string },
    /** What the editor was shown, so a second tab cannot undo the first. */
    seen?: { from: string; to: string },
  ): Promise<RedirectRecord> {
    // Asked first: "no such redirect" is truer than a complaint about its path.
    const current = await this.redirects.findById(id);
    if (!current) throw new RedirectRefused('not_found', 'redirect.rule.notFound');
    if (seen && (seen.from !== current.from || seen.to !== current.to)) {
      throw new RedirectRefused('taken', 'redirect.rule.changed');
    }
    const { from, to } = await this.checked(input, id);
    const updated = await this.redirects.update(id, from, to);
    if (!updated) throw new RedirectRefused('not_found', 'redirect.rule.notFound');
    return updated;
  }

  async removeMany(ids: readonly string[]): Promise<{ removed: number }> {
    return { removed: await this.redirects.removeMany([...new Set(ids)]) };
  }

  /**
   * Every rule, or the ones named, as a file the import reads back.
   *
   * Every field is quoted. A path always starts with `/`, which is what keeps a
   * spreadsheet from reading one as a formula; a hand-written row that does not
   * is prefixed so it cannot be.
   */
  async exportCsv(ids?: readonly string[]): Promise<string> {
    const wanted = ids ? new Set(ids) : null;
    const rules = (await this.redirects.list()).filter((rule) => !wanted || wanted.has(rule.id));
    const rows = rules.map((rule) => `${csvCell(rule.from)},${csvCell(rule.to)}`);
    return `${['Redirect from,Redirect to', ...rows].join('\r\n')}\r\n`;
  }

  private hosts?: Promise<readonly string[]>;

  /** Asked once per service, because an import checks every row. */
  private ownHosts(): Promise<readonly string[]> {
    return (this.hosts ??= this.storefront?.ownHosts?.() ?? Promise.resolve([]));
  }

  /** What `create` and `update` both insist on. */
  private async checked(
    input: { from: string; to: string },
    /** The rule being edited, which may keep its own source. */
    self?: string,
  ): Promise<{ from: string; to: string }> {
    const from = normaliseRedirectPath(input.from ?? '');
    const to = normaliseRedirectTarget(input.to, await this.ownHosts());

    if (from === '/' || from === '') {
      /**
       * Not a domain rule, because the domain is about rules that misbehave and
       * this one would work perfectly.
       *
       * That is the problem: it sends every visitor away from the store, and
       * the merchant cannot reach the admin's storefront link to undo it.
       */
      throw new RedirectRefused('invalid', 'redirect.rule.homePage', {}, 'from');
    }

    try {
      assertRedirectValid({ from, to });
    } catch (error) {
      /**
       * The domain's key travels; its sentence does not.
       *
       * This line used to read `new RedirectRefused('invalid', error.message)`,
       * and that assignment is the whole of **B74-002**: the only thing crossing
       * the boundary was English prose, so no layer above could ever have
       * rendered it in another language.
       */
      if (error instanceof RedirectError) {
        throw new RedirectRefused(
          'invalid',
          error.reason,
          error.params,
          error.reason === 'redirect.rule.targetOffSite' ? 'to' : 'from',
          error.message,
        );
      }
      throw error;
    }

    /**
     * One rule per source, refused rather than replaced.
     *
     * `compileRedirects` already discards the second of two rules for the same
     * path — silently, at request time, on whichever row it read first. A
     * merchant who has just typed the losing one would see it in the list and
     * never learn why the old link still goes to the old place.
     */
    const existing = await this.redirects.findByPath(from);
    if (existing && existing.id !== self) {
      throw new RedirectRefused(
        'taken',
        'redirect.rule.sourceTaken',
        // Both values are the merchant's own paths — one just typed, one
        // already stored against it (**B58-005**).
        { from, to: existing.to },
        'from',
      );
    }

    if (isReservedPath(from)) {
      throw new RedirectRefused('invalid', 'redirect.rule.reserved', { from }, 'from');
    }
    for (const [value, field] of [[from, 'from'], [to, 'to']] as const) {
      if (value.length > MAX_REDIRECT_PATH) {
        throw new RedirectRefused('invalid', 'redirect.rule.tooLong', { max: MAX_REDIRECT_PATH }, field);
      }
    }

    /**
     * The new rule may close a circle that two sound rules make together.
     *
     * `/a → /b` is fine and `/b → /a` is fine, and saving the second leaves
     * both dead. The storefront drops a circle on every request, so without
     * this the rule sits in the list looking saved and never fires. Walked one
     * rule at a time rather than by loading the table: an import asks this for
     * every row of its file.
     */
    let next: string | null = to;
    for (let hop = 0; next !== null && hop < MAX_REDIRECT_CHAIN; hop += 1) {
      // Another site is the end of the walk.
      if (externalTargetOf(next) !== null) break;
      const rule = await this.redirects.findByPath(normaliseRedirectPath(next));
      next = rule && rule.id !== self ? rule.to : null;
      if (next !== null && normaliseRedirectPath(next) === from) {
        throw new RedirectRefused('invalid', 'redirect.rule.circle', { from, to }, 'to');
      }
    }
    return { from, to };
  }

  /**
   * A whole redirect map, from a file (**B17-009**, Stream B).
   *
   * The other half of a migration's URLs. Batch 44's catalog import writes a
   * 301 per product from an old-address column, which covers the products —
   * and a real store being moved has collection pages, blog posts, campaign
   * landing pages and years of one-off URLs that no longer correspond to
   * anything a product import can carry. That is the map §3.15 means, and
   * entering it one rule at a time through the form above is not a migration
   * path, it is an afternoon.
   *
   * Per row, like the catalog import and for the same reason: a file of two
   * thousand rules with nine bad ones must write one thousand nine hundred and
   * ninety-one and name the nine. Every refusal is one `create` already makes —
   * a loop, another host, a duplicate source, the home page — so a rule that
   * fails here fails for a reason the merchant would have seen anyway.
   */
  async importCsv(
    text: string,
    /** Says what the file would do and writes nothing, for the review before it. */
    { check = false }: { readonly check?: boolean } = {},
  ): Promise<RedirectImportReport> {
    const { headers, rows } = parseCsv(text);
    if (rows.length === 0) throw new RedirectRefused('invalid', 'redirect.import.noRows', {}, 'csv');

    const column = (row: Record<string, string>, aliases: readonly string[]): string => {
      for (const [header, value] of Object.entries(row)) {
        if (aliases.includes(header.toLowerCase().replace(/[^a-z0-9]/g, ''))) {
          return (value ?? '').trim();
        }
      }
      return '';
    };

    /**
     * Named before any row runs, for the reason the catalog import does it:
     * the commonest failed import is the wrong file, and two thousand rows of
     * "the path must start with /" never say so.
     */
    const known = headers.some((header) =>
      ['from', 'oldpath', 'oldurl', 'redirectfrom', 'path'].includes(
        header.toLowerCase().replace(/[^a-z0-9]/g, ''),
      ),
    );
    if (!known) {
      throw new RedirectRefused(
        'invalid',
        'redirect.import.noPathColumn',
        // The merchant's own column names, joined by punctuation rather than by
        // a word: `and` would be English inside a parameter (**B58-005**).
        { headers: headers.slice(0, 8).join(', ') },
        'csv',
      );
    }

    if (rows.length > REDIRECT_IMPORT_MAX_ROWS) {
      throw new RedirectRefused(
        'invalid',
        'redirect.import.tooManyRows',
        { count: rows.length, max: REDIRECT_IMPORT_MAX_ROWS },
        'csv',
      );
    }

    const results: RedirectImportRow[] = [];
    /** Sources this file has already named: by its second row, the rule is there. */
    const named = new Set<string>();
    for (const [index, row] of rows.entries()) {
      const line = index + 2;
      const from = column(row, ['from', 'oldpath', 'oldurl', 'redirectfrom', 'path']);
      const to = column(row, ['to', 'newpath', 'newurl', 'target', 'redirectto']);

      try {
        // A map is imported again after it is corrected, so a source that is
        // already here takes the file's target.
        const source = normaliseRedirectPath(from);
        const existing = await this.redirects.findByPath(source);
        if (check) await this.checked({ from, to }, existing?.id);
        else if (existing) await this.update(existing.id, { from, to });
        else await this.create({ from, to });
        results.push({ line, from, to, status: existing || (check && named.has(source)) ? 'updated' : 'created' });
        named.add(source);
      } catch (error) {
        /**
         * A refused ROW carries the same key a refused form does.
         *
         * It used to carry `error.message`, so an import of nine bad rules
         * printed nine English sentences under a French banner — the same
         * defect as the form, nine times, on a screen where nobody would think
         * to look for it (**B74-002**).
         *
         * `redirect.rule.unknown` is the honest answer for a throw this service
         * did not author: it is a key with a sentence in both languages, rather
         * than an English string smuggled in as data.
         */
        const refusal = error instanceof RedirectRefused ? error : null;
        results.push({
          line,
          from,
          to,
          status: 'refused',
          reason: refusal?.reason ?? 'redirect.rule.unknown',
          ...(refusal && Object.keys(refusal.params).length > 0 ? { params: refusal.params } : {}),
        });
      }
    }

    return {
      created: results.filter((result) => result.status === 'created').length,
      updated: results.filter((result) => result.status === 'updated').length,
      refused: results.filter((result) => result.status === 'refused').length,
      rows: results,
    };
  }

  async remove(id: string): Promise<void> {
    const removed = await this.redirects.remove(id);
    if (!removed) throw new RedirectRefused('not_found', 'redirect.rule.notFound');
  }

  /**
   * The rules whose target no longer resolves (**B41-003 / B40-006**).
   *
   * The gap was filed as write-time validation and Batch 41 measured that it
   * could never fire: a redirect is written on a rename, so its target is the
   * new handle and resolves by construction. The demo's
   * `/products/paper-notebook → /products/paper-notebook-a5` broke afterwards,
   * when the target was drafted. Nothing about the rule was wrong when it was
   * written; the store moved underneath it.
   *
   * Batch 41 then declined to build the detection, saying there was no merchant
   * surface to report it on. **That was wrong** — `/store/{handle}/redirects`
   * has listed every rule since the module was built, and this answers the
   * question that page is missing. Reported, not repaired: a rule whose target
   * was drafted for the afternoon is not a rule to delete, and the merchant is
   * the one who knows which it is.
   *
   * Run on request rather than on a schedule or at render time. Every check is
   * a query, the answer changes the moment anything is published, and a
   * storefront request must not pay for a report nobody asked for.
   */
  async stale(): Promise<readonly StaleRedirect[]> {
    if (!this.storefront) return [];

    const results: StaleRedirect[] = [];
    const rules = await this.redirects.list();
    const { table } = compileRedirects(rules, await this.ownHosts());
    const { storefront } = this;
    const languages = await storefront.languages?.();
    const check = (path: string) =>
      isPathLive(path, languages, (locale) =>
        (locale !== '' && storefront.inLocale?.(locale, languages?.defaultLocale ?? '')) || storefront,
      );
    for (const rule of rules) {
      // Where a visitor ends up, which is the end of the chain and not the
      // next rule along.
      const end = (await table.follow(rule.from, async (path) => (await check(path)).live)) ?? rule.to;
      if (externalTargetOf(end) !== null) continue;
      const { target, live } = await check(end);
      if (live) continue;
      results.push({ id: rule.id, from: rule.from, to: rule.to, reason: missingTargetReason(target) });
    }
    return results;
  }
}

/**
 * Whether the record a target names is there and visible to a visitor.
 *
 * What cannot be looked up (the cart, search, a policy) counts as there.
 */
export async function isTargetLive(target: RedirectTarget, data: TargetRecords): Promise<boolean> {
  switch (target.kind) {
    case 'product':
      return (await data.productByHandle(target.handle)) !== null;
    case 'collection':
      return (await data.collectionByHandle(target.handle)) !== null;
    case 'page':
      return (
        (await data.pageByHandle(target.handle)) !== null || ((await data.contentTypeAt?.(target.handle)) ?? null) !== null
      );
    case 'entry': {
      const type = await data.contentTypeAt?.(target.address);
      return type ? ((await data.entryAt?.(type.id, target.handle)) ?? null) !== null : false;
    }
    case 'blog':
      return (await data.blogByHandle(target.handle)) !== null;
    case 'article':
      return (await data.articleByHandle(target.blogHandle, target.handle)) !== null;
    case 'nowhere':
      return false;
    default:
      return true;
  }
}

/** Whether a path of this store, in whichever language it names, is a live page. */
export async function isPathLive(
  end: string,
  languages: StoreLanguages | undefined,
  dataIn: (locale: string) => TargetRecords,
): Promise<{ live: boolean; target: RedirectTarget }> {
  const path = end.split(/[?#]/)[0] ?? end;
  const locale = languages ? resolveLocalePath(path, languages) : null;
  const target = redirectTargetOf(locale?.path ?? end);
  return { target, live: await isTargetLive(target, dataIn(locale?.locale ?? '')) };
}

/**
 * How many rules one request will take.
 *
 * Higher than the catalog import's limit because the work per row is smaller —
 * a validation and an insert, not a product aggregate with a timeline and an
 * event. Still bounded, and for the same reason: this runs inside the request
 * that carried the file, and there is no one-off job runner to hand a longer
 * one to (**B44-002**).
 */
export const REDIRECT_IMPORT_MAX_ROWS = 2000;

export interface RedirectImportRow {
  readonly line: number;
  readonly from: string;
  readonly to: string;
  readonly status: 'created' | 'updated' | 'refused';
  /** A catalogue KEY, never a sentence (§4.9.4 / **B74-002**). */
  readonly reason?: RedirectRefusal;
  readonly params?: RedirectRefusalParams;
}

export interface RedirectImportReport {
  readonly created: number;
  readonly updated: number;
  readonly refused: number;
  readonly rows: readonly RedirectImportRow[];
}

/** One rule a merchant should look at, and why. */
export interface StaleRedirect {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  /** A catalogue KEY, so the column reads in the merchant's language. */
  readonly reason: StaleReason;
}

/**
 * The five lookups this report needs, and nothing else.
 *
 * Deliberately not `StorefrontData`: that interface is everything a storefront
 * request may read, and depending on all of it to ask five questions would make
 * this service impossible to test without standing up a shop. The SQL
 * implementation satisfies this by already having these methods — the narrow
 * shape is what it is FOR.
 */
export interface RedirectTargetLookup extends TargetRecords {
  /** Every host this store answers on, so a full address to itself is a path. */
  ownHosts?(): Promise<readonly string[]>;
  /** The store's languages, so `/fr-ca/pages/x` is read as a page. */
  languages?(): Promise<StoreLanguages>;
  /** The same lookups, by the handles records have in that language. */
  inLocale?(locale: string, defaultLocale: string): RedirectTargetLookup;
}

export interface TargetRecords {
  productByHandle(handle: string): Promise<{ id: string } | null>;
  collectionByHandle(handle: string): Promise<{ id: string } | null>;
  pageByHandle(handle: string): Promise<{ id: string } | null>;
  blogByHandle(handle: string): Promise<{ id: string } | null>;
  articleByHandle(blogHandle: string, handle: string): Promise<{ id: string } | null>;
  contentTypeAt?(address: string): Promise<{ id: string } | null>;
  entryAt?(typeId: string, handle: string): Promise<{ id: string } | null>;
}
