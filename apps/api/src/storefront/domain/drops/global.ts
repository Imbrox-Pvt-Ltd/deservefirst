/**
 * Storefront · domain/drops/global.ts
 * The objects present on every page: shop, request, template, navigation.
 *
 * `shop` is the one worth reading twice. A store row carries the merchant's own
 * contact details, their plan, their billing state — none of which belongs on a
 * public page, and all of which a theme would happily render if handed the row.
 * What is here is what a storefront legitimately needs to draw a header and a
 * footer, and nothing beyond it.
 *
 * `request` is the other sharp edge. It carries what a theme needs to know
 * about the page it is on, deliberately not the headers or cookies that came
 * with it: a theme reading a session cookie would turn every installed theme
 * into an account-takeover risk.
 * Layer: domain (pure).
 */

import type { StoreBrand } from '@deservefirst/contracts';

import { imageDrop } from './catalog';
import { ownFields, type LibraryFileRow } from './custom-fields';
import { metafieldDrop } from './media';
import { defineDrop, dropList, type DropFactory, pending, type DropContext } from './define';
import {
  articleDrop, blogDrop, policyDrop, type ArticleRow, type BlogRow, type PolicyRow,
} from './content';
import { asSent } from '../redirects';
import { safeUrl } from '../safe-url';
import { escapeVisitorText } from '../comment-form';

export interface ShopRow {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly domain: string;
  readonly currency: string;
  /** The store's own zone, as its settings name it. */
  readonly timeZone?: string;
  readonly description?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly address?: Readonly<Record<string, unknown>> | null;
  readonly enabledCurrencies?: readonly string[] | null;
  readonly enabledLocales?: readonly string[] | null;
  /** What a private store says to visitors. Set only while its password page is drawn. */
  readonly passwordMessage?: string | null;
  /** Whether there is a password to type. Set with the message. */
  readonly passwordSet?: boolean;
  readonly brand?: StoreBrand;
}

export interface RequestState {
  readonly path: string;
  readonly host: string;
  readonly origin: string;
  /** `index`, `product`, `collection`, `page`, `article`, `search`, `404`. */
  readonly pageType: string;
  readonly locale: string;
  readonly currency: string;
  /** True while the theme editor is rendering a preview. */
  readonly designMode: boolean;
  /** Raw query string, without the leading `?`. */
  readonly queryString?: string;
  /**
   * Escaped, read-recording parameters from `readableParams`.
   *
   * Typed as a plain record rather than the access object, because a drop
   * exposes values and the recording is the caller's business.
   */
  readonly params?: Readonly<Record<string, string>>;
  readonly page?: number;
}

export interface TemplateState {
  readonly name: string;
  readonly suffix?: string | null;
  readonly directory?: string | null;
}

export interface LinkRow {
  readonly title: string;
  readonly url: string;
  readonly type?: string | null;
  readonly active?: boolean;
  readonly current?: boolean;
  readonly children?: readonly LinkRow[];
}

export interface LinklistRow {
  readonly handle: string;
  /** What it was called before; a theme may still say so. */
  readonly earlier?: readonly string[];
  readonly title: string;
  readonly links: readonly LinkRow[];
}

export interface PaginateState {
  readonly currentPage: number;
  readonly currentOffset: number;
  readonly items: number;
  readonly pageSize: number;
  readonly basePath: string;
}

/**
 * The pattern a theme's script uses to render an amount.
 *
 * Only the symbol varies here; the placeholder is the convention every ported
 * theme already understands. A wrong symbol is visible on every price, so the
 * fallback is the ISO code rather than a guess at someone else's currency.
 */
function moneyFormatFor(currency: string): string {
  const symbols: Record<string, string> = {
    USD: '$', EUR: '€', GBP: '£', INR: '₹', JPY: '¥',
    AUD: '$', CAD: '$', NZD: '$', SGD: '$',
  };
  const symbol = symbols[currency.toUpperCase()];
  return symbol ? `${symbol}{{amount}}` : `{{amount}} ${currency.toUpperCase()}`;
}

/**
 * A policy a merchant has published — refund, privacy, terms, shipping.
 *
 * Null rather than an empty object: a theme links to `.url`, and inventing a
 * URL to a page that does not exist puts a broken link in every footer.
 */
/** One policy by kind, or null when the merchant has not written it. */
async function policyOf(kind: string, context: DropContext): Promise<unknown> {
  const load = context.load.policies as
    | (() => Promise<Readonly<Record<string, PolicyRow>>>)
    | undefined;
  const found = (await load?.())?.[kind];
  return found ? policyDrop(found, context) : null;
}

