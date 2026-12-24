/**
 * Storefront · api/storefront-ports.ts
 * What the storefront needs from the rest of the platform.
 *
 * Ports rather than imports, for one reason that matters more than tidiness:
 * every method here is called on behalf of an anonymous visitor, so every one
 * must already be scoped to a single store and to published records. Naming
 * them in an interface makes that a contract somebody signs rather than a
 * property four repositories happen to have.
 *
 * `StoreResolver` is the tenant boundary itself. It turns a Host header — which
 * is attacker-controlled — into a store, and everything downstream inherits
 * that decision. Nothing else in the request may widen it.
 * Layer: api.
 */

import type { NamedKind } from '../domain/entry-loaders';
import type { SqueezedPage } from './compression';
import type {
  ArticleRow,
  BlogRow,
  CartRow,
  CollectionRow,
  FilterCriteria,
  FilterRow,
  MetafieldTree,
  ContentTypeRow,
  EntryRow,
  EntrySlice,
  PublicEntry,
  LibraryFileRow,
  ImageRow,
  PageRow,
  PolicyRow,
  PreviewableContent,
  ProductRow,
  RedirectRule,
  SearchResults,
  ShopRow,
  SitemapEntry,
  SitemapSummary,
  StoreAvailabilityRow,
  StorefrontSurface,
  ThemeSource,
  SeoOwnerTable,
  VariantRow,
} from '../domain';
import type { SeoFields } from '../../core/entity-toolkit';

/**
 * Everything one storefront request may read.
 *
 * Every method is implicitly "…for this store, and published only". A visitor
 * is anonymous: there is no permission to check, which means there is no second
 * line of defence if an implementation forgets.
 */
/**
 * The satellites a storefront reads translations from (**B53-005**).
 *
 * A closed set rather than a string: the table name reaches a query, and a
 * caller that could pass any string is a caller that could pass one from a
 * request.
 */
export type TranslationTable =
  | 'products_translations'
  | 'collections_translations'
  | 'pages_translations'
  | 'blog_posts_translations'
  | 'blogs_translations'
  | 'policies_translations'
  | 'metaobject_entries_translations'
  | 'metaobject_definitions_translations';

/** The kinds of record a storefront search can find. */
export type SearchKind = 'products' | 'collections' | 'pages' | 'articles' | 'entries';

/** One field of one product in one language, as stored (**B52-005**). */
export interface ProductTranslationRow {
  readonly ownerId: string;
  readonly field: string;
  readonly locale: string;
  readonly value: string;
  readonly status: string;
  readonly outdated: boolean;
}

export interface StorefrontData {
  shop(): Promise<ShopRow>;
  /** Theme settings from `config/settings_data.json`, already resolved. */
  settings(): Promise<Record<string, unknown>>;

