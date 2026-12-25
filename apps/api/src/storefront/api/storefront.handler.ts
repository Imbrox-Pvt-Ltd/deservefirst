/**
 * Storefront · api/storefront.handler.ts
 * A URL on the storefront host becomes a response.
 *
 * The order of the pipeline is load-bearing and each step is here because
 * putting it later would be wrong:
 *
 *   1. resolve the store — everything after inherits this tenant decision
 *   2. robots.txt and sitemap.xml — machine files, before any theme work
 *   3. redirects — before routing, or a renamed handle 404s on the way past
 *   4. match the route, load the record
 *   5. render, with the drops that page needs
 *   6. status, headers, cache key
 *
 * This is transport: it decides what to call and what to send back, and holds
 * no storefront logic of its own. Routing, redirects, sitemaps and rendering
 * are all domain or application code that is unit-tested without a socket.
 *
 * A `Handler`, deliberately not a `Controller`. In this codebase a controller
 * is a module's declared API routes — it contributes permissions, schemas and
 * operations to the Admin API reference. This contributes none of those: it
 * answers every path on a different hostname with HTML, for anonymous visitors.
 * Calling it a controller made `controllers-are-described` ask for it in
 * `describe.ts`, which was the rule correctly noticing a name that lied.
 * Layer: api.
 */

import { withParagraphs, type ReferenceLimit } from '@deservefirst/contracts';

import {
  admitSubmission,
  HONEYPOT_FIELD,
  buildCsp,
  assetPathFor,
  assetResponseFor,
  flattenTranslations,
  localeFileFor,
  resolveThemeSettings,
  cacheKeyFor,
  commentTargetOf,
  handleInPath,
  properPath,
  sameEscapes,
  type CommentTarget,
  canonicalPath,
  cartDrop,
  normaliseQuantity,
  requestCookieHeader,
  requestTokenFrom,
  canonicalRedirect,
  cspHeaderName,
  isUsableNonce,
  decideCacheable,
  DEFAULT_TTL_SECONDS,
  fullCacheKey,
  substitute,
  varyKey,
  formDrop,
  formStateFor,
  collectionDrop,
  redirectsFoundBy,
  externalTargetOf,
  type RedirectTable,
  createDropContext,
  createLookupBudget,
  MAX_LOOKUPS_PER_RENDER,
  DEFAULT_PRIORITY,
  contentLookup,
  lookupDrop,
  matchRoute,
  placed,
  resolveTemplate,
  entryJsonLd,
  entryPageDrop,
  ENTRIES_PER_PAGE,
  listTitleOf,
  pagesFound,
  type ContentTypeRow,
  type EntryFacts,
  alternateLocaleLinks,
  localeUrlFor,
  localizationDrop,
  resolveLocalePath,
  type LocaleRoute,
  type StoreLanguages,
  pageDrop,
  paginateDrop,
  productDrop,
  productJsonLd,
  variantDrop,
  recommendationsDrop,
  routesDrop,
  facetsAreActive,
  parseFilterCriteria,
  parseSort,
  DEFAULT_SORT,
  FACET_PARAM_KEYS,
  NO_FILTERS,
  type FilterCriteria,
  predictiveSearchDrop,
  normaliseSearchTerms,
  NO_SEARCH,
  normaliseIntent,
  normaliseLimit,
  NOT_PERFORMED,
  articleDrop,
  blogDrop,
  handleize,
  type PublicWrite,
  storesChangedBy,
  tagNamed,
  searchDrop,
  readableParams,
  redirectFor,
  blogJsonLd,
  articleJsonLd,
  breadcrumbJsonLd,
  webPageJsonLd,
  entityTagOf,
  FEED_LIMIT,
  feedUpdatedAt,
  isNotModified,
  NO_PREFERENCES,
  renderAtomFeed,
  withHeadFallbacks,
  type StorefrontPreferences,
  renderRobots,
  renderSitemap,
  renderSitemapIndex,
  metaDescriptionFrom,
  requestDrop,
  type SeoOwnerTable,
  SITEMAP_KINDS,
  shopDrop,
  FULL_SURFACE,
  servesAddress,
  servesPath,
  servesRoute,
  servesSitemapKind,
  surfaceKey,
  withoutUnavailableLinks,
  withOwnScripts,
  type StorefrontSurface,
  templateDrop,
  validateSubmission,
  type FieldRefusal,
  asSent,
  type LinklistRow,
  type PageType,
  type RouteMatch,
  CONTENT_PREVIEW_PARAM,
  type PreviewableContent,
  asksForPassword,
  isMachinePath,
  mayVisit,
  STORE_PASSWORD_MAX,
  visitCookie,
  type StorefrontAccess,
  OPT_OUT_HANDLE,
  pixelDocument,
  pixelIdIn,
  withFramesHeld,
  type Pixel,
} from '../domain';
import {
  keepInPreview,
  previewScript,
  withPreviewScript,
  type ThemePreview,
  foreignNamesIn,
  type ForeignNames,
  PageRenderer,
  linklistsScope,
  type ReadingLanguage,
  isPathLive,
  translatedData,
  entryBody,
  entryImage,
  entryListing,
  entryPage,
  listPage,
  dataForSurface,
  sealedFrom,
  renderPasswordPage,
  renderContentForHeader,
  money,
  renderCheckoutPage,
  shopperMessage,
  renderOrderConfirmationPage,
  renderStoreNotFoundPage,
  SharedDrawings,
  withTitleFallback,
  withWholeAddresses,
  optOutBody,
  VISITOR_SCRIPT,
  withVisitorPrivacy,
  type PagePrivacy,
  type Drawing,
} from '../application';
import {
  compatMap,
  createThemeEngine,
  defaultContext,
  resolveColorSettings,
  type RenderContext,
  imageUrl,
} from '../engine';
import { SETTING_RECORDS, SettingRecords } from '../application/setting-records';
import { contentTypeDrop, entryLoaders, metaobjectsDrop, referenceBudget, readThemeJson, resolveLinkSettings, type ThemeProblem } from '../domain';
import { randomUUID } from 'node:crypto';

import { contentTypePath } from '@deservefirst/contracts';

import { EMPTY_SEO } from '../../core/entity-toolkit';
import { withoutPrivateParts } from '../../core/media';
import { platformContext, storefrontContext, withRequestContext } from '../../core/tenant-context';
import type {
  CachedPage,
  PageCache,
  ResolvedStore,
  SavedContent,
  StorefrontComments,
  StorefrontData,
  StoreResolver,
} from './storefront-ports';
import { postComment } from './comment-post';
import { placeToKeep, whereKept } from './kept-names';
import type { RenderIsolation, RenderJob, RenderWatch } from './render-isolation';
import { squeezePage, type SqueezedPage } from './compression';

export interface StorefrontResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  /**
   * A Buffer for an asset, a string for a page.
   *
   * Widened rather than given a second field, because every caller already
   * hands this to the transport unchanged — and an asset that travelled in a
   * different field would be one every caller had to learn about, with the
   * ones that did not silently serving nothing.
   */
  readonly body: string | Buffer;
  /** What this response should be cached under, or null if it must not be. */
  readonly cacheKey: string | null;
  /**
   * The query parameters this render read, which is what the key varies on.
   *
   * Carried separately from the key because a lookup has to build the key
   * BEFORE rendering, and only a completed render knows this — the cache
   * remembers it per path, the way HTTP's own `Vary` does.
   */
  readonly cacheVary?: readonly string[];
  /** The limits at which a page stopped showing entries and files. Editor only. */
  readonly referencesCut?: readonly ReferenceLimit[];
  /** What of the theme could not be shown. Editor only. */
  readonly problems?: readonly ThemeProblem[];
  /**
   * The nonce in this response, for the cache to swap out before storing.
   *
   * Transport metadata like `cacheKey`, not something a caller sends onward.
   */
  readonly nonce?: string | null;
  /** The page already compressed around its nonce, when it is a kept one. */
  readonly squeezed?: SqueezedPage | null;
}

/**
 * A `return_to` a shopper's form supplied, reduced to somewhere on THIS shop
 * (**B68-005**).
 *
 * One rule, in one place, because there were two and they disagreed. The
 * language switcher has refused `//host` since Batch 53 — a value like
 * `//evil.test/x` is a protocol-relative URL, and a browser reads it as
 * another origin. The cart, in the same file and reading the same field name,
 * checked only that the value began with a slash — so `POST /cart/add` with
 * `return_to=//evil.test/x` answered **303 to evil.test**, from the shop's own
 * domain, to a shopper who had just pressed "add to cart".
 *
 * What is rejected, and why each one:
 *
 *   · anything not starting with `/` — an absolute URL, a scheme, a bare word;
 *   · `//anything` — protocol-relative, the hole this closes;
 *   · `/\anything` — a backslash, which several browsers normalise to `/` and
 *     therefore treat exactly like the case above;
 *   · anything carrying a control character — a `Location` header is a header,
 *     and a newline in one is a response-splitting attempt rather than a path.
 *
 * Everything surviving that is a path on this storefront, which is the only
 * thing this platform will ever redirect a form to.
 */
export function safeReturnPath(raw: unknown, fallback: string): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value === '' || !value.startsWith('/')) return fallback;
  if (value.startsWith('//') || value.startsWith('/\\')) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}

/**
 * The first language an `Accept-Language` header asks for (**B67-004**).
 *
 * Deliberately small: the first tag wins, quality values are ignored, and
 * anything unparseable answers empty — which the catalogue reads as English.
 * A full RFC 4647 negotiation would be a library and a decision surface for one
 * page that is, by definition, the page where the platform knows least. The
 * catalogue's own `fr-CA → fr → en` chain does the rest.
 */
export function preferredLocale(header: string | null | undefined): string {
  const first = (header ?? '').split(',')[0]?.split(';')[0]?.trim() ?? '';
  return /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(first) ? first : '';
}

export interface StorefrontRequestInput {
  readonly host: string;
  readonly path: string;
  readonly query: string;
  readonly method: string;
  /** Fires when whoever asked has left. Their page then gives up its place in the queue. */
  readonly gone?: AbortSignal;
  /** True when the theme editor is previewing. */
  readonly designMode?: boolean;
  /** Parsed form body, for a POST. First value wins. */
  readonly form?: Readonly<Record<string, string>>;
  /**
   * Every value of every field, in order.
   *
   * A cart form posts `updates[]` once per line and the ORDER is which line it
   * means, so the flattened `form` cannot express it.
   */
  readonly formLists?: Readonly<Record<string, readonly string[]>>;
  /** The Origin header, which is how a cross-site POST is recognised. */
  readonly origin?: string | null;
  /**
   * What the browser asked to read in (**B67-004**).
   *
   * Used for exactly one page: the one served on a host with NO store behind
   * it, where there is no merchant's language to follow and the visitor's own
   * preference is the only signal there is. Every other surface takes its
   * language from the store or from the path prefix, both of which are better
   * answers — a header is a preference, and a shop's URL is a decision.
   */
  readonly acceptLanguage?: string | null;
  /** Whoever is asking, for the rate limit. */
  readonly clientIp?: string;
  /** What they are asking with. Kept with a comment, for moderation. */
  readonly userAgent?: string | null;
  /**
   * The raw Cookie header, for the draft request a visitor is carrying.
   *
   * Raw rather than parsed, so the storefront decides what it will read. A
   * parsed bag invites the next caller to trust whatever is in it.
   */
  readonly cookies?: string | null;
  /**
   * Whether this arrived over HTTPS.
   *
   * Decides `Secure` and the `__Host-` cookie prefix, which cannot be guessed
   * from the hostname: development serves real store hostnames over plain
   * HTTP, and a browser silently DROPS a Secure cookie there — so the whole
   * flow would appear to work and never persist a single line.
   */
  readonly secure?: boolean;
  readonly hasSession?: boolean;
  readonly tokenValid?: boolean;
  /** What the caller already holds. Only a feed is asked about by validator. */
  readonly ifNoneMatch?: string | null;
  readonly ifModifiedSince?: string | null;
}

export interface StorefrontOptions {
  /** Whether the store has an online store at all. Absent means it does. */
  readonly isOpen?: (storeId: string) => Promise<boolean>;
  /**
   * Which areas a store has, from the state of its modules (§36.2).
   *
   * Asked on EVERY request, before the page cache is consulted, because turning
   * a module off has to be true of the next page and not of the next one to
   * expire. Absent means everything is on.
   */
  readonly surfaceFor?: (storeId: string) => Promise<StorefrontSurface>;
  /**
   * Whether the store is open to everybody, asked on EVERY request, so opening
   * or closing one is true on the next. Absent, `ResolvedStore.closed` decides.
   */
  readonly accessFor?: (storeId: string) => Promise<StorefrontAccess>;
  /** Letting a visitor into a private store. Absent, no password is accepted. */
  readonly visits?: {
    /** Signs the cookie. */
    readonly secret: string;
    /** Constant time in the password. */
    readonly verify: (password: string, hash: string) => Promise<boolean>;
    readonly limit: (key: string) => Promise<{ allowed: boolean; retryAfterSeconds: number }>;
    /** Gives an attempt back, so only wrong ones count. */
    readonly refund: (key: string) => Promise<void>;
  };
  /** The home page's search listing and the sharing image, per store. */
  readonly preferencesFor?: (storeId: string) => Promise<StorefrontPreferences>;
  /** What the store asks visitors about cookies, and the pixels it has connected. */
  readonly privacyFor?: (storeId: string) => Promise<PagePrivacy>;
  /** One connected pixel of a store, with its code. */
  readonly pixelFor?: (storeId: string, id: string) => Promise<Pixel | null>;
  /**
   * The unpublished theme this request may see, when its link proves it may.
   *
   * `'expired'` for a link that no longer opens anything: showing the live site
   * instead would let a merchant approve the wrong theme.
   */
  readonly previewFor?: (
    storeId: string,
    query: string,
  ) => Promise<ThemePreview | 'expired' | null>;
  /** The id prefix a section's wrapper carries, so the preview can find one. */
  readonly sectionIdPrefix?: string;
  /** The store's menus, for `linklists`. Absent, a theme finds none. */
  readonly linklists?: (
    path: string,
    language: ReadingLanguage,
    leads: (address: string) => Promise<boolean>,
  ) => Promise<readonly LinklistRow[]>;
  /** Every hostname connected to the store being read, beside the ones it is known by. */
  readonly connectedHosts?: () => Promise<readonly string[]>;
  /** What a signed content preview link opens in this store, or null. */
  readonly openContentPreview?: (
    storeId: string,
    token: string,
  ) => { readonly kind: PreviewableContent; readonly id: string } | null;
  /** Section failures explain themselves in the markup. Never in production. */
  readonly explainFailures?: boolean;
  /**
   * The budget a single visitor gets for submitting forms.
   *
   * Required in practice: this is the one place an anonymous stranger writes
   * data, so without it a store's enquiry inbox is filled by a bot on the day
   * it launches. Optional in the type only so a test can render without one.
   */
  readonly submissionLimit?: (key: string) => Promise<{ allowed: boolean; retryAfterSeconds: number }>;
  /**
   * The budget for blog comments: its own, and tighter, because an accepted
   * comment on an open blog is public the moment it is stored.
   */
  readonly commentLimit?: (key: string) => Promise<{ allowed: boolean; retryAfterSeconds: number }>;
  /**
   * Send a Content-Security-Policy, and whether to enforce it.
   *
   * Report-only by default, deliberately. A policy switched straight to
   * enforcing is one that takes existing storefronts down on the day it ships —
   * measuring first is how it becomes enforceable without a support queue.
   */
  readonly csp?: {
    readonly enabled: boolean;
    readonly enforce?: boolean;
    readonly reportUri?: string | null;
    readonly fileHosts?: readonly string[];
  };
  /** Hosts allowed to frame a storefront — the admin, for the theme editor. */
  readonly frameAncestors?: readonly string[];
  /**
   * Where rendered pages are kept. Without one, every request re-renders.
   *
   * Optional so a test can render without one, and so the editor's preview path
   * can deliberately go without: a merchant dragging a section expects to see
   * the result, not a page from thirty seconds ago.
   */
  readonly pageCache?: PageCache;
  /**
   * The same text, with each file address naming the bytes the file has now.
   * On a page, pictures in the merchant's text are given sizes as well.
   */
  readonly currentFiles?: (storeId: string, text: string, isPage: boolean) => Promise<string>;
  /** Seconds a cached page stays usable. */
  readonly pageCacheTtlSeconds?: number;
  /**
   * URL schemes other platforms use for internal links in theme settings.
   *
   * From `config/theme-compat.json`. Without them a theme's own links reach the
   * browser as an unknown scheme and do nothing when clicked.
   */
  readonly linkSchemes?: readonly string[];
  /**
   * Property names other platforms read, mapped to ours.
   *
   * From `config/theme-compat.json`. Without them a theme written elsewhere
   * reads a name we do not answer to and renders nothing where the value it
   * wanted already exists under our own name.
   */
  readonly propertyAliases?: Readonly<Record<string, string>>;
  /**
   * The window global a theme written elsewhere expects, from the same data
   * file as the aliases above. Absent means none is emitted.
   */
  readonly themeGlobal?: { readonly name: string; readonly answers: readonly string[] } | null;
  /** Renders themes on a thread that can be stopped. Absent, they render here. */
  readonly isolation?: RenderIsolation;
  /** Set on such a thread: a page over its budget is given up, not patched. */
  readonly renderWatch?: RenderWatch;
}

/**
 * Headers every storefront response carries.
 *
 * `X-Frame-Options` is deliberately absent. The theme editor previews a store
 * in an iframe, and a blanket DENY would break the product's own editor —
 * framing is controlled by `frame-ancestors` in the CSP instead, which can name
 * the admin host.
 *
 * There is no `Content-Security-Policy` here yet, and that is an admission
 * rather than an oversight: themes emit inline `<script>` and `<style>` through
 * `{% javascript %}` and `{% style %}`, so any CSP worth having needs per-render
 * nonces threaded through those tags. Shipping a policy that themes violate
 * would teach everyone to ignore the console.
 */
/**
 * How many collections the directory page renders.
 *
 * Generous, because a store with more collections than this has a navigation
 * problem the theme should solve rather than a page that silently truncates —
 * and small enough that the query stays one bounded read.
 */
const LIST_COLLECTIONS_LIMIT = 250;

/**
 * Records properties a theme reads that no drop declares.
 *
 * Off unless `DF_DROP_AUDIT` is set, because it turns every drop into a Proxy.
 * With it on, fetching a store's own pages prints the exact list of what its
 * theme expects and we do not provide — the thing repeated static sweeps kept
 * failing to find, because a nested read like `filter.min_value.value` is
 * invisible to a check that only looks at which objects a theme names.
 *
 * Each miss is printed once. A property read inside a `{% for %}` over 200
 * products is one gap, not two hundred lines of log.
 */
const DROP_AUDIT: ((dropName: string, property: string) => void) | undefined =
  process.env.DF_DROP_AUDIT
    ? (() => {
        const seen = new Set<string>();
        return (dropName: string, property: string): void => {
          const entry = `${dropName}.${property}`;
          if (seen.has(entry)) return;
          seen.add(entry);
          process.stderr.write(`DROP-MISS ${entry}\n`);
        };
      })()
    : undefined;

/**
 * Whether a render has read data belonging to one visitor.
 *
 * A Proxy rather than a flag set where the drop is built, because building it
 * is not the problem — a page that never prints the cart is perfectly
 * shareable, and marking every page personal because the object was in scope
 * would turn the page cache off for the whole platform.
 */
interface PersonalData {
  /**
   * Watches a value, saying whether this particular one is anybody's in
   * particular (**B82-022**).
   *
   * `shared` is the distinction that made the page cache able to store
   * anything. An empty cart handed over because no cookie named a draft is not
   * one visitor's data — it is the same empty cart the next visitor without a
   * cookie would be given, so a page built from it is correct for all of them.
   * The same object built from a cookie IS somebody's, and `shared` is false.
   *
   * Defaults to false, which is the safe reading: a caller that has not thought
   * about whose data this is gets the old, maximally cautious answer.
   */
  watch<T extends object>(value: T, shared?: boolean): T;
  /** Whether any watched value was read, shared or not. */
  touched(): boolean;
  /** Whether a watched value belonging to THIS visitor was read. */
  touchedOwn(): boolean;
}

function watchPersonalData(): PersonalData {
  let seen = false;
  let seenOwn = false;

  return {
    watch(value, shared = false) {
      return new Proxy(value, {
        get(target, key, receiver) {
          // Engine probes are not reads of anybody's data; liquidjs asks every
          // value whether it is a promise before doing anything with it.
          if (key !== 'then' && key !== 'toLiquid') {
            seen = true;
            if (!shared) seenOwn = true;
          }
          return Reflect.get(target, key, receiver);
        },
      });
    },
    touched: () => seen,
    touchedOwn: () => seenOwn,
  };
}

/** The tags a `/tagged/{a}+{b}` address names, or null when one is not in use. */
function tagsNamed(
  asked: readonly string[],
  inUse: readonly string[],
): readonly string[] | null {
  const found = asked.map((segment) => tagNamed(segment, inUse));
  return found.every((tag): tag is string => tag !== undefined) ? [...new Set(found)] : null;
}

/** For the render paths that have no cache and no visitor data to protect. */
function neverPersonal(): PersonalData {
  return { watch: (value) => value, touched: () => false, touchedOwn: () => false };
}

/**
 * A policy in the shape the page template expects.
 *
 * Null for one that has not been written: an unwritten policy is not a blank
 * page a shopper should be able to land on, it is a page that does not exist.
 */
async function policyAsPage(data: StorefrontData, handle: string) {
  const policy = await data.policyByHandle(handle);
  if (!policy) return null;
  return {
    id: policy.id,
    handle: policy.handle,
    title: policy.title,
    body: withParagraphs(policy.body ?? ''),
    templateSuffix: null,
    publishedAt: null,
    updatedAt: null,
  };
}

/** What a form reported on its way back here, or null for an ordinary visit. */
function postedOutcome(query: string): string | null {
  return new URLSearchParams(query).get('posted') || null;
}

/**
 * Which form a `?posted=` outcome belongs to.
 *
 * The parameter says what HAPPENED; a theme's `{% form %}` block asks what it
 * IS. Unrecognised outcomes keep the raw value rather than being dropped: a
 * theme testing `form.posted_successfully?` still sees a successful post, which
 * is the part that matters, and a wrong type is better than no confirmation.
 */
function outcomeToFormType(outcome: string): string {
  switch (outcome) {
    case 'sent': return 'contact';
    case 'requested': return 'product';
    case 'subscribed': return 'customer';
    case 'commented': return 'new_comment';
    default: return outcome;
  }
}

/**
 * Names the handles a render's lookup budget refused, where a developer can see
 * them.
 *
 * `LookupBudget.refused()` is documented as holding the refused handles "for
 * logging and for the editor", and until this it was read by nothing but its
 * own unit test — the same shape as **B82-033** one layer up, and the shape this
 * module has shipped before (**B11-003**, **B40-005**): a mechanism that works,
 * attached to an explanation that was never wired.
 *
 * The CAP itself was always real: `lookupDrop` spends the budget and returns
 * `null` past twenty distinct handles, deliberately, so a theme that looks up
 * too far renders an incomplete page rather than a failed one. What did not
 * exist was any way to find out that had happened. A theme developer saw the
 * twenty-first named product missing from the page and nothing anywhere said
 * why, which is the exact experience a silent section failure gives.
 *
 * Only when `explainFailures` is on — development and the editor, never a
 * customer's page — because that is already this module's answer to "a theme
 * author needs to see this and a shopper must not". Nothing is appended when
 * nothing was refused, which is every render of every normal theme.
 *
 * Exported for the same reason `safeReturnPath` and `preferredLocale` above
 * are: the decision it makes is worth asserting directly rather than only
 * through a whole page render.
 */
export function explainRefusedLookups(
  html: string,
  refused: readonly string[],
  explain: boolean,
): string {
  if (!explain || refused.length === 0) return html;

  /**
   * A whitelist, not an escape.
   *
   * These names reach here from a theme's own subscript — `all_products[key]`
   * — so they are attacker-controlled in exactly the way a query string is.
   * `handleize` has already reduced them, so in practice nothing is removed; the
   * filter is here because the first version of this stripped `-->` and a test
   * immediately showed that leaves `<script>` sitting inside a comment that only
   * stays a comment while nothing else goes wrong. Keeping the characters a
   * handle is allowed to contain and discarding everything else cannot be got
   * wrong by a later change to `handleize`.
   */
  const names = refused
    // A run of hyphens is collapsed as well: `--` inside a comment is invalid
    // markup even when it does not terminate it, and a handle cannot contain
    // one anyway.
    .map((handle) => handle.replace(/[^a-z0-9-]/gi, '').replace(/-{2,}/g, '-'))
    .join(', ');
  return `${html}\n<!-- ${refused.length} lookup(s) refused: this render reached its ${MAX_LOOKUPS_PER_RENDER}-handle budget before ${names} -->`;
}

/** The path without its query, for matching an endpoint. */
function canonicalPathOf(path: string): string {
  const index = path.indexOf('?');
  return index === -1 ? path : path.slice(0, index);
}

/** The areas this request may see; everything, until something narrowed it. */
function surfaceOf(store: ResolvedStore): StorefrontSurface {
  return store.surface ?? FULL_SURFACE;
}