const hasBrand = (brand: StoreBrand): boolean =>
  brand.slogan !== null || brand.shortDescription !== null || Object.keys(brand.socialLinks).length > 0 ||
  [...Object.values(brand.images), ...Object.values(brand.colors)].some((part) => part !== null);

/** A picture of the brand. Null when it has left the library since. */
async function brandPicture(id: string | null, context: DropContext) {
  if (id === null) return null;
  const load = context.load.libraryFiles as
    | ((ids: readonly string[]) => Promise<readonly LibraryFileRow[]>)
    | undefined;
  const file = (await load?.([id]))?.find((row) => row.id === id);
  return file?.mimeType.startsWith('image/') ? imageDrop(file, context) : null;
}

const colorPair = (background: string | null, foreground: string | null) =>
  background === null && foreground === null ? [] : [{ background, foreground }];

/**
 * What the merchant filled in under Brand, by the names a theme asks for.
 *
 * Its words are plain text and themes print them bare, so they are made safe.
 */
export const brandDrop = defineDrop<StoreBrand>('brand', {
  logo: (brand, context) => brandPicture(brand.images.logo, context),
  square_logo: (brand, context) => brandPicture(brand.images.squareLogo, context),
  cover_image: (brand, context) => brandPicture(brand.images.coverImage, context),
  slogan: (brand) => escapeVisitorText(brand.slogan ?? ''),
  short_description: (brand) => escapeVisitorText(brand.shortDescription ?? ''),
  colors: ({ colors }) => ({
    primary: colorPair(colors.primary, colors.primaryText),
    secondary: colorPair(colors.secondary, colors.secondaryText),
  }),
  /** `shop.brand.metafields.social_links.instagram.value`. */
  metafields: ({ socialLinks }, context) => ({
    social_links: Object.fromEntries(
      Object.entries(socialLinks).map(([key, value]) => [
        key, metafieldDrop({ namespace: 'social_links', key, type: 'url', value }, context),
      ]),
    ),
  }),
});

