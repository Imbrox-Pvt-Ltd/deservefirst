/**
 * Storefront · engine/liquid.ts
 * The only file on the platform that imports liquidjs.
 *
 * Everything else — every filter, every caller — is written against `types.ts`
 * and `context.ts`. This file translates between the two, which is what makes
 * the engine choice reversible: replacing liquidjs with the Ruby gem
 * out-of-process changes this file and nothing else. A fitness rule fails the
 * build if any other file imports liquidjs, because a boundary nobody enforces
 * stops being one within a release or two.
 *
 * Two behaviours are settled here on purpose, both matching the reference
 * product rather than liquidjs's defaults — see `strictFilters` and the note on
 * escaping below.
 * Layer: engine (infrastructure).
 */

import { lineFinder } from '../domain/line-at';
import { missingFile, readThemeProblem, type ThemeProblem } from '../domain/theme-problem';
import { Liquid } from 'liquidjs';

import { writtenMoment } from '../domain/store-moment';
import { isThemePath, type ThemeSource } from '../domain/theme-source';
import type { RenderContext } from './context';
import { aliasFilters } from './compat';
import { allFilters } from './filters';
import { allTags, type BlockOpening, type TagContext } from './tags';
import { parseTokensInOrder } from './token-queue';
import type { FilterArgs, TemplateUsage, ThemeEngine } from './types';

/**
 * The state a tag carries from parse to render.
 *
 * liquidjs binds the same object as `this` in both, which is how a tag keeps
 * its arguments and body between the two phases. Typed here rather than left as
 * `never` by a blanket cast, so the registrations below actually type-check.
 */
interface TagState {
  args: string;
  body: string;
  templates: unknown[];
}

/**
 * What liquidjs binds to `this` inside a filter, as much of it as we use.
 *
 * Declared structurally rather than imported: liquidjs does not export
 * `FilterImpl` from its entry point, and depending on a deep path into a
 * package's `dist` is a dependency on its build layout. Two optional fields is
 * a smaller thing to keep true than an import that breaks on a patch release.
 */
interface FilterCallSite {
  readonly token?: { readonly args?: readonly unknown[] };
  /**
   * The RENDER's own context, which is where this request's data lives.
   *
   * liquidjs binds `{ context, token, liquid }` as `this` on every filter call.
   * `context.globals` is the object the render was given, and that is how a
   * filter reaches the `RenderContext` for the request it is actually part of —
   * see `RENDER_STATE`.
   */
  readonly context?: { readonly globals?: unknown };
}

/**
 * liquidjs's own render context, as much of it as the ceiling needs.
 *
 * `renderLimit` is a `Limiter` liquidjs builds per `render()` call, holding an
 * ABSOLUTE `performance.now()` deadline rather than a duration — see
 * `remainingBudget`. Declared structurally for the same reason as
 * `FilterCallSite`: liquidjs does not export `Context` or `Limiter` from its
 * entry point, and reaching into `dist` is a dependency on its build layout.
 */
interface LimitedContext {
  readonly renderLimit?: { readonly limit?: number };
  /**
   * The allocation counter, which is a RUNNING TOTAL rather than a deadline.
   *
   * `Limiter` holds `base` — how much has been charged so far — and `limit`,
   * the ceiling it is checked against. Unlike `renderLimit`, whose `limit` is
   * an absolute `performance.now()`, nothing here can be derived from a clock,
   * so both halves have to be read to work out what is left. See
   * `remainingAllocation`.
   */
  readonly memoryLimit?: { readonly limit?: number; readonly base?: number };
}

/**
 * Where a render's own state is hidden, and why it has to be hidden there.
 *
 * Filters used to close over the `RenderContext` handed to the constructor,
 * which was correct while a `Liquid` instance lived for exactly one request —
 * and it was also why one lived for exactly one request (**B82-023**), at a cost
 * of 44.3% of render CPU re-tokenising templates that had not changed.
 *
 * It cannot simply be lifted, because liquidjs binds the filter implementation
 * INTO the parsed template: `new Filter(token, liquid.filters[name], liquid)`
 * runs at parse time. So a compiled template shared between two requests would
 * carry the first request's closures — its currency, its locale, its
 * translations and its CSP NONCE — and render the second request's page through
 * them. Sharing compiled templates and closing over the context are mutually
 * exclusive, and the context is the half that has to move.
 *
 * So it travels in the render's globals instead, under a module-private Symbol.
 * A Symbol rather than a name because a theme must not be able to read it or
 * shadow it: Liquid resolves `{{ foo }}` through string paths and cannot
 * address a Symbol at all, and `confinePath` has no say over what a theme calls
 * a variable. liquidjs's `Context.spawn` carries `globals` across the scope
 * isolation that `{% render %}` imposes, so a snippet five levels down sees the
 * same state as the layout.
 */
const RENDER_STATE = Symbol('deservefirst.storefront.renderState');

interface RenderState {
  /** The platform facts this one render is against. */
  readonly render: RenderContext;
  /**
   * The globals this render started from, WITHOUT any per-section additions.
   *
   * `{% section %}` renders another file through `tagContext.renderFile`, and
   * it must start from the page's own globals rather than from whatever the
   * section currently rendering had added to them — otherwise the outer
   * section's `section` object follows the inner one into its snippets.
   */
  readonly globals: Record<string, unknown>;
}

/**
 * The render state behind a liquidjs context, or a loud failure.
 *
 * Throws rather than falling back to anything, and that is the point: a
 * fallback would be some other request's context, which is precisely the bug
 * this mechanism exists to make impossible. Every render path in this file
 * passes `globals`, so reaching this is a programming error rather than a
 * condition to survive.
 */
function stateIn(holder: unknown): RenderState {
  const globals = (holder as { globals?: Record<symbol, unknown> } | undefined)?.globals;
  const state = globals?.[RENDER_STATE] as RenderState | undefined;
  if (!state) {
    throw new Error('a theme was rendered without a render context in scope');
  }
  return state;
}

/**
 * The ceiling a render is abandoned at when nobody passes one.
 *
 * A default, not a seam. **B82-033** was not "the option is unset" — it was
 * that the option could not be set at all, because nothing read it; and an
 * option that only protects the callers who remember it protects nobody, since
 * the four `createThemeEngine` calls on the hot path are exactly the ones a
 * future caller will be copied from. So the ceiling exists unless it is
 * explicitly removed.
 *
 * 2000 ms is roughly 60× the p95 of a storefront render measured on this
 * machine after **B82-023** (33.60 ms) and 5× the pre-fix p99 (374.62 ms), so a
 * page that hits it is not a slow page. It is wall clock, so an operator whose
 * database is the slow part raises `DF_RENDER_TIMEOUT_MS` rather than
 * discovering the number in a stack trace.
 */