/** Whether a list the platform draws itself has the page asked for. */
const LIST_REACHED = Symbol('list reached');

/** A record with an address of its own in each language. */
interface AddressedRecord {
  /**
   * What comes before the handle in this record's address, per language.
   *
   * A function rather than a string because an article's address is
   * `/blogs/{blog}/{post}`: the segment in front of the post handle contains
   * a second record's handle, and since Batch 63 that one translates too
   * (**B62-004**). Every other entity answers the same path in every
   * language, so its function ignores the argument.
   */
  basePathIn(locale: string): string;
  readonly sourceHandle: string;
  readonly handles: Readonly<Record<string, string>>;
}

/** The one address of a record in a language, or null when it is the one asked for. */
function movedPathIn(addressed: AddressedRecord, match: RouteMatch, locale: string): string | null {
  /**
   * The base path can move even when the record's own handle has not —
   * a post under a blog whose handle was translated (**B62-004**) — so
   * both halves are compared against what was asked for.
   */
  const base = addressed.basePathIn(locale);
  // A blog narrowed to a tag moves with its blog and stays narrowed.
  const tagged =
    match.pageType === 'blog' && match.tags?.length ? `/tagged/${match.tags.join('+')}` : '';
  /**
   * Only an ARTICLE spells a parent in its own address. A product reached
   * through a collection also carries `parentHandle`, and its canonical
   * path deliberately drops it (`/products/{handle}`) — reading that as a
   * base here would 301 every `/collections/x/products/y` in the shop.
   */
  const askedBase = match.pageType === 'article' ? `/blogs/${match.parentHandle}` : base;
  const canonical = `${base}/${addressed.handles[locale] ?? addressed.sourceHandle}`;
  return canonical === `${askedBase}/${match.handle}` ? null : `${canonical}${tagged}`;
}

/** The same, as the areas a link must not lead into. */
function missingFrom(surface: StorefrontSurface): {
  catalog: boolean;
  cart: boolean;
  accounts: boolean;
} {
  return { catalog: !surface.catalog, cart: !surface.cart, accounts: !surface.accounts };
}

/** The store with only the areas it has. */
function withAreas(store: ResolvedStore, surface: StorefrontSurface): ResolvedStore {
  return {
    ...store,
    surface,
    data: dataForSurface(store.data, surface),
    checkout: surface.checkout ? store.checkout : undefined,
  };
}

/** The store wearing a theme nobody else can see. */
function previewedStore(store: ResolvedStore, preview: ThemePreview): ResolvedStore {
  return {
    ...store,
    theme: preview.theme,
    themeVersion: preview.versionRef,
    // A site that has not opened yet is exactly when a theme is previewed.
    closed: false,
    preview: {
      suffix: preview.suffix,
      // The page's own assets are asked for without the page's query, so
      // the proof travels in the version each asset URL already carries.
      assetVersion: `${preview.token}.${preview.versionRef}`,
    },
  };
}

/** The store with one record as it was last saved, and everything else public. */
function storeWithSaved(store: ResolvedStore, saved: SavedContent): ResolvedStore {
  // A site that has not opened yet is exactly when its pages are being written.
  return { ...store, data: showingSaved(store.data, saved), closed: false, contentPreview: true };
}

/** Writing one of these is changing the theme, and nothing a store says. */
const THEME_TABLES: ReadonlySet<string> = new Set(['themes', 'theme_versions', 'theme_drafts']);

/** How often a reader waits for somebody else's drawing before asking for one alone. */
const SHARED_TURNS = 3;

const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  // A storefront has no business being asked for these.
  'permissions-policy': 'geolocation=(), microphone=(), camera=()',
};

export class StorefrontHandler {
  /**
   * Flattened locale files, by theme version.
   *
   * Unbounded only in the sense that a platform has finitely many published
   * theme versions being served at once; an entry is a few hundred short
   * strings and a publish replaces rather than adds to the working set.
   */
  private readonly translations = new Map<string, Record<string, string>>();
  /** Theme settings, by version, for the same reason. */
  private readonly settings = new Map<string, Record<string, unknown>>();
  /** Every store this process has answered for, so a write can be matched to one. */
  private readonly served = new Set<string>();
  /** The pages being drawn now for more than one reader. */
  readonly drawings = new SharedDrawings();

  constructor(
    private readonly resolver: StoreResolver,
    private readonly options: StorefrontOptions = {},
  ) {}

  /** The other platform's names this store's theme was written to expect. */
  private foreignNames(store: ResolvedStore): Promise<ForeignNames> {
    return foreignNamesIn(store.theme, {
      global: this.options.themeGlobal?.name,
      wrapper: compatMap().sectionWrapper?.className,
    });
  }

  /**
   * Forgets one store: which status it had, and every page rendered for it.
   *
   * Immediate in this process. Another one keeps its own resolution for up to
   * five seconds (the theme, the status, whether the site is private) and its
   * own pages for as long as `pageCacheTtlSeconds`.
   */
  async forgetStore(storeId: string): Promise<void> {
    this.resolver.forgetStore?.(storeId);
    await this.options.pageCache?.invalidateStore(storeId);
  }

  /** Something was written: whoever's pages it may have changed are cleared. */
  async wrote(write: PublicWrite, current: string | null): Promise<void> {
    const changed = storesChangedBy(write, current, (storeId) => this.served.has(storeId));
    const { isolation, pageCache } = this.options;
    // A new theme is exactly when a kept page is needed, so it retires none.
    const retires = !THEME_TABLES.has(write.table ?? '');
    if (changed === 'all') {
      this.resolver.forgetAll?.();
      await pageCache?.invalidateAll();
      if (retires) await isolation?.forgetAllPages();
      return;
    }
    for (const storeId of changed) {
      await this.forgetStore(storeId);
      if (retires) await isolation?.forgetPages(storeId);
    }
  }

  async handle(asked: StorefrontRequestInput): Promise<StorefrontResponse> {
    const input = { ...asked, path: sameEscapes(asked.path) };
    if (!['GET', 'HEAD', 'POST'].includes(input.method)) {
      return text(405, 'Method not allowed', { allow: 'GET, HEAD, POST' });
    }

    /**
     * The Host header decides the tenant, and resolution runs in a PLATFORM
     * context while everything after it runs in a STORE one, the rest in a STORE one.
     *
     * The two are genuinely different questions and the guard is right to
     * insist. "Which store owns this hostname" is a lookup across every store,
     * so it cannot be store-scoped; everything after it is one store's data and
     * must be. Without the second context the query guard refuses every
     * storefront query with `MissingStoreContextError` — correctly, since an
     * unscoped query is one that could return another tenant's rows.
     */
    const store = await withRequestContext(platformContext(), () =>
      this.resolver.resolve(normaliseHost(input.host)),
    );

    if (!store) {
      /**
       * A branded page rather than bare text.
       *
       * Someone here has almost always mistyped a store name or followed a link
       * to a shop that closed, and this is our own domain — leaving them on an
       * unstyled "Not found" serves nobody.
       *
       * It stays a 404 and carries `noindex`: the page answers on thousands of
       * hostnames with nothing behind them, and a 200 would have search engines
       * collect every one of them. It says nothing about which stores DO exist,
       * because a helpful hint here is a store-enumeration oracle.
       */
      return {
        status: 404,
        headers: {
          ...SECURITY_HEADERS,
          'content-type': 'text/html; charset=utf-8',
          'x-robots-tag': 'noindex, nofollow',
          'cache-control': 'no-store',
        },
        body: renderStoreNotFoundPage({
          host: normaliseHost(input.host),
          /**
           * Only asked on the way to a 404, and only when the resolver can say
           * — and in the SAME platform context `resolve` runs in, for the same
           * reason.
           *
           * This was missing, and the comment above describes precisely why it
           * had to be there. `explain` asks the identical cross-store question
           * ("does any store own this hostname"), so without the context the
           * query guard refused it and this branded page became a JSON 500 —
           * on every hostname that is not a platform subdomain, which is every
           * mistyped or parked custom domain pointed at the platform. The 404
           * path is the one page guaranteed to be reached by strangers, and it
           * was the one that crashed.
           */
          reason:
            (await withRequestContext(platformContext(), () =>
              this.resolver.explain?.(normaliseHost(input.host)),
            )) ?? 'unknown',
          /**
           * The visitor's own preference, because there is no store here whose
           * language could be followed (**B67-004**).
           *
           * Read from the header rather than guessed, and only on this page —
           * every other surface has a store or a path prefix to take the
           * answer from, both of which are decisions rather than preferences.
           */
          locale: preferredLocale(input.acceptLanguage),
        }),
        cacheKey: null,
      };
    }

    this.served.add(store.storeId);

    /**
     * Before the canonical redirect, the cache and the POST branch, so every
     * hostname, path and method of a suspended store gets this one answer.
     *
     * 503 rather than 404: the store exists and may return, and a search engine
     * told "not found" would drop every page it had.
     */
    if (store.suspended) {
      return {
        status: 503,
        headers: {
          ...SECURITY_HEADERS,
          'content-type': 'text/html; charset=utf-8',
          'x-robots-tag': 'noindex, nofollow',
          'cache-control': 'no-store',
          'retry-after': '3600',
        },
        body: renderStoreNotFoundPage({
          reason: 'suspended',
          locale: preferredLocale(input.acceptLanguage),
        }),
        cacheKey: null,
      };
    }

    /**
     * The online store itself is switched off for this store.
     *
     * 503 and not 404: the shop exists and may be back, and a 404 would have
     * search engines drop every page of it. Before anything is rendered or
     * read from the page cache, so no path or form on the host gets past. After
     * the suspension, which is the larger answer when both are true.
     */
    if (this.options.isOpen && !(await this.options.isOpen(store.storeId))) {
      return {
        status: 503,
        headers: {
          ...SECURITY_HEADERS,
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'retry-after': '3600',
        },
        body: renderStoreNotFoundPage({
          reason: 'unavailable',
          locale: preferredLocale(input.acceptLanguage),
        }),
        cacheKey: null,
      };
    }

    /**
     * One page, one URL — decided before anything is rendered.
     *
     * A store with a verified primary domain answers on its platform subdomain
     * and on every alias too, and serving identical pages from several
     * hostnames splits the search ranking between them. That costs the merchant
     * exactly the traffic they connected a domain to get.
     *
     * Before the render rather than after, because a page rendered and then
     * discarded is 86 KB of Liquid nobody reads. Before the POST branch too:
     * a form posted to an alias should land on the canonical host, and 308
     * rather than 301 is what preserves the method and the body while it does.
     */
    const canonical = canonicalRedirect({
      requestHost: normaliseHost(input.host),
      primaryHost: store.primaryHost ?? null,
      path: input.path.split('?')[0] ?? '/',
      query: input.query,
    });

    if (canonical !== null) {
      return {
        status: input.method === 'POST' ? 308 : 301,
        headers: { ...SECURITY_HEADERS, location: canonical },
        body: '',
        // The redirect itself is stable and cacheable; where it lands decides
        // its own caching.
        cacheKey: null,
      };
    }

    return withRequestContext(storefrontContext(store.storeId), async () => {
      const present = await this.withSurface(store);
      /**
       * After the suspension and the switched-off store, which nobody gets
       * past, and before everything that reads or renders. No path is excused
       * here: what a private store may answer is listed in one place.
       */
      const access = await this.options.accessFor?.(store.storeId);
      const open = { ...present, closed: false };
      if (access ? access.state === 'private' : store.closed) {
        return this.servePrivate(open, access ?? null, input);
      }

      if (input.method === 'POST') {
        // The store was opened while somebody was typing its password.
        return routedPath(input.path) === '/password' ? sentTo('/') : this.post(open, input);
      }
      return this.serveCached(open, input);
    });
  }

  /**
   * A store that is not open to everybody.
   *
   * Four ways past the password page: a signed preview link, the password, the
   * theme's own files, which the page is drawn with, and the newsletter form a
   * theme may put on it. Nothing here is stored or may be stored by anybody.
   */
  private async servePrivate(
    store: ResolvedStore,
    access: StorefrontAccess | null,
    input: StorefrontRequestInput,
  ): Promise<StorefrontResponse> {
    const path = routedPath(input.path);
    const isPost = input.method === 'POST';

    if (!isPost) {
      const preview = await this.previewed(store, input);
      if (preview) return preview;
    }

    // Said to a crawler whoever's cookie the request carries.
    const sealed = {
      ...sealedFrom(store),
      passwordMessage: access?.message ?? null,
      passwordSet: (access?.passwordHash ?? null) !== null,
    };
    // The script is the same file for every store, and the password page may ask with it too.
    const isScript = path === canonicalPathOf(VISITOR_SCRIPT.path);
    if (path === '/robots.txt' || isScript || assetPathFor(path) !== null) {
      const file = await this.serve(sealed, input);
      return path === '/robots.txt' ? withHeader(file, 'cache-control', 'no-store') : file;
    }

    if (path === '/password' && isPost) return this.enter(sealed, access, input);

    const { visits } = this.options;
    if (visits && access && mayVisit(visits.secret, store.storeId, access, input.cookies, input.secure ?? false)) {
      if (path === '/password') return sentTo('/');
      const inside = { ...store, visited: true };
      return sealedAnswer(
        isPost ? await this.post(inside, input) : await this.serve(inside, input),
      );
    }

    if (isPost && path === '/contact' && input.form?.form_type === 'customer') {
      return sealedAnswer(await this.submit(sealed, input));
    }

    // Every address gets the same page, so the answer never says what exists.
    if (isPost) return this.passwordPage(sealed, access, { ...input, path: '/', query: '' }, 403);
    return this.passwordPage(sealed, access, input, isMachinePath(path) ? 404 : 200);
  }