export const shopDrop = defineDrop<ShopRow>('shop', {
  id: (shop) => shop.id,
  name: (shop) => shop.name,
  description: (shop) => shop.description ?? '',
  /**
   * Themes print this bare, so the merchant's plain text is made safe here:
   * escaped, with its line breaks kept.
   */
  password_message: (shop) =>
    escapeVisitorText(shop.passwordMessage ?? '').replace(/\n/g, '<br>'),
  /** Ours, not SC's: without a password a form to type one could only refuse. */
  password_set: (shop) => shop.passwordSet ?? false,
  /**
   * The public storefront address, not the admin one.
   *
   * A theme printing the admin host into a canonical tag or an email link would
   * send customers to a login screen they cannot use.
   */
  domain: (shop) => shop.domain,
  permanent_domain: (shop) => shop.domain,
  url: (shop) => `https://${shop.domain}`,
  secure_url: (shop) => `https://${shop.domain}`,

  /** Null for a store that has filled in none of it, so that a theme can ask. */
  brand: (shop, context) => (shop.brand && hasBrand(shop.brand) ? brandDrop(shop.brand, context) : null),
  metafields: (shop, context) => ownFields('Store', shop.id, context),

  currency: (shop) => shop.currency,
  enabled_currencies: (shop) => shop.enabledCurrencies ?? [shop.currency],
  enabled_locales: (shop) => shop.enabledLocales ?? [],

  /**
   * Contact details a storefront prints in its own footer.
   *
   * Present because themes render them and customers need them; note that the
   * merchant's billing email and phone are different fields on the store row
   * and are not these.
   */
  email: (shop) => shop.email ?? '',
  phone: (shop) => shop.phone ?? '',
  address: (shop) => shop.address ?? null,

  /**
   * Whether shoppers can have accounts here.
   *
   * False, and honestly so: there is no customer session on the storefront and
   * no orders to show one. Themes render or hide the whole account menu on
   * this, and claiming true would put a link to a page that does not exist in
   * every header.
   */
  customer_accounts_enabled: pending(
    'Shoppers have no accounts yet: no credential storage, no storefront session, '
    + 'and /account/* is handed back to the platform rather than to a theme.',
    false,
  ),

  /**
   * The payment methods a shopper can use, as short codes a theme turns into
   * icons — `['visa', 'master', 'paypal']` and so on.
   *
   * Empty, because Phase 1 takes no payments (§25). Declared rather than
   * missing for one concrete reason: a theme that counts this before drawing a
   * row of icons does arithmetic on it, and arithmetic on a missing value is
   * how the product gallery disappeared once already.
   */
  enabled_payment_types: pending(
    'Phase 1 takes no payments (§25), so no method is enabled. Declared rather '
    + 'than missing because themes count this before drawing a row of icons.',
    [] as readonly string[],
  ),

  /**
   * The store's published policies — refund, privacy, terms, shipping.
   *
   * Null until policies exist as records. Not an empty object: a theme links
   * to `shop.shipping_policy.url`, and inventing a URL to a page that does not
   * exist puts a broken link in a footer on every page.
   */
  /**
   * The store's published policies.
   *
   * Null for one a merchant has not written — themes test
   * `shop.refund_policy.body != blank` before linking, and an unwritten policy
   * appearing as a link to an empty page is worse than not being offered.
   */
  privacy_policy: (_shop, context) => policyOf('privacy', context),
  refund_policy: (_shop, context) => policyOf('refund', context),
  shipping_policy: (_shop, context) => policyOf('shipping', context),
  terms_of_service: (_shop, context) => policyOf('terms_of_service', context),
  subscription_policy: (_shop, context) => policyOf('subscription', context),

  /**
   * How money is written, for the theme's own JavaScript.
   *
   * The theme's cart script formats prices in the browser and reads these to
   * know how. Without them it falls back to a hardcoded dollar format, so a
   * store in rupees showed dollars the moment a line was added to the cart.
   */
  /**
   * This used to return the bare currency code, and that was not merely
   * unhelpful — it broke the cart. The theme's script does
   * `format.match(/\{\{\s*(\w+)\s*\}\}/)[1]`, and a string with no
   * placeholder makes `match` return null, so indexing it throws and every
   * price the browser renders disappears with it.
   */
  money_format: (shop) => moneyFormatFor(shop.currency),
  money_with_currency_format: (shop) => `${moneyFormatFor(shop.currency)} ${shop.currency}`,

  /**
   * Ours, not SC's: the newest posts of every blog, for a home page nobody has
   * chosen a blog for. A theme that guessed a handle went empty at a rename.
   */
  newest_articles: async (_shop, context) => {
    const load = context.load.newestArticles as
      | (() => Promise<readonly ArticleRow[]>)
      | undefined;
    return dropList(articleDrop, (await load?.()) ?? [], context);
  },
  /** The store's blogs, the first made first. Ours too. */
  blogs: async (_shop, context) => {
    const load = context.load.allBlogs as (() => Promise<readonly BlogRow[]>) | undefined;
    return dropList(blogDrop, (await load?.()) ?? [], context);
  },

  products_count: (_shop, context) =>
    (context.load.productCount as (() => number) | undefined)?.() ?? 0,
  collections_count: (_shop, context) =>
    (context.load.collectionCount as (() => number) | undefined)?.() ?? 0,
  types: (_shop, context) =>
    (context.load.productTypes as (() => readonly string[]) | undefined)?.() ?? [],
  vendors: (_shop, context) =>
    (context.load.productVendors as (() => readonly string[]) | undefined)?.() ?? [],
});

export const requestDrop = defineDrop<RequestState>('request', {
  path: (request) => request.path,
  host: (request) => request.host,
  origin: (request) => request.origin,
  page_type: (request) => request.pageType,
  locale: (request) => request.locale,

  /** The full URL, for canonical tags and share links. */
  url: (request) => `${request.origin}${request.path}${request.queryString ? `?${request.queryString}` : ''}`,

  /**
   * The query string, escaped like the parameters are.
   *
   * Present because themes build "keep my filters" links from it, and building
   * one by hand from `params` loses any key the theme did not think of.
   */
  query_string: (request) =>
    (request.queryString ?? '')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;'),

  /**
   * Query parameters, already escaped, with every read recorded.
   *
   * The reference product withholds these entirely and it is right to be
   * careful: Liquid does not escape output, so a raw parameter rendered into a
   * page is reflected script, and a cached page built from one visitor's URL is
   * served to the next. `request-params.ts` answers both — the values arrive
   * safe, and the keys a render touched become the cache key.
   *
   * So a theme CAN write `{% if request.params.view == 'grid' %}` and
   * `{{ request.params.utm_campaign }}`, which is the thing themes have always
   * needed and worked around with JavaScript.
   */
  params: (request) => request.params ?? {},

  /** The page number, which paginate reads rather than trusting the template. */
  page: (request) => request.page ?? 1,
  /**
   * True only while the editor previews the theme.
   *
   * Themes use it to disable autoplay and lazy loading so a merchant sees every
   * section at once. Getting it wrong the other way — true in production —
   * would ship a slower storefront to customers.
   */
  design_mode: (request) => request.designMode,
  visual_preview_mode: () => false,
});