const DEFAULT_TIMEOUT_MS = (() => {
  const raw = Number(process.env.DF_RENDER_TIMEOUT_MS ?? 2_000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 2_000;
})();

/**
 * The ceiling on what one render may ALLOCATE, in liquidjs's own charge units.
 *
 * **B82-046.** `renderLimit` bounds time and is checked at template boundaries,
 * so it cannot bound an allocation: `{% for i in (1..300000000) %}` builds the
 * range eagerly — liquidjs's `range` is a `push` loop — and reaches no boundary
 * until it is finished. Measured, a 150M range held **~1.2 GB** before the time
 * ceiling fired, and a 300M one died with "Invalid array length" after 1,139 ms
 * against a 50 ms ceiling. On a container with a small heap that is an OOM, and
 * an OOM is strictly worse than a held thread: a held thread costs one request,
 * a dead worker costs every tenant on the process.
 *
 * liquidjs charges a counter at each allocating operation — `(1..n)` charges
 * `n`, a string filter charges the length it produces, `split` charges the
 * number of parts — and refuses BEFORE allocating, which is why the same range
 * is refused in 1 ms. The unit is therefore "array elements or characters a
 * render asked for", cumulatively, and not bytes; the ratio to bytes depends on
 * what was allocated, so the number is sized from a measurement of real pages
 * rather than converted from a memory figure.
 *
 * Measured on this seed, Broadcast, store `acme-us`, with the ceiling off so a
 * complete page could finish: `/collections/all` charged **1,568,233** in its
 * heaviest render and **1,697,100** across the page; `/collections/snowboards`
 * 685,058 / 700,720; `/collections/sale` 16,199 / 31,755; the homepage
 * 45,086 / 664,218. The default of 50,000,000 is roughly twenty-nine times the
 * heaviest of those pages. Under that default the same collection pages still
 * rendered in full, and the second request was a cache hit. The cases are in
 * `tests/render-allocation.test.mjs`. `0` or a non-finite value means no
 * ceiling.
 */
const DEFAULT_MEMORY_LIMIT = (() => {
  const raw = Number(process.env.DF_RENDER_MEMORY_LIMIT ?? 50_000_000);
  return Number.isFinite(raw) && raw >= 0 ? raw : 50_000_000;
})();

/**
 * A render that was stopped because it had used one of its budgets.
 *
 * The shared supertype exists for `PageRenderer`, which has to treat "this
 * page's budget is gone" differently from "this section is broken" — and there
 * are now two budgets that can run out. Catching the base means a third one
 * added later is handled without the page renderer being edited, and it means
 * neither of the two can be handled and the other forgotten.
 */
export abstract class RenderBudgetExhausted extends Error {}

/**
 * A render that was stopped because it had used its whole budget.
 *
 * Its own type rather than the engine's, and that is load-bearing in two
 * places. `PageRenderer` catches every section failure and renders the next
 * section, so without a way to tell THIS failure from a theme's broken
 * `{{ product.titel }}` a page with one runaway section would spend the ceiling
 * again for every section after it — the ceiling would bound a section and not
 * a page. And an operator reading a log needs "this theme was cut off" to be
 * distinguishable from "liquidjs threw", because the two have different
 * remedies.
 *
 * Matching liquidjs's message text would do neither safely: it is a string in
 * somebody else's package and it changes on a patch release without being a
 * breaking change.
 */
export class RenderCeilingExceeded extends RenderBudgetExhausted {
  constructor(
    readonly timeoutMs: number,
    /**
     * liquidjs's own error, kept.
     *
     * `override` because `Error.cause` is standard — and it is the field worth
     * keeping, since liquidjs's message carries the line and column the render
     * was standing on when the budget ran out, which is the one piece of
     * information a theme developer actually needs.
     */
    override readonly cause?: unknown,
  ) {
    super(`the theme did not finish rendering within ${timeoutMs}ms and was stopped`);
    this.name = 'RenderCeilingExceeded';
  }
}

/**
 * liquidjs's name for having run out of render budget.
 *
 * Read once, here, and never relied on anywhere else — every other file in the
 * platform sees `RenderCeilingExceeded`. A liquidjs release that reworded this
 * turns a cut-off render back into a generic failure, which `theme:check` will
 * report and the page cache will not store, rather than into a silent pass.
 */
function isRenderLimitError(error: unknown): boolean {
  return /render limit exceeded/i.test((error as Error | undefined)?.message ?? '');
}

/**
 * A render refused because what it asked to allocate was more than its ceiling.
 *
 * Never reached by the template this refers to having finished: liquidjs
 * charges and refuses BEFORE it allocates, so this is a request that was turned
 * down rather than a process that ran out of memory. That distinction is the
 * whole value of the mechanism and it is why the error says "refused".
 */
export class RenderAllocationRefused extends RenderBudgetExhausted {
  constructor(
    readonly memoryLimit: number,
    override readonly cause?: unknown,
  ) {
    super(
      `the theme asked to allocate more than this render's ceiling of ${memoryLimit} and was refused`,
    );
    this.name = 'RenderAllocationRefused';
  }
}

/** liquidjs's name for having asked for more than the allocation ceiling. */
function isMemoryLimitError(error: unknown): boolean {
  return /memory alloc limit exceeded/i.test((error as Error | undefined)?.message ?? '');
}

/**
 * What is left of the enclosing render's budget, in milliseconds.
 *
 * `{% section %}` starts a NEW liquidjs render — `tagContext.renderFile` calls
 * `liquid.renderFile`, which builds its own `Context` and therefore its own
 * `Limiter`. Left alone, every section would restart the clock, and a theme
 * whose header renders a runaway section would be bounded per section rather
 * than per page. So the deadline is carried down.
 *
 * It is read off liquidjs's own `Limiter` rather than tracked beside it,
 * because liquidjs stores the deadline as an absolute `performance.now()` —
 * `now + renderLimit` at construction. So `limit - now` is the remainder
 * exactly, with no second clock to keep in step.
 *
 * `Infinity` in means `Infinity` out: a render with no ceiling does not acquire
 * one by going through a section.
 */
function remainingBudget(context: unknown): number | undefined {
  const limit = (context as LimitedContext | undefined)?.renderLimit?.limit;
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return undefined;
  // Never negative: liquidjs reads a negative limit as "already over", which is
  // what we want, but `0` is how its own default means "no limit at all".
  return Math.max(limit - performance.now(), 0.001);
}

/**
 * What is left of the enclosing render's allocation ceiling.
 *
 * The same hole `remainingBudget` closes, in the other currency and for the
 * same reason: `{% section %}` starts a new liquidjs render, which builds its
 * own `Context` and therefore its own allocation counter, so a page of twenty
 * sections would be allowed twenty whole ceilings. A runaway range put in a
 * snippet that every section renders is precisely how a theme would reach that.
 *
 * Read off liquidjs's own counter rather than tracked beside it. `base` is what
 * this render has already charged, so `limit - base` is the remainder exactly,
 * with no second total to keep in step.
 *
 * `Infinity` in means `Infinity` out, and a render with no ceiling does not
 * acquire one by going through a section.
 */
function remainingAllocation(context: unknown): number | undefined {
  const counter = (context as LimitedContext | undefined)?.memoryLimit;
  const limit = counter?.limit;
  if (typeof limit !== 'number' || !Number.isFinite(limit)) return undefined;
  const used = typeof counter?.base === 'number' ? counter.base : 0;
  /**
   * Never nought, for the same reason the time budget is never nought:
   * liquidjs reads `memoryLimit: 0` as "no limit at all" rather than as
   * "nothing left", so a section reached with the ceiling exactly spent would
   * be handed an UNBOUNDED budget — the failure this function exists to
   * prevent, arrived at by being careful.
   */
  return Math.max(limit - used, 1);
}

export interface EngineOptions {
  /** Where `{% render %}` and `{% section %}` look for files. */
  readonly root?: string | readonly string[];
  /**
   * How long one render may take before it is abandoned.
   *
   * A theme is untrusted code and Liquid has loops. Without a ceiling, one
   * template with a pathological `for` holds a worker thread until the request
   * times out somewhere less specific and harder to attribute.
   *
   * **B82-033**: for eleven months this said exactly that and nothing read it.
   * It is now liquidjs's `renderLimit`, passed as a RENDER option rather than a
   * constructor option — which is the whole of why it is safe beside a pooled
   * core, see `renderBudget`. Omitted, it falls back to
   * `DF_RENDER_TIMEOUT_MS`; `0` or a non-finite value means no ceiling, which
   * is the only way to ask for the behaviour this comment used to describe.
   *
   * Two properties of the ceiling, stated rather than left to be discovered:
   *
   * - It is WALL CLOCK, not CPU. A render that awaits a drop's database query
   *   is spending the budget. That is the right accounting for "do not hold a
   *   request open", and the wrong one for "do not burn a core", so an operator
   *   raising it under load is raising the right number.
   * - It is checked at TEMPLATE boundaries, where liquidjs checks it. A loop
   *   whose body renders anything is bounded; a single filter that never
   *   returns is not, and neither is the allocation of `(1..100000000)` — the
   *   range is built before the next boundary is reached. See
   *   `tests/render-ceiling.test.mjs`, which measures both.
   */
  readonly timeoutMs?: number;
  /**
   * How much one render may ask to allocate before it is refused.
   *
   * **B82-046**: the companion the time ceiling needed and did not have. The
   * two bound different things and neither substitutes for the other — read the
   * second property under `timeoutMs`, which says exactly why.
   *
   * Counted in liquidjs's own charge units: an element of an array it builds, a
   * character of a string a built-in filter produces. Carried into `{% section %}`
   * rather than restarted, and checked BEFORE the allocation happens, which is
   * what makes it a refusal rather than a recovery. `PageRenderer` stops the
   * rest of the page on the first refusal, the same way it does for the time
   * ceiling. Omitted, it falls back to `DF_RENDER_MEMORY_LIMIT`; `0` or a
   * non-finite value means no ceiling.
   *
   * What it does NOT bound, stated so nobody mistakes it for complete: only
   * liquidjs's own operations charge the counter, so a platform filter that
   * built a vast string would not be caught by it, and neither would a drop
   * that returned a vast list. Those are OUR code, measured and reviewed; this
   * is for the half a theme author writes.
   */
  readonly memoryLimit?: number;
  /**
   * Also answer to the filter names other platforms use.
   *
   * Off by default: our names are the real ones, and `theme:port` gives a
   * developer a theme in our vocabulary with a diff they can review. This is
   * for themes that cannot be ported — one still tracking an upstream release,
   * or one a merchant has no ability to edit.
   */
  readonly compatibility?: boolean;
  /**
   * Where theme files are read from.
   *
   * Without one, `{% render %}` and `renderFile` have nothing to resolve
   * against — which is correct for the many tests that render a string.
   */
  readonly source?: ThemeSource;
  /**
   * Objects visible everywhere, including inside `{% render %}`.
   *
   * This distinction is not cosmetic and it silently broke a real theme.
   * `{% render %}` isolates its scope — a snippet sees NOTHING its caller had
   * — so passing `product` and `shop` as render scope means a section that
   * delegates to a snippet renders an empty page. The reference product treats
   * those as globals, and the reference theme's own product section is exactly
   * one line: `{% render 'product' %}`.
   *
   * `section` and `block` are deliberately NOT globals. They are per-section
   * locals in the reference product too, which is why themes pass them onward
   * explicitly when a snippet needs one.
   */
  readonly globals?: Record<string, unknown>;
}

/**
 * Splits liquidjs's flat argument list into positional and named.
 *
 * liquidjs passes a keyword argument as a `[name, value]` array in the same
 * positional list, which is indistinguishable from a theme passing a real
 * two-element array — measured, not assumed. The parsed token disambiguates:
 * a keyword argument's token is itself an array of two tokens, a positional
 * one's is a single token. So the syntax decides, never the shape of the value.
 */
function splitArgs(impl: FilterCallSite, values: readonly unknown[]): FilterArgs {
  const tokens = impl.token?.args ?? [];

  const positional: unknown[] = [];
  const named: Record<string, unknown> = {};

  values.forEach((value, index) => {
    const isKeyword = Array.isArray(tokens[index]) && Array.isArray(value) && value.length === 2;
    if (isKeyword) {
      named[String((value as unknown[])[0])] = fromEngine((value as unknown[])[1]);
      return;
    }
    positional.push(fromEngine(value));
  });

  return { positional, named };
}

/**
 * Turns liquidjs's own sentinels into plain JavaScript values.
 *
 * `{{ nil | array }}` does not hand a filter `null` — it hands over a `NullDrop`
 * instance, which is an object and therefore truthy. A filter checking
 * `value == null` sees a value and wraps it, so `nil | array` produced a
 * one-element array containing the sentinel. Found by a test, not by reading.
 *
 * Normalising here rather than in each filter is the entire argument for this
 * layer: it is a liquidjs representation detail, so it stops at the boundary
 * and forty-nine filters get to be ordinary functions of ordinary values.
 */
function fromEngine(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;

  // The sentinels expose themselves through valueOf; a real drop returning null
  // from valueOf is saying the same thing and is treated the same way.
  const unwrapped = (value as { valueOf?: () => unknown }).valueOf?.();
  return unwrapped === null || unwrapped === undefined ? null : value;
}

/**
 * One configured Liquid instance, shared between requests.
 *
 * Everything here is a function of the THEME and the platform: which filters
 * exist, which tags exist, where files are read from. Nothing here is a
 * function of a request, and that absence is the safety property — a pooled
 * object that physically holds no `RenderContext` cannot hand one request's
 * currency, locale or nonce to another. The per-request half is
 * `LiquidThemeEngine` below, which owns the context and passes it in.
 *
 * `cache` is the other half of **B82-023**. liquidjs's own template cache was
 * never set, so `{% render 'card' %}` inside a loop over twenty products
 * re-read and re-parsed the same snippet twenty times, and the next request did
 * it all again. With a core that outlives the request, parsing a theme becomes
 * something that happens once.
 */
class ThemeEngineCore {
  readonly liquid: Liquid;

  constructor(options: EngineOptions = {}) {
    /**
     * Counted, because "the pool has one entry" is not the claim.
     *
     * A pool that rebuilt a core on every request and stored it under the same
     * key would hold one entry and have saved nothing — and a test asserting
     * on the entry count would have passed. The number that means anything is
     * how many engines were BUILT, so that is the one this records.
     */
    built++;

    this.liquid = new Liquid({
      root: options.source ? '' : (options.root as string | string[] | undefined),
      extname: '.liquid',

      /**
       * Compiled templates, kept.
       *
       * Safe only because of `RENDER_STATE`: a cached template carries the
       * filter implementations it was parsed with, and those are now the same
       * functions for every request rather than closures over one request's
       * context. The cache is per CORE, and a core is only reused while the
       * source says its files have not changed — see `ThemeSource.reuseKey`.
       */
      cache: POOLING,

      /**
       * Theme file lookup, routed through the source rather than the disk.
       *
       * This is what makes `{% render %}`, `{% section %}` and `renderFile`
       * read a theme wherever it lives — a directory in development, object
       * storage in production, an unsaved buffer in the editor.
       *
       * It is also the confinement point. `contains` is the engine's own hook
       * for "is this path inside the root", and answering it from
       * `isThemePath` means a theme naming `../../etc/passwd` is refused by the
       * lookup rather than by the source having to notice later.
       */
      ...(options.source
        ? {
            fs: {
              sep: '/',
              /**
               * Theme-relative resolution, ignoring the engine's own directory.
               *
               * The directory is discarded deliberately. liquidjs passes `.`
               * when no root is configured, which turned every lookup into
               * `./layout/theme.liquid` — three segments, refused by
               * `confinePath`, and every render failed with a lookup error. A
               * theme path is always relative to the theme root, never to the
               * file doing the including, so there is nothing the directory
               * could correctly contribute.
               *
               * A bare name means a snippet: themes write `{% render 'card' %}`
               * rather than `{% render 'snippets/card' %}`, and that is the
               * convention their authors already have.
               */
              resolve: (_dir: string, file: string, ext: string) => themeFileOf(file, ext),
              /**
               * Declared async because the engine's type says so — and that is
               * worth a second look rather than a shrug. If liquidjs merely
               * truthiness-checked this instead of awaiting it, a promise would
               * always be truthy and the confinement would silently open.
               * A test renders `{% render '../../etc/passwd' %}` through this
               * exact path to prove it still refuses.
               */
              contains: async (_root: string, file: string) => isThemePath(file),
              exists: (path: string) => options.source!.exists(path),
              existsSync: () => false,
              readFile: async (path: string) => (await options.source!.read(path)) ?? '',
              readFileSync: () => '',
              dirname: (path: string) => path.split('/').slice(0, -1).join('/'),
            },
          }
        : {}),

      /**
       * A missing filter or variable is an error, not a silent pass-through.
       *
       * liquidjs's default is to return the value unchanged when a filter does
       * not exist, which means `{{ price | money }}` on a platform without a
       * `money` filter renders `2999` and nobody notices until a customer is
       * charged the wrong-looking amount. Loud is the only safe setting.
       */
      strictFilters: true,
      strictVariables: false,

      /** A time that names its zone prints on that clock, and nothing prints on the server's. */
      preserveTimezones: true,
      timezoneOffset: 0,

      /**
       * `strictVariables` stays off, unlike `strictFilters`, and the asymmetry
       * is deliberate. Themes legitimately read variables that may not exist —
       * `{% if section.settings.subtitle %}` is the normal way to ask whether a
       * merchant filled something in. A missing filter is a platform bug; a
       * missing variable is Tuesday.
       */

      // Output is not escaped, matching the reference product: themes call
      // `| escape` where they want it, and auto-escaping would double-escape
      // every theme written for the reference product. Filters emitting markup escape
      // their own inputs — see markup.ts.
      outputEscape: undefined,

      // `{{-` and `-}}` behave as themes expect; the reference theme uses them
      // on nearly every line.
      trimTagLeft: false,
      trimTagRight: false,
    });
    parseTokensInOrder(this.liquid.parser);

    const registered = options.compatibility
      ? [...allFilters(), ...aliasFilters(allFilters())]
      : allFilters();

    for (const filter of registered) {
      /**
       * `function` rather than an arrow: liquidjs binds the filter's own
       * metadata to `this`, and that is where the argument tokens live — and
       * now also the render this call belongs to.
       *
       * It closes over the FILTER and nothing else. Closing over a context is
       * what made every request need its own engine; see `RENDER_STATE`.
       */
      this.liquid.registerFilter(filter.name, function (this: FilterCallSite, value: unknown, ...rest: unknown[]) {
        return filter.apply(stateIn(this.context).render, fromEngine(value), splitArgs(this, rest));
      });
    }

    /**
     * `date` is the engine's own, given a value whose clock is known. The zone is
     * read from the render, since this instance is shared between stores.
     */
    const ownDate = this.liquid.filters.date as (this: FilterCallSite, ...args: unknown[]) => unknown;
    this.liquid.registerFilter('date', function (this: FilterCallSite, value: unknown, ...rest: unknown[]) {
      return ownDate.call(this, writtenMoment(fromEngine(value), stateIn(this.context).render.timeZone), ...rest);
    });

    // The engine's own as well, but for text that is escaped already.
    const ownEscape = this.liquid.filters.escape as (this: FilterCallSite, value: unknown) => unknown;
    this.liquid.registerFilter('escape', function (this: FilterCallSite, value: unknown) {
      const done = typeof value === 'string' && stateIn(this.context).render.escaped?.has(value);
      return done ? value : ownEscape.call(this, value);
    });

    this.registerTags();
  }

  /**
   * Registers our tags, translating each kind to the engine's own API.
   *
   * The three kinds map to three genuinely different liquidjs mechanics, each
   * verified against the engine before being relied on: capturing tokens
   * without parsing them, parsing a body and rendering it with a pushed scope,
   * and a tag with no body at all.
   */
  private registerTags(): void {
    const engine = this.liquid;
    const self = this;

    for (const tag of allTags()) {
      if (tag.kind === 'raw') {
        engine.registerTag(tag.name, {
          parse(this: TagState, token: { args: string }, remaining: { name: string; getText?: () => string }[]) {
            this.args = token.args;
            const body: string[] = [];
            // Tokens are consumed as text, never parsed. A `{% schema %}` body
            // is JSON and would fail on its first brace.
            while (remaining.length > 0) {
              const next = remaining.shift();
              if (!next || next.name === `end${tag.name}`) break;
              body.push(next.getText?.() ?? '');
            }
            this.body = body.join('');
          },
          async render(this: TagState, context: unknown) {
            return tag.render(this.body, this.args, self.tagContext(context));
          },
        } as unknown as Parameters<Liquid['registerTag']>[1]);
        continue;
      }

      if (tag.kind === 'inline') {
        engine.registerTag(tag.name, {
          parse(this: TagState, token: { args: string }) {
            this.args = token.args;
          },
          async render(this: TagState, context: unknown) {
            return tag.render(this.args, self.tagContext(context));
          },
        } as unknown as Parameters<Liquid['registerTag']>[1]);
        continue;
      }

      // A block: the body IS Liquid, parsed now and rendered with the scope the
      // tag contributes.
      engine.registerTag(tag.name, {
        parse(this: TagState, token: { args: string }, remaining: unknown[]) {
          this.args = token.args;
          this.templates = [];
          const stream = (engine as never as { parser: { parseStream: (t: unknown[]) => never } })
            .parser.parseStream(remaining) as unknown as {
            on: (event: string, handler: (value?: unknown) => void) => typeof stream;
            start: () => void;
            stop: () => void;
          };
          stream
            .on('template', (template: unknown) => {
              (this.templates).push(template);
            })
            .on(`tag:end${tag.name}`, function (this: { stop: () => void }) {
              this.stop();
            })
            .on('end', () => {
              throw new Error(`{% ${tag.name} %} was never closed with {% end${tag.name} %}`);
            });
          stream.start();
        },
        /**
         * A generator, not an async function — this is not stylistic.
         *
         * `renderer.renderTemplates` returns a generator that liquidjs drives
         * itself; awaiting it resolves to the generator object and renders
         * nothing at all. The symptom was precise and quiet: `{% style %}`
         * emitted `<style></style>` with the body silently missing, and
         * `{% form %}` produced a form with no fields in it. Yielding hands
         * control back to the engine, which is what actually runs the body.
         *
         * Yielding a promise works the same way, so `open` may still be async.
         */
        *render(this: TagState, context: unknown, emitter: { write: (value: string) => void }) {
          const opening = (yield tag.open(this.args, self.tagContext(context))) as BlockOpening;

          if (opening.before) emitter.write(opening.before);

          const scoped = context as { push: (scope: unknown) => void; pop: () => void };
          // Pushed for the body only, so the tag's variables leave scope at the
          // closing tag rather than leaking into the rest of the template.
          if (opening.scope) scoped.push(opening.scope);
          try {
            yield (engine as never as {
              renderer: { renderTemplates: (t: unknown, c: unknown, e: unknown) => unknown };
            }).renderer.renderTemplates(this.templates, context, emitter);
          } finally {
            if (opening.scope) scoped.pop();
          }

          if (opening.after) emitter.write(opening.after);
        },
      } as unknown as Parameters<Liquid['registerTag']>[1]);
    }
  }

  /** The capabilities a tag is given, and no others. */
  private tagContext(context: unknown): TagContext {
    const scope = context as { get?: (path: string[]) => unknown };
    const state = stateIn(context);

    return {
      render: state.render,
      get: (path: string) => {
        try {
          return scope.get?.(path.split('.'));
        } catch {
          // A tag reading a variable that does not exist gets nothing, matching
          // how `strictVariables: false` treats the same read in a template.
          return undefined;
        }
      },
      /**
       * The page's own globals, carried into the nested render.
       *
       * `{% section %}` renders a whole other file, and that file's filters
       * need the same `RenderContext` the page is being rendered against. The
       * core holds none, so it has to travel — and it travels as the state's
       * BASE globals rather than the current ones, which is what keeps the
       * outer section's `section` object from following the inner one in.
       */
      renderFile: (path: string, extra: Record<string, unknown>) => {
        const remaining = remainingBudget(context);
        const allocation = remainingAllocation(context);
        return this.liquid.renderFile(path, extra, {
          globals: state.globals,
          // Carried, not restarted — see `remainingBudget`. Omitted entirely
          // when the enclosing render has no ceiling, because liquidjs reads
          // `renderLimit: 0` as "already over" rather than as "no limit".
          ...(remaining === undefined ? {} : { renderLimit: remaining }),
          // Carried for the same reason and omitted on the same condition — see
          // `remainingAllocation`.
          ...(allocation === undefined ? {} : { memoryLimit: allocation }),
        });
      },
    };
  }

  hasFilter(name: string): boolean {
    return Boolean((this.liquid.filters as Record<string, unknown>)[name]);
  }

  hasTag(name: string): boolean {
    return Boolean((this.liquid.tags as Record<string, unknown>)[name]);
  }

  problemsIn(file: string, source: string, has: (path: string) => boolean): readonly ThemeProblem[] {
    let templates: unknown[];
    try {
      templates = this.liquid.parse(source);
    } catch (error) {
      return [problemOf(error, file)];
    }
    const missing = new Map<string, ThemeProblem>();
    const lineAt = lineFinder(source);
    const walk = (nodes: readonly unknown[]): void => {
      for (const node of nodes) {
        const { token, file: asked } = node as { token?: { name?: string; begin?: number }; file?: unknown };
        // A string only when the name was written out. One from a variable is known when it renders.
        if ((token?.name === 'render' || token?.name === 'include') && typeof asked === 'string') {
          const path = themeFileOf(asked, '.liquid');
          if (!has(path) && !missing.has(path)) {
            missing.set(path, missingFile(path, file, lineAt(token.begin ?? 0)));
          }
        }
        bodiesOf(node).forEach(walk);
      }
    };
    walk(templates);
    return [...missing.values()];
  }

  /**
   * What one template reaches for.
   *
   * Uses the parser rather than a regular expression, which is the whole point:
   * a regex over `replace: '|||sizes|||'` reports a filter called `sizes`, and
   * over `{{ 'general.meta.page' | t }}` reports an object called `general`.
   * The parser knows a string literal from an identifier, so neither mistake is
   * possible.
   *
   * A template that does not parse contributes nothing rather than throwing.
   * `theme:check` already reports Liquid errors through the linter, and a
   * coverage report that died on the first malformed file would tell a
   * developer far less than one that covered the other four hundred.
   */
  analyse(file: string, source: string): TemplateUsage {
    const filters: { name: string; file: string; line: number }[] = [];
    const tags: { name: string; file: string; line: number }[] = [];
    const objects: { name: string; file: string; line: number }[] = [];
    const bound = new Set<string>();

    const lineAt = lineFinder(source);

    /** Pulls filters and the root object out of one expression. */
    const readExpression = (expression: string, line: number): void => {
      if (expression.trim() === '') return;
      try {
        for (const parsed of this.liquid.parse(`{{ ${expression} }}`)) {
          const value = (parsed as { value?: { filters?: { name: string }[]; initial?: unknown } })
            .value;
          if (!value) continue;

          for (const filter of value.filters ?? []) {
            filters.push({ name: filter.name, file, line });
          }

          const initial = value.initial as { postfix?: { getText?: () => string }[] } | undefined;
          const first = initial?.postfix?.[0]?.getText?.();
          if (typeof first !== 'string') continue;

          /**
           * The ROOT of the path, not the whole of it.
           *
           * `product.featured_image.src` is one question — does `product`
           * exist — and reporting the full path would list a different gap for
           * every property a theme happened to read.
           */
          const root = first.split('.')[0] as string;
          // A quoted literal is a value, not a reference to anything.
          if (/^[A-Za-z_][\w-]*$/.test(root)) objects.push({ name: root, file, line });
        }
      } catch {
        // An expression this engine cannot parse is reported by the linter, not
        // here.
      }
    };

    let templates;
    try {
      templates = this.liquid.parse(source);
    } catch {
      return { filters: [], tags: [], objects: [], bound: [] };
    }

    const walk = (nodes: unknown[]): void => {
      for (const node of nodes) {
        const token = (node as { token?: { constructor: { name: string } } }).token;
        if (!token) continue;

        const begin = (token as unknown as { begin?: number }).begin ?? 0;
        const line = lineAt(begin);
        const name = (token as unknown as { name?: string }).name;

        if (typeof name === 'string') {
          tags.push({ name, file, line });

          const args = (token as unknown as { args?: string }).args ?? '';

          /**
           * A `{% liquid %}` block is many statements, one per line.
           *
           * Read as a single tag its arguments are `assign x = …`, so the name
           * bound is "assign" and `x` looks like an object this platform does
           * not provide. The reference theme writes most of its logic this way,
           * and the first report was three quarters the theme's own variables —
           * which is the failure that makes a checker ignorable.
           */
          const statements =
            name === 'liquid'
              ? args.split('\n').map((line) => line.trim()).filter((line) => line !== '')
              : [`${name} ${args}`];

          for (const statement of statements) {
            const match = /^([a-z_][\w]*)\s*([\s\S]*)$/.exec(statement);
            if (!match) continue;

            const inner = match[1] as string;
            const innerArgs = match[2] as string;

            if (name === 'liquid') tags.push({ name: inner, file, line });

            const introduced = boundBy(inner, innerArgs);
            if (introduced) bound.add(introduced);

            /**
             * A snippet's parameters are bound by whoever renders it.
             *
             * `{% render 'share-button', align: 'left' %}` puts `align` in the
             * snippet's scope, so the snippet reading `align` is not asking the
             * platform for anything. Without this every parameter any theme
             * passes anywhere is reported as a missing object.
             */
            if (inner === 'render' || inner === 'include') {
              for (const parameter of innerArgs.matchAll(/([A-Za-z_][\w-]*)\s*:/g)) {
                bound.add(parameter[1] as string);
              }
            }

            readExpression(expressionOf(inner, innerArgs), line);
          }
        } else {
          // An output token: `{{ … }}`.
          const value = (node as { value?: { filters?: { name: string }[]; initial?: unknown } })
            .value;
          if (value) {
            for (const filter of value.filters ?? []) filters.push({ name: filter.name, file, line });
            const initial = value.initial as { postfix?: { getText?: () => string }[] } | undefined;
            const first = initial?.postfix?.[0]?.getText?.();
            if (typeof first === 'string') {
              const root = first.split('.')[0] as string;
              if (/^[A-Za-z_][\w-]*$/.test(root)) objects.push({ name: root, file, line });
            }
          }
        }

        bodiesOf(node).forEach(walk);
      }
    };

    walk(templates as unknown[]);

    return { filters, tags, objects, bound: [...bound] };
  }
}

/**
 * How many configured engines the process keeps.
 *
 * One per theme version being served, so the number that matters is how many
 * distinct themes a node answers for rather than how much traffic it takes. A
 * core holds its theme's compiled templates, so this is a memory ceiling as
 * much as a count — bounded, insertion-ordered, and evicted oldest-first, like
 * every other cache in this module.
 */
/**
 * `DF_THEME_ENGINE_POOL=0` turns reuse off entirely, and that is a real switch
 * rather than a test seam. It restores exactly the behaviour **B82-023**
 * describes — an engine per request with liquidjs's template cache unset — which
 * is what makes the gain measurable rather than asserted, and what an operator
 * reaches for to rule the pool out of an incident without a deploy. It costs
 * roughly twenty-five times the throughput, so it is a diagnostic and not a
 * configuration.
 */
const MAX_CORES = (() => {
  const raw = Number(process.env.DF_THEME_ENGINE_POOL ?? 32);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 32;
})();

/** Whether an engine may outlive the request that built it. */
const POOLING = MAX_CORES > 0;

const cores = new Map<string, ThemeEngineCore>();

/** How many cores this process has constructed, pooled or not. */
let built = 0;

/**
 * Everything about a core that is not the theme's files.
 *
 * Part of the pool key, because two stores on the same theme directory with
 * different compatibility settings must not share compiled templates: the alias
 * filters are resolved into the template at parse time, so one would answer to
 * the other platform's filter names and the other would not.
 */
/**
 * `timeoutMs` is deliberately NOT part of this, and the reason is the fix.
 *
 * It was in the key when the key was written, because the key has to name
 * everything that changes a core's behaviour and nobody could tell whether this
 * one did — which is how **B82-033** was found: it changed nothing, because it
 * was never applied anywhere. It is now a per-RENDER option, so it still does
 * not configure the core, and now that is a statement rather than an accident.
 *
 * That it cannot be a constructor option is the same property restated: a
 * ceiling baked into a pooled core would be a deadline shared by every request
 * that core ever serves. liquidjs builds the `Limiter` per `render()` call from
 * `performance.now()`, so the budget is born and dies with one render and a
 * render that was cut off leaves nothing on the core but the templates it had
 * already parsed — which were parsed correctly. `tests/render-ceiling.test.mjs`
 * proves that by rendering normally through the SAME core afterwards and
 * asserting `built` has not moved.
 *
 * `memoryLimit` is out of the key for the same reason and one more of its own:
 * its counter is cumulative, so a core-level one would be a single allowance
 * shared by every render that core ever served and the storefront would refuse
 * to render at all after a few thousand pages. Per-render is not a preference
 * here, it is the only reading that works.
 */
function coreVariant(options: EngineOptions): string {
  return [
    options.compatibility ? 'compat' : 'strict',
    Array.isArray(options.root) ? options.root.join(',') : (options.root ?? ''),
  ].join('|');
}

function pooledCore(key: string, options: EngineOptions): ThemeEngineCore {
  const existing = cores.get(key);
  if (existing) {
    // Re-inserting moves it to the end, which is the LRU half of the policy.
    cores.delete(key);
    cores.set(key, existing);
    return existing;
  }

  const created = new ThemeEngineCore(options);
  cores.set(key, created);
  while (cores.size > MAX_CORES) {
    cores.delete(cores.keys().next().value as string);
  }
  return created;
}

/** For tests, and for a process that wants to prove a cold start. */
export function clearThemeEngines(): void {
  cores.clear();
  built = 0;
}

/**
 * How many engines are pooled, and how many were ever built.
 *
 * Exported because reuse is the whole of **B82-023**, and an unobservable cache
 * is how this platform ended up with a page cache that stored nothing on
 * fourteen paths without anybody noticing. `built` is the figure that carries
 * the claim: it stays at one while a theme is unchanged and advances the moment
 * one is edited.
 */
export function themeEngineStats(): { cores: number; built: number } {
  return { cores: cores.size, built };
}

/**
 * One request's view of the engine.
 *
 * Holds the two things a core deliberately does not: the `RenderContext` this
 * page is being rendered against, and the drops it is being rendered with. Every
 * render passes both, so the core stays a shared, stateless thing and two
 * requests on the same theme can share the work of parsing it.
 */
class LiquidThemeEngine implements ThemeEngine {
  /**
   * The globals every render starts from, built once.
   *
   * Holds the render state under `RENDER_STATE`, and the state points back at
   * this same object — which is what lets `{% section %}` start a nested render
   * from the page's globals rather than from whatever the current section added
   * to them.
   */
  private readonly base: Record<string, unknown>;

  /**
   * The core in use, once one has been chosen.
   *
   * Chosen on first use rather than in the constructor, because choosing it
   * means asking the source whether its files have changed — and that is an
   * `await`. `createThemeEngine` stays synchronous, so that question is asked
   * on the first render instead, which is inside an async call already.
   */
  private chosen: ThemeEngineCore | null = null;

  /** See `RenderContext.escaped`. This render's own. */
  readonly escaped = new Set<string>();

  /**
   * This render's ceiling in milliseconds, or `null` for none.
   *
   * Resolved once, in the constructor, so that every render through this facade
   * answers to the same number and a test reading it back gets the number that
   * will actually be applied.
   */
  private readonly timeoutMs: number | null;

  /**
   * This render's allocation ceiling, or `null` for none.
   *
   * Resolved in the constructor beside `timeoutMs` and for the same reason: a
   * test reading it back gets the number that will actually be applied.
   */
  private readonly memoryLimit: number | null;

  constructor(
    private readonly context: RenderContext,
    private readonly options: EngineOptions = {},
  ) {
    this.base = { ...(options.globals ?? {}) };
    const state: RenderState = { render: { ...context, escaped: this.escaped }, globals: this.base };
    (this.base as Record<symbol, unknown>)[RENDER_STATE] = state;

    const requested = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    // `0` and anything non-finite are how a caller says "no ceiling". They have
    // to be translated rather than passed on: liquidjs computes the deadline as
    // `performance.now() + renderLimit`, so `0` would abandon every render on
    // its first template and `NaN` would abandon it too.
    this.timeoutMs = Number.isFinite(requested) && requested > 0 ? requested : null;

    /**
     * `0` means "no ceiling" here too, and translating it matters more than it
     * does for time: liquidjs reads `memoryLimit: 0` as NO LIMIT AT ALL rather
     * than as "nothing allowed", so forwarding a nought would silently turn the
     * ceiling off instead of turning it all the way down. Both readings are
     * "no ceiling" by luck rather than by design, so it is normalised to `null`
     * and then never passed.
     */
    const allocation = options.memoryLimit ?? DEFAULT_MEMORY_LIMIT;
    this.memoryLimit = Number.isFinite(allocation) && allocation > 0 ? allocation : null;
  }

  /**
   * The core for this render, pooled when the source says that is safe.
   *
   * A source with no `reuseKey` gets a core of its own — the honest reading of
   * a source that will not promise its files are stable, which covers the
   * editor's unsaved drafts and every in-memory source in the tests. A source
   * WITH one has already brought itself up to date by the time it answers, so
   * the key it returns is a statement about the files as they are now.
   */
  private async core(): Promise<ThemeEngineCore> {
    if (!POOLING) return (this.chosen ??= new ThemeEngineCore(this.options));

    const reuseKey = await this.options.source?.reuseKey?.();
    if (reuseKey === undefined) return (this.chosen ??= new ThemeEngineCore(this.options));

    const core = pooledCore(`${reuseKey}|${coreVariant(this.options)}`, this.options);
    this.chosen = core;
    return core;
  }

  /**
   * A core for the synchronous questions, which are about the ENGINE rather
   * than about a theme's current contents.
   *
   * `hasFilter`, `hasTag` and `analyse` ask what this engine can do and what a
   * given string parses to. Neither depends on which files are on disk, so
   * neither is worth an `await` — and neither can go stale.
   */
  private sync(): ThemeEngineCore {
    return (this.chosen ??= new ThemeEngineCore(this.options));
  }

  hasFilter(name: string): boolean {
    return this.sync().hasFilter(name);
  }

  hasTag(name: string): boolean {
    return this.sync().hasTag(name);
  }

  analyse(file: string, source: string): TemplateUsage {
    return this.sync().analyse(file, source);
  }

  problemsIn(file: string, source: string, has: (path: string) => boolean): readonly ThemeProblem[] {
    return this.sync().problemsIn(file, source, has);
  }

  /**
   * The ceiling, as liquidjs's render options want it.
   *
   * A fresh deadline per top-level render, which is what the option documents:
   * `{% section %}` and `{% render %}` inside this render inherit what is left
   * of it, never a new one — see `remainingBudget` and `Context.spawn`.
   */
  private budget(): { renderLimit?: number; memoryLimit?: number } {
    return {
      ...(this.timeoutMs === null ? {} : { renderLimit: this.timeoutMs }),
      ...(this.memoryLimit === null ? {} : { memoryLimit: this.memoryLimit }),
    };
  }

  /**
   * Runs a render and translates running out of budget into our own error.
   *
   * Every other failure passes through untouched: a theme's broken filter and a
   * theme that will not stop are different problems with different remedies,
   * and `PageRenderer` has to be able to tell them apart to keep the ceiling a
   * ceiling on a PAGE rather than on each of its sections.
   */
  private async bounded(run: () => Promise<string>): Promise<string> {
    try {
      return await run();
    } catch (error) {
      if (this.timeoutMs !== null && isRenderLimitError(error)) {
        throw new RenderCeilingExceeded(this.timeoutMs, error);
      }
      if (this.memoryLimit !== null && isMemoryLimitError(error)) {
        throw new RenderAllocationRefused(this.memoryLimit, error);
      }
      throw error;
    }
  }

  async render(template: string, scope: Record<string, unknown>): Promise<string> {
    const core = await this.core();
    return this.bounded(() =>
      core.liquid.parseAndRender(template, scope, { globals: this.base, ...this.budget() }),
    );
  }

  /**
   * Renders a theme file, optionally making values visible inside `{% render %}`.
   *
   * `ambient` is for `section` and `block`. They cannot travel in the scope,
   * because `{% render %}` isolates it — and the reference theme's hero section
   * is one line, `{% render 'hero' %}`, whose snippet then reads
   * `section.settings`, `section.blocks` and `section.id`. Passed as scope, the
   * snippet saw none of it and rendered `id="Hero--"` with an empty block loop:
   * a section that appeared to work while producing nothing.
   *
   * The comment this replaces claimed themes pass `section` onward explicitly
   * when a snippet needs one. Real themes do not, and this one does not.
   *
   * Merged with the render's own globals rather than replacing them —
   * liquidjs's per-call globals REPLACE, so passing only `section` would take
   * `shop`, `settings`, every drop AND the render state away from the snippet
   * at the same time.
   */
  async renderFile(
    path: string,
    scope: Record<string, unknown>,
    ambient?: Record<string, unknown>,
  ): Promise<string> {
    const core = await this.core();
    return this.bounded(() =>
      core.liquid.renderFile(path, scope, {
        globals: ambient ? { ...this.base, ...ambient } : this.base,
        ...this.budget(),
      }),
    );
  }
}

/** The file a theme means by the name in `{% render %}`. A bare name is a snippet. */
function themeFileOf(name: string, ext: string): string {
  const cleaned = name.replace(/^\.?\/+/, '');
  const path = cleaned.includes('/') ? cleaned : `snippets/${cleaned}`;
  return path.endsWith(ext) ? path : `${path}${ext}`;
}

/**
 * What stands inside a block tag, because that is where most of a theme is.
 *
 * Everything inside `{% if %}`, `{% for %}` and `{% case %}` is otherwise
 * invisible. `branches` is the shape that catches people out: its elements are
 * `{ value, templates }` pairs rather than templates, so walking it directly
 * finds nothing and silently reports a clean file.
 */
function bodiesOf(node: unknown): unknown[][] {
  const held = node as Record<string, unknown>;
  const branches = Array.isArray(held.branches) ? (held.branches as { templates?: unknown }[]) : [];
  return [held.templates, ...branches.map(({ templates }) => templates), held.elseTemplates, held.defaultTemplates].filter(
    (body): body is unknown[] => Array.isArray(body),
  );
}

/** What an error of the parser or of a render says about the theme. */
export function problemOf(error: unknown, file: string): ThemeProblem {
  let unreadable = false;
  // A broken snippet arrives inside the error of the section that asked for it.
  for (let at = error as { name?: unknown; originalError?: unknown } | undefined; at; at = at.originalError as typeof at) {
    unreadable ||= at.name === 'ParseError' || at.name === 'TokenizationError';
  }
  return readThemeProblem(error instanceof Error ? error.message : String(error), file, unreadable);
}

/**
 * Names a tag introduces into the scope, and where in its arguments they are.
 *
 * `{% assign x = ... %}` binds the first word; `{% for x in y %}` binds the
 * loop variable; `{% capture x %}` binds its target. Anything a theme defines
 * for itself is not a gap in the platform, however unfamiliar the name looks.
 */
const BINDING_TAGS: Readonly<Record<string, 'first' | 'for'>> = {
  assign: 'first',
  capture: 'first',
  increment: 'first',
  decrement: 'first',
  for: 'for',
  tablerow: 'for',
};

/**
 * The expression inside a tag's arguments, if it has one.
 *
 * `assign a = b | money` is the value after the `=`; `for x in list` is what
 * follows `in`. Everything else is already an expression — `if product.available`
 * — and is used as it stands.
 */
function expressionOf(tag: string, args: string): string {
  if (args.trim() === '') return '';

  /**
   * Tags whose arguments name a FILE rather than describe a value.
   *
   * `{% layout none %}` and `{% section 'header' %}` take a name. Read as an
   * expression, `none` becomes an object this platform apparently does not
   * provide — which is how a keyword ended up in a compatibility report.
   */
  if (tag === 'layout' || tag === 'section' || tag === 'sections') return '';
  if (BINDING_TAGS[tag] === 'first') {
    const at = args.indexOf('=');
    return at === -1 ? '' : args.slice(at + 1);
  }
  if (BINDING_TAGS[tag] === 'for') {
    const match = /\bin\s+([\s\S]+)$/.exec(args);
    return match ? (match[1] as string) : '';
  }
  return args;
}

/** The name a binding tag introduces. */
function boundBy(tag: string, args: string): string | null {
  const kind = BINDING_TAGS[tag];
  if (!kind) return null;
  const match = /^\s*([A-Za-z_][\w-]*)/.exec(args);
  return match ? (match[1] as string) : null;
}

export function createThemeEngine(
  context: RenderContext,
  options: EngineOptions = {},
): ThemeEngine {
  return new LiquidThemeEngine(context, options);
}