  productByHandle(handle: string): Promise<ProductRow | null>;
  collectionByHandle(handle: string): Promise<CollectionRow | null>;
  /**
   * Every collection this store publishes, for the collections listing page.
   *
   * Bounded rather than paginated: `/collections` is a directory, and a theme
   * that renders one grid of them wants them all. The cap exists so a store
   * with ten thousand collections cannot turn one page into an unbounded query.
   */
  allCollections(limit: number): Promise<readonly CollectionRow[]>;
  pageByHandle(handle: string): Promise<PageRow | null>;
  /**
   * The merchant's own SEO fields for one record, or `EMPTY_SEO` (**B40-007**).
   *
   * Optional on the port so a data source that predates this — the theme
   * editor's preview, a test double — keeps working and simply has no merchant
   * overrides. The caller treats absent and empty identically, which is the
   * same thing from a page's point of view.
   */
  seoFor?(table: SeoOwnerTable, ownerId: string): Promise<SeoFields>;
  /**
   * What these products say in another language (**B52-005**).
   *
   * Optional for the same reason `seoFor` is: a data source that predates this
   * — the theme editor's preview, a test double — simply has no translations,
   * and every reader already falls back to the source text, which is what an
   * untranslated field means anyway.
   *
   * Raw records rather than resolved values, because the rule for choosing
   * between `fr-CA` and `fr` and the source lives in core's
   * `resolveTranslation` and must not be re-implemented per reader.
   */
  translationsOfProducts?(
    ownerIds: readonly string[],
    locales: readonly string[],
  ): Promise<readonly ProductTranslationRow[]>;
  /**
   * The same read for a collection, a page or an article (**B53-005**).
   *
   * One method with the table named rather than three: the rows are identical
   * and only their satellite differs.
   */
  /**
   * A product addressed by its handle in another language (**B57-004**).
   *
   * Optional like the rest of the translation reads: a data source without it
   * simply has no translated addresses, which is what every store had until
   * this batch.
   */
  productByTranslatedHandle?(
    handle: string,
    locales: readonly string[],
  ): Promise<ProductRow | null>;
  /** What this product is called per language, for `hreflang` (**B57-004**). */
  handlesOfProduct?(
    productId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>>;
  /**
   * A collection addressed by its handle in another language (**B59-004**).
   *
   * The product pair one entity along, optional for the same reason: a data
   * source without it has no translated addresses, which is what every store
   * had before its entity's router existed.
   */
  collectionByTranslatedHandle?(
    handle: string,
    locales: readonly string[],
  ): Promise<CollectionRow | null>;
  /** What this collection is called per language, for `hreflang` (**B59-004**). */
  handlesOfCollection?(
    collectionId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>>;
  /**
   * A page addressed by its handle in another language (**B59-004**).
   *
   * The third of these, optional like the rest. A page has a publication rule,
   * so the reader behind it repeats `status = 'published'`: a translated
   * address must not open a door the unprefixed one keeps shut.
   */
  pageByTranslatedHandle?(
    handle: string,
    locales: readonly string[],
  ): Promise<PageRow | null>;
  /** What this page is called per language, for `hreflang` (**B59-004**). */
  handlesOfPage?(
    pageId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>>;
  /**
   * An article addressed by its POST handle in another language (**B61-004**).
   *
   * The blog segment is the blog's SOURCE handle in every language — a blog
   * offers only `title` for translation, so an article's address carries at
   * most one translated segment. See the dual-handle decision.
   */
  articleByTranslatedHandle?(
    blogHandle: string,
    handle: string,
    locales: readonly string[],
  ): Promise<ArticleRow | null>;
  /** What this post is called per language, for `hreflang` (**B61-004**). */
  handlesOfArticle?(
    articleId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>>;
  /**
   * A blog addressed by its handle in another language (**B62-004**).
   *
   * The last of these, and the only one whose handle is also a SEGMENT of
   * another entity's address: every post under this blog moves with it, which
   * is why the writing side fans a rename out into one rule per live post.
   */
  blogByTranslatedHandle?(
    handle: string,
    locales: readonly string[],
  ): Promise<BlogRow | null>;
  /** What this blog is called per language, for `hreflang` (**B62-004**). */
  handlesOfBlog?(
    blogId: string,
    locales: readonly string[],
  ): Promise<Readonly<Record<string, string>>>;
  translationsOfEntity?(
    table: TranslationTable,
    ownerIds: readonly string[],
    locales: readonly string[],
  ): Promise<readonly ProductTranslationRow[]>;
  /** The oldest published page made with the theme's contact template. */
  contactPageHandle?(): Promise<string | null>;
  blogByHandle(handle: string): Promise<BlogRow | null>;
  articleByHandle(blogHandle: string, handle: string): Promise<ArticleRow | null>;
  /**
   * What the record a theme names by an older handle is called now, or null.
   * For settings only: whether an old ADDRESS still leads anywhere is the
   * merchant's choice, made with a redirect.
   */
  currentHandle?(kind: 'blog' | 'article' | 'page', handle: string): Promise<string | null>;
  /** The newest live posts of the whole store, for a theme nobody has given a blog. */
  newestArticles?(): Promise<readonly ArticleRow[]>;
  /** The store's blogs, the first made first. */
  allBlogs?(): Promise<readonly BlogRow[]>;

  /**
   * When the next thing nobody can see yet shows itself without anybody saving
   * it. No page is kept past that moment.
   */
  nextVisibleAt?(): Promise<Date | null>;

  /**
   * One page or post as it was last saved, published or not, with the path it
   * would answer on. Only for a request that carried a valid signed link: every
   * other reader here is published-only, and this is the single exception.
   */
  savedContent?(kind: PreviewableContent, id: string): Promise<SavedContent | null>;

  /**
   * Whether anything a page may show was changed or removed at or after this
   * moment, by any process. A source that cannot tell leaves it out.
   */
  changedSince?(since: Date, surface: StorefrontSurface): Promise<boolean>;

  /** Relations, for the drop loaders. Synchronous: they run inside a render. */
  variantsOfProduct(productId: string): readonly VariantRow[];

  /**
   * The posts of one blog, newest first.
   *
   * Without this a blog's index page rendered its title, its layout and no
   * posts at all — the drop asked for a loader nobody had written.
   */
  articlesOfBlog(blogId: string, tags?: readonly string[]): readonly ArticleRow[];
  articleCountOfBlog(blogId: string): number;

  /**
   * The blog a post belongs to.
   *
   * An article's URL is built from its blog's handle, so without this every
   * link to a post fell back to `/articles/<handle>` — a route that does not
   * exist. Search results and blog listings pointed at a 404.
   */
  blogOfArticle(blogId: string): BlogRow | null;

  /**
   * The posts either side of this one, for an article's prev/next links.
   *
   * One call rather than two, because they come from the same ordered list and
   * two queries could disagree if a post were published between them.
   */
  adjacentArticles(
    blogId: string,
    articleId: string,
  ): Promise<{ previous: ArticleRow | null; next: ArticleRow | null }>;

  /** Every tag used by a blog's posts, for its tag filter. */
  tagsOfBlog(blogId: string): readonly string[];
  /** One post's tags. Optional, so a preview without them prints none. */
  tagsOfArticle?(articleId: string): readonly string[];
  imagesOfProduct(productId: string): readonly ImageRow[];
  /**
   * A collection's products, narrowed and ordered by the shopper.
   *
   * The criteria and the sort are optional so every other caller — a section
   * rendering a featured collection, a sitemap — keeps the merchant's own view
   * of the collection rather than one visitor's filtered slice of it.
   */
  productsOfCollection(
    collectionId: string,
    criteria?: FilterCriteria,
    sort?: string,
  ): readonly ProductRow[];

  /**
   * How much of a catalogue there is, for the shop object.
   *
   * Published only, because these are read by anonymous visitors — a count
   * that includes drafts tells a shopper how many products they cannot see.
   */
  productCount(): number;
  collectionCount(): number;

  /**
   * Every product type and vendor in the store, for a theme's own navigation.
   *
   * Distinct values rather than counts: themes render these as links to a
   * filtered view, and the count belongs to the facet that view builds.
   */
  productTypes(): readonly string[];
  productVendors(): readonly string[];

  /**
   * The metafields of one record that a storefront is allowed to show.
   *
   * Filtered by the DEFINITION's storefront grant, not by the value. A
   * metafield with no definition, or one whose definition has not opted in, is
   * not returned at all — a merchant's "cost price" must never reach a public
   * page because nobody remembered to hide it.
   */
  metafieldsOf(ownerEntity: string, ownerId: string): Promise<MetafieldTree>;

  /** Those of these entries a visitor may see. A draft is left out, not marked. */
  publishedEntries(ids: readonly string[]): Promise<readonly EntryRow[]>;
  /** The content type with pages at `/pages/{address}`. Null when that address is not one. */
  contentTypeAt(address: string): Promise<ContentTypeRow | null>;
  /** The content type a theme names by its key, unless the store keeps it from themes. */
  contentTypeNamed(type: string): Promise<ContentTypeRow | null>;
  /** One entry a visitor may see, by its handle inside its type. */
  entryAt(typeId: string, handle: string): Promise<PublicEntry | null>;
  /** The same entry, by what it is called in one of these languages. */
  entryByTranslatedHandle?(typeId: string, handle: string, locales: readonly string[]): Promise<PublicEntry | null>;
  /** What an entry is called, per language, for `hreflang`. */
  handlesOfEntry?(entryId: string, locales: readonly string[]): Promise<Readonly<Record<string, string>>>;
  /** Entries a visitor may see, in the type's order, and how many there are in all. */
  entriesOf(typeId: string, slice: EntrySlice): Promise<{ readonly entries: readonly PublicEntry[]; readonly total: number }>;
  /** Those of these pages, posts and blogs that a visitor may see. */
  referencedPages(ids: readonly string[]): Promise<readonly PageRow[]>;
  referencedArticles(ids: readonly string[]): Promise<readonly ArticleRow[]>;
  referencedBlogs(ids: readonly string[]): Promise<readonly BlogRow[]>;
  /** The ids of records by what a theme setting calls them, whoever may see them. */
  idsNamed?(kind: NamedKind, names: readonly string[]): Promise<ReadonlyMap<string, string>>;
  /** Those of these files that are in this store's library. */
  libraryFiles(ids: readonly string[]): Promise<readonly LibraryFileRow[]>;

  /**
   * A store's published policies, by kind.
   *
   * All of them in one call: a theme's footer links every policy it has, so
   * fetching them one at a time would be four queries to render one list.
   */
  policies(): Promise<Readonly<Record<string, PolicyRow>>>;

  /** One policy by handle, for the page a shopper lands on. */
  policyByHandle(handle: string): Promise<PolicyRow | null>;

  /** Which collections hold this product, for a theme's breadcrumbs. */
  collectionsOfProduct(productId: string): readonly CollectionRow[];

  /** The same, narrowed to one collection. */
  productTypesOfCollection(collectionId: string): readonly string[];
  productVendorsOfCollection(collectionId: string): readonly string[];

  /**
   * The draft request this visitor is building — what a theme calls the cart.
   *
   * Phase 1 sells nothing (§25): a shopper assembles a Request/RFQ and the
   * merchant answers it. Returns an empty one rather than null, because every
   * page renders `cart.item_count` and a missing cart is a broken header.
   */
  draftRequest(token: string | null): Promise<CartRow>;

  /**
   * Adds to the draft, creating it if this is the first thing added.
   *
   * Returns the token, which the caller sets as a cookie — the row cannot be
   * found again otherwise, and creating one per request would give every
   * shopper a new empty cart on every page.
   */
  addToRequest(
    token: string | null,
    variantId: string,
    quantity: number,
  ): Promise<{ token: string; added: boolean }>;

  /** Sets one line's quantity; zero removes it. */
  setRequestLine(token: string, lineId: string, quantity: number): Promise<void>;

  /**
   * The identity of the draft behind a token, for submitting it.
   *
   * Kept off `CartRow` on purpose: that is what a theme renders, and a row id
   * and a version number are not things a template has any business seeing.
   */
  draftRequestRef(
    token: string,
  ): Promise<{ id: string; version: number; lineCount: number } | null>;

  /** Empties the draft without deleting it, so the token stays valid. */
  clearRequest(token: string): Promise<void>;

  /** The filters this collection offers, with counts for the current selection. */
  facetsOfCollection(
    collectionId: string,
    criteria: FilterCriteria,
  ): Promise<readonly FilterRow[]>;
  productCountOfCollection(collectionId: string, criteria?: FilterCriteria): number;
  image(imageId: string): ImageRow | null;

  /**
   * Products worth showing beside this one.
   *
   * Async and by id, unlike the relation loaders above, because this is not a
   * relation — nothing links these rows together. It is a query with an
   * opinion, and the opinion will change: the first one is "same type, then
   * same vendor", and a better one later must not require every caller to
   * learn a new shape.
   */
  recommendedProducts(productId: string, limit: number): Promise<readonly ProductRow[]>;

  /**
   * Where one variant can be collected.
   *
   * Synchronous by signature like the other relation loaders, because a drop
   * reads it during a render — see `syncOf` in the handler.
   */
  availabilitiesOfVariant(variantId: string): readonly StoreAvailabilityRow[];

  /**
   * What a shopper typing this is probably looking for.
   *
   * One call for every kind of result, because a search box fetches once per
   * keystroke and five round trips per letter is not a search box.
   */
  search(
    terms: string,
    limit: number,
    /** Only these kinds are looked for. Absent means all of them. */
    kinds?: readonly SearchKind[],
    /** Languages besides the store's own whose published words are searched too. */
    locales?: readonly string[],
  ): Promise<SearchResults>;

  /** The live rules written for any of these paths, in the spellings given. */
  redirects(paths: readonly string[]): Promise<readonly RedirectRule[]>;
  /** URLs for the sitemap, by kind. */
  sitemapEntries(kind: string, page?: number, host?: string): Promise<readonly SitemapEntry[]>;
  /**
   * How many files a kind fills, for the index and for refusing a page past the
   * end. Optional like the other later reads: a source without it has one file.
   */
  sitemapSummary?(kind: string): Promise<SitemapSummary>;
  /** A blog's newest live posts with their tags, for its feed. */
  feedArticles?(blogId: string, limit: number): Promise<readonly ArticleRow[]>;
}

/** One published comment as the storefront may see it: no email, no sender hash. */
export interface StorefrontComment {
  readonly id: string;
  readonly author: string;
  readonly content: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Blog comments. Every read is PUBLISHED ONLY: a pending comment has no way to
 * reach a page, whatever a theme asks for.
 */
export interface StorefrontComments {
  policyOf(blogId: string): Promise<string>;
  published(postId: string): Promise<readonly StorefrontComment[]>;
  publishedCounts(blogId: string): Promise<ReadonlyMap<string, number>>;
  /** Null when this blog takes no comments. The address is hashed on the way in. */
  submit(input: {
    readonly postId: string;
    readonly blogId: string;
    readonly authorName: string;
    readonly authorEmail: string;
    readonly body: string;
    readonly clientIp: string | null;
    readonly userAgent: string | null;
    /** The hidden field was filled in. */
    readonly trapped?: boolean;
    /** How long the visitor had the form, when that is known. */
    readonly elapsedMs?: number | null;
  }): Promise<{ readonly status: string } | null>;
}

export type SavedContent =
  | { readonly kind: 'page'; readonly path: string; readonly row: PageRow }
  | { readonly kind: 'article'; readonly path: string; readonly blogHandle: string; readonly row: ArticleRow }
  | { readonly kind: 'entry'; readonly path: string; readonly row: PublicEntry };

export interface ResolvedStore {
  readonly storeId: string;
  /** The theme currently published. */
  readonly theme: ThemeSource & { manifest(): Promise<ReadonlySet<string>> };
  readonly data: StorefrontData;
  /** Absent for a store that cannot yet take submissions. */
  readonly submissions?: StorefrontSubmissions;
  /** Absent means comments are off and every post shows none. */
  readonly comments?: StorefrontComments;
  /**
   * The checkout, as far as the storefront needs to drive it.
   *
   * A port rather than the modules themselves: the storefront answers a URL and
   * renders HTML, and knowing that a checkout becomes a `Checkout` aggregate
   * and an `Order` would tie the transport to two modules it has no business
   * depending on.
   */
  readonly checkout?: StorefrontCheckout;

  /**
   * Which areas this store has, settled per request by the handler.
   *
   * Never set by a resolver: resolutions are cached for seconds, and a module
   * turned off has to be gone on the next request.
   */
  readonly surface?: StorefrontSurface;

  /**
   * Set by the handler while it answers for a private store: every page is the
   * password page and crawling is refused. Whether a store IS private comes
   * from `StorefrontOptions.accessFor`, asked on every request, because a
   * resolution is remembered for seconds.
   */
  readonly closed?: boolean;
  /** What a private store says on its password page. */
  readonly passwordMessage?: string | null;
  /** Whether it has a password a visitor could type. Set with the message. */
  readonly passwordSet?: boolean;
  /** A private store, answering somebody who typed its password. */
  readonly visited?: boolean;
  /**
   * Stopped by an operator. Nothing of the store is served: not a page, not an
   * asset, not a checkout already open in somebody's tab.
   */
  readonly suspended?: boolean;
  /**
   * The hostname this store canonically lives at, once one is verified.
   *
   * Carried on the resolution because the transport needs it before it renders
   * anything: a request arriving on any other hostname is redirected here, so
   * that one page has one URL. Null while a store has connected nothing, which
   * is when its platform subdomain IS the canonical name.
   */
  readonly primaryHost?: string | null;
  /**
   * The published version of the theme being served.
   *
   * Travels with the resolution so `asset_url` can put it in every asset URL —
   * which is what lets those responses be cached for a year instead of five
   * minutes, because publishing a change produces different URLs.
   */
  readonly themeVersion?: string | null;
  /** Set while an unpublished theme is being previewed, and never otherwise. */
  readonly preview?: { readonly suffix: string | null; readonly assetVersion: string };
  /** Set while one unpublished record is being previewed by its signed link. */
  readonly contentPreview?: boolean;
}

/**
 * Turns a hostname into a store.
 *
 * The Host header is attacker-controlled, so an implementation must look the
 * value up rather than derive a store id from it by string surgery — a
 * subdomain parsed out of the header and trusted is a tenant boundary made of
 * string manipulation.
 *
 * Returns null for a host this platform does not serve, which the transport
 * answers with a 404 rather than with any store's content.
 */
export interface StoreResolver {
  resolve(host: string): Promise<ResolvedStore | null>;
  /** Drops what is remembered about a store, whichever hostname found it. */
  forgetStore?(storeId: string): void;
  /** Drops everything remembered about every store. */
  forgetAll?(): void;
  /**
   * Why `resolve` answered nothing, when that can be told apart cheaply.
   *
   * OPTIONAL, and called only on the way to a 404 — never on a request that
   * found a store. `resolve` returns null for three different situations and a
   * visitor deserves the right one: a host nobody owns, and a store that exists
   * but has no theme, are the same answer to the transport and completely
   * different answers to a person. The second is almost always the merchant who
   * just made it, clicking "View store".
   *
   * Optional so an implementation that cannot tell — a test double, a fixture —
   * simply does not have it, and the honest default is used.
   */
  explain?(host: string): Promise<'unknown' | 'no-theme'>;
}

/**
 * What a storefront form submission does once it has been admitted.
 *
 * A port, because the storefront must not reach into the orders or customers
 * modules directly (§14.1) — and because "what happens to an enquiry" is a
 * decision that belongs to whoever owns enquiries, not to the transport that
 * received one.
 */
/**
 * Driving a checkout from the storefront.
 *
 * Every method takes the customer's token rather than an id, because the token
 * is what a URL can safely carry — an id would let somebody walk other people's
 * checkouts by counting.
 */
export interface StorefrontCheckout {
  /** Opens one from the draft request behind a cart token, returning its token. */
  open(requestToken: string): Promise<string | null>;
  /** Everything the page renders, or null if the token names nothing. */
  view(token: string): Promise<CheckoutView | null>;
  /** Records one step. Unknown fields are ignored rather than refused. */
  update(token: string, fields: Readonly<Record<string, string>>): Promise<CheckoutRefusal | null>;
  /** Places it, returning what the confirmation page shows. */
  place(token: string): Promise<PlacedView>;
  /** The confirmation, so a refresh does not re-place anything. */
  confirmation(token: string): Promise<PlacedView | null>;
}

/**
 * Why something a shopper submitted was not applied.
 *
 * A code as well as a sentence (**R32**): the sentence is what the page shows
 * today, and the code is what a theme or a translation keys off tomorrow
 * without parsing English. Gift cards need it more than most — "expired",
 * "wrong currency" and "no balance left" are different things to be told, and
 * one flat "that did not work" sends a shopper to support for all three.
 */
export interface CheckoutRefusal {
  readonly code: string;
  readonly message: string;
  /**
   * The values the code's sentence needs — dates, amounts, currencies
   * (**B66-001**).
   *
   * Absent for a refusal that has not been migrated: gift cards still carry
   * their English `message` and no values, and the renderer falls back to it
   * rather than printing a raw key. That is the honest migration path — a
   * catalogue entry arriving later changes what a shopper reads without
   * changing what this port promises.
   */
  readonly params?: Readonly<Record<string, string | number>>;
}

export interface CheckoutView {
  readonly token: string;
  readonly currency: string;
  readonly lines: readonly { title: string; quantity: number; unitPriceMinor: number }[];
  readonly subtotalMinor: number;
  /** A code the shopper applied, and what it took off. Zero when none applies. */
  readonly discountCode: string | null;
  readonly discountMinor: number;
  /** The card applied, as the page shows it back. Null when none is. */
  readonly giftCardLastFour: string | null;
  readonly giftCardMinor: number;
  readonly email: string | null;
  readonly address: Readonly<Record<string, string>> | null;
  readonly rates: readonly { code: string; name: string; description: string; totalMinor: number }[];
  readonly chosenRateCode: string | null;
  readonly methods: readonly { id: string; name: string; instructions: string | null }[];
  readonly chosenMethodId: string | null;
  readonly taxMinor: number | null;
  /**
   * The payable total, or null while a rate or the tax is still unknown.
   * One value for the Total row and for `{{ amount }}` in payment
   * instructions, so the two cannot disagree (B33-002).
   */
  readonly payableMinor: number | null;
  readonly missing: readonly string[];
  /** Set once placed, so the page can redirect instead of rendering a form. */
  readonly placedReference: string | null;
}

export interface PlacedView {
  readonly reference: string;
  readonly email: string;
  readonly totalMinor: number;
  /**
   * What a gift card paid, and what is therefore still owed.
   *
   * Both, rather than leaving the reader to subtract. The confirmation was
   * telling a customer to have the ORDER TOTAL ready for the courier while a
   * card had already paid part of it — B33-002's defect exactly, reappearing on
   * the next page along, because a total and an amount owed had been allowed to
   * be one number again.
   */
  readonly giftCardMinor: number;
  readonly amountDueMinor: number;
  readonly currency: string;
  readonly instructions: string | null;
  readonly paid: boolean;
}

export interface StorefrontSubmissions {
  /**
   * Records a quote request. Phase-1 commerce is request-only (D10), so this is
   * the storefront's conversion action.
   */
  requestQuote(input: {
    readonly contactEmail: string;
    readonly contactName: string | null;
    readonly message: string | null;
    readonly productId: string | null;
    readonly quantity: number;
  }): Promise<{ readonly reference: string }>;

  /**
   * Sends the list a shopper has been building.
   *
   * The draft already exists — the cart IS the draft — so this attaches their
   * contact details and moves it to submitted. Separate from `requestQuote`,
   * which creates a whole request for a single product enquiry.
   *
   * Goes through the orders module's own service, because submitting is what
   * records the timeline entry and emits `orders.request.submitted`. Writing
   * the status column directly would leave a request in the merchant's queue
   * that no notification ever mentioned — which is the same as not sending it.
   */
  submitRequest(input: {
    readonly requestId: string;
    readonly version: number;
    readonly contactEmail: string;
    readonly contactName: string | null;
    readonly message: string | null;
  }): Promise<{ readonly reference: string }>;

  /** Records a contact-form message. */
  contact(input: {
    readonly email: string;
    readonly name: string | null;
    readonly body: string;
    /** The page the form was on, when the form says. */
    readonly sourcePath?: string | null;
    /** Somebody leaving an address to be written to: a subscriber, not a message. */
    readonly signUp?: boolean;
  }): Promise<void>;
}

/**
 * Where rendered pages are kept between requests.
 *
 * A port rather than a concrete cache, because the two implementations differ
 * in the property that matters: an in-process map is correct on one node and
 * wrong on four, since a publish on the node that received it leaves the other
 * three serving the old theme. A shared cache fixes that and is the production
 * answer; this interface is what lets the second one arrive without the
 * storefront noticing.
 */
export interface PageCache {
  get(key: string): Promise<CachedPage | null>;
  set(key: string, page: CachedPage): Promise<void>;
  /** Retires everything for one store. */
  invalidateStore(storeId: string): Promise<void>;
  /** Retires everything for every store. */
  invalidateAll(): Promise<void>;
  /** The store's current generation, which is part of every key. */
  epochFor(storeId: string): number;
  stats(): { entries: number; bytes: number; hits: number; misses: number };
}

export interface CachedPage {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  /** Body and headers with the nonce already swapped for the placeholder. */
  readonly body: string;
  /**
   * The random marker standing in for the nonce, or null when there was none.
   *
   * Stored WITH the entry rather than fixed in code, and never sent to a
   * browser — see `domain/page-cache.ts` for why a predictable marker would let
   * injected markup borrow a live nonce.
   */
  readonly noncePlaceholder: string | null;
  /** The same body compressed around the placeholder. Absent when not worth it. */
  readonly squeezed?: SqueezedPage | null;
  readonly expiresAt: number;
}