  /** Somebody typed the password of a private store. */
  private async enter(
    sealed: ResolvedStore,
    access: StorefrontAccess | null,
    input: StorefrontRequestInput,
  ): Promise<StorefrontResponse> {
    const asked = safeReturnPath(input.form?.return_to, '/');
    const back = routedPath(asked.split(/[?#]/)[0]!) === '/password' ? '/' : asked;
    const again = (status: number, error: string, headers: Record<string, string> = {}) =>
      this.passwordPage(sealed, access, { ...input, path: back, query: '' }, status, error, headers);

    if (!this.sameOrigin(input)) return again(403, 'storefront.error.crossOrigin');
    const password = input.form?.password ?? '';
    if (password === '') return again(422, 'storefront.password.required');

    const { visits } = this.options;
    const hash = access?.passwordHash ?? null;
    // Counted before the password is looked at, and per store as well as per
    // visitor, so one store's guesser spends nothing of another's.
    const key = `storefront:${sealed.storeId}:password:${input.clientIp ?? 'unknown'}`;
    const budget = await visits?.limit(key);
    if (budget && !budget.allowed) {
      return again(429, 'storefront.error.tooMany', {
        'retry-after': String(Math.max(1, budget.retryAfterSeconds)),
      });
    }

    // Longer than any password can be: refused before the costly comparison.
    const right =
      visits !== undefined &&
      hash !== null &&
      password.length <= STORE_PASSWORD_MAX &&
      (await visits.verify(password, hash));
    if (!right) return again(422, 'storefront.password.wrong');

    await visits.refund(key);
    return withHeader(
      sentTo(back),
      'set-cookie',
      visitCookie(visits.secret, sealed.storeId, hash, input.secure ?? false),
    );
  }

  /**
   * The theme's password page, or the platform's own when the theme's cannot
   * do the job: no template, one that fails, or nowhere to type a password
   * that exists.
   */
  private async passwordPage(
    sealed: ResolvedStore,
    access: StorefrontAccess | null,
    input: StorefrontRequestInput,
    status: number,
    error?: string,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<StorefrontResponse> {
    const languages = await this.languagesOf(sealed);
    const route = looksLocalised(input.path) ? resolveLocalePath(input.path, languages) : undefined;
    const locale = route?.locale || languages.defaultLocale;
    const message = error ? shopperMessage(locale, error) : undefined;
    const hasPassword = (access?.passwordHash ?? null) !== null;

    let page: StorefrontResponse | null = null;
    try {
      page = await this.renderPage(
        sealed,
        { ...input, method: 'GET', form: undefined },
        '/password',
        message ? formStateFor('storefront_password', {}, [{ field: 'form', message }]) : undefined,
        route,
      );
    } catch {
      // A theme that throws must not turn a private store into a 500.
    }

    const drawn =
      page !== null &&
      page.status === 200 &&
      typeof page.body === 'string' &&
      (!hasPassword || asksForPassword(page.body));
    const own: StorefrontResponse = drawn
      ? page!
      : {
          status,
          headers: { ...SECURITY_HEADERS, 'content-type': 'text/html; charset=utf-8' },
          body: renderPasswordPage({
            storeName: (await sealed.data.shop()).name,
            locale,
            message: access?.message ?? null,
            hasPassword,
            returnTo: input.path,
            error: message,
          }),
          cacheKey: null,
        };
    return { ...sealedAnswer(own), status, headers: { ...sealedAnswer(own).headers, ...headers } };
  }

  /** Posting a comment. The flow is `comment-post.ts`; this lends it the handler. */
  private async comment(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    target: CommentTarget,
    route: LocaleRoute,
  ): Promise<StorefrontResponse> {
    const { defaultLocale } = await this.languagesOf(store);
    const locale = route.locale !== '' ? route.locale : defaultLocale;
    const address = `${route.prefix}${target.articlePath}`;
    const limit = this.options.commentLimit;
    const render = (formState?: Record<string, unknown>) =>
      this.renderPage(
        store,
        { ...input, method: 'GET', form: undefined, path: address, query: '' },
        target.articlePath,
        formState,
        { ...route, path: target.articlePath },
      );

    return postComment(input, {
      comments: store.comments,
      limit: limit
        ? () => limit(`storefront:${store.storeId}:comment:${input.clientIp ?? 'unknown'}`)
        : undefined,
      article: () =>
        translatedData(store.data, locale, defaultLocale).articleByHandle(
          target.blogHandle,
          target.articleHandle,
        ),
      locale,
      host: normaliseHost(input.host),
      render,
      done: () => this.redirectAfterPost(address, 'commented'),
    });
  }

  /**
   * The store as this request may see it.
   *
   * Everything below reads the store it is handed, so narrowing it here is the
   * one place an area is taken away. A store with every module on passes
   * through unchanged.
   */
  private async withSurface(store: ResolvedStore): Promise<ResolvedStore> {
    return withAreas(store, (await this.options.surfaceFor?.(store.storeId)) ?? FULL_SURFACE);
  }

  /** Everything a storefront accepts by POST. */
  private async post(
    store: ResolvedStore,
    input: StorefrontRequestInput,
  ): Promise<StorefrontResponse> {
    /**
     * A POST from a translated page carries the language in its action
     * (**B52-005**).
     *
     * `routes.cart_url` is `/fr-ca/cart` on a French page — deliberately, so
     * the shopper stays in French — and this branch matched `/cart` exactly.
     * Without stripping it here, a French shopper adding to their cart landed
     * in the generic form handler and was told their form was not one this
     * store accepts.
     */
    const posted = canonicalPathOf(input.path);
    const languages = looksLocalised(posted) ? await this.languagesOf(store) : null;
    const route = languages
      ? resolveLocalePath(posted, languages)
      : ({ locale: '', prefix: '', path: posted, redirectTo: null } as LocaleRoute);

    /**
     * An area the store does not have refuses a write the way it refuses a
     * read: with the theme's 404, and before anything is parsed.
     */
    if (!servesPath(route.path, surfaceOf(store))) {
      return this.renderPage(
        store,
        { ...input, method: 'GET', form: undefined },
        route.path,
        undefined,
        route,
      );
    }

    if (route.path.startsWith('/checkout')) {
      /**
       * The STRIPPED path, so the token is parsed from `/checkout/{token}`
       * whichever language the shopper is in (**B66-003**). Reading the raw
       * path here made `checkout` itself the token on a prefixed URL, and a
       * mis-parsed token updates nothing and refuses nothing — a French
       * shopper's discount code vanished with no message at all.
       */
      return this.checkoutPost(store, { ...input, path: route.path }, route.locale, route.prefix);
    }

    /**
     * `/cart` itself as well as `/cart/…`. The exact path is where every
     * theme's cart form posts, and matching only the prefix with a slash sent
     * it to the generic form handler, which refused it for carrying no
     * `form_type` — "that form is not one this store accepts", on the store's
     * own cart form.
     */
    if (route.path === '/cart' || route.path.startsWith('/cart/')) {
      return this.mutateRequest(store, input, route.path, route.prefix, route.locale);
    }

    const target = commentTargetOf(route.path);
    if (target) return this.comment(store, input, target, route);

    return this.submit(store, input, route.locale, route);
  }

  /** One page of a theme that is not live, for whoever holds its link. */
  private async servePreview(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    preview: ThemePreview,
  ): Promise<StorefrontResponse> {
    // The editor may show a post nobody can read yet, by the same signed link.
    const proof = new URLSearchParams(input.query).get(CONTENT_PREVIEW_PARAM);
    const saved = await this.savedFor(store, input);
    const response = await this.serve(
      previewedStore(saved ? storeWithSaved(store, saved) : store, preview),
      { ...input, designMode: preview.designMode },
    );

    const isPage = String(response.headers['content-type'] ?? '').startsWith('text/html');
    const { location } = response.headers;
    if (!isPage && !location) return { ...response, cacheKey: null };

    return {
      ...response,
      headers: {
        ...response.headers,
        ...(location ? { location: keepInPreview(location, preview) } : {}),
        'cache-control': 'private, no-store',
        'x-robots-tag': 'noindex, nofollow',
        ...(proof ? { 'referrer-policy': 'no-referrer' } : {}),
      },
      body: isPage
        ? withPreviewScript(
            String(response.body),
            previewScript({
              preview,
              nonce: response.nonce ?? null,
              referencesCut: response.referencesCut ?? [],
              problems: response.problems,
              sectionIdPrefix: (await this.foreignNames(store)).wrapper
                ? (this.options.sectionIdPrefix ?? '')
                : 'section-',
            }),
          )
        : response.body,
      cacheKey: null,
    };
  }

  /**
   * One page or post as it was last saved, for whoever holds its signed link.
   *
   * Rendered by the same code as the live one: only the reader differs, and only
   * for the one record the link names. The link is good for that record's own
   * address and no other, and one refusal covers every reason, so an answer
   * never says whether a record exists.
   */
  private async serveContentPreview(
    store: ResolvedStore,
    input: StorefrontRequestInput,
  ): Promise<StorefrontResponse> {
    const sealed = {
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex, nofollow',
      // The address IS the key. A link or an image on the page must not send it on.
      'referrer-policy': 'no-referrer',
    };
    const saved = await this.savedFor(store, input);
    // Compared as a browser spells it, which is how the request arrives.
    if (!saved || new URL(saved.path, 'http://store.invalid').pathname !== input.path) {
      return this.said(store, '', 403, 'storefront.error.contentPreviewRefused', sealed);
    }

    const response = await this.serve(storeWithSaved(store, saved), input);
    return { ...response, headers: { ...response.headers, ...sealed }, cacheKey: null };
  }

  /** What a signed preview link in the address opens, or null without one. */
  private async previewed(
    store: ResolvedStore,
    input: StorefrontRequestInput,
  ): Promise<StorefrontResponse | null> {
    const preview = (await this.options.previewFor?.(store.storeId, input.query)) ?? null;
    if (preview === 'expired') {
      return this.said(store, '', 403, 'storefront.error.previewExpired', {
        'cache-control': 'no-store',
      });
    }
    if (preview) return this.servePreview(store, input, preview);

    const proof = new URLSearchParams(input.query).get(CONTENT_PREVIEW_PARAM);
    return proof === null ? null : this.serveContentPreview(store, input);
  }

  /** The record a signed content link in the address opens, as it was last saved. */
  private async savedFor(
    store: ResolvedStore,
    input: StorefrontRequestInput,
  ): Promise<SavedContent | null> {
    const proof = new URLSearchParams(input.query).get(CONTENT_PREVIEW_PARAM);
    const opened = proof ? (this.options.openContentPreview?.(store.storeId, proof) ?? null) : null;
    return (opened && (await store.data.savedContent?.(opened.kind, opened.id))) || null;
  }

  /**
   * The cache, wrapped around `serve`.
   *
   * Deliberately a wrapper rather than something `renderPage` consults. Every
   * rule about what may be kept then lives in one place next to the lookup, and
   * the render path stays a function from a request to a page — which is what
   * makes it testable without a cache and cacheable without knowing it is.
   */
  private async serveCached(
    store: ResolvedStore,
    input: StorefrontRequestInput,
  ): Promise<StorefrontResponse> {
    const preview = await this.previewed(store, input);
    if (preview) return preview;
    // An open store has nothing to type a password into.
    if (routedPath(input.path) === '/password') return sentTo('/', 302);

    const cache = this.options.pageCache;
    // The editor's preview must never be served from a cache: a merchant
    // dragging a section expects to see the result, not a page from a minute ago.
    if (!cache || input.designMode) return this.serve(store, input);

    /**
     * The page after a form was sent belongs to whoever sent it.
     *
     * `?posted=` is read by the platform, not through `request.params`, so no
     * key ever recorded it: the "thank you" page was stored as THE page, and a
     * page already stored was served instead of the thank you. Neither stored
     * nor looked up.
     */
    if (postedOutcome(input.query) !== null) {
      return withHeader(await this.serve(store, input), 'x-cache', 'bypass: a form outcome');
    }

    const path = input.path.split('?')[0] ?? '/';

    /**
     * The generation these pages belong to: the epoch AND the theme.
     *
     * The epoch alone is not enough now that pages are actually kept. It moves
     * when a theme is PUBLISHED, because `themePublished` bumps it — but a
     * developer editing `theme/broadcast` on disk publishes nothing, and before
     * anything was ever cached that did not matter. It would now mean a saved
     * file stayed invisible behind a stored page for up to the TTL, which reads
     * as the platform ignoring the edit.
     *
     * So the theme source's own `reuseKey` joins the key. For a published
     * version it is a constant and this costs nothing; for a directory being
     * edited it carries the generation the source's sweep is up to, so the save
     * retires that store's pages exactly as a publish does.
     *
     * Asked BEFORE the render, which also settles the ordering for the engine:
     * the sweep that could move the generation has already run by the time a
     * compiled template is chosen.
     */
    const published = cache.epochFor(store.storeId);
    const themeKey = await store.theme.reuseKey?.();
    const themed = themeKey === undefined ? published : `${published}@${themeKey}`;
    /**
     * And the areas the store has. A page rendered while the catalogue was on
     * is filed under a different generation from the one a store without it
     * looks in, so turning a module off stops serving it on the next request.
     */
    const missing = surfaceKey(surfaceOf(store));
    /**
     * And whether the site is private. A page rendered while it was open must
     * never be found once it is not, in this process or in one that has only
     * just learned of it.
     */
    const open = store.closed ? `${themed}!private` : themed;
    const epoch = missing === '' ? open : `${open}!${missing}`;

    /**
     * Whether this visitor arrived with a basket (**B82-022**).
     *
     * The gate on BOTH halves, and it has to be both. A page is only stored
     * when the render could not have read anybody's cart — no cookie means an
     * empty one by construction — and it is only served to a visitor whose cart
     * would render the same way, which is a visitor with no cookie either.
     *
     * Gating the lookup on the COOKIE rather than on the cart being empty is
     * the half that is easy to get wrong and expensive to get wrong. A shopper
     * whose basket happens to be empty renders the same bytes today, so serving
     * them the stored page looks safe — but the key would not change when they
     * added something, and the next page they loaded would tell them their
     * basket was empty. The cookie is the thing that decides whether a page
     * belongs to somebody.
     */
    // A leftover cookie on a store with no cart names nothing, so it must not
    // keep that visitor out of the cache.
    const hasCart = surfaceOf(store).cart && requestTokenFrom(input.cookies) !== null;

    /**
     * Two lookups, both O(1): what this path varies on, then the page itself.
     *
     * The vary list has to be read first because the key is built from it, and
     * it can only have been learned from an earlier render of this same path.
     * A path nobody has rendered under this epoch is simply a miss.
     */
    const kept = async (): Promise<StorefrontResponse | null> => {
      const place = await whereKept(cache, varyKey(store.storeId, epoch, path), path, input.query);
      const hit = place === null ? null : await cache.get(fullCacheKey(store.storeId, epoch, place));
      return hit && fromCache(hit);
    };

    const draw = async (asked: StorefrontRequestInput): Promise<Drawing<StorefrontResponse>> => {
      // Asked before the page is made: what shows itself in between must end it too.
      const until = await this.keptUntil(cache, store, epoch);
      const response = await this.serve(store, asked);

      const decision = decideCacheable({
        method: asked.method,
        status: response.status,
        cacheKey: response.cacheKey,
        hasSession: asked.hasSession ?? false,
        hasCart,
        contentType: response.headers['content-type'] ?? '',
      });

      if (!decision.cacheable) {
        // The reason travels in the header. "Why is this page not cached" is
        // otherwise a question that costs somebody an afternoon.
        return {
          result: withHeader(response, 'x-cache', `bypass: ${decision.reason}`),
          end: response.status >= 500 ? 'failed' : 'own',
        };
      }

      const squeezed = await this.keep(cache, store.storeId, epoch, path, asked.query, response, until);
      return {
        result: { ...sharedUntil(withHeader(response, 'x-cache', 'miss'), until), squeezed },
        end: 'kept',
      };
    };

    // A page that belongs to one visitor is neither looked up nor shared.
    if (hasCart || input.hasSession) return (await draw(input)).result;
    // Nor is one behind the password, or what is never kept: a file, a feed, a form.
    const shares =
      !store.closed && !store.visited && ['GET', 'HEAD'].includes(input.method) &&
      !path.slice(path.lastIndexOf('/')).includes('.');

    /**
     * Everybody here asked before any save that comes now: `epoch` is part of
     * the key, so whoever asks after it waits for a drawing of their own.
     */
    for (let turn = 0; turn < SHARED_TURNS; turn += 1) {
      const ready = await kept();
      if (ready) return ready;
      if (!shares) return (await draw(input)).result;

      const answer = await this.drawings.share(
        `${normaliseHost(input.host)} ${fullCacheKey(store.storeId, epoch, `${input.path}?${input.query}`)}`,
        input.gone,
        // For a reader of the headers alone too: the server leaves the page out.
        (gone) => draw({ ...input, method: 'GET', gone }),
      );
      if ('mine' in answer) return answer.mine;
      if (input.gone?.aborted) {
        return { status: 503, headers: { 'cache-control': 'no-store' }, body: '', cacheKey: null };
      }
      if (answer.end === 'own') break;
    }
    return (await draw(input)).result;
  }

  /**
   * The moment the next scheduled thing shows itself, or null when that is
   * further away than any page is kept.
   *
   * Remembered beside the pages it is about, so it costs a store one question a
   * minute, and a save retires the answer together with them.
   */
  private async keptUntil(
    cache: PageCache,
    store: ResolvedStore,
    epoch: number | string,
  ): Promise<number | null> {
    if (!store.data.nextVisibleAt) return null;
    const key = varyKey(store.storeId, epoch, 'next-visible');
    const known = await cache.get(key);
    if (known) return known.body === '' ? null : Number(known.body);

    const ends = Date.now() + (this.options.pageCacheTtlSeconds ?? DEFAULT_TTL_SECONDS) * 1000;
    const next = (await store.data.nextVisibleAt())?.getTime() ?? Infinity;
    const until = next < ends ? next : null;
    await cache.set(key, {
      status: 200, headers: {}, body: until === null ? '' : String(until), noncePlaceholder: null,
      expiresAt: until ?? ends,
    });
    return until;
  }

  /** Stores a rendered page, with its nonce swapped out. */
  private async keep(
    cache: PageCache,
    storeId: string,
    /** The epoch composed with the theme's reuse key — see `serveCached`. */
    epoch: number | string,
    path: string,
    query: string,
    response: StorefrontResponse,
    until: number | null,
  ): Promise<SqueezedPage | null> {
    /**
     * A fresh marker per entry, from `randomUUID`.
     *
     * The security-relevant line in this file. A fixed marker would let someone
     * store `<script nonce="MARKER">` in a product title and have the cache
     * substitute a live nonce into it on the way out — the policy defeated
     * using our own machinery. This value is random and never leaves the
     * process, so there is nothing to write down in advance.
     */
    const placeholder = response.nonce ? `df-nonce-${randomUUID()}` : null;
    const swap = (value: string): string =>
      placeholder && response.nonce ? substitute(value, response.nonce, placeholder) : value;

    /**
     * Only a rendered page reaches here.
     *
     * `decideCacheable` refuses anything that is not `text/html`, so an asset's
     * Buffer never arrives — this states that rather than casting it away, so a
     * future caller that starts caching assets fails loudly instead of storing
     * a body the nonce substitution would corrupt.
     */
    if (typeof response.body !== 'string') return null;

    const ttl = (this.options.pageCacheTtlSeconds ?? DEFAULT_TTL_SECONDS) * 1000;
    const expiresAt = Math.min(Date.now() + ttl, until ?? Infinity);

    const body = swap(response.body);
    const squeezed = await squeezePage(body, placeholder, response.nonce?.length ?? 0);

    const place = await placeToKeep(cache, varyKey(storeId, epoch, path), { path, query, asked: response.cacheVary ?? [], expiresAt });
    if (place === null) return null;

    await cache.set(fullCacheKey(storeId, epoch, response.cacheVary ? place : (response.cacheKey as string)), {
      status: response.status,
      // Headers are swapped too: the nonce appears in the policy as well as in
      // the markup, and the two must still agree after substitution.
      headers: Object.fromEntries(
        Object.entries(response.headers).map(([name, value]) => [name, swap(value)]),
      ),
      body,
      squeezed,
      noncePlaceholder: placeholder,
      expiresAt,
    });
    return squeezed;
  }

  private async serve(store: ResolvedStore, input: StorefrontRequestInput): Promise<StorefrontResponse> {
    const response = await this.answer(store, input);
    if (typeof response.body !== 'string' || !this.options.currentFiles) return response;
    const isPage = (response.headers['content-type'] ?? '').startsWith('text/html');
    return { ...response, body: await this.options.currentFiles(store.storeId, response.body, isPage) };
  }

  private async answer(
    store: ResolvedStore,
    input: StorefrontRequestInput,
  ): Promise<StorefrontResponse> {
    const requested = input.path.split('?')[0] ?? '/';

    /**
     * Which language this URL asks for, before anything reads the path
     * (**B52-005**).
     *
     * First, so every rule below — assets, sections, redirects, the sitemap,
     * routing — sees the path it was written for and none of them has to learn
     * that languages exist. `route.path` is that path; `input.path` keeps the
     * prefix, because a theme's `request.path` and its filter links must stay
     * in the language the shopper is reading.
     *
     * The store's languages cost a query, so they are only asked for when the
     * first segment could be a language at all. `/assets/theme.css` cannot be:
     * a tag is two or three letters, and "assets" is six.
     */
    const languages = looksLocalised(requested) ? await this.languagesOf(store) : null;
    const route = languages
      ? resolveLocalePath(requested, languages)
      : ({ locale: '', prefix: '', path: requested, redirectTo: null } as LocaleRoute);

    /**
     * One page, one URL — the same rule the canonical host redirect above
     * follows, one level down. The default language's own prefix and a prefix
     * in the wrong case are both a second address for a page that has one.
     */
    if (route.redirectTo !== null) {
      return {
        status: 301,
        headers: {
          ...SECURITY_HEADERS,
          location: input.query === '' ? route.redirectTo : `${route.redirectTo}?${input.query}`,
        },
        body: '',
        cacheKey: null,
      };
    }

    const path = route.path;

    /**
     * A theme's own files, before anything else looks at the path.
     *
     * Before redirects and before routing, because an asset is not a page: a
     * merchant's redirect rule for `/assets/old.css` would otherwise intercept
     * a file the theme is asking for, and `matchRoute` would spend a database
     * lookup deciding that `/assets/theme.css` is not a product.
     */
    const assetPath = assetPathFor(path);
    if (assetPath !== null) {
      // A `v=` in the query means the URL identifies one version of the file,
      // which is what makes an immutable cache safe.
      return this.asset(store, assetPath, new URLSearchParams(input.query).has('v'));
    }

    if (path.startsWith('/platform/')) return this.platformFile(store, path, input.query);

    /**
     * The section-rendering endpoint a theme's JavaScript fetches.
     *
     * Before routing, because `/recommendations/products` is not a page and
     * `matchRoute` would spend a lookup deciding it is not a product either.
     */
    const surface = surfaceOf(store);
    if (surface.catalog && path === '/recommendations/products') {
      return this.recommendations(store, input, route);
    }

    /**
     * What a shopper is probably looking for, while they are still typing.
     *
     * Same shape as the recommendations endpoint and for the same reason: the
     * theme names one of its OWN sections and gets that section's markup back.
     */
    if (path === '/search/suggest') {
      return this.suggest(store, input, route);
    }

    if (surface.checkout && path.startsWith('/checkout/')) {
      return this.checkoutPage(store, path, route.prefix, route.locale);
    }

    /**
     * `/variants/{id}?section_id=…` — pickup availability for one variant.
     *
     * The theme re-fetches this every time a customer picks a different size,
     * because whether it can be collected is a property of the variant and not
     * of the product.
     */
    const variantMatch = /^\/variants\/([A-Za-z0-9_-]+)\/?$/.exec(path);
    if (surface.catalog && variantMatch) {
      return this.variantSection(store, input, variantMatch[1] as string, route);
    }

    if (path === '/robots.txt') return this.robots(store);
    if (path === '/favicon.ico') return this.favicon(store, input);
    if (path === '/sitemap.xml') return this.sitemapIndex(store);
    if (path.startsWith('/sitemap_')) return this.sitemap(store, path);

    // A feed is a document rather than a page.
    const asked = matchRoute(path);
    if (asked?.pageType === 'blog' && asked.format === 'atom') {
      return this.feed(store, input, route, asked);
    }
    if (asked?.pageType === 'page' && !asked.parentHandle && asked.format === 'atom') {
      return this.typeFeed(store, input, route, asked);
    }

    /**
     * A redirect is for an address that stopped working, so it is asked for
     * only once the address has.
     *
     * Run before the page, a rule hid whatever later took its old address: a
     * new post published, listed in its blog, and unreachable. Asking the page
     * itself, rather than guessing from the path, also covers an area the store
     * does not have, which answers 404 like any other missing page.
     */
    const page = asked?.format
      ? // `.json`, `.rss` or `.xml` after an address asks for a document nobody
        // writes here. It used to be answered with the page, as HTML. A
        // merchant may still redirect it, to a feed that exists for one.
        text(404, 'Not found')
      : await this.renderPage(store, input, path, undefined, route);
    /**
     * The same letters spelled another way are not a second address. Sent on
     * only from a page that exists, so a merchant's own rule for the old
     * spelling still answers first and in one step.
     */
    const proper = page.status === 200 ? properPath(path) : null;
    if (proper !== null) return sentTo(`${route.prefix}${proper}${input.query === '' ? '' : `?${input.query}`}`, 301);
    if (page.status !== 404) return page;

    const table = await this.redirectsOf(store, input);
    /**
     * A rule written for THIS language first, then the shop's own (**B57-004**).
     *
     * Two kinds of rule live in one table and they are not interchangeable. A
     * merchant's rule is written for an unprefixed path and applies in every
     * language — the destination keeps the reader where they were, which is
     * why the prefix is added below. A translated-handle rule is
     * language-specific by construction: `/fr-ca/products/ancienne-chemise` is
     * an address that only ever existed in French, and applying it to the
     * English catalogue would send an English shopper to a French page.
     *
     * So the full path is tried first and used as-is; the stripped path is the
     * fallback and gets the prefix. Without the first lookup the redirect this
     * batch records was written and never read — a rule in the table and a 404
     * on the URL it was written for, which is the shape this whole run of
     * batches has been about.
     */
    const { translated, own } = await this.livePages(store, route);
    const movedTo = async (address: string) => {
      const inLanguage =
        route.prefix === ''
          ? null
          : await redirectFor(table, `${route.prefix}${address}`, input.query, translated);
      return { inLanguage, to: inLanguage ?? (await redirectFor(table, address, input.query, own)) };
    };
    let { inLanguage: localised, to: destination } = await movedTo(path);
    /**
     * A blog narrowed to a tag moves with its blog and stays narrowed. Only onto
     * another blog, and only from one that is gone: a tag nobody used on a blog
     * that is here is simply not a page.
     */
    // slow-pattern: one address, and each part ends at a slash.
    const [, blog, tagged] = /^(\/blogs\/[^/]+)(\/tagged\/.+)$/.exec(path) ?? [];
    if (destination === null && blog && tagged && !(await own(blog))) {
      const moved = await movedTo(blog);
      const [address = '', query] = (moved.to ?? '').split('?');
      if (/^(?:\/[^/]+)?\/blogs\/[^/#]+$/.test(address)) {
        localised = moved.inLanguage;
        destination = `${address}${asSent(tagged)}${query === undefined ? '' : `?${query}`}`;
      }
    }

    /** Leads to another site, or names its language itself. */
    const complete =
      destination === null || localised !== null || externalTargetOf(destination) !== null ||
      namesLanguage(destination, await this.languagesOf(store));
    if (destination !== null && !complete && route.prefix !== '') {
      destination = await this.spelledIn(store, destination, route);
    }

    if (destination !== null) {
      return {
        status: 301,
        headers: {
          ...SECURITY_HEADERS,
          /**
           * A merchant's rule is written for the shop, not for one language,
           * so the reader stays where they were reading (**B52-005**). A rule
           * that sent a French visitor to the English page would undo the
           * language they chose, on every renamed handle.
           *
           * A rule that named the language itself is already complete — it was
           * written for `/fr-ca/…` or points at `/fr-ca/…` (**B57-004**), so
           * prefixing it again would produce `/fr-ca/fr-ca/…`.
           */
          location: complete ? destination : `${route.prefix}${destination}`,
          /**
           * Asked about again each time. A 301 with no lifetime is one a
           * browser may keep for good, so a rule the merchant deleted would go
           * on sending every past visitor away.
           */
          'cache-control': 'public, max-age=0, must-revalidate',
        },
        body: '',
        // A permanent redirect is cacheable; the destination decides its own.
        cacheKey: `${route.prefix}${path}`,
      };
    }

    if (path === '/contact') return this.contactPage(store, route);
    return page;
  }

  /** What the platform itself adds to a page: the privacy script, and the pixels' own documents. */
  private async platformFile(store: ResolvedStore, path: string, query: string): Promise<StorefrontResponse> {
    const version = new URLSearchParams(query).get('v');
    // The address of the present one names what is in it. Any other is asked for again.
    const kept = (present: boolean) => (present ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
    if (path === canonicalPathOf(VISITOR_SCRIPT.path)) {
      return {
        status: 200,
        headers: {
          ...SECURITY_HEADERS,
          'content-type': 'text/javascript; charset=utf-8',
          'cache-control': kept(VISITOR_SCRIPT.path.endsWith(`?v=${version}`)),
        },
        body: VISITOR_SCRIPT.body,
        cacheKey: null,
      };
    }
    const id = pixelIdIn(path);
    const pixel = id === null ? null : ((await this.options.pixelFor?.(store.storeId, id)) ?? null);
    // Its earlier code is gone, and a page that asks for it knew other rules about consent.
    if (!pixel?.connected || version !== String(pixel.version)) return text(404, 'Not found');
    const { body, headers } = pixelDocument(pixel);
    // Private to the browser: disconnected, no cache between may go on handing it out.
    const cacheControl = kept(true).replace('public', 'private');
    return { status: 200, headers: { ...SECURITY_HEADERS, ...headers, 'cache-control': cacheControl }, body, cacheKey: null };
  }

  /**
   * What this page asks of visitors. The theme editor asks nothing.
   *
   * A preview and the password page ask as the site does, since they too load
   * what other sites serve, and tell no pixel. A private store has no page to
   * opt out on.
   */
  private async privacyOf(store: ResolvedStore, input: StorefrontRequestInput): Promise<PagePrivacy | null> {
    if (input.designMode) return null;
    const privacy = (await this.options.privacyFor?.(store.storeId)) ?? null;
    if (!privacy || !(store.preview || store.contentPreview || store.closed)) return privacy;
    const { banner, optOut, ...rest } = privacy.settings;
    return { settings: { ...rest, banner, optOut: store.closed ? { ...optOut, on: false } : optOut }, pixels: [] };
  }

  /** The finished page with its banner, its links and its pixels. */
  private async withPrivacy(
    html: string,
    privacy: PagePrivacy | null,
    page: { nonce: string | null; locale: string; prefix: string; pageType: string; data: StorefrontData; closed: boolean },
  ): Promise<string> {
    if (!privacy) return html;
    const { data, closed, ...rest } = page;
    const written = privacy.settings.banner.on && !closed && (await data.policyByHandle('privacy-policy')) !== null;
    return withVisitorPrivacy(html, {
      ...privacy,
      ...rest,
      policyUrl: written ? `${page.prefix}/policies/privacy-policy` : null,
    });
  }

  /** A part of a page, fetched by a theme's script, waits for the same answer the page does. */
  private async partHeld(store: ResolvedStore, input: StorefrontRequestInput, html: string): Promise<string> {
    return (await this.privacyOf(store, input))?.settings.banner.on ? withFramesHeld(html) : html;
  }

  /**
   * Where a visitor finds the contact form.
   *
   * `/contact` is where the form is SENT, so it is what the address bar says
   * above a refused message. Opening that address again was a 404; it is now
   * the page with the form, or the home page of a site that has none.
   */
  private async contactPage(store: ResolvedStore, route: LocaleRoute): Promise<StorefrontResponse> {
    const { defaultLocale } = await this.languagesOf(store);
    const data = translatedData(store.data, route.locale || defaultLocale, defaultLocale);
    const page = await data.pageByHandle((await store.data.contactPageHandle?.()) ?? 'contact');
    return {
      status: 302,
      headers: {
        ...SECURITY_HEADERS,
        location: asSent(`${route.prefix}${page ? `/pages/${page.handle}` : '/'}`),
        'cache-control': 'no-store',
      },
      body: '',
      cacheKey: null,
    };
  }

  /**
   * A form submission from a stranger.
   *
   * The order is the defence. Admit before anything is validated, validate
   * before the visitor's budget is spent, spend it before anything is written —
   * so a mistake costs nobody a retry and a flood never reaches the database.
   *
   * On failure the page is RE-RENDERED with `form.errors` populated, which is
   * what themes are written for. On success it REDIRECTS: a success that
   * re-rendered would resubmit on refresh, and a merchant would find the same
   * enquiry four times.
   */
  private async submit(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    /** The language this shopper is reading in (**B68-006**). */
    locale = '',
    /** The same, resolved, so a refused form comes back in its own language. */
    route?: LocaleRoute,
  ): Promise<StorefrontResponse> {
    const fields = input.form ?? {};
    /**
     * The page the form was ON, which is where its answer is shown.
     *
     * A form posts to an action such as `/contact`, in any language, and that is
     * an address with no page behind it: a sent message and a refused one both
     * used to answer with a 404.
     */
    const posted = canonicalPathOf(input.path);
    const isEndpoint = canonicalPathOf(route?.path ?? posted) === '/contact';
    const path = safeReturnPath(fields.return_to, isEndpoint ? '/' : posted).split('?')[0] ?? '/';

    const admitted = admitSubmission({
      formType: String(fields.form_type ?? ''),
      fields,
      origin: input.origin ?? null,
      host: normaliseHost(input.host),
      hasSession: input.hasSession ?? false,
      tokenValid: input.tokenValid ?? false,
    });

    /** The same page again, with what is wrong and what was typed. */
    const refuse = (errors: readonly FieldRefusal[], status?: number) =>
      this.rerenderWithErrors(store, input, path, errors, locale, status);

    if (!admitted.ok) {
      /**
       * A honeypot is answered as though it worked.
       *
       * Telling a bot it was detected teaches whoever wrote it to stop filling
       * the field. Nothing is stored.
       */
      if (admitted.reason === 'honeypot') return this.redirectAfterPost(path, 'sent');
      return refuse([{ field: 'form', reason: `storefront.form.${admitted.reason}` }]);
    }

    const errors = validateSubmission(admitted.formType, admitted.fields);
    if (errors.length > 0) {
      return refuse(errors);
    }

    /**
     * Changing language is navigation, not a message (**B52-005**).
     *
     * Handled before the submissions port is required, because a store with no
     * way to receive an enquiry can still be read in French — refusing a
     * language switch with "this store is not accepting messages" would be an
     * error message about the wrong thing entirely.
     */
    if (admitted.formType === 'localization') {
      return this.switchLanguage(store, admitted.fields);
    }

    if (!store.submissions) {
      // The store cannot take submissions yet. Said plainly rather than
      // pretending it worked, which would lose a customer's enquiry silently.
      return refuse([{ field: 'form', reason: 'storefront.form.closed' }]);
    }

    // A quote names a product, so it needs the same modules a cart does.
    if ((admitted.formType === 'product' || admitted.formType === 'cart') && !surfaceOf(store).cart) {
      return refuse([{ field: 'form', reason: 'storefront.form.notAvailable' }]);
    }
    /**
     * The budget, keyed by visitor AND store, so one merchant's viral moment
     * cannot exhaust a bucket shared with everyone else's.
     *
     * Charged for a message about to be delivered and for nothing earlier: a
     * visitor who mistypes their address twice has sent nobody anything, and
     * must still be able to send the corrected one. What a flood of invalid
     * posts costs is bounded by the per-address storefront limit in `main.ts`.
     */
    const decision = await this.options.submissionLimit?.(
      `storefront:${store.storeId}:submit:${input.clientIp ?? 'unknown'}`,
    );
    if (decision && !decision.allowed) {
      // On the page, with the message still in the box: nothing was sent, and
      // a reload sends it once there is room again.
      const page = await refuse([{ field: 'form', reason: 'storefront.error.tooMany' }], 429);
      return withHeader(page, 'retry-after', String(Math.max(1, decision.retryAfterSeconds)));
    }

    try {
      return (
        (await this.perform(store, admitted.formType, admitted.fields, path)) ??
        (await refuse([{ field: 'form', reason: 'storefront.form.notAvailable' }]))
      );
    } catch {
      // Never the underlying message: it is written for us, not for a
      // customer, and may name a table.
      return refuse([{ field: 'form', reason: 'storefront.form.failed' }]);
    }
  }

  /** Carries out an admitted, valid submission; null for a form nothing carries out. */
  private async perform(
    store: ResolvedStore,
    formType: string,
    fields: Readonly<Record<string, string>>,
    path: string,
  ): Promise<StorefrontResponse | null> {
    const submissions = store.submissions as NonNullable<ResolvedStore['submissions']>;

    switch (formType) {
      case 'product':
      case 'cart': {
        const quantity = Number(fields.quantity ?? 1);
        const { reference } = await submissions.requestQuote({
          contactEmail: (fields.email ?? '').trim(),
          contactName: (fields.name ?? '').trim() || null,
          message: (fields.body ?? '').trim() || null,
          productId: (fields.product_id ?? '').trim() || null,
          quantity: Number.isFinite(quantity) && quantity > 0 ? Math.floor(quantity) : 1,
        });
        // The reference travels in the URL so the theme can thank them by name.
        return this.redirectAfterPost(path, 'requested', reference);
      }

      case 'contact':
      case 'customer': {
        await submissions.contact({
          email: (fields.email ?? '').trim(),
          name: (fields.name ?? '').trim() || null,
          body: (fields.body ?? '').trim(),
          // A form sent straight to the endpoint does not say where it was.
          sourcePath: path === '/' && !fields.return_to ? null : path,
          signUp: formType === 'customer',
        });
        return this.redirectAfterPost(path, formType === 'customer' ? 'subscribed' : 'sent');
      }

      default:
        /**
         * A form we admit but cannot yet carry out.
         *
         * The account forms need customer accounts, which Phase 1 does not have.
         * Refusing here rather than earlier keeps the reason honest: the form is
         * legitimate, the feature is not built.
         */
        return null;
    }
  }

  /**
   * A shopper choosing a language (**B52-005**).
   *
   * The other half of the selection model: the prefix is how a language is
   * ADDRESSED, and this is how it is CHOSEN. The reference theme's switcher
   * posts `locale_code` to `/localization`, and until this batch the platform
   * answered "that is not available on this store yet" — the form was admitted
   * and then refused, which is the worst of both.
   *
   * A 303 to the same page in the new language, so a refresh does not re-post
   * and the URL the shopper ends on is the URL of the page they are reading —
   * which is the whole point of a prefix over a cookie.
   *
   * A code the store does not publish is not an error page. It cannot happen
   * from the switcher, which only offers the store's own languages, and the
   * honest answer to a hand-made request is the shop in its own language rather
   * than a refusal a shopper cannot act on. Nothing is stored either way, so
   * there is no state to be wrong (§4.9.4 — this adds no merchant-visible
   * refusal).
   */
  private async switchLanguage(
    store: ResolvedStore,
    fields: Readonly<Record<string, string>>,
  ): Promise<StorefrontResponse> {
    const languages = await this.languagesOf(store);
    const wanted = (fields.locale_code ?? '').trim();

    /**
     * Only a path from this storefront, and only a path.
     *
     * `return_to` arrives in a form body, which anyone can write: a value like
     * `https://example.test/` would turn the language switcher into an open
     * redirect. The rule moved to `safeReturnPath` in Batch 69 because the
     * cart had a second, weaker copy of it — see there.
     */
    const safe = safeReturnPath(fields.return_to, '/');
    const current = resolveLocalePath(safe.split('?')[0] ?? '/', languages);

    const target = languages.locales.some(
      (entry) => entry.toLowerCase() === wanted.toLowerCase(),
    )
      ? wanted
      : languages.defaultLocale;

    return {
      status: 303,
      headers: {
        ...SECURITY_HEADERS,
        location: localeUrlFor(current.path, target, languages),
        // A redirect that depends on what was posted must not be cached.
        'cache-control': 'no-store',
      },
      body: '',
      cacheKey: null,
    };
  }

  /**
   * Post/Redirect/Get, so a refresh does not resubmit.
   *
   * The outcome is a query parameter the theme reads — `request.params.posted`
   * — which is exactly what the readable-parameters work was for.
   */
  private redirectAfterPost(path: string, outcome: string, reference?: string): StorefrontResponse {
    const params = new URLSearchParams({ posted: outcome });
    if (reference) params.set('ref', reference);

    return {
      status: 303,
      headers: {
        ...SECURITY_HEADERS,
        location: `${path}?${params.toString()}`,
        // A result page is about one submission and must never be cached.
        'cache-control': 'no-store',
      },
      body: '',
      cacheKey: null,
    };
  }

  /** Re-renders the page the form was on, with the errors a theme displays. */
  private async rerenderWithErrors(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    path: string,
    errors: readonly FieldRefusal[],
    /** The language the form was sent in; empty for the store's own. */
    locale: string,
    /** 422: understood, and not acted on. */
    status = 422,
  ): Promise<StorefrontResponse> {
    const languages = await this.languagesOf(store);
    const route = looksLocalised(path) ? resolveLocalePath(path, languages) : undefined;
    // The page's own language first: these words are read on it.
    const spoken = route?.locale || locale || languages.defaultLocale;
    const page = await this.renderPage(
      store,
      { ...input, path, method: 'GET', form: undefined },
      route?.path ?? path,
      formStateFor(
        String(input.form?.form_type ?? ''),
        input.form ?? {},
        errors.map(({ field, reason }) => ({
          field,
          message: shopperMessage(spoken, reason),
          label: shopperMessage(spoken, `storefront.form.field.${field}`, {}, '') || undefined,
        })),
      ),
      route,
    );

    // The theme could not show the form again: that is what went wrong now.
    if (page.status === 503) return page;

    return {
      ...page,
      // Never cached: it holds one person's typing.
      status,
      headers: { ...page.headers, 'cache-control': 'no-store' },
      cacheKey: null,
    };
  }

  /**
   * This render on another thread, or null when it is to happen here.
   *
   * Everything that only decides or writes has happened by now, so a render
   * that is stopped loses nothing but itself.
   */
  private async elsewhere(
    store: ResolvedStore,
    part: Pick<RenderJob, 'kind' | 'input' | 'path' | 'formState' | 'route' | 'variantId'>,
  ): Promise<StorefrontResponse | null> {
    const { isolation } = this.options;
    if (!isolation) return null;
    return isolation.render(
      {
        ...part,
        storeId: store.storeId,
        themeVersion: store.themeVersion ?? '',
        closed: store.closed === true,
        passwordMessage: store.passwordMessage ?? null,
        passwordSet: store.passwordSet ?? false,
        visited: store.visited === true,
        surface: surfaceOf(store),
        epoch: this.options.pageCache?.epochFor(store.storeId) ?? 0,
        preview: store.preview ? 'theme' : store.contentPreview ? 'content' : null,
      },
      {
        locale: async () =>
          part.route?.locale || (await this.languagesOf(store)).defaultLocale,
        stillPublic: async (since) => {
          const { defaultLocale } = await this.languagesOf(store);
          // The address may be written in the language it was read in.
          const data = translatedData(store.data, part.route?.locale || defaultLocale, defaultLocale);
          return this.stillPublic({ ...store, data }, part.input.host, part.path, since);
        },
      },
    );
  }

  /**
   * Whether a page kept at `since` may still be shown to anybody at all.
   *
   * Everything the request was let in by is asked again: rendering may have
   * taken seconds, and the store may have closed meanwhile. The page's text is
   * asked about in the database, because a change made by another process moves
   * nothing in this one.
   */
  private async stillPublic(
    store: ResolvedStore,
    host: string,
    path: string,
    since: Date,
  ): Promise<boolean> {
    const { storeId, data } = store;
    const { accessFor, isOpen } = this.options;
    this.resolver.forgetStore?.(storeId);
    const now = await withRequestContext(platformContext(), () =>
      this.resolver.resolve(normaliseHost(host)),
    );
    if (!now || now.storeId !== storeId || now.suspended) return false;
    if (isOpen && !(await isOpen(storeId))) return false;
    if (accessFor ? (await accessFor(storeId)).state === 'private' : now.closed) return false;
    if (await data.changedSince?.(since, surfaceOf(store))) return false;

    const match = await placed(matchRoute(path), data);
    const handle = match.handle ?? '';
    if (match.pageType === 'metaobject') {
      const type = await data.contentTypeAt(match.parentHandle ?? '');
      return type !== null && (await data.entryAt(type.id, handle)) !== null;
    }
    if (match.pageType === 'article') {
      return (await data.articleByHandle(match.parentHandle ?? '', handle)) !== null;
    }
    if (match.pageType === 'page') return (await data.pageByHandle(handle)) !== null;
    return true;
  }

  /**
   * A render another thread was asked for, done on this one.
   *
   * The store is read again here, because what a store is made of cannot cross
   * between threads. What the other side decided does cross and is kept.
   */
  async renderJob(job: RenderJob): Promise<StorefrontResponse> {
    const resolved = await withRequestContext(platformContext(), () =>
      this.resolver.resolve(normaliseHost(job.input.host)),
    );
    if (!resolved || resolved.storeId !== job.storeId) {
      throw new Error(`"${job.input.host}" is no longer store ${job.storeId}`);
    }

    return withRequestContext(storefrontContext(job.storeId), async () => {
      const present = { ...withAreas(resolved, job.surface), closed: false };
      const store = job.closed
        ? {
            // Sealed again here: what a password page may read is decided by
            // what it is handed, and this thread reads the store for itself.
            ...sealedFrom(present),
            passwordMessage: job.passwordMessage,
            passwordSet: job.passwordSet,
          }
        : await this.standIn(present, job);
      const { input, route } = job;
      switch (job.kind) {
        case 'recommendations':
          return this.recommendations(store, input, route);
        case 'variant':
          return this.variantSection(store, input, job.variantId ?? '', route);
        case 'suggest':
          return this.suggest(store, input, route);
        case 'page':
          return this.renderPage(store, input, job.path, job.formState, route);
      }
    });
  }

  /** The store as the preview in this request shows it, proof checked again. */
  private async standIn(store: ResolvedStore, job: RenderJob): Promise<ResolvedStore> {
    if (job.preview === null) return store;
    const saved = await this.savedFor(store, job.input);
    const shown = saved ? storeWithSaved(store, saved) : store;
    if (job.preview === 'theme') {
      const preview = await this.options.previewFor?.(job.storeId, job.input.query);
      if (preview && preview !== 'expired') return previewedStore(shown, preview);
    } else if (saved) return shown;
    throw new Error(`the ${job.preview} preview ended while its page was being rendered`);
  }

  private async renderPage(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    path: string,
    /** Set when re-rendering after a failed submission. */
    formState?: Record<string, unknown>,
    /**
     * Which language this page is in (**B52-005**).
     *
     * Optional so the one caller that has no path to speak of — a re-render
     * after a failed form — behaves exactly as it did: the store's own
     * language, no prefix, no alternates.
     */
    route?: LocaleRoute,
  ): Promise<StorefrontResponse> {
    const elsewhere = await this.elsewhere(store, { kind: 'page', input, path, formState, route });
    if (elsewhere) return elsewhere;

    const surface = surfaceOf(store);
    const asked = store.closed
      ? ({ pageType: 'password' } as RouteMatch)
      : await placed(matchRoute(path), store.data);
    // An area the store does not have is a page that does not exist, so it is
    // the theme's own 404 and not a message about modules.
    const match = servesRoute(asked, surface) ? asked : ({ pageType: '404' } as RouteMatch);

    // An account path is served by the platform, not by a theme template.
    if (match.account) return text(404, 'Not found');

    /**
     * The shop, at the host it canonically answers on.
     *
     * Every canonical, alternate and sharing address below is built from this
     * domain. A store with a connected domain redirects its platform subdomain
     * there, so naming the subdomain gave each page a canonical that redirects.
     */
    const ownShop = await store.data.shop();
    const shop = {
      ...ownShop,
      ...(store.primaryHost ? { domain: store.primaryHost } : {}),
      passwordMessage: store.passwordMessage ?? null,
      passwordSet: store.passwordSet ?? false,
    };
    const access = readableParams(input.query);
    const budget = createLookupBudget();

    /**
     * The languages this store publishes in, and the one this page is in
     * (**B52-005**).
     *
     * Derived from the shop row that was going to be read anyway. `locale` is
     * the store's own language unless a prefix asked for another, which is what
     * makes every page below this line locale-aware without a second branch.
     */
    const languages = languagesOf(shop);
    const locale = route?.locale && route.locale !== '' ? route.locale : languages.defaultLocale;
    const prefix = route?.prefix ?? '';
    /**
     * The catalogue in that language (**B52-005**).
     *
     * A decorator rather than a flag threaded through every reader — see
     * `translated-data.ts`. It returns the reader unchanged for the store's own
     * language, so an untranslated shop pays nothing for this.
     */
    const privacy = await this.privacyOf(store, input);
    const data = withOptOutPage(translatedData(store.data, locale, languages.defaultLocale), privacy, locale);

    /**
     * One nonce per render, and never reused.
     *
     * A nonce a theme could predict is not a nonce, so it comes from
     * `randomUUID` rather than anything derived from the request — two visitors
     * on the same cached path must not share one.
     */
    const nonce = this.options.csp?.enabled ? issuedNonce() : null;

    // Replaced once it is known what the page says about itself.
    let listShown = (_within: boolean): void => undefined;
    const engineContext: RenderContext = defaultContext({
      listShown: (within) => listShown(within),
      currency: shop.currency as never,
      locale,
      timeZone: shop.timeZone,
      ...OWN_FILES,
      assetVersion: store.preview?.assetVersion ?? store.themeVersion ?? undefined,
      // The THEME's own wording, in the same language as the shop's
      // (**B52-005**) — `t` filters resolved from `locales/fr.json` when there
      // is one, and from the theme's default when there is not.
      translations: await this.translationsFor(store, locale),
      // The engine builds URLs too — `within` scopes a product to a collection
      // (**B53-005**).
      rootPath: prefix,
      nonce,
      missing: missingFrom(surface),
    });

    /**
     * How this visitor has narrowed and ordered the list.
     *
     * Parsed once and handed to the loaders, so a theme reading
     * `collection.products` gets the filtered list without knowing filters
     * exist — which is what lets a theme written elsewhere work unchanged.
     */
    const view: CollectionView = {
      criteria: parseFilterCriteria(input.query),
      sort: () => {
        access.count(['sort_by']);
        return parseSort(input.query);
      },
      // The links of the filters keep whatever else the address says.
      currentUrl: () => {
        const query = access.query([...FACET_PARAM_KEYS, 'page', ...(match.pageType === 'search' ? ['q'] : [])]);
        return query === '' ? input.path : `${input.path}?${query}`;
      },
      /**
       * Filled in by `scopeFor` once the page's own collection is known.
       *
       * Without it, a "featured collection" section on a filtered page would be
       * filtered too — a shopper ticking "Blue" would empty a carousel that has
       * nothing to do with what they ticked.
       */
      collectionId: null,
    };

    /**
     * The record this URL names, UNTRANSLATED, read once for two jobs
     * (**B57-004** for products, **B59-004** for collections).
     *
     * Deliberately the undecorated reader: the alternates need the record's
     * SOURCE handle for every language that has no translated one — the
     * default language above all — and the decorated row carries the ACTIVE
     * language's address instead. The first version used the decorated row and
     * emitted `hreflang="en"` pointing at the FRENCH handle on the English
     * path, a URL that 404s (**B58-003**).
     *
     * Only on the two page types that have a translated address, and only for
     * a store publishing more than one language: a monolingual shop has no
     * second address anywhere and pays nothing for any of this.
     */
    const addressed = await this.addressedRecord(store, match, locale, languages);

    /**
     * One page, one address — inside a language too.
     *
     * A record with a translated handle has two addresses in that language:
     * `/fr-ca/collections/vetements-en-lin`, which is its address, and
     * `/fr-ca/collections/linen`, the source handle, which still resolves
     * because a shopper may hold a link from before the translation. The
     * second redirects onto the first — the same rule the default language's
     * own prefix follows one level up, and what stops a translated catalogue
     * quietly acquiring two indexable copies of everything in it.
     */
    if (prefix !== '' && addressed) {
      const canonical = movedPathIn(addressed, match, locale);
      if (canonical !== null) {
        const moved = asSent(`${prefix}${canonical}`);
        return {
          status: 301,
          headers: {
            ...SECURITY_HEADERS,
            location: input.query === '' ? moved : `${moved}?${input.query}`,
          },
          body: '',
          cacheKey: null,
        };
      }
    }

    /**
     * Watches whether this render read anything belonging to one visitor.
     *
     * The reference theme's header prints `data-cart-count="{{ cart.item_count }}"`
     * on EVERY page, so the markup of an ordinary product page contains one
     * shopper's cart. A shared cache entry built from that would hand the next
     * visitor somebody else's basket count — so a page that touched the cart is
     * not cacheable, and the flag has to come from the render itself rather
     * than from a guess about which pages are personal.
     */
    const personal = watchPersonalData();
    const references = referenceBudget();

    const drops = createDropContext({
      onMissingProperty: DROP_AUDIT,
      shopName: shop.name,
      propertyAliases: this.options.propertyAliases,
      currency: shop.currency,
      timeZone: shop.timeZone,
      locale,
      baseUrl: `https://${shop.domain}`,
      /**
       * Every URL a drop builds keeps the language (**B52-005**).
       *
       * Without it a French collection's cards link to `/products/…` and the
       * first click a shopper makes puts them back in English — the model
       * would be a prefix that only survives typed URLs.
       */
      rootPath: prefix,
      load: loadersFor(data, view, store.comments, references),
    });

    // Built before the engine, because the drops become its globals.
    // The store with its catalogue already in this language — see above.
    const { scope, found, suffix, contentType } = await this.scopeFor(
      { ...store, data }, match, drops, budget, shop, input, access, view, personal,
      { locale, prefix, languages },
    );
    // Whatever was asked for is not here, so the tab must not say only whose site it is.
    if (!found) scope.page_title = shopperMessage(locale, 'storefront.pageNotFound');

    /**
     * The form object, for both halves of a submission.
     *
     * A FAILED one arrives here with `formState` already built, and the theme's
     * own error rendering goes back in front of the customer.
     *
     * A SUCCESSFUL one arrives as a plain GET after a redirect, carrying
     * `?posted=`. Nothing put a form in scope for it, so every theme's
     * `{% if form.posted_successfully? %}` was false and no storefront form has
     * ever confirmed itself — a customer sent an enquiry and was shown the
     * blank form again, with nothing to say it had gone.
     *
     * Redirect-then-render rather than rendering the result of the POST
     * directly, so a refresh does not resend it.
     */
    const posted = postedOutcome(input.query);
    if (formState) {
      scope.form = formDrop(formState as never, drops);
    } else if (posted !== null) {
      scope.form = formDrop(
        formStateFor(outcomeToFormType(posted), {}, []) as never,
        drops,
      );
    }

    /**
     * The nonce, so a theme can mark its own inline script as its own.
     *
     * Consistent with the threat model rather than a hole in it: a theme is
     * installed code that can already emit whatever it likes through
     * `{% javascript %}`. What the policy protects against is INJECTED content —
     * a reflected parameter, a product title carrying markup — and none of that
     * can reach this value.
     *
     * Without it, every theme writing `<script>` directly stops working the day
     * the policy is enforced, and the only fix would be rewriting other
     * people's themes. `theme:check` reports the ones that need it.
     */
    scope.content_security_policy_nonce = nonce ?? '';

    /**
     * Where a language switch comes back to (**B52-005**).
     *
     * The page the shopper is on, prefix included — the switcher strips the old
     * language and applies the new one, so a French product page becomes the
     * German one rather than the German home page.
     */
    scope.form_return_to = input.path;

    /**
     * The drops are GLOBALS, not render scope.
     *
     * `{% render %}` isolates its scope: a snippet sees nothing its caller had.
     * The reference theme's entire product section is one line —
     * `{% render 'product' %}` — so passing the drops as scope rendered a
     * complete page with the product missing from it, and nothing errored.
     *
     * `section` and `block` stay locals, matching the reference product, which
     * is why themes pass them onward explicitly when a snippet needs one.
     */
    const engine = createThemeEngine(engineContext, {
      source: withOwnScripts(store.theme),
      globals: scope,
    });
    const renderer = new PageRenderer(engine, store.theme, {
      explainFailures: this.options.explainFailures ?? false,
      linkSchemes: this.options.linkSchemes ?? [],
      surface: surfaceOf(store),
      watch: this.options.renderWatch,
      foreignWrapper: (await this.foreignNames(store)).wrapper,
    });

    // A handle that resolves to nothing renders the theme's own 404 page, with
    // a 404 status — a soft 404 that returns 200 is indexed as a real page.
    const pageType: PageType = found ? (match.pageType as PageType) : '404';

    /**
     * The head the theme does not write itself.
     *
     * A theme's layout emits `{{ content_for_header }}` and expects the title,
     * the canonical and the structured data to arrive there — the reference
     * theme's layout has no `<title>` tag at all. Passing an empty string, as
     * this did at first, produces a page with no title anywhere in it.
     */
    /**
     * The canonical URL, in this page's own language (**B52-005**).
     *
     * A translated page is a page, not a copy: pointing `/fr-ca/products/x` at
     * the English URL would tell search engines to index only the English one
     * and drop the French from results the merchant translated it to win. The
     * ALTERNATES below are what tie the two together.
     */
    const listPage = Number(scope.current_page ?? 1);
    const pageSuffix = pageSuffixFor(match, listPage);
    /** A merchant's own canonical wins: it is why the field exists. */
    const ownCanonical = String(scope.canonical_url);
    let canonicalUrl = ownCanonical;
    const hidden = scope.page_noindex === true;
    /**
     * The alternates name each language's OWN address (**B57-004**).
     *
     * With a translated handle the French page is not the English path with a
     * prefix on it — it is `/fr-ca/products/chemise-en-lin` beside
     * `/products/linen-shirt`. An `hreflang` pointing at a URL that 404s is
     * worse than none, so the handles are read once for the product on the
     * page and every other page type keeps the single path it has.
     */
    const alternates = alternateLocaleLinks(
      canonicalPath(match),
      languages,
      `https://${shop.domain}`,
      /**
       * Each language's own address, falling back to the record's SOURCE
       * handle rather than to this page's (**B58-003**).
       *
       * On the French page `canonicalPath(match)` is the French handle, so
       * using it as the fallback told search engines the English page lived at
       * a French address that 404s.
       */
      (alternate) => {
        if (!addressed) return `${canonicalPath(match)}${pageSuffix}`;
        return `${addressed.basePathIn(alternate)}/${addressed.handles[alternate] ?? addressed.sourceHandle}${pageSuffix}`;
      },
    );
    const record = scope.product as { title?: string; description?: string } | undefined;

    const foreignGlobal = (await this.foreignNames(store)).global;
    const head = (names: typeof alternates) =>
      renderContentForHeader({
        title: String(scope.page_title ?? shop.name),
        description: record?.description ?? null,
        canonical: canonicalUrl,
        // Every language this page exists in, so the French page is read as
        // the French version rather than as a thin copy (**B52-005**).
        alternates: names,
        shopName: shop.name,
        openGraphType: match.pageType === 'product' ? 'product' : 'website',
        structuredData: buildStructuredData(match.pageType, scope, canonicalUrl, shop.currency),
        themeGlobal: {
          declared: foreignGlobal ? (this.options.themeGlobal ?? null) : null,
          facts: {
            designMode: input.designMode ?? false,
            // The path this storefront is served from. One value, shared with
            // `routes.root_url`, so a theme reading either gets the same answer.
            root: prefix === '' ? '/' : prefix,
            currency: shop.currency,
            locale,
          },
          // Carries the render's own nonce, so the tag survives a CSP that
          // forbids inline script.
          nonce,
        },
      });
    const pageScope: Record<string, unknown> = { ...scope, content_for_header: head(alternates) };
    /**
     * A page past the end of its list is no address of its own, or every number
     * would be one: not for an index, and named as the list itself. Heard from
     * the list while it is drawn, which is before the layout writes the head.
     * A page with two lists is there while one of them reaches it.
     */
    let reached = false;
    listShown = (within) => {
      reached ||= within;
      if (pageSuffixFor({ ...match, tags: undefined }, listPage) === '') return;
      const past = !reached;
      canonicalUrl = past && pageSuffix !== '' && ownCanonical.endsWith(pageSuffix) ? ownCanonical.slice(0, -pageSuffix.length) : ownCanonical;
      for (const each of [scope, pageScope]) {
        each.canonical_url = canonicalUrl;
        each.page_noindex = past || hidden;
      }
      pageScope.content_for_header = head(past ? [] : alternates);
    };
    const drawnList = (scope as Record<symbol, unknown>)[LIST_REACHED] as boolean | undefined;
    if (drawnList !== undefined) listShown(drawnList);

    const page = await renderer.render({
      pageType,
      // A preview names its own; otherwise the one a merchant chose for this
      // record. A 404 has no record.
      suffix: store.preview?.suffix ?? (found ? suffix : null),
      type: contentType,
      scope: pageScope,
    });

    if (!page.templatePath) {
      // The theme has no template for this page type at all.
      return text(found ? 500 : 404, found ? 'This theme is incomplete' : 'Not found');
    }

    const html = withWholeAddresses(page.html, `https://${shop.domain}`);
    const status = found ? 200 : 404;
    const canonical = canonicalUrl;
    /**
     * The theme's own reads, plus the parameters the platform read for it.
     *
     * Filters and sort are consumed before a theme sees them, so nothing
     * records them as a dependency — and without them here a filtered page is
     * stored under the unfiltered key and served to everyone.
     *
     * Always on a collection, whose list they change. On any other page once its
     * theme asks for a collection's filter links or the order: see `view`.
     */
    const varyKeys = [
      ...new Set([
        ...access.readKeys(),
        // A collection varies on its filters and sort; a search page varies on
        // the term. Both are read by the platform rather than by the theme, so
        // neither is recorded by watching `request.params` — and a page whose
        // key omits them is stored once and served to everyone. That is not
        // hypothetical: `?q=cotton` returned the results for `?q=linen`.
        ...(match.pageType === 'collection' ? FACET_PARAM_KEYS : []),
        ...(match.pageType === 'search' ? ['q'] : []),
      ]),
    ];
    // Elsewhere a filter in the address changes nothing, and its header would be
    // kept for whoever comes without one.
    const narrowed = facetsAreActive(view.criteria) && FACET_PARAM_KEYS.every((name) => varyKeys.includes(name));

    return {
      status,
      headers: {
        ...SECURITY_HEADERS,
        'content-type': 'text/html; charset=utf-8',
        link: `<${asSent(canonical)}>; rel="canonical"`,
        /**
         * A filtered view is not a page of its own (§37.6).
         *
         * The canonical already names the unfiltered collection, but a
         * canonical is a hint rather than an instruction — search engines
         * honour it only while every other signal agrees. A catalogue of 200
         * products has tens of thousands of filter combinations, and each one
         * indexed separately is thin duplicate content competing with the page
         * the merchant actually wants ranked.
         *
         * `follow`, not `nofollow`: the products linked from a filtered view
         * are real pages that should still be discovered and still pass their
         * signals on. It is the combination page that must not be indexed, not
         * the catalogue behind it.
         */
        ...(narrowed ? { 'x-robots-tag': 'noindex, follow' } : {}),
        /**
         * Hidden by the merchant, said where no theme can forget it. The field
         * reached themes as `page_noindex`, which only some of them read.
         */
        ...(scope.page_noindex === true || scope.page_nofollow === true
          ? {
              'x-robots-tag': `${scope.page_noindex === true ? 'noindex' : 'index'}, ${
                scope.page_nofollow === true ? 'nofollow' : 'follow'
              }`,
            }
          : {}),
        /**
         * Still `private` the moment the cart was read at all, which is
         * deliberately stricter than what WE will store (**B82-022**).
         *
         * Our own cache refuses to serve a stored page to a visitor carrying a
         * cart cookie, because it can see the cookie. A CDN or a corporate
         * proxy keyed on the URL cannot, and telling one that a page with a
         * cart count in it is `public` would hand the empty-basket page to a
         * shopper mid-order — or worse, in the other direction. So the header
         * stays conservative and the gain is taken where the cookie is visible.
         * Making this public needs a `Vary` a shared cache will honour, which
         * is a separate piece of work and a separate risk.
         */
        'cache-control':
          status !== 200 || posted !== null || formState
            ? 'no-store'
            : personal.touched()
              ? 'private, no-store'
              : 'public, max-age=0, s-maxage=60',
        ...(nonce
          ? {
              [cspHeaderName(!this.options.csp?.enforce)]: buildCsp({
                nonce,
                // The page's own files are on its own host, which the policy always allows.
                assetHosts: [],
                fileHosts: this.options.csp?.fileHosts,
                // A pixel's document is on the page's own host, in a frame that may do nothing else.
                allowedFrameHosts: privacy?.pixels.length ? ["'self'"] : [],
                frameAncestors: this.options.frameAncestors,
                // Whether this is measured or enforced is said ONCE, in
                // `cspHeaderName` on the line above — see the note there.
                reportUri: this.options.csp?.reportUri ?? null,
              }),
            }
          : {}),
      },
      /**
       * A title only if the theme did not write one.
       *
       * Applied here rather than in `content_for_header`, because only the
       * finished document can answer whether a theme emitted one — and every
       * real theme does, so for them this changes nothing.
       */
      body: explainRefusedLookups(
        // Without a layout it may be a piece of a page, or no markup: nothing is put before it.
        page.bare && !/<head[\s>]/i.test(html)
          ? privacy?.settings.banner.on ? withFramesHeld(html) : html
          : await this.withPrivacy(
              this.withHead(withTitleFallback(html, String(scope.page_title ?? shop.name), shop.name), {
                found, match, scope, canonicalUrl, shop, prefix, locale,
              }),
              privacy,
              { nonce, locale, prefix, pageType: match.pageType, data, closed: store.closed === true },
            ),
        budget.refused(),
        this.options.explainFailures ?? false,
      ),
      /**
       * The key includes exactly the parameters this render read.
       *
       * A page that read nothing caches by path; one that read `?variant`
       * caches per variant. Without this the first visitor's parameters would
       * be served to everyone after them.
       *
       * A nonced page is cacheable, which it was not when the policy landed.
       * The nonce is swapped for a per-entry random marker on the way in and a
       * fresh one substituted on the way out, so a cached body carries no
       * nonce at all and no two visitors share one.
       */
      /**
       * The theme's own reads, plus the parameters the platform read for it.
       *
       * Filters and sort are consumed before a theme sees them, so nothing
       * records them as a dependency — and without them here a filtered page
       * is stored under the unfiltered key and served to everyone.
       */
      /**
       * Never cached once the render has read this visitor's own data.
       *
       * `private` rather than `public` for the same reason: a proxy between us
       * and the browser must not keep it either.
       */
      /**
       * The LANGUAGE is part of the key (**B52-005**).
       *
       * `path` here is the path with the prefix taken off, because that is what
       * routing needed. Keying on it would store the French page and serve it
       * to the next English visitor — a cache that mixes languages is worse
       * than one that mixes nothing, because the merchant sees the right page
       * and the shopper does not.
       */
      /**
       * Withheld once the render has read data belonging to THIS visitor, and
       * not merely once it has read the cart (**B82-022**).
       *
       * `touched()` was the old test and it was never false: the header prints
       * `cart.item_count` on every page of the reference theme, so every render
       * touched the cart and no page on the platform was ever cacheable. The
       * question that distinguishes a leak from a shareable page is not whether
       * the cart was read, but whether the cart that was read was anybody's —
       * and a cart conjured for a visitor with no cookie is nobody's.
       */
      cacheKey:
        status === 200 && posted === null && !formState && !personal.touchedOwn() && !access.readAll()
          ? cacheKeyFor(`${prefix}${path}`, input.query, varyKeys)
          : null,
      cacheVary: varyKeys,
      nonce,
      ...(input.designMode && references.cut.size > 0 ? { referencesCut: [...references.cut] } : {}),
      ...(page.notices ? { problems: page.notices } : {}),
    };
  }

  /** The refusal when a visitor has sent too much, or null while they have not. */
  private async overBudget(
    store: ResolvedStore,
    locale: string,
    key: string,
  ): Promise<StorefrontResponse | null> {
    const decision = await this.options.submissionLimit?.(key);
    if (!decision || decision.allowed) return null;
    return this.said(store, locale, 429, 'storefront.error.tooMany', {
      'retry-after': String(Math.max(1, decision.retryAfterSeconds)),
      'cache-control': 'no-store',
    });
  }

  /**
   * A bare reply, in the shopper's language (**B68-006**).
   *
   * One method rather than a closure per call site, for the reason
   * `safeReturnPath` is one function: this file had two copies of the language
   * resolution already, and a third would have been the one that forgot the
   * store's own default.
   *
   * The locale is resolved lazily and only when a refusal actually happens —
   * an empty `locale` means the path carried no prefix, which is NOT the same
   * as English, because a store whose own language is French serves its pages
   * unprefixed.
   */
  private async said(
    store: ResolvedStore,
    locale: string,
    status: number,
    key: string,
    headers?: Record<string, string>,
  ): Promise<StorefrontResponse> {
    const spoken = locale !== '' ? locale : (await this.languagesOf(store)).defaultLocale;
    return text(status, shopperMessage(spoken, key), headers);
  }

  /** Which languages this store publishes in (**B52-005**). */
  private async languagesOf(store: ResolvedStore): Promise<StoreLanguages> {
    return languagesOf(await store.data.shop());
  }

  /**
   * Where a merchant's rule leads, as the reader's language spells it, so an
   * old address takes one step and not a second one onto the translated handle.
   */
  private async spelledIn(store: ResolvedStore, address: string, route: LocaleRoute): Promise<string> {
    const target = URL.canParse(address, 'http://store.invalid') ? new URL(address, 'http://store.invalid') : null;
    if (target?.origin !== 'http://store.invalid') return address;
    const match = matchRoute(target.pathname);
    // What the page itself would leave out of the address stays its own business.
    if (match.format || (match.tags && match.pageType !== 'blog')) return address;
    const addressed = await this.addressedRecord(store, match, route.locale, await this.languagesOf(store));
    const moved = addressed && movedPathIn(addressed, match, route.locale);
    return moved === null ? address : `${asSent(moved)}${target.search}${target.hash}`;
  }

  /**
   * The record this URL addresses and what it is called in every language.
   *
   * Five page types have a translated address — a product since Batch 58, a
   * collection since Batch 60, a page since Batch 61, an article since Batch
   * 62, a blog since Batch 63 — and each needs the same two answers: the
   * SOURCE handle, so an alternate for a language with no translation names a
   * URL that resolves, and the handle per language, so the 301 and the
   * alternates agree about where each version lives.
   *
   * Read UNDECORATED and only when the store publishes more than one language.
   * A page type with no translated address, or a monolingual shop, answers
   * `null` before any query runs — this must not cost a lookup per page for a
   * feature the store is not using.
   *
   * The lookup order is the router's: the source handle first because it is
   * the common case and it is indexed, the translated handle as the fallback.
   */
  private async addressedRecord(
    store: ResolvedStore,
    match: RouteMatch,
    locale: string,
    languages: StoreLanguages,
  ): Promise<AddressedRecord | null> {
    if (!match.handle || languages.locales.length <= 1) return null;

    if (match.pageType === 'product') {
      const row =
        (await store.data.productByHandle(match.handle)) ??
        (await store.data.productByTranslatedHandle?.(match.handle, [locale])) ??
        null;
      if (!row) return null;

      return {
        basePathIn: () => '/products',
        sourceHandle: row.handle,
        handles: (await store.data.handlesOfProduct?.(row.id, languages.locales)) ?? {},
      };
    }

    if (match.pageType === 'collection') {
      const row =
        (await store.data.collectionByHandle(match.handle)) ??
        (await store.data.collectionByTranslatedHandle?.(match.handle, [locale])) ??
        null;
      if (!row) return null;

      return {
        basePathIn: () => '/collections',
        sourceHandle: row.handle,
        handles: (await store.data.handlesOfCollection?.(row.id, languages.locales)) ?? {},
      };
    }

    /**
     * A page, but NOT a policy (**B59-004**).
     *
     * Both are `pageType: 'page'` — a policy is a page with `policies` as its
     * parent handle, which is what `canonicalPath` switches on. Policies are
     * translated (Batch 57) and their panel deliberately does not offer
     * `handle`, so treating them here would look up a `pages` row for a handle
     * that lives in another table entirely and, finding none, quietly do
     * nothing. Said out loud instead, because "does nothing by accident" and
     * "does nothing on purpose" read identically six months later.
     */
    if (match.pageType === 'page' && match.parentHandle !== 'policies') {
      const row =
        (await store.data.pageByHandle(match.handle)) ??
        (await store.data.pageByTranslatedHandle?.(match.handle, [locale])) ??
        null;
      if (!row) return null;

      return {
        basePathIn: () => '/pages',
        sourceHandle: row.handle,
        handles: (await store.data.handlesOfPage?.(row.id, languages.locales)) ?? {},
      };
    }

    /**
     * An article, whose address carries TWO handles (**B61-004**).
     *
     * `match.parentHandle` is the blog and stays on its source handle in every
     * language, because a blog offers only `title` for translation and so has
     * no translated address to move to. That is the dual-handle decision, and
     * it is what makes the base path a per-record string: the French address
     * of this post is `/fr-ca/blogs/news/prendre-soin-du-lin`, not
     * `/fr-ca/blogs/nouvelles/…`.
     */
    if (match.pageType === 'article' && match.parentHandle) {
      /**
       * The blog this URL names, by EITHER of its handles (**B62-004**).
       *
       * Undecorated, because what the post lookup and the alternates both need
       * is its SOURCE handle — the decorated row would carry this language's.
       */
      const blog =
        (await store.data.blogByHandle(match.parentHandle)) ??
        (await store.data.blogByTranslatedHandle?.(match.parentHandle, [locale])) ??
        null;
      if (!blog) return null;

      const row =
        (await store.data.articleByHandle(blog.handle, match.handle)) ??
        (await store.data.articleByTranslatedHandle?.(blog.handle, match.handle, [locale])) ??
        null;
      if (!row) return null;

      /**
       * Two independent segments, each falling back to its own source handle.
       * That is what makes all four combinations addressable and what decides
       * which single one of them is canonical in each language.
       */
      const blogHandles = (await store.data.handlesOfBlog?.(blog.id, languages.locales)) ?? {};

      return {
        basePathIn: (alternate) => `/blogs/${blogHandles[alternate] ?? blog.handle}`,
        sourceHandle: row.handle,
        handles: (await store.data.handlesOfArticle?.(row.id, languages.locales)) ?? {},
      };
    }

    /** An entry: its type has one address, and it one handle per language. */
    if (match.pageType === 'metaobject') {
      const type = await store.data.contentTypeAt(match.parentHandle ?? '');
      const row =
        type &&
        ((await store.data.entryAt(type.id, match.handle)) ??
          (await store.data.entryByTranslatedHandle?.(type.id, match.handle, [locale])) ??
          null);
      if (!type || !row) return null;
      return {
        basePathIn: () => contentTypePath(match.parentHandle ?? ''),
        sourceHandle: row.handle,
        handles: row.translatable ? ((await store.data.handlesOfEntry?.(row.id, languages.locales)) ?? {}) : {},
      };
    }

    /**
     * A blog's own index page (**B62-004**).
     *
     * The last entity in the rollout. Its handle is also the first segment of
     * every post address underneath it, which is why a rename fans out on the
     * writing side — but the index itself is an ordinary one-handle address.
     */
    if (match.pageType === 'blog') {
      const row =
        (await store.data.blogByHandle(match.handle)) ??
        (await store.data.blogByTranslatedHandle?.(match.handle, [locale])) ??
        null;
      if (!row) return null;

      return {
        basePathIn: () => '/blogs',
        sourceHandle: row.handle,
        handles: (await store.data.handlesOfBlog?.(row.id, languages.locales)) ?? {},
      };
    }

    return null;
  }

  /**
   * The theme's own wording, read once per version AND LANGUAGE.
   *
   * Cached because a locale file is hundreds of keys and re-reading and
   * re-flattening it per request would be real work for a value that cannot
   * change without the version changing. Keyed by version reference for that
   * reason — a publish produces a new one, so the cache cannot go stale.
   *
   * The key gained the locale with **B52-005**: the theme ships `en.default.json`
   * beside `fr.json`, and one cache entry per version would have served the
   * first language asked for to every other. `localeFileFor` already chose a
   * file by locale and was always handed the literal `'en'`.
   *
   * A theme with no locale files renders with none, which is how the storefront
   * behaved before this existed. Refusing to serve a page over a missing
   * translation file would be worse than the missing translations.
   */
  private async translationsFor(
    store: ResolvedStore,
    locale = 'en',
  ): Promise<Record<string, string>> {
    const key = `${store.themeVersion ?? store.storeId}::${locale}`;
    const cached = store.preview ? undefined : this.translations.get(key);
    if (cached) return cached;

    let loaded: Record<string, string> = {};
    try {
      const file = localeFileFor(await store.theme.list('locales'), locale);
      if (file) {
        const contents = await store.theme.read(`locales/${file}`);
        if (contents) loaded = flattenTranslations(readThemeJson(contents));
      }
    } catch {
      // Malformed JSON in one locale file must not take the storefront down.
      // The page renders with `translation missing`, which says what is wrong.
      loaded = {};
    }

    if (!store.preview) this.translations.set(key, loaded);
    return loaded;
  }

  /**
   * The theme's settings, read once per version.
   *
   * Cached for the same reason as the translations and keyed the same way: the
   * file cannot change without the version changing, so a publish invalidates
   * it by producing a new key.
   */
  private async settingsFor(store: ResolvedStore): Promise<Record<string, unknown>> {
    const key = store.themeVersion ?? store.storeId;
    const cached = store.preview ? undefined : this.settings.get(key);
    if (cached) return cached;

    let loaded: Record<string, unknown> = {};
    try {
      const contents = await store.theme.read('config/settings_data.json');
      if (contents) {
        loaded = resolveLinkSettings(
          resolveColorSettings(resolveThemeSettings(readThemeJson(contents))),
          this.options.linkSchemes ?? [],
        );
      }
    } catch {
      // A settings file a merchant has broken costs them their colours, not
      // their storefront: the theme's own defaults are still a page.
      loaded = {};
    }

    if (!store.preview) this.settings.set(key, loaded);
    return loaded;
  }

  /**
   * The search and sharing tags this theme did not write itself.
   *
   * Only for pages meant to be found: a cart, a search result and a 404 are
   * addresses nobody should index or share.
   */
  private withHead(
    html: string,
    page: {
      readonly found: boolean;
      readonly match: RouteMatch;
      readonly scope: Record<string, unknown>;
      readonly canonicalUrl: string;
      readonly shop: { readonly name: string; readonly domain: string };
      readonly prefix: string;
      readonly locale: string;
    },
  ): string {
    const { match, scope, canonicalUrl, shop, prefix, locale } = page;
    if (!page.found || ['404', 'search', 'cart', 'password'].includes(match.pageType)) return html;

    const seo = ((scope as Record<symbol, unknown>)[SEO_FACTS] ?? {}) as SeoFacts;
    const title = String(scope.page_title ?? shop.name);
    const description = String(scope.page_description ?? '');
    const home = `https://${shop.domain}${prefix}/`;
    const crumbs = [{ name: shop.name, url: home }];
    const structuredData: Record<string, unknown>[] = [];

    if (match.pageType === 'article' && seo.article) {
      const article = seo.article;
      if (seo.blog) crumbs.push(seo.blog);
      crumbs.push({ name: article.title, url: canonicalUrl });
      structuredData.push(
        articleJsonLd({
          title: article.title,
          url: canonicalUrl,
          description,
          author: article.author,
          image: seo.image ?? null,
          publishedAt: article.publishedAt,
          updatedAt: article.updatedAt,
          publisher: shop.name,
          locale,
        }),
      );
    } else if (match.pageType === 'blog' && seo.blog) {
      crumbs.push(seo.blog);
      structuredData.push(blogJsonLd({ title: seo.blog.name, url: seo.blog.url, description }));
    } else if (match.pageType === 'metaobject' && seo.entry && seo.list) {
      crumbs.push(seo.list, { name: seo.entry.name, url: canonicalUrl });
      structuredData.push(entryJsonLd({ ...seo.entry, url: canonicalUrl, description, image: seo.image ?? null, locale }));
    } else if (match.pageType === 'metaobject-list' && seo.list) {
      crumbs.push(seo.list);
      structuredData.push(webPageJsonLd({ title: seo.list.name, url: canonicalUrl, description }));
    } else if (match.pageType === 'page') {
      crumbs.push({ name: title, url: canonicalUrl });
      structuredData.push(webPageJsonLd({ title, url: canonicalUrl, description }));
    }
    if (crumbs.length > 1) structuredData.push(breadcrumbJsonLd(crumbs));

    return withHeadFallbacks(html, {
      title,
      description,
      canonical: canonicalUrl,
      shopName: shop.name,
      image: seo.image ?? null,
      openGraphType: match.pageType === 'article' ? 'article' : 'website',
      publishedAt: seo.article?.publishedAt ?? null,
      updatedAt: seo.article?.updatedAt ?? null,
      noIndex: scope.page_noindex === true,
      noFollow: scope.page_nofollow === true,
      feed: feedOf(seo.blog ?? seo.list),
      structuredData,
    });
  }

  /** The drops a given page type needs, and whether its record exists. */
  private async scopeFor(
    store: ResolvedStore,
    match: RouteMatch,
    drops: ReturnType<typeof createDropContext>,
    budget: ReturnType<typeof createLookupBudget>,
    shop: Awaited<ReturnType<StorefrontData['shop']>>,
    input: StorefrontRequestInput,
    access: ReturnType<typeof readableParams>,
    view?: CollectionView,
    personal: PersonalData = neverPersonal(),
    /**
     * Which language this page is in, and what else the store publishes
     * (**B52-005**).
     *
     * Defaulted so the callers that render a section rather than a page — the
     * recommendations and suggestion endpoints — keep the behaviour they had:
     * the store's own language and no prefix.
     */
    localeState: { locale: string; prefix: string; languages: StoreLanguages | null } = {
      locale: '',
      prefix: '',
      languages: null,
    },
  ): Promise<{ scope: Record<string, unknown>; found: boolean; suffix?: string | null; contentType?: string }> {
    const data = store.data;
    const activeLocale = localeState.locale === '' ? 'en' : localeState.locale;

    /**
     * The page number comes from the URL, once, and everything uses this value.
     *
     * `paginate` and `request.page` disagreeing would show page three's
     * products under page two's pagination controls.
     *
     * Read through `access.params` rather than from the query string directly,
     * and that is not a stylistic choice: the proxy is what RECORDS which
     * parameters a render depended on, and the page cache keys on exactly that
     * list. Reading the query directly meant `page` was never recorded, so
     * `?page=2` was served the cached copy of page one — the precise bug the
     * read-key design exists to prevent, reintroduced by going around it.
     */
    const requested = Number(access.params.page ?? 1);
    const page = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : 1;

    const base: Record<string | symbol, unknown> = {
      shop: shopDrop(shop, drops),
      /**
       * The merchant's theme configuration, from the theme's own file.
       *
       * Read here rather than through `StorefrontData` because it lives in the
       * THEME, not in the database — `data.settings()` returned an empty object
       * and said the theme source reads it, which nothing did. A store-level
       * override belongs in that port when there is one; there is not yet.
       */
      settings: withoutUnavailableLinks(await this.settingsFor(store), surfaceOf(store)),
      template: templateDrop({ name: match.pageType }, drops),
      request: requestDrop(
        {
          path: input.path,
          // One of the store's own, for every reader of a kept page.
          host: shop.domain,
          origin: `https://${shop.domain}`,
          pageType: match.pageType,
          // The language this page is being read in (**B52-005**), which is
          // what a theme echoes into `<html lang>`.
          locale: activeLocale,
          currency: shop.currency,
          designMode: input.designMode ?? false,
          // Only when a theme asks, because it is then a page for this address alone.
          get queryString() {
            return access.query();
          },
          params: access.params,
          page,
        },
        drops,
      ),
      /**
       * By-handle lookup, so a theme can render a product named by a query
       * parameter. Published-only and budgeted — see `domain/drops/lookup.ts`.
       */
      /**
       * The document title, which the layout reads directly.
       *
       * Defaulted to the shop name and overridden per page below. Without it
       * every page rendered with an empty `<title>` — invisible in a browser
       * tab and the single most important line a search result shows.
       */
      page_title: shop.name,
      /**
       * The canonical URL, as a global the theme reads.
       *
       * Themes write `<link rel="canonical" href="{{ canonical_url }}">`
       * themselves. Leaving it unset rendered `href=""` on every page — a
       * canonical pointing nowhere, which is worse than omitting the tag.
       *
       * **In this page's own language** (**B52-005**). The first version of
       * that change prefixed the handler's own `canonicalUrl` variable — which
       * feeds `content_for_header`, and this platform deliberately emits no
       * canonical there because the theme does. So the French page carried the
       * ENGLISH canonical: correct-looking code, one shape written and another
       * read, found by reading the rendered head rather than the diff.
       */
      canonical_url: asSent(`https://${shop.domain}${localeState.prefix}${canonicalPath(match)}${pageSuffixFor(match, page)}`),
      /**
       * Empty here and filled per page below, the same shape `page_title` has.
       *
       * The home page and the blog index keep it empty on purpose: neither has
       * a description of its own, and the theme's `default: shop.description |
       * default: shop.name` chain is the right answer for them. Inventing one
       * would put a sentence nobody wrote into a search result.
       */
      page_description: '',
      /**
       * Where things live, which themes never hardcode.
       *
       * Absent, every `{{ routes.cart_url }}` rendered empty — and the theme
       * puts them into a JavaScript config on every page, so its scripts were
       * fetching `''`, which is the current page.
       *
       * Every path hangs off the language this page is being read in
       * (**B52-005**). `routes.root` has existed since the drop was written,
       * documented for exactly this, and was never set — so a French page's
       * cart, search and collection links all pointed back into English.
       */
      routes: routesDrop(
        { root: localeState.prefix, missing: missingFrom(surfaceOf(store)) },
        drops,
      ),
      /**
       * The language picker's own data (**B52-005**).
       *
       * `localization` has existed since the drops were written and was never
       * put in scope, so the reference theme's switcher — which renders only
       * when `localization.available_languages.size > 1` — was invisible on
       * every store on this platform. It carries the merchant's real list now,
       * and the form it posts is handled at `/localization`.
       */
      localization: localizationDrop(
        {
          country: { isoCode: 'US', name: 'United States' },
          language: languageRowFor(activeLocale, activeLocale),
          availableLanguages: (localeState.languages?.locales ?? [activeLocale]).map((entry) =>
            languageRowFor(entry, activeLocale),
          ),
        },
        drops,
      ),
      /**
       * The list this visitor has been building, on EVERY page.
       *
       * The header renders `cart.item_count` everywhere, so a cart that only
       * existed on `/cart` would be a badge reading zero on every other page.
       */
      /**
       * An absent implementation means an empty cart, not a broken page.
       *
       * The same rule the drops follow for every other loader: the theme
       * editor and the tests render without a full data source behind them,
       * and a header that throws takes the whole page with it.
       */
      cart: await (async () => {
        /**
         * Whether this cart is THIS visitor's, or the empty one anybody gets.
         *
         * An absent token means `draftRequest` answers `{ items: [] }` without
         * reading a row, so the badge renders zero — the correct zero for every
         * visitor who arrives without the cookie. Marking that `shared` is what
         * lets the page be cached at all (**B82-022**); marking it when a
         * cookie IS present would be the worst bug this platform could ship.
         */
        const token = surfaceOf(store).cart ? requestTokenFrom(input.cookies) : null;
        return personal.watch(
          cartDrop(
            (await data.draftRequest?.(token)) ?? {
              items: [],
              currency: shop.currency,
            },
            drops,
          ),
          token === null,
        );
      })(),
      /**
       * Asked: no.
       *
       * An answer rather than an absence — see `drops/recommendations.ts`.
       */
      recommendations: recommendationsDrop(NOT_PERFORMED, drops),
      /**
       * Typed: nothing yet.
       *
       * The header renders the search dropdown's shell on every page, and the
       * section counts `resources.products.size` before anyone has typed.
       */
      predictive_search: predictiveSearchDrop(NO_SEARCH, drops),
      /**
       * The page number, as a GLOBAL and not only inside `request`.
       *
       * Themes compare it directly — the reference theme's `<title>` is guarded
       * by `{% if current_page != 1 %}` — and an undefined value is not equal
       * to 1, so the guard passed on every page and every title on the site
       * read "Demo Store – Page {{ page }}". A missing global does not error in
       * Liquid; it quietly makes a condition true.
       */
      current_page: page,
      /**
       * The tags a collection is being filtered by.
       *
       * Null, NOT an empty array. An empty array is TRUTHY in Liquid, so `[]`
       * made `{% if current_tags %}` pass and every title on the site gained a
       * trailing `Tagged ""`. Null is how a theme is told there are none — and
       * it is what the reference product supplies. Tag filtering itself is not
       * built yet.
       */
      current_tags: null,
      /** Content by handle, so any page can list posts or quote a page. */
      blogs: contentLookup(
        { kind: 'blog', load: named(data, 'blog', data.blogByHandle), factory: blogDrop, budget },
        drops,
      ),
      pages: contentLookup(
        { kind: 'page', load: named(data, 'page', data.pageByHandle), factory: pageDrop, budget },
        drops,
      ),
      articles: contentLookup(
        {
          kind: 'article',
          load: named(data, 'article', async (key) => {
            const [blog, post] = key.split('/');
            return blog && post ? data.articleByHandle(blog, post) : null;
          }),
          factory: articleDrop,
          budget,
        },
        drops,
      ),
      metaobjects: metaobjectsDrop(budget, drops),
      [SETTING_RECORDS]: new SettingRecords(data, drops, activeLocale, store.storeId),
      linklists: linklistsScope(
        // A menu names the posts and pages it leads to.
        (store.closed
          ? null
          : await this.options.linklists?.(canonicalPath(match), {
              locale: activeLocale,
              defaultLocale: localeState.languages?.defaultLocale ?? activeLocale,
            }, this.leadsSomewhere(store, shop.domain, localeState.languages ?? { locales: [activeLocale], defaultLocale: activeLocale }))) ?? [],
        drops,
      ),
      all_products: lookupDrop(
        {
          load: (handle) => syncOf(data.productByHandle(handle)),
          factory: productDrop,
          budget,
          publishedOnly: true,
        },
        drops,
      ),
    };

    /**
     * The merchant's own SEO fields, merged over what the record implies.
     *
     * **B40-007.** Per FIELD, not wholesale: somebody who set a title and left
     * the description blank must get their title and the derived description.
     * Taking the row as a unit would silently blank the half they did not fill.
     *
     * `noIndex` reaches the theme as `page_noindex` rather than being acted on
     * here, because the layout is what writes the robots meta and a platform
     * that injected its own would be a second source of a tag the theme
     * already owns.
     */
    const preferences =
      (await this.options.preferencesFor?.(store.storeId)) ?? NO_PREFERENCES;
    // A theme's own sharing snippet reads this, and falls back to nothing.
    base[SEO_FACTS] = { image: preferences.socialImage?.url ?? null };

    const withSeo = async (
      table: SeoOwnerTable,
      ownerId: string,
      derived: { title: string; description: string },
    ) => {
      const seo = (await data.seoFor?.(table, ownerId)) ?? EMPTY_SEO;
      return {
        page_title: seo.title ?? derived.title,
        page_description: seo.description ?? derived.description,
        ...(seo.canonicalUrl ? { canonical_url: seo.canonicalUrl } : {}),
        page_noindex: seo.noIndex,
        page_nofollow: seo.noFollow,
        [SEO_FACTS]: {
          image: seo.ogImageUrl ?? preferences.socialImage?.url ?? null,
          chosenImage: seo.ogImageUrl,
        } satisfies SeoFacts,
      };
    };

    /** The blog a page belongs to, as a breadcrumb and a feed name it. */
    const blogCrumb = (blog: { title: string; handle: string }) => ({
      name: blog.title,
      url: `https://${shop.domain}${localeState.prefix}${asSent(`/blogs/${blog.handle}`)}`,
    });

    const listCrumb = (type: ContentTypeRow) => ({
      name: listTitleOf(type),
      url: `https://${shop.domain}${localeState.prefix}${asSent(contentTypePath(type.settings.address ?? ''))}`,
    });

    switch (match.pageType) {
      case 'product': {
        const row = await data.productByHandle(match.handle ?? '');
        if (!row) return { scope: base, found: false };
        return {
          scope: {
            ...base,
            product: productDrop(row, drops),
            ...(await withSeo('products', row.id, {
              title: row.title,
              description: metaDescriptionFrom(row.description),
            })),
          },
          found: true,
        };
      }
      /**
       * The search results page.
       *
       * There was no branch here at all, so `/search?q=…` rendered its layout
       * with no `search` object and showed nothing — a 200 that looked like a
       * shop with an empty catalogue. The drop had existed the whole time.
       */
      case 'search': {
        const terms = normaliseSearchTerms(new URLSearchParams(input.query).get('q'));
        const results = terms === ''
          ? { products: [], collections: [], pages: [], articles: [], queries: [] }
          : await data.search(terms, 50);

        /**
         * One list, in the order a shopper expects to find things.
         *
         * Products first because that is what a shop is for; pages and
         * articles after, where somebody searching "returns" will still find
         * the policy.
         */
        const found = [
          ...results.products.map((row) => productDrop(row, drops)),
          ...pagesFound(results).map((row) => pageDrop(row, drops)),
          ...results.articles.map((row) => articleDrop(row, drops)),
        ];

        return {
          scope: {
            ...base,
            page_title: terms === ''
              ? shopperMessage(activeLocale, 'storefront.search.title')
              : shopperMessage(activeLocale, 'storefront.search.titleFor', { terms }),
            search: searchDrop(
              {
                terms,
                // Asked, as distinct from asked and found nothing — the same
                // distinction the recommendations and predictive search drops
                // turn on.
                performed: terms !== '',
                resultsCount: found.length,
                results: found,
                // The same ordering controls a collection has; the theme
                // renders one snippet for both.
                get currentSort() {
                  return view?.sort() ?? DEFAULT_SORT;
                },
              },
              drops,
            ),
            paginate: paginateDrop(
              { currentPage: page, currentOffset: 0, items: found.length, pageSize: 24, basePath: input.path },
              drops,
            ),
          },
          found: true,
        };
      }

      case 'collection': {
        const row = await data.collectionByHandle(match.handle ?? '');
        if (!row) return { scope: base, found: false };
        /**
         * Named before anything reads a loader, so the filters apply to THIS
         * collection and to no other one the page happens to render.
         */
        if (view) view.collectionId = row.id;
        const collection = collectionDrop(row, drops);
        /**
         * Awaited here rather than left for the drop to await.
         *
         * The loaders are promises behind a synchronous signature, which is
         * what makes drops lazy — but a promise handed to a drop that the theme
         * never reads is a promise nobody ever awaits, and a rejected one of
         * those takes the whole process down rather than failing this request.
         * That is not theoretical: this exact line crashed the API for every
         * tenant when the query underneath it was wrong.
         *
         * A collection page counts its products to draw pagination, so nothing
         * is lost by asking now.
         */
        const items = await data.productCountOfCollection(row.id, view?.criteria);
        return {
          scope: {
            ...base,
            ...(await withSeo('collections', row.id, {
              title: row.title,
              description: metaDescriptionFrom(row.description),
            })),
            collection,
            paginate: paginateDrop(
              { currentPage: page, currentOffset: 0, items, pageSize: 24, basePath: input.path },
              drops,
            ),
          },
          found: true,
        };
      }
      /**
       * The collections directory.
       *
       * It had no case at all, so `collections` was never in scope and the page
       * rendered its heading over an empty grid — a 200 with nothing on it, on
       * a URL every theme links to from its navigation.
       *
       * Bounded, not paginated: a theme renders this as one directory grid, and
       * the cap is what stops a store with ten thousand collections turning one
       * page into an unbounded query.
       */
      case 'list-collections': {
        const rows = await data.allCollections(LIST_COLLECTIONS_LIMIT);
        return {
          scope: {
            ...base,
            page_title: 'Collections',
            collections: rows.map((row) => collectionDrop(row, drops)),
          },
          found: true,
        };
      }
      case 'page': {
        /**
         * A policy is loaded as a page, because that is what a theme renders
         * it with — see the router. The `policy` object exists separately for
         * `shop.refund_policy`; this is the page a shopper lands on.
         */
        const row =
          match.parentHandle === 'policies'
            ? await policyAsPage(data, match.handle ?? '')
            : await data.pageByHandle(match.handle ?? '');
        if (!row) return { scope: base, found: false };
        return {
          suffix: row.templateSuffix ?? null,
          scope: {
            ...base,
            page: pageDrop(row, drops),
            ...(await withSeo('pages', row.id, {
              title: row.title,
              description: metaDescriptionFrom(row.body),
            })),
          },
          found: true,
        };
      }
      case 'index':
        return {
          scope: {
            ...base,
            page_title: preferences.homeTitle ?? shop.name,
            page_description: preferences.homeDescription ?? '',
          },
          found: true,
        };
      case 'blog': {
        const row = await data.blogByHandle(match.handle ?? '');
        if (!row) return { scope: base, found: false };

        /**
         * A tag nobody has used here is a page that does not exist. Answering
         * it with an empty list would let any word typed after `/tagged/` be
         * indexed as a page of this shop.
         */
        const tags = match.tags ? tagsNamed(match.tags, await data.tagsOfBlog(row.id)) : null;
        if (match.tags && !tags) return { scope: base, found: false };

        const seo = await withSeo('blogs', row.id, {
          title: row.title,
          // A blog has no text of its own to take one from.
          description: shopperMessage(activeLocale, 'storefront.blog.description', { blog: row.title, shop: shop.name }),
        });
        return {
          suffix: row.templateSuffix ?? null,
          scope: {
            ...base,
            blog: blogDrop({ ...row, currentTags: tags }, drops),
            current_tags: tags,
            ...seo,
            [SEO_FACTS]: { ...(seo[SEO_FACTS] as SeoFacts), blog: blogCrumb(row) },
          },
          found: true,
        };
      }
      case 'metaobject': {
        const type = await data.contentTypeAt(match.parentHandle ?? '');
        const entry = type && (await data.entryAt(type.id, match.handle ?? ''));
        if (!type || !entry) return { scope: base, found: false };

        const [listing, image, asPage] = await Promise.all([
          withSeo('metaobject_entries', entry.id, entryListing(type, entry)),
          entryImage(type, entry, data),
          this.drawnAsPage(store, match, type.type, entry.templateSuffix),
        ]);
        const facts = listing[SEO_FACTS] as SeoFacts;
        return {
          suffix: entry.templateSuffix,
          contentType: type.type,
          scope: {
            ...base,
            metaobject: entryPageDrop(entry, drops),
            content_type: contentTypeDrop(type, drops),
            ...(asPage ? { page: pageDrop(await entryPage(type, entry, data, { prefix: localeState.prefix, locale: activeLocale, timeZone: shop.timeZone ?? 'UTC' }), drops) } : {}),
            ...listing,
            [SEO_FACTS]: {
              image: facts.chosenImage ?? absoluteUrl(image?.src, shop.domain) ?? facts.image,
              list: listCrumb(type),
              entry: {
                type: type.type,
                name: entry.name,
                fields: entry.fields,
                publishedAt: isoDate(entry.publishedAt),
                updatedAt: isoDate(entry.updatedAt),
                timeZone: shop.timeZone ?? 'UTC',
              },
            } satisfies SeoFacts,
          },
          found: true,
        };
      }
      case 'metaobject-list': {
        const type = await data.contentTypeAt(match.handle ?? '');
        if (!type) return { scope: base, found: false };

        const suffix = type.settings.listTemplateSuffix;
        const asPage = await this.drawnAsPage(store, match, type.type, suffix);
        const wanted = { order: type.settings.order, limit: ENTRIES_PER_PAGE, offset: (Math.min(page, 1_000_000) - 1) * ENTRIES_PER_PAGE };
        // A theme's own list template reads the page itself.
        const { entries, total } = asPage ? await data.entriesOf(type.id, wanted) : { entries: [], total: 0 };

        const seo = await withSeo('metaobject_definitions', type.id, { title: listTitleOf(type), description: '' });
        return {
          suffix,
          contentType: type.type,
          scope: {
            ...base,
            content_type: contentTypeDrop(type, drops),
            ...(asPage
              ? {
                  page: pageDrop(
                    listPage(type, { entries, page, pages: Math.ceil(total / ENTRIES_PER_PAGE) }, localeState.prefix, {
                      previous: shopperMessage(activeLocale, 'storefront.list.previous'),
                      next: shopperMessage(activeLocale, 'storefront.list.next'),
                      first: shopperMessage(activeLocale, 'storefront.list.first'),
                      empty: shopperMessage(activeLocale, 'storefront.list.empty'),
                      nothing: shopperMessage(activeLocale, 'storefront.list.nothing'),
                    }),
                    drops,
                  ),
                }
              : {}),
            ...seo,
            [SEO_FACTS]: { ...(seo[SEO_FACTS] as SeoFacts), list: listCrumb(type) },
            ...(asPage ? { [LIST_REACHED]: page <= Math.max(1, Math.ceil(total / ENTRIES_PER_PAGE)) } : {}),
          },
          found: true,
        };
      }
      case 'article': {
        const row = await data.articleByHandle(match.parentHandle ?? '', match.handle ?? '');
        if (!row) return { scope: base, found: false };

        /**
         * The blog is in scope beside the article, carrying which post is
         * being read.
         *
         * Themes render "previous / next post" from `blog.next_article`, which
         * is asked OF the blog — so the blog has to be told which post the page
         * is about; it has no other way to know.
         */
        const blog = await data.blogByHandle(match.parentHandle ?? '');
        const seo = await withSeo('blog_posts', row.id, {
          title: row.title,
          description: metaDescriptionFrom(row.excerpt, row.body),
        });
        const facts = seo[SEO_FACTS] as SeoFacts;

        return {
          suffix: row.templateSuffix ?? null,
          scope: {
            ...base,
            article: articleDrop(row, drops),
            ...(blog ? { blog: blogDrop({ ...blog, currentArticleId: row.id }, drops) } : {}),
            /**
             * The excerpt an author wrote for the purpose, then the body it
             * summarises. Never both — a description is one sentence, and
             * concatenating them produces neither. A merchant's own SEO
             * description wins over either.
             */
            ...seo,
            [SEO_FACTS]: {
              // The post's own picture before the shop's general one, and
              // whatever the merchant chose for this listing before either.
              image: facts.chosenImage ?? absoluteUrl(row.image?.src, shop.domain) ?? facts.image,
              article: {
                title: row.title,
                author: row.author ?? null,
                publishedAt: isoDate(row.publishedAt),
                updatedAt: isoDate(row.updatedAt ?? row.publishedAt),
              },
              blog: blog ? blogCrumb(blog) : null,
            } satisfies SeoFacts,
          },
          found: true,
        };
      }
      case '404':
        return { scope: base, found: false };
      default:
        return { scope: base, found: true };
    }
  }

  /** Whether this theme has no template for entries, and draws them as pages. */
  private async drawnAsPage(
    store: ResolvedStore,
    match: RouteMatch,
    type: string,
    suffix: string | null,
  ): Promise<boolean> {
    const { path } = resolveTemplate(
      { pageType: match.pageType, suffix: store.preview?.suffix ?? suffix, type },
      await store.theme.manifest(),
    );
    return path?.startsWith('templates/page.') ?? false;
  }

  /**
   * One of the theme's files, as bytes.
   *
   * Read through `readBytes` rather than `read`: a PNG decoded as UTF-8 has
   * every invalid byte sequence replaced, so what reaches the browser is not
   * what is on disk. A source that cannot do that serves nothing rather than
   * serving something corrupt.
   */
  private async asset(
    store: ResolvedStore,
    themePath: string,
    versioned = false,
  ): Promise<StorefrontResponse> {
    const source = store.theme;
    if (!source.readBytes) {
      return text(404, 'Not found');
    }

    let bytes: Buffer | null;
    try {
      bytes = await source.readBytes(themePath);
    } catch {
      // `confinePath` throws for a name that is not a theme path. A request for
      // one is a 404 rather than a 500: it is a URL that does not exist here.
      return text(404, 'Not found');
    }

    if (bytes === null) return text(404, 'Not found');

    const decided = assetResponseFor(themePath, versioned);
    // A photograph or a film packed with a theme says where it was taken like any other.
    // A film is sent as a download, so its type is asked of its name.
    const film = /\.(mp4|m4v|mov)$/i.exec(themePath)?.[1]?.toLowerCase();
    const type = film ? (film === 'mov' ? 'video/quicktime' : 'video/mp4') : decided.contentType;
    let body: Buffer;
    try {
      body = /^(?:image|video)\//.test(type) ? withoutPrivateParts(type, bytes).body : bytes;
    } catch (error) {
      // The server could not do it now. Not sent as it is, and not kept anywhere.
      console.error(`[storefront] ${themePath} could not be cleaned now`, error);
      return text(503, 'Try again in a moment.', { 'cache-control': 'no-store', 'retry-after': '5' });
    }

    return {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'content-type': decided.contentType,
        'cache-control': decided.cacheControl,
        ...(decided.inline
          ? {}
          : { 'content-disposition': 'attachment' }),
      },
      body,
      // Cached by the URL alone: an asset does not vary on anything, and its
      // path is the whole of its identity.
      cacheKey: themePath,
    };
  }

  /**
   * Products worth showing beside another one, as rendered markup.
   *
   * HTML rather than JSON because that is what the theme asks for: its script
   * fetches this, parses the response as a document and lifts one element out
   * of it. Returning JSON would mean every theme rewriting its own carousel.
   *
   * The section is named by the CALLER, which is the interesting part — a theme
   * decides which of its own sections renders the answer, so the platform never
   * needs to know what a recommendation looks like.
   */
  private async recommendations(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    /**
     * The language the page this section is injected into is being read in
     * (**B54-005**).
     *
     * A theme fetches `/fr-ca/recommendations/products` because
     * `routes.predictive_search_url` and its neighbours carry the prefix — and
     * this endpoint rendered its product cards in the store's own language
     * regardless, so a French product page grew an English "You may also like".
     */
    route?: LocaleRoute,
  ): Promise<StorefrontResponse> {
    const query = new URLSearchParams(input.query);
    const productId = (query.get('product_id') ?? '').trim();
    const sectionId = (query.get('section_id') ?? '').trim();

    if (productId === '' || sectionId === '') {
      return this.said(store, route?.locale ?? '', 422, 'storefront.error.productAndSectionRequired');
    }

    const elsewhere = await this.elsewhere(store, { kind: 'recommendations', input, path: input.path, route });
    if (elsewhere) return elsewhere;

    const shop = await store.data.shop();
    const limit = normaliseLimit(query.get('limit'));
    const intent = normaliseIntent(query.get('intent'));

    const languages = languagesOf(shop);
    const locale = route?.locale && route.locale !== '' ? route.locale : languages.defaultLocale;
    const data = translatedData(store.data, locale, languages.defaultLocale);

    const products = await data.recommendedProducts(productId, limit);

    const drops = createDropContext({
      onMissingProperty: DROP_AUDIT,
      shopName: shop.name,
      propertyAliases: this.options.propertyAliases,
      currency: shop.currency,
      timeZone: shop.timeZone,
      locale,
      baseUrl: `https://${shop.domain}`,
      // The cards link somewhere: without the prefix every recommendation on a
      // French page walks the shopper back into English.
      rootPath: route?.prefix ?? '',
      load: loadersFor(data),
    });

    const engineContext: RenderContext = defaultContext({
      currency: shop.currency as never,
      locale,
      timeZone: shop.timeZone,
      ...OWN_FILES,
      assetVersion: store.preview?.assetVersion ?? store.themeVersion ?? undefined,
      rootPath: route?.prefix ?? '',
      translations: await this.translationsFor(store, locale),
    });

    const scope: Record<string, unknown> = {
      shop: shopDrop(shop, drops),
      settings: withoutUnavailableLinks(await this.settingsFor(store), surfaceOf(store)),
      routes: routesDrop({ missing: missingFrom(surfaceOf(store)) }, drops),
      /**
       * `performed: true` is the whole point of the request.
       *
       * The same theme template renders on the product page, where nobody has
       * asked, and here, where somebody has. Without this it cannot tell an
       * unasked question from an empty answer.
       */
      recommendations: recommendationsDrop({ performed: true, intent, products }, drops),
    };

    const engine = createThemeEngine(engineContext, {
      source: withOwnScripts(store.theme),
      globals: scope,
    });
    const renderer = new PageRenderer(engine, store.theme, {
      explainFailures: this.options.explainFailures ?? false,
      linkSchemes: this.options.linkSchemes ?? [],
      surface: surfaceOf(store),
      watch: this.options.renderWatch,
      foreignWrapper: (await this.foreignNames(store)).wrapper,
    });

    const { html, found } = await renderer.renderSectionAlone(sectionId, scope);
    if (!found) return this.said(store, route?.locale ?? '', 404, 'storefront.error.noSuchSection');

    return {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'content-type': 'text/html; charset=utf-8',
        // Recommendations follow the catalogue, so they are cached briefly and
        // revalidated rather than held for the page's lifetime.
        'cache-control': 'public, max-age=60, must-revalidate',
      },
      body: await this.partHeld(store, input, withWholeAddresses(html, `https://${shop.domain}`)),
      // Keyed by everything that changes the answer.
      cacheKey: `/recommendations/products?p=${productId}&s=${sectionId}&l=${limit}&i=${intent}`,
    };
  }

  /**
   * A section rendered for one variant, for the pickup-availability fetch.
   *
   * Shares its shape with the recommendations endpoint: the theme names one of
   * its OWN sections and receives that section's markup, so the platform never
   * has to know what pickup availability should look like.
   */
  private async variantSection(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    variantId: string,
    /** The language of the page this fragment goes back into (**B54-005**). */
    route?: LocaleRoute,
  ): Promise<StorefrontResponse> {
    const sectionId = (new URLSearchParams(input.query).get('section_id') ?? '').trim();
    if (sectionId === '') return this.said(store, route?.locale ?? '', 422, 'storefront.error.sectionIdRequired');

    const elsewhere = await this.elsewhere(store, { kind: 'variant', input, path: input.path, route, variantId });
    if (elsewhere) return elsewhere;

    const shop = await store.data.shop();
    const languages = languagesOf(shop);
    const locale = route?.locale && route.locale !== '' ? route.locale : languages.defaultLocale;
    const data = translatedData(store.data, locale, languages.defaultLocale);

    const drops = createDropContext({
      onMissingProperty: DROP_AUDIT,
      shopName: shop.name,
      propertyAliases: this.options.propertyAliases,
      currency: shop.currency,
      timeZone: shop.timeZone,
      locale,
      baseUrl: `https://${shop.domain}`,
      rootPath: route?.prefix ?? '',
      load: loadersFor(data),
    });

    const engineContext: RenderContext = defaultContext({
      currency: shop.currency as never,
      locale,
      timeZone: shop.timeZone,
      ...OWN_FILES,
      assetVersion: store.preview?.assetVersion ?? store.themeVersion ?? undefined,
      rootPath: route?.prefix ?? '',
      translations: await this.translationsFor(store, locale),
    });

    /**
     * The variant is built from its id alone.
     *
     * Everything the section reads hangs off `store_availabilities`, which is
     * loaded by id — so fetching the variant row first would be a query whose
     * only purpose was to prove the id exists. A variant that does not exist
     * has no availabilities, and the section renders nothing, which is the
     * right answer either way.
     */
    const scope: Record<string, unknown> = {
      shop: shopDrop(shop, drops),
      settings: withoutUnavailableLinks(await this.settingsFor(store), surfaceOf(store)),
      routes: routesDrop({ missing: missingFrom(surfaceOf(store)) }, drops),
      product_variant: variantDrop({ id: variantId, productId: '' }, drops),
    };

    const engine = createThemeEngine(engineContext, {
      source: withOwnScripts(store.theme),
      globals: scope,
    });
    const renderer = new PageRenderer(engine, store.theme, {
      explainFailures: this.options.explainFailures ?? false,
      linkSchemes: this.options.linkSchemes ?? [],
      surface: surfaceOf(store),
      watch: this.options.renderWatch,
      foreignWrapper: (await this.foreignNames(store)).wrapper,
    });

    const { html, found } = await renderer.renderSectionAlone(sectionId, scope);
    if (!found) return this.said(store, route?.locale ?? '', 404, 'storefront.error.noSuchSection');

    return {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'content-type': 'text/html; charset=utf-8',
        /**
         * Not cached at all.
         *
         * Stock changes with every order, and a customer told a shop has one
         * left drives there. Sixty seconds of staleness is cheap for a
         * recommendation and expensive for this.
         */
        'cache-control': 'no-store',
      },
      body: await this.partHeld(store, input, withWholeAddresses(html, `https://${shop.domain}`)),
      cacheKey: null,
    };
  }

  /**
   * Search results while the shopper is still typing, as rendered markup.
   *
   * An empty `q` is answered with an unperformed search rather than a 422: the
   * theme clears the field and re-fetches, and an error there would put a
   * failure in the dropdown for the ordinary act of deleting what you typed.
   *
   * Not cached. A search term is close to a fingerprint of the person typing
   * it, and holding thousands of one-hit entries would push the pages that are
   * actually read back out of the cache.
   */
  private async suggest(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    /**
     * The language the shopper is typing in (**B54-005**).
     *
     * A type-ahead is the fastest way to discover a shop is only half
     * translated: the page is French and every suggestion under the cursor was
     * English.
     */
    route?: LocaleRoute,
  ): Promise<StorefrontResponse> {
    const query = new URLSearchParams(input.query);
    const sectionId = (query.get('section_id') ?? '').trim();
    if (sectionId === '') return this.said(store, route?.locale ?? '', 422, 'storefront.error.sectionIdRequired');

    const terms = normaliseSearchTerms(query.get('q'));
    const elsewhere = await this.elsewhere(store, { kind: 'suggest', input, path: input.path, route });
    if (elsewhere) return elsewhere;

    const shop = await store.data.shop();
    const languages = languagesOf(shop);
    const locale = route?.locale && route.locale !== '' ? route.locale : languages.defaultLocale;
    const data = translatedData(store.data, locale, languages.defaultLocale);

    const drops = createDropContext({
      onMissingProperty: DROP_AUDIT,
      shopName: shop.name,
      propertyAliases: this.options.propertyAliases,
      currency: shop.currency,
      timeZone: shop.timeZone,
      locale,
      baseUrl: `https://${shop.domain}`,
      rootPath: route?.prefix ?? '',
      load: loadersFor(data),
    });

    const engineContext: RenderContext = defaultContext({
      currency: shop.currency as never,
      locale,
      timeZone: shop.timeZone,
      ...OWN_FILES,
      assetVersion: store.preview?.assetVersion ?? store.themeVersion ?? undefined,
      rootPath: route?.prefix ?? '',
      translations: await this.translationsFor(store, locale),
    });

    /**
     * Nothing typed is not the same as nothing found.
     *
     * `performed: false` makes the theme render its empty state — the recent
     * searches and default panel — instead of "no results for ''".
     */
    const found =
      terms === ''
        ? NO_SEARCH
        : { performed: true, terms, results: await data.search(terms, 10) };

    const scope: Record<string, unknown> = {
      shop: shopDrop(shop, drops),
      settings: withoutUnavailableLinks(await this.settingsFor(store), surfaceOf(store)),
      routes: routesDrop({ missing: missingFrom(surfaceOf(store)) }, drops),
      predictive_search: predictiveSearchDrop(found, drops),
    };

    const engine = createThemeEngine(engineContext, {
      source: withOwnScripts(store.theme),
      globals: scope,
    });
    const renderer = new PageRenderer(engine, store.theme, {
      explainFailures: this.options.explainFailures ?? false,
      linkSchemes: this.options.linkSchemes ?? [],
      surface: surfaceOf(store),
      watch: this.options.renderWatch,
      foreignWrapper: (await this.foreignNames(store)).wrapper,
    });

    const rendered = await renderer.renderSectionAlone(sectionId, scope);
    if (!rendered.found) return this.said(store, route?.locale ?? '', 404, 'storefront.error.noSuchSection');

    return {
      status: 200,
      headers: {
        ...SECURITY_HEADERS,
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      },
      body: await this.partHeld(store, input, withWholeAddresses(rendered.html, `https://${shop.domain}`)),
      // Never cached — see the note above the method.
      cacheKey: null,
    };
  }

  /**
   * Adding to, changing or emptying the draft request.
   *
   * Phase 1 sells nothing (§25), so this assembles a Request/RFQ rather than a
   * cart that leads to a checkout. Themes address it as the cart because that
   * is the object their markup already knows.
   *
   * Answers with a redirect rather than JSON. The theme's own scripts expect
   * JSON from these paths and will be given it when the endpoints are wired to
   * them; a redirect is what a plain HTML form needs, and it is the version
   * that works with JavaScript switched off — which is the one worth having
   * first, because it is the one that cannot silently stop working.
   */
  private async mutateRequest(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    path: string,
    /** The language the shopper is in, so they stay in it (**B52-005**). */
    prefix = '',
    /** And the language its refusals are worded in (**B68-006**). */
    locale = '',
  ): Promise<StorefrontResponse> {
    /**
     * A cross-site POST is refused outright.
     *
     * A browser sends `Origin` on every POST and cannot be made to lie about
     * it, so comparing it to the host this store answers on is the whole check.
     * Without it, any page anywhere could empty a shopper's list.
     */
    const origin = (input.origin ?? '').trim();
    if (origin !== '') {
      const host = normaliseHost(input.host);
      let originHost = '';
      try {
        originHost = new URL(origin).host.toLowerCase().replace(/:\d+$/, '');
      } catch {
        originHost = '';
      }
      if (originHost !== host) return this.said(store, locale, 403, 'storefront.error.crossOrigin');
    }

    const fields = input.form ?? {};
    const token = requestTokenFrom(input.cookies);
    let settled = token;

    if (path === '/cart/add') {
      const variantId = String(fields.id ?? fields.variant_id ?? '').trim();
      /**
       * A quantity that is absent OR BLANK means one.
       *
       * Only "absent" counted before, and no theme sends that: the reference
       * theme's product form carries an empty `quantity` input, so every
       * browser posts `quantity=`. That parsed to zero and every add-to-cart on
       * every themed storefront was refused with "a variant and a quantity are
       * required" — while a form containing both.
       *
       * An explicit `0` is still a refusal. Somebody who typed zero meant zero.
       */
      const requested = fields.quantity;
      const unspecified = requested === undefined || String(requested).trim() === '';
      const quantity = unspecified ? 1 : normaliseQuantity(requested);
      if (variantId === '' || quantity <= 0) {
        return this.said(store, locale, 422, 'storefront.error.cartFields');
      }
      const result = await store.data.addToRequest(token, variantId, quantity);
      /**
       * A variant this store does not have is refused, not ignored.
       *
       * The id came from a form, so it names whatever the sender chose — and
       * silently succeeding would leave a shopper looking at a list that did
       * not gain the thing they asked for.
       */
      if (!result.added) return this.said(store, locale, 422, 'storefront.error.productUnavailable');
      settled = result.token;
    } else if (path === '/cart') {
      /**
       * The cart page's own form, which every theme posts in one go.
       *
       * It carries `updates[]` once per line — POSITIONAL, so the nth value is
       * the nth line's new quantity — plus whichever button was pressed. There
       * was no route for it at all: pressing "Check Out" posted here and got
       * "That form is not one this store accepts", so a shopper could fill a
       * cart and then go nowhere with it.
       */
      const quantities = input.formLists?.['updates[]'] ?? input.formLists?.updates ?? [];
      if (quantities.length > 0 && token) {
        const draft = await store.data.draftRequest(token);
        for (const [index, line] of draft.items.entries()) {
          const wanted = quantities[index];
          // A line the form did not mention is left alone rather than removed.
          if (wanted === undefined) continue;
          const quantity = normaliseQuantity(wanted);
          if (quantity !== line.quantity) {
            await store.data.setRequestLine(token, String(line.id), quantity);
          }
        }
      }

      /**
       * "Check Out" is a different destination, not a different update. It goes
       * where a direct POST to `/checkout` goes, so there is one path into a
       * checkout rather than two that can drift.
       */
      if (fields.checkout !== undefined) {
        return this.checkoutPost(store, { ...input, path: '/checkout' });
      }
    } else if (path === '/cart/change' || path === '/cart/update') {
      const lineId = String(fields.line ?? fields.id ?? '').trim();
      if (token && lineId !== '') {
        await store.data.setRequestLine(token, lineId, normaliseQuantity(fields.quantity));
      }
    } else if (path === '/cart/submit') {
      return this.submitRequest(store, input, token, locale);
    } else if (path === '/cart/clear') {
      if (token) await store.data.clearRequest(token);
    } else {
      return this.said(store, locale, 404, 'storefront.error.noSuchEndpoint');
    }

    /**
     * Back where they were, in the language they were reading (**B52-005**).
     *
     * A French shopper adding to their cart used to land on the English cart —
     * their chosen language undone by the platform's own redirect. `return_to`
     * already carries the prefix when the theme sends one; the fallback has to
     * add it.
     */
    const back = safeReturnPath(fields.return_to, `${prefix}/cart`);

    const headers: Record<string, string> = {
      ...SECURITY_HEADERS,
      location: back,
      // Never cached: this is one visitor's list, and the response carries the
      // cookie that names it.
      'cache-control': 'no-store',
    };

    /**
     * The cookie is set only when there is a token to set.
     *
     * Re-sending it on every change would refresh its lifetime on each click,
     * which is harmless — but sending one for a visitor who has no draft at all
     * hands out an identifier for nothing.
     */
    if (settled) {
      headers['set-cookie'] = requestCookieHeader(settled, input.secure ?? false);
    }

    return { status: 303, headers, body: '', cacheKey: null };
  }

  /**
   * Sends the list a shopper has been building.
   *
   * The end of the Phase 1 flow (§25): no checkout and no payment, a merchant
   * receives the request and answers it. Until this existed a shopper could
   * assemble a list and then do nothing with it, which is a shop that cannot be
   * asked for anything.
   *
   * Rate limited with the same budget as every other submission, because this
   * is the one place an anonymous stranger causes a merchant to be notified —
   * and an unlimited one is a way to fill somebody's inbox.
   */
  private async submitRequest(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    token: string | null,
    /** The language this shopper is reading in (**B68-006**). */
    locale = '',
  ): Promise<StorefrontResponse> {
    const submissions = store.submissions;
    if (!submissions) return this.said(store, locale, 503, 'storefront.error.noRequests');

    const fields = input.form ?? {};
    // Answered as a success, as on every other form: the list stays unsent.
    if ((fields[HONEYPOT_FIELD] ?? '').trim() !== '') {
      return this.redirectAfterPost('/cart', 'requested');
    }
    const email = String(fields.email ?? '').trim();
    const name = String(fields.name ?? '').trim();
    const message = String(fields.body ?? fields.message ?? '').trim();

    /**
     * An address is the whole point.
     *
     * A request nobody can reply to is not a request; it is a row that will sit
     * in a queue until somebody deletes it. Checked before the rate limit is
     * spent, so a shopper who mistypes their address does not also lose their
     * budget for the retry.
     */
    // slow-pattern: the request is refused above FORM_TEXT_MAX characters, or EMAIL_MAX for an email.
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return this.said(store, locale, 422, 'storefront.error.emailRequired');
    }

    const draft = token ? await store.data.draftRequestRef(token) : null;
    // An empty list is not something to send a merchant.
    if (!draft || draft.lineCount === 0) {
      return this.said(store, locale, 422, 'storefront.error.requestEmpty');
    }

    const busy = await this.overBudget(
      store,
      locale,
      `request:${normaliseHost(input.host)}:${input.clientIp ?? 'unknown'}`,
    );
    if (busy) return busy;

    const { reference } = await submissions.submitRequest({
      requestId: draft.id,
      version: draft.version,
      contactEmail: email,
      contactName: name === '' ? null : name,
      message: message === '' ? null : message,
    });

    /**
     * The cookie is cleared, so the next thing added starts a new draft.
     *
     * The row is no longer a draft, so `draftRequest` would return an empty
     * cart for this token anyway — but leaving a token that names a submitted
     * request pointing at nothing is a confusing thing to carry around, and
     * clearing it is one header.
     */
    return {
      status: 303,
      headers: {
        ...SECURITY_HEADERS,
        location: `/cart?posted=requested&ref=${encodeURIComponent(reference)}`,
        'cache-control': 'no-store',
        'set-cookie': requestCookieHeader('', input.secure ?? false).replace(
          /Max-Age=\d+/,
          'Max-Age=0',
        ),
      },
      body: '',
      cacheKey: null,
    };
  }

  /**
   * The checkout page, rendered by the platform rather than by the theme.
   *
   * A checkout is where money and addresses are handled, and a theme is
   * merchant-editable code — see `application/checkout-page.ts`. Never cached
   * and never indexed: it holds one person's address and total.
   */
  private async checkoutPage(
    store: ResolvedStore,
    path: string,
    /** Keeps the page's forms in the language the shopper is reading in. */
    rootPath = '',
    /** And its words (**B66-004**). */
    locale = '',
  ): Promise<StorefrontResponse> {
    /**
     * The language for a bare refusal, resolved once and only if one happens
     * (**B67-004**).
     *
     * These replies are the moments a shopper is most stuck — an empty cart, a
     * dead link, a store that cannot sell yet — and they were the last plain
     * English on this path. Lazy for the reason the POST side is: the happy
     * path never needs it, and reading the store's languages per request would
     * be a query for a sentence nobody sees.
     */
    const said = async (status: number, key: string): Promise<StorefrontResponse> => {
      const spoken = locale !== '' ? locale : (await this.languagesOf(store)).defaultLocale;
      return text(status, shopperMessage(spoken, key));
    };

    const checkout = store.checkout;
    if (!checkout) return said(404, 'checkout.error.noOrders');

    const [, , token = '', tail] = path.split('/');
    if (token === '') return said(404, 'checkout.error.noSuchCheckout');

    if (tail === 'confirmation') {
      const placed = await checkout.confirmation(token);
      if (!placed) return said(404, 'checkout.error.noSuchOrder');
      return this.privatePage(renderOrderConfirmationPage({ ...placed, rootPath, locale }));
    }

    const view = await checkout.view(token);
    if (!view) return said(404, 'checkout.error.noSuchCheckout');

    /**
     * A placed checkout shows its confirmation instead of its form.
     *
     * Somebody pressing back after paying would otherwise see a live-looking
     * checkout for an order that already exists, and press the button again.
     */
    if (view.placedReference) {
      return {
        status: 303,
        headers: { ...SECURITY_HEADERS, location: `${rootPath}/checkout/${token}/confirmation`, 'cache-control': 'no-store' },
        body: '',
        cacheKey: null,
      };
    }

    return this.privatePage(renderCheckoutPage({
        ...view,
        rootPath,
        locale,
        giftCardsOffered: surfaceOf(store).giftCards,
        error: null,
      }));
  }

  /**
   * Every write a checkout takes: opening one, saving a step, placing it.
   *
   * All of them refuse a cross-site POST for the same reason the cart does —
   * the browser sends `Origin` on every one and cannot be made to lie about it.
   */
  private async checkoutPost(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    /**
     * The language this shopper is buying in (**B66-001**).
     *
     * Empty when the path carried no prefix, which is the common case and is
     * NOT the same as "English": a store whose own language is French serves
     * its checkout unprefixed. Resolved lazily below, only when there is
     * actually a refusal to word, so the happy path costs no extra read.
     */
    locale = '',
    /** The prefix this shopper's forms must keep posting to. */
    rootPath = '',
  ): Promise<StorefrontResponse> {
    /**
     * The language to word a refusal in, resolved once and only when needed.
     *
     * An empty `locale` is NOT English: a store whose own language is French
     * serves its checkout unprefixed. Lazy because the happy path re-renders
     * nothing, and reading the store's languages on every POST would be a
     * query for a sentence nobody sees.
     */
    let resolved: string | null = null;
    const spokenLocale = async (): Promise<string> => {
      resolved ??= locale !== '' ? locale : (await this.languagesOf(store)).defaultLocale;
      return resolved;
    };

    /** A bare refusal, in the shopper's language (**B67-004**). */
    const said = async (status: number, key: string): Promise<StorefrontResponse> =>
      text(status, shopperMessage(await spokenLocale(), key));

    const checkout = store.checkout;
    if (!checkout) return said(404, 'checkout.error.noOrders');
    if (!this.sameOrigin(input)) return said(403, 'storefront.error.crossOrigin');

    const path = canonicalPathOf(input.path);
    const fields = input.form ?? {};

    /**
     * Opening one needs the cart token, not a checkout token — this is the
     * moment a basket becomes something being bought.
     */
    if (path === '/checkout') {
      const cart = requestTokenFrom(input.cookies);
      if (!cart) return said(422, 'checkout.error.nothingToCheckOut');

      const token = await checkout.open(cart);
      if (!token) return said(422, 'checkout.error.nothingToCheckOut');

      return {
        status: 303,
        headers: {
          ...SECURITY_HEADERS,
          location: `${rootPath}/checkout/${token}`,
          'cache-control': 'no-store',
        },
        body: '',
        cacheKey: null,
      };
    }

    const [, , token = '', tail] = path.split('/');
    if (token === '') return said(404, 'checkout.error.noSuchCheckout');

    if (tail === 'place') {
      /**
       * A card applied before gift cards were turned off may not be spent, and
       * is not dropped silently either: that would raise what the shopper pays
       * between the page they read and the button they pressed.
       */
      const applied = surfaceOf(store).giftCards ? null : await checkout.view(token);
      if (applied && applied.giftCardMinor > 0) {
        const spoken = await spokenLocale();
        return this.privatePage(
          renderCheckoutPage({
            ...applied,
            rootPath,
            locale: spoken,
            giftCardsOffered: false,
            error: shopperMessage(spoken, 'checkout.error.giftCardsOff'),
          }),
          422,
        );
      }

      try {
        await checkout.place(token);
      } catch (error) {
        /**
         * A refusal re-renders the checkout with the reason on it.
         *
         * The customer is mid-purchase; a bare error page loses everything they
         * typed and tells them nothing about which step to fix.
         */
        const view = await checkout.view(token);
        if (!view) return said(404, 'checkout.error.noSuchCheckout');
        return this.privatePage(
          renderCheckoutPage({
            ...view,
            giftCardsOffered: surfaceOf(store).giftCards,
            rootPath,
            locale: await spokenLocale(),
            error: error instanceof Error ? error.message : 'That did not work.',
          }),
          422,
        );
      }

      return {
        status: 303,
        headers: { ...SECURITY_HEADERS, location: `${rootPath}/checkout/${token}/confirmation`, 'cache-control': 'no-store' },
        body: '',
        cacheKey: null,
      };
    }

    // Taking a card off stays possible when gift cards are off; adding one does not.
    const { gift_card_code: giftCard, ...others } = fields;
    const accepted =
      surfaceOf(store).giftCards || giftCard === undefined || giftCard.trim() === ''
        ? fields
        : others;
    const refusal = await checkout.update(token, accepted);

    /**
     * A refusal re-renders the page carrying its reason, rather than
     * redirecting.
     *
     * A redirect would lose it: the shopper would land back on the checkout
     * with the card silently not applied and nothing saying why. The other
     * fields in the same submission are already saved by this point, which is
     * deliberate — a bad gift-card code should not throw away the address
     * somebody just typed.
     */
    if (refusal) {
      const view = await checkout.view(token);
      if (!view) return said(404, 'checkout.error.noSuchCheckout');

      /**
       * The refusal, in the shopper's own language (**B66-001**).
       *
       * A discount refusal arrives as a catalogue key with values; `message`
       * is the fallback for the ones that have not been migrated — gift cards
       * still carry English words and no key entry, and printing
       * `gift_card.expired` at somebody mid-purchase would be worse than the
       * English sentence they get today.
       *
       * Amounts are formatted here rather than in the catalogue, so `Add £4.00
       * more` and the subtotal beside it agree about what money looks like.
       */
      const spoken = await spokenLocale();
      const values = { ...(refusal.params ?? {}) };
      if (typeof values.shortfallMinor === 'number') {
        values.shortfall = money(values.shortfallMinor, String(values.currency ?? view.currency));
      }
      if (typeof values.minimumMinor === 'number') {
        values.minimum = money(values.minimumMinor, String(values.currency ?? view.currency));
      }

      return this.privatePage(
        renderCheckoutPage({
          ...view,
          giftCardsOffered: surfaceOf(store).giftCards,
          rootPath,
          locale: spoken,
          error: shopperMessage(spoken, refusal.code, values, refusal.message),
        }),
        422,
      );
    }

    return {
      status: 303,
      headers: {
        ...SECURITY_HEADERS,
        location: `${rootPath}/checkout/${token}`,
        'cache-control': 'no-store',
      },
      body: '',
      cacheKey: null,
    };
  }

  /** A page holding one person's order: never cached, never indexed. */
  private privatePage(html: string, status = 200): StorefrontResponse {
    return {
      status,
      headers: {
        ...SECURITY_HEADERS,
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'private, no-store',
        'x-robots-tag': 'noindex, nofollow',
      },
      body: html,
      cacheKey: null,
    };
  }

  /** The browser sends Origin on every POST and cannot be made to lie about it. */
  private sameOrigin(input: StorefrontRequestInput): boolean {
    const origin = (input.origin ?? '').trim();
    if (origin === '') return true;
    try {
      return new URL(origin).host.toLowerCase().replace(/:\d+$/, '') === normaliseHost(input.host);
    } catch {
      return false;
    }
  }

  /** Whether a typed address leads to a part this store has. The hosts are asked for only when a part is missing. */
  private leadsSomewhere(store: ResolvedStore, domain: string, languages: StoreLanguages) {
    const surface = surfaceOf(store);
    let hosts: Promise<readonly string[]> | null = null;
    return async (address: string): Promise<boolean> => {
      if (surfaceKey(surface) === '') return true;
      hosts ??= Promise.resolve(this.options.connectedHosts?.() ?? []).then((connected) =>
        [domain, store.primaryHost ?? '', ...connected].map(normaliseHost).filter((host) => host !== ''),
      );
      return servesAddress(address, { surface, languages, hosts: await hosts });
    };
  }

  /** This store's rules, knowing every host a full address could name it by. */
  private async redirectsOf(
    store: ResolvedStore,
    input: StorefrontRequestInput,
  ): Promise<Pick<RedirectTable, 'follow'>> {
    const shop = await store.data.shop();
    const hosts = [normaliseHost(input.host), shop.domain, store.primaryHost ?? ''];
    return redirectsFoundBy((paths) => store.data.redirects(paths), hosts.filter((host) => host !== ''));
  }

  /**
   * How a redirect asks whether an address on its way is a page already.
   *
   * `translated` reads a path that names its language; `own` one written for
   * the shop as a whole, which this visitor would read in theirs.
   */
  private async livePages(store: ResolvedStore, route: LocaleRoute) {
    const languages = await this.languagesOf(store);
    const asking = (fallback: string) => async (path: string) =>
      (
        await isPathLive(path, languages, (locale) =>
          translatedData(store.data, locale || fallback || languages.defaultLocale, languages.defaultLocale),
        )
      ).live;
    return { translated: asking(''), own: asking(route.locale) };
  }

  /**
   * `/blogs/{blog}.atom`: the newest live posts, whole, with the excerpt as the
   * summary.
   *
   * The address is the reference product's. How many posts, and full text rather
   * than an extract, are our own choices: its documentation says neither.
   */
  private async feed(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    route: LocaleRoute,
    match: RouteMatch,
  ): Promise<StorefrontResponse> {
    const shop = await store.data.shop();
    const languages = languagesOf(shop);
    const locale = route.locale === '' ? languages.defaultLocale : route.locale;
    const data = translatedData(store.data, locale, languages.defaultLocale);

    const blog = await data.blogByHandle(match.handle ?? '');
    if (!blog) {
      // Only onto another blog. A rule sending an old blog to a page has no
      // feed at the other end.
      return this.movedFeed(store, input, route, 'blogs');
    }

    /**
     * The blog's one address in this language: the feed may have been asked for
     * under the source handle, and what it says about itself must not vary.
     */
    const addressed = await this.addressedRecord(store, match, locale, languages);
    const handle =
      route.prefix === '' ? blog.handle : (addressed?.handles[locale] ?? addressed?.sourceHandle ?? blog.handle);
    const origin = `https://${store.primaryHost ?? shop.domain}`;
    const pagePath = `${route.prefix}${asSent(canonicalPath({ ...match, handle }))}`;

    const articles = (await data.feedArticles?.(blog.id, FEED_LIMIT)) ?? [];
    const document = {
      // The PLATFORM host in ids, never the connected domain: connecting one
      // must not republish every post to every subscriber.
      id: `https://${shop.domain}/blogs/${blog.id}${
        route.prefix === '' ? '' : `?locale=${locale}`
      }`,
      title: blog.title,
      locale,
      selfUrl: `${origin}${pagePath}.atom`,
      pageUrl: `${origin}${pagePath}`,
      shopName: shop.name,
      updatedAt: blog.updatedAt ?? null,
      entries: articles.map((article) => ({
        id: `https://${shop.domain}/blogs/${blog.id}/${article.id}${
          route.prefix === '' ? '' : `?locale=${locale}`
        }`,
        url: `${origin}${pagePath}/${asSent(article.handle)}`,
        title: article.title,
        author: article.author ?? null,
        summary: article.excerpt ?? null,
        content: article.body ?? '',
        tags: article.tags ?? [],
        publishedAt: article.publishedAt ?? null,
        updatedAt: article.updatedAt ?? null,
      })),
    };

    return feedAnswer(input, document);
  }

  /** `/pages/{type}.atom`: the newest live entries of a type, whole. */
  private async typeFeed(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    route: LocaleRoute,
    match: RouteMatch,
  ): Promise<StorefrontResponse> {
    const shop = await store.data.shop();
    const languages = languagesOf(shop);
    const locale = route.locale === '' ? languages.defaultLocale : route.locale;
    const data = translatedData(store.data, locale, languages.defaultLocale);
    const { pageType } = await placed(match, data);
    const type = pageType === 'metaobject-list' ? await data.contentTypeAt(match.handle ?? '') : null;
    if (!type) return this.movedFeed(store, input, route, 'pages');

    const origin = `https://${store.primaryHost ?? shop.domain}`;
    const pageUrl = `${origin}${route.prefix}${asSent(contentTypePath(type.settings.address ?? ''))}`;
    // Ids are the platform's own, for the reason a post's are.
    const idOf = (rest: string) =>
      `https://${shop.domain}/pages/${type.id}${rest}${route.prefix === '' ? '' : `?locale=${locale}`}`;
    const { entries } = await data.entriesOf(type.id, { order: 'newest', limit: FEED_LIMIT, offset: 0 });
    return feedAnswer(input, {
      id: idOf(''),
      title: listTitleOf(type),
      locale,
      selfUrl: `${pageUrl}.atom`,
      pageUrl,
      shopName: shop.name,
      updatedAt: type.updatedAt,
      entries: await Promise.all(
        entries.map(async (entry) => ({
          id: idOf(`/${entry.id}`),
          url: `${pageUrl}/${asSent(entry.handle)}`,
          title: entry.name,
          author: null,
          summary: entryListing(type, entry).description || null,
          content: await entryBody(type, entry, data, { prefix: `${origin}${route.prefix}`, locale, timeZone: shop.timeZone ?? 'UTC' }),
          tags: [],
          publishedAt: entry.publishedAt,
          updatedAt: entry.updatedAt,
        })),
      ),
    });
  }

  /** A feed whose blog or type moved, sent after it. Nowhere else has a feed. */
  private async movedFeed(
    store: ResolvedStore,
    input: StorefrontRequestInput,
    route: LocaleRoute,
    under: 'blogs' | 'pages',
  ): Promise<StorefrontResponse> {
    const page = route.path.replace(/\.atom\/?$/i, '');
    const table = await this.redirectsOf(store, input);
    const live = await this.livePages(store, route);
    const localised =
      route.prefix === '' ? null : await redirectFor(table, `${route.prefix}${page}`, '', live.translated);
    const moved = localised ?? (await redirectFor(table, page, '', live.own));
    // pattern-from: one of the two words named above.
    const last = moved === null ? null : new RegExp(`^(?:/[a-z]{2,3}(?:-[a-z0-9]+)?)?/${under}/([^/?#]+)$`, 'i').exec(moved)?.[1];
    if (!last || (under === 'pages' && !(await store.data.contentTypeAt(handleInPath(last))))) return text(404, 'Not found');
    return {
      status: 301,
      headers: {
        ...SECURITY_HEADERS,
        location: `${localised !== null || (moved !== null && namesLanguage(moved, await this.languagesOf(store))) ? '' : route.prefix}${moved}.atom`,
      },
      body: '',
      cacheKey: null,
    };
  }

  /**
   * The icon a browser asks for by itself, on every site, link tag or not.
   *
   * The theme's own `favicon` setting, or nothing: an empty answer rather than
   * a missing page, so a site without one has no error in its console.
   */
  private async favicon(store: ResolvedStore, input: StorefrontRequestInput): Promise<StorefrontResponse> {
    const { favicon } = await this.settingsFor(store);
    const location = asSent(imageUrl(OWN_FILES.cdnBaseUrl, favicon, { width: 96 }));
    return {
      status: location === '' ? 204 : 302,
      headers: {
        ...SECURITY_HEADERS,
        ...(location === '' ? {} : { location }),
        // Asked for by every page, and changed about once.
        'cache-control': 'public, max-age=300',
      },
      body: '',
      cacheKey: null,
    };
  }

  private async robots(store: ResolvedStore): Promise<StorefrontResponse> {
    const shop = await store.data.shop();
    const languages = languagesOf(shop);
    const body = renderRobots({
      closed: store.closed ?? false,
      surface: surfaceOf(store),
      sitemaps: store.closed ? [] : [`https://${store.primaryHost ?? shop.domain}/sitemap.xml`],
      localePrefixes: languages.locales
        .filter((locale) => locale !== languages.defaultLocale)
        .map((locale) => `/${locale.toLowerCase()}`),
    });
    return text(200, body, { 'content-type': 'text/plain; charset=utf-8' }, '/robots.txt');
  }

  /**
   * One entry per file that has something in it.
   *
   * A kind with no records is not listed: an empty `<urlset>` is not a valid
   * sitemap, and a blog with no catalogue would otherwise advertise two.
   */
  private async sitemapIndex(store: ResolvedStore): Promise<StorefrontResponse> {
    const shop = await store.data.shop();
    const origin = `https://${store.primaryHost ?? shop.domain}`;
    const kinds = await Promise.all(
      SITEMAP_KINDS.filter((kind) => servesSitemapKind(kind, surfaceOf(store))).map(async (kind) => ({
        kind,
        ...((await store.data.sitemapSummary?.(kind)) ?? { pages: 1, lastmod: null }),
      })),
    );

    const body = renderSitemapIndex(
      kinds.flatMap(({ kind, pages, lastmod }) =>
        Array.from({ length: pages }, (_, index) => ({
          loc: `${origin}/sitemap_${kind}_${index + 1}.xml`,
          lastmod,
        })),
      ),
    );
    return text(200, body, { 'content-type': 'application/xml; charset=utf-8' }, '/sitemap.xml');
  }

  private async sitemap(store: ResolvedStore, path: string): Promise<StorefrontResponse> {
    // `/sitemap_product_1.xml` — the kind decides the query, the page decides
    // the slice. Both were read and only one was used (**B40-003**).
    const parsed = /^\/sitemap_([a-z-]+)_(\d+)\.xml$/.exec(path);
    const kind = parsed?.[1];
    const page = Number(parsed?.[2] ?? 0);

    /**
     * A kind nobody publishes is a 404, not an empty sitemap.
     *
     * `sitemap_banana_1.xml` used to answer **200** with a valid, empty
     * `<urlset>`, because the regex accepted any lowercase word and
     * `sitemapEntries` returned `[]` for anything it did not recognise. A
     * crawler following a mistyped link was told the page exists and holds
     * nothing, which is a claim; 404 is the truth.
     *
     * Checked against the same list the INDEX advertises, so the two cannot
     * disagree — an index entry with no handler is what B40-002 was.
     */
    if (!kind || !SITEMAP_KINDS.includes(kind) || !servesSitemapKind(kind, surfaceOf(store))) {
      return text(404, 'Not found');
    }

    /**
     * A page past the end is a 404. `sitemap_product_99.xml` once answered with
     * page one's URLs, which is duplicate content at every number a crawler
     * cares to invent. Page one always answers, so a store that has not
     * written anything yet has a sitemap that is merely empty.
     */
    const pages = (await store.data.sitemapSummary?.(kind))?.pages ?? 1;
    if (page < 1 || page > Math.max(1, pages)) return text(404, 'Not found');

    const entries = await store.data.sitemapEntries(
      kind,
      page,
      store.primaryHost ?? undefined,
    );
    return text(
      200,
      renderSitemap(entries),
      { 'content-type': 'application/xml; charset=utf-8' },
      path,
    );
  }
}

/**
 * A cached page becomes a response, with a nonce nobody has seen before.
 *
 * The substitution is why a cached storefront and a Content-Security-Policy can
 * coexist. Without it the choice is a cache that replays one nonce to everyone
 * — which is not a nonce — or no cache at all.
 */
function fromCache(entry: CachedPage): StorefrontResponse {
  const nonce = entry.noncePlaceholder ? issuedNonce() : null;
  const swap = (value: string): string =>
    entry.noncePlaceholder && nonce ? substitute(value, entry.noncePlaceholder, nonce) : value;

  return sharedUntil({
    status: entry.status,
    headers: {
      ...Object.fromEntries(
        Object.entries(entry.headers).map(([name, value]) => [name, swap(value)]),
      ),
      'x-cache': 'hit',
    },
    body: swap(entry.body),
    // Already stored; re-storing what we just read would only reset its expiry.
    cacheKey: null,
    nonce,
    squeezed: entry.squeezed ?? null,
  }, entry.expiresAt);
}

/** A cache in front of this one may not keep the page any longer than this one does. */
function sharedUntil(response: StorefrontResponse, until: number | null): StorefrontResponse {
  const said = response.headers['cache-control'];
  if (until === null || !said) return response;
  const left = Math.max(0, Math.floor((until - Date.now()) / 1000));
  return withHeader(
    response,
    'cache-control',
    said.replace(/s-maxage=(\d+)/, (_all, most: string) => `s-maxage=${Math.min(Number(most), left)}`),
  );
}

/**
 * A nonce the emitters will actually write.
 *
 * `randomUUID` with the hyphens stripped is 32 hex characters, which
 * `isUsableNonce` accepts. Checking anyway is the point of the predicate: a
 * later change of generator that produced something shorter would otherwise
 * ship a nonce the comment said was checked.
 */
function issuedNonce(): string {
  const nonce = randomUUID().replace(/-/g, '');
  if (!isUsableNonce(nonce)) {
    throw new Error('generated a CSP nonce that isUsableNonce refused');
  }
  return nonce;
}

function withHeader(
  response: StorefrontResponse,
  name: string,
  value: string,
): StorefrontResponse {
  return { ...response, headers: { ...response.headers, [name]: value } };
}

/**
 * The Host header, reduced to a hostname.
 *
 * The port is dropped and the value lowercased, so `Shop.Test:8080` and
 * `shop.test` resolve to one store rather than to none.
 */
/**
 * Where a page's own files are: on whatever host, port and scheme the page is.
 *
 * Written without them, because a kept page is read by everybody. They used to
 * come from the request, so one visitor with another port in `Host`, or one over
 * plain http, left every reader after them without a stylesheet.
 */
const OWN_FILES = {
  assetBaseUrl: '/assets',
  cdnBaseUrl: '/files',
  platformAssetBaseUrl: '/platform',
} as const;

/**
 * The languages a store publishes in, from the shop row (**B52-005**).
 *
 * `enabled_locales` became honest in Batch 52 — it had always reported one
 * entry — and this is the reader that turns it into the routing model. A store
 * with nothing recorded publishes in its own language, which is what every
 * store on this platform did until now.
 */
function languagesOf(shop: {
  readonly enabledLocales?: readonly string[] | null;
}): StoreLanguages {
  const locales = (shop.enabledLocales ?? []).filter((entry) => entry.trim() !== '');
  const defaultLocale = locales[0] ?? 'en';
  return { locales: locales.length > 0 ? locales : [defaultLocale], defaultLocale };
}

/**
 * Whether a path is worth asking the store's languages about.
 *
 * A syntactic pre-check, so an asset request does not pay for a database read
 * to discover that `assets` is not a language. Two or three letters, optionally
 * with a region — the same shape `resolveLocalePath` compares against the
 * store's list, kept deliberately loose because the list is the authority.
 */
/** Whether an address inside the store says which of its languages it is in. */
function namesLanguage(address: string, languages: StoreLanguages): boolean {
  const { prefix, redirectTo } = resolveLocalePath(address.split(/[?#]/)[0] ?? '', languages);
  return prefix !== '' || redirectTo !== null;
}

function looksLocalised(path: string): boolean {
  const segment = /^\/([^/?#]+)/.exec(path)?.[1];
  return segment !== undefined && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(segment);
}

/**
 * A language as a picker renders it: its code, and its name in its own words.
 *
 * `Intl` rather than a table, for the reason the admin panel's does — a second
 * list of what to call each language is one more thing to keep true, and the
 * runtime already knows. The endonym is what a switcher must show: a picker
 * labelled in a language the shopper cannot read is not a picker.
 */
function languageRowFor(locale: string, current: string): {
  isoCode: string;
  endonym: string;
  name: string;
  primary: boolean;
} {
  const name = (inLocale: string | undefined): string => {
    try {
      return new Intl.DisplayNames(inLocale ? [inLocale] : undefined, { type: 'language' }).of(locale) ?? locale;
    } catch {
      return locale;
    }
  };

  return {
    isoCode: locale,
    endonym: name(locale),
    name: name(current),
    primary: locale === current,
  };
}

function normaliseHost(host: string): string {
  return String(host ?? '')
    .split(',')[0]!
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '');
}

/**
 * Bridges a promise-returning lookup into the synchronous one drops expect.
 *
 * Drops are read during rendering and the engine awaits promise values, so a
 * promise flows through correctly — but the lookup budget needs a decision now.
 * Returning the promise is right: `lookupDrop` hands it to the drop factory,
 * which the engine resolves.
 */
function syncOf<T>(value: Promise<T>): T {
  return value as unknown as T;
}

/** The loaders the drop context needs, all already store-scoped. */
/**
 * What one visitor has asked to see of a collection.
 *
 * `collectionId` is mutable on purpose: the filters belong to the page's own
 * collection, and which collection that is only becomes known after the route
 * has been resolved and the row loaded — by which time the loaders have already
 * been handed to the drops.
 */
interface CollectionView {
  readonly criteria: FilterCriteria;
  readonly sort: () => string;
  readonly currentUrl: () => string;
  collectionId: string | null;
}

function loadersFor(
  data: StorefrontData,
  view?: CollectionView,
  comments?: StorefrontComments,
  /** Entries and files that fields point at share one allowance per render. */
  references = referenceBudget(),
): Record<string, (...args: never[]) => unknown> {

  /** One grouped count per blog and per render, however many cards ask. */
  const counts = new Map<string, Promise<ReadonlyMap<string, number>>>();

  /** Only the page's own collection is filtered — see `CollectionView`. */
  const filtered = (id: string): boolean => view !== undefined && view.collectionId === id;

  return {
    variantsOfProduct: ((id: string) => data.variantsOfProduct(id)) as never,
    imagesOfProduct: ((id: string) => data.imagesOfProduct(id)) as never,
    productsOfCollection: ((id: string) =>
      filtered(id)
        ? data.productsOfCollection(id, view!.criteria, view!.sort())
        : data.productsOfCollection(id)) as never,
    productCountOfCollection: ((id: string) =>
      filtered(id)
        ? data.productCountOfCollection(id, view!.criteria)
        : data.productCountOfCollection(id)) as never,
    /**
     * The count IGNORING the visitor's filters.
     *
     * A theme renders "24 of 100" beside a filtered grid, so it needs both this
     * and the filtered `productCountOfCollection` — passing the criteria here
     * would make the two numbers identical and the sentence meaningless.
     */
    allProductCountOfCollection: ((id: string) => data.productCountOfCollection(id)) as never,
    facetsOfCollection: ((id: string) =>
      data.facetsOfCollection(id, filtered(id) ? view!.criteria : NO_FILTERS)) as never,
    productCount: (() => data.productCount()) as never,
    collectionCount: (() => data.collectionCount()) as never,
    productTypes: (() => data.productTypes()) as never,
    productVendors: (() => data.productVendors()) as never,
    collectionsOfProduct: ((id: string) => data.collectionsOfProduct(id)) as never,
    policies: (() => data.policies()) as never,
    metafieldsOf: ((ownerEntity: string, ownerId: string) =>
      data.metafieldsOf(ownerEntity, ownerId)) as never,
    ...entryLoaders(data, references),
    productTypesOfCollection: ((id: string) => data.productTypesOfCollection(id)) as never,
    productVendorsOfCollection: ((id: string) => data.productVendorsOfCollection(id)) as never,
    currentUrl: (() => view?.currentUrl() ?? '/') as never,
    currentSort: (() => view?.sort() ?? DEFAULT_SORT) as never,
    image: ((id: string) => data.image(id)) as never,
    availabilitiesOfVariant: ((id: string) => data.availabilitiesOfVariant(id)) as never,
    articlesOfBlog: ((id: string, tags?: readonly string[]) =>
      data.articlesOfBlog(id, tags)) as never,
    tagsOfArticle: ((id: string) => data.tagsOfArticle?.(id) ?? []) as never,
    articleCountOfBlog: ((id: string) => data.articleCountOfBlog(id)) as never,
    newestArticles: (() => data.newestArticles?.() ?? []) as never,
    allBlogs: (() => data.allBlogs?.() ?? []) as never,
    blogOfArticle: ((id: string) => data.blogOfArticle(id)) as never,
    tagsOfBlog: ((id: string) => data.tagsOfBlog(id)) as never,
    adjacentArticles: ((blogId: string, articleId: string) =>
      data.adjacentArticles(blogId, articleId)) as never,
    commentsOfArticle: (async (id: string) => (await comments?.published(id)) ?? []) as never,
    commentPolicyOfArticle: (async (blogId: string) =>
      (await comments?.policyOf(blogId)) ?? 'disabled') as never,
    commentCountOfArticle: (async (blogId: string, id: string) => {
      if (!comments) return 0;
      const known = counts.get(blogId) ?? comments.publishedCounts(blogId);
      counts.set(blogId, known);
      return (await known).get(id) ?? 0;
    }) as never,
  };
}

/**
 * What the head needs that no theme reads, carried on the page's scope.
 *
 * A symbol, so no template can name it and no theme can come to depend on it.
 */
const SEO_FACTS: unique symbol = Symbol('seo');

const feedOf = (listed: { readonly name: string; readonly url: string } | null | undefined) =>
  listed ? { title: listed.name, href: `${listed.url}.atom` } : null;

interface SeoFacts {
  readonly image: string | null;
  /** The one picked for this record alone, when somebody picked one. */
  readonly chosenImage?: string | null;
  readonly article?: {
    readonly title: string;
    readonly author: string | null;
    readonly publishedAt: string | null;
    readonly updatedAt: string | null;
  };
  readonly blog?: { readonly name: string; readonly url: string } | null;
  /** The list an entry belongs to, or this page when it is that list. */
  readonly list?: { readonly name: string; readonly url: string };
  readonly entry?: EntryFacts;
}

function isoDate(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function absoluteUrl(src: string | null | undefined, domain: string): string | null {
  if (!src) return null;
  try {
    return new URL(src, `https://${domain}`).toString();
  } catch {
    return null;
  }
}

/**
 * Page two is its own page: naming page one as its canonical tells a search
 * engine that everything only linked from page two does not exist.
 *
 * Except on a blog narrowed to a tag, which names the blog itself: it is a
 * selection from a list already published, whichever page of it this is.
 */
function pageSuffixFor(match: RouteMatch, page: number): string {
  if (match.pageType === 'blog' && match.tags?.length) return '';
  return page > 1 && ['blog', 'collection', 'metaobject-list'].includes(match.pageType)
    ? `?page=${page}`
    : '';
}

/** The path a request is about, without a language in front or a slash behind. */
function routedPath(raw: string): string {
  const path = canonicalPathOf(raw.split('?')[0] ?? '/');
  return looksLocalised(path) ? path.replace(/^\/[^/]+(?=\/(password|robots\.txt|contact)$)/, '') : path;
}

/** Somewhere else on this store, for this visitor only. */
function sentTo(path: string, status = 303): StorefrontResponse {
  return {
    status,
    headers: { ...SECURITY_HEADERS, location: path, 'cache-control': 'private, no-store' },
    body: '',
    cacheKey: null,
  };
}

/**
 * An answer from a private store: kept by nobody and listed nowhere. The
 * canonical link goes too, because it names an address nobody can open.
 */
function sealedAnswer(response: StorefrontResponse): StorefrontResponse {
  const { link: _canonical, ...headers } = response.headers;
  return {
    ...response,
    headers: {
      ...headers,
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
    cacheKey: null,
  };
}

function text(
  status: number,
  body: string,
  headers: Readonly<Record<string, string>> = {},
  cacheKey: string | null = null,
): StorefrontResponse {
  return {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'content-type': 'text/plain; charset=utf-8',
      ...headers,
    },
    body,
    cacheKey: status === 200 ? cacheKey : null,
  };
}


/**
 * JSON-LD for the page, where the page is a kind search engines understand.
 *
 * Only for a page that actually shows what it declares — marking up a price a
 * visitor cannot see is what search engines penalise as structured-data spam,
 * and the penalty lands on the merchant.
 */
function buildStructuredData(
  pageType: string,
  scope: Record<string, unknown>,
  canonical: string,
  currency: string,
): readonly Record<string, unknown>[] {
  if (pageType !== 'product') return [];

  const product = scope.product as
    | { title?: string; description?: string; price?: number; vendor?: string; available?: boolean }
    | undefined;
  if (!product?.title) return [];

  return [
    productJsonLd({
      title: product.title,
      description: product.description ?? null,
      url: canonical,
      currency,
      priceMinor: typeof product.price === 'number' ? product.price : null,
      vendor: product.vendor ?? null,
      available: product.available ?? false,
    }),
  ];
}

function feedAnswer(input: StorefrontRequestInput, document: Parameters<typeof renderAtomFeed>[0]): StorefrontResponse {
  const body = renderAtomFeed(document);
  const etag = entityTagOf(body);
  const lastModified = feedUpdatedAt(document);
  const headers = {
    ...SECURITY_HEADERS,
    'content-type': 'application/atom+xml; charset=utf-8',
    // Revalidated every time by a reader, and shared for a minute: a
    // scheduled post has no event to announce it.
    'cache-control': 'public, max-age=0, s-maxage=60, must-revalidate',
    etag,
    'last-modified': lastModified.toUTCString(),
  };
  return isNotModified(input, { etag, lastModified })
    ? { status: 304, headers, body: '', cacheKey: null }
    : { status: 200, headers, body, cacheKey: null };
}

/** Reads what a theme names, under its present handle when the name is an older one. */
function named<Row>(
  data: StorefrontData,
  kind: 'blog' | 'article' | 'page',
  read: (key: string) => Promise<Row | null>,
): (key: string) => Promise<Row | null> {
  return async (key) => {
    const found = await read.call(data, key);
    if (found) return found;
    const now = await data.currentHandle?.(kind, key);
    return now ? read.call(data, now) : null;
  };
}

/** One store's readers, answering with a record as saved instead of as published. */
/**
 * The store with the page where a visitor opts out, while the merchant has it on.
 *
 * A page the merchant wrote at that address keeps its title and its words, and
 * gets the button under them.
 */
function withOptOutPage(live: StorefrontData, privacy: PagePrivacy | null, locale: string): StorefrontData {
  const optOut = privacy?.settings.optOut;
  if (!optOut?.on) return live;
  const pageByHandle: StorefrontData['pageByHandle'] = async (handle) => {
    const own = await live.pageByHandle(handle);
    if (handle !== OPT_OUT_HANDLE) return own;
    return own
      ? { ...own, body: `${own.body ?? ''}${optOutBody(locale, '')}` }
      : { id: OPT_OUT_HANDLE, handle, title: shopperMessage(locale, 'privacy.out.title'), body: optOutBody(locale, optOut.text) };
  };
  return Object.assign(Object.create(live) as StorefrontData, { pageByHandle });
}

function showingSaved(live: StorefrontData, saved: SavedContent): StorefrontData {
  // Inherits every other reader, so the rest of the page is the public site.
  return Object.assign(Object.create(live) as StorefrontData, readersOf(live, saved));
}

function readersOf(live: StorefrontData, saved: SavedContent): Partial<StorefrontData> {
  switch (saved.kind) {
    case 'page':
      return {
        pageByHandle: async (handle) => (handle === saved.row.handle ? saved.row : live.pageByHandle(handle)),
      };
    case 'article':
      return {
        articleByHandle: async (blog, handle) =>
          blog === saved.blogHandle && handle === saved.row.handle ? saved.row : live.articleByHandle(blog, handle),
      };
    case 'entry':
      return {
        entryAt: async (typeId, handle) =>
          typeId === saved.row.typeId && handle === saved.row.handle ? saved.row : live.entryAt(typeId, handle),
      };
  }
}