export const templateDrop = defineDrop<TemplateState>('template', {
  name: (template) => template.name,
  suffix: (template) => template.suffix ?? null,
  directory: (template) => template.directory ?? null,
});

/** How many further levels there are, which is what a theme picks a layout by. */
function levelsBeneath(links: readonly LinkRow[] | undefined): number {
  return links?.length ? 1 + Math.max(...links.map((link) => levelsBeneath(link.children))) : 0;
}

function anyBeneath(link: LinkRow, test: (child: LinkRow) => boolean): boolean {
  return (link.children ?? []).some((child) => test(child) || anyBeneath(child, test));
}

export const linkDrop: DropFactory<LinkRow> = defineDrop<LinkRow>('link', {
  title: (link) => link.title,
  /**
   * A theme prints this into an href, and a merchant can type anything into a
   * menu. Addresses inside the store follow the language the page is read in.
   */
  url: (link, context) => {
    const typed = safeUrl(link.url ?? '');
    // Spelled as the page itself says its address, which a theme compares it to.
    const url = /^\/(?:pages|blogs)\//.test(typed) ? asSent(typed) : typed;
    return /^\/(?!\/)/.test(url) ? `${context.rootPath ?? ''}${url}` : url;
  },
  type: (link) => link.type ?? 'http_link',
  active: (link) => link.active ?? false,
  current: (link) => link.current ?? false,
  child_active: (link) => anyBeneath(link, (child) => child.active ?? false),
  child_current: (link) => anyBeneath(link, (child) => child.current ?? false),
  /**
   * Child links, recursively.
   *
   * Depth is bounded by the menu the merchant built rather than by a rule here;
   * a cycle is impossible because a menu is stored as a tree, not as edges.
   */
  links: (link, context) => dropList(linkDrop, link.children ?? [], context),
  levels: (link) => levelsBeneath(link.children),
  object: () => null,
});

export const linklistDrop = defineDrop<LinklistRow>('linklist', {
  handle: (list) => list.handle,
  title: (list) => list.title,
  links: (list, context) => dropList(linkDrop, list.links, context),
  levels: (list) => levelsBeneath(list.links),
});

/**
 * Pagination, computed rather than stored.
 *
 * `parts` is what a theme actually renders — the numbered links with gaps —
 * and building it here means every theme gets the same, correct ellipsis
 * behaviour instead of each reimplementing it in Liquid.
 */
export const paginateDrop = defineDrop<PaginateState>('paginate', {
  current_page: (state) => state.currentPage,
  current_offset: (state) => state.currentOffset,
  items: (state) => state.items,
  page_size: (state) => state.pageSize,
  pages: (state) => Math.max(1, Math.ceil(state.items / Math.max(1, state.pageSize))),

  previous: (state) =>
    state.currentPage > 1
      ? { title: '&laquo; Previous', url: pageUrl(state.basePath, state.currentPage - 1), is_link: true }
      : null,
  next: (state) => {
    const pages = Math.max(1, Math.ceil(state.items / Math.max(1, state.pageSize)));
    return state.currentPage < pages
      ? { title: 'Next &raquo;', url: pageUrl(state.basePath, state.currentPage + 1), is_link: true }
      : null;
  },

  parts: (state) => {
    const pages = Math.max(1, Math.ceil(state.items / Math.max(1, state.pageSize)));
    const current = state.currentPage;
    const parts: { title: string; url: string; is_link: boolean }[] = [];

    /**
     * First, last, and a window around the current page — with a gap marker
     * where numbers were skipped. A paginator that lists 400 pages is a row of
     * numbers nobody can use and a lot of markup nobody reads.
     */
    const shown = new Set<number>([1, pages, current - 1, current, current + 1]);
    let previousShown = 0;

    for (let page = 1; page <= pages; page++) {
      if (!shown.has(page)) continue;
      if (page - previousShown > 1) parts.push({ title: '…', url: '', is_link: false });
      parts.push({
        title: String(page),
        url: page === current ? '' : pageUrl(state.basePath, page),
        is_link: page !== current,
      });
      previousShown = page;
    }

    return parts;
  },
});

function pageUrl(basePath: string, page: number): string {
  const [path, query = ''] = basePath.split('?');
  const params = new URLSearchParams(query);
  if (page <= 1) params.delete('page');
  else params.set('page', String(page));
  const rendered = params.toString();
  return rendered === '' ? (path as string) : `${path}?${rendered}`;
}
