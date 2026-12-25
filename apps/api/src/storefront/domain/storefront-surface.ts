/**
 * Storefront · domain/storefront-surface.ts
 * Which parts of a storefront exist for one store, given its modules.
 *
 * A store with no catalogue is not a broken shop, it is a website. So a module
 * that is off, or was never loaded, removes its own area and nothing else
 * (§36.2): its URLs answer the theme's 404, its links are not printed, and its
 * tables are not read.
 *
 * Areas rather than module ids, because the storefront's questions are not
 * one-to-one with modules. A cart needs a catalogue to add from AND the orders
 * module that keeps the draft; a checkout needs a cart. Working that out here
 * once stops each caller from getting a different answer.
 * Layer: domain (pure).
 */

import { normaliseRedirectTarget } from './redirects';
import { resolveLocalePath, type StoreLanguages } from './locale-path';
import { matchRoute, type RouteMatch } from './routing';

export interface StorefrontSurface {
  /** Blogs, articles, pages and policies. */
  readonly content: boolean;
  /** Products, collections, recommendations and variants. */
  readonly catalog: boolean;
  /** The draft request a visitor builds, and every `/cart` URL. */
  readonly cart: boolean;
  readonly checkout: boolean;
  /** Paying with a gift card at the checkout. */
  readonly giftCards: boolean;
  readonly accounts: boolean;
}

/** Everything on, which is what a caller that was told nothing assumes. */
export const FULL_SURFACE: StorefrontSurface = {
  content: true,
  catalog: true,
  cart: true,
  checkout: true,
  giftCards: true,
  accounts: true,
};

/** The modules whose state decides the surface. */
export const SURFACE_MODULES = [
  'content',
  'catalog',
  'orders',
  'checkout',
  'gift-cards',
  'customers',
] as const;

export type SurfaceModule = (typeof SURFACE_MODULES)[number];

/** Asks about each module once, and settles what depends on what. */
export async function surfaceFrom(
  isOn: (moduleId: SurfaceModule) => Promise<boolean>,
): Promise<StorefrontSurface> {
  const states = await Promise.all(SURFACE_MODULES.map((moduleId) => isOn(moduleId)));
  const on = (moduleId: SurfaceModule): boolean => states[SURFACE_MODULES.indexOf(moduleId)] === true;

  const catalog = on('catalog');
  const cart = catalog && on('orders');
  const checkout = cart && on('checkout');

  return {
    content: on('content'),
    catalog,
    cart,
    checkout,
    giftCards: checkout && on('gift-cards'),
    accounts: on('customers'),
  };
}

/**
 * The surface as part of a cache key; empty when nothing is missing.
 *
 * Part of the key rather than an invalidation, so there is no message to miss:
 * a request reads the module state, and a page rendered under a different one
 * is simply not found. That holds on every node at once.
 */
export function surfaceKey(surface: StorefrontSurface): string {
  return (Object.keys(FULL_SURFACE) as (keyof StorefrontSurface)[])
    .filter((area) => !surface[area])
    .join(',');
}

/** Whether the area a matched route belongs to exists on this store. */
export function servesRoute(match: RouteMatch, surface: StorefrontSurface): boolean {
  if (match.account !== undefined) return surface.accounts;
  switch (match.pageType) {
    case 'product':
    case 'collection':
    case 'list-collections':
      return surface.catalog;
    case 'cart':
      return surface.cart;
    case 'page':
    case 'metaobject':
    case 'metaobject-list':
    case 'blog':
    case 'article':
      return surface.content;
    default:
      return true;
  }
}

/** The same question about a path, including the ones no template answers. */
export function servesPath(path: string, surface: StorefrontSurface): boolean {
  const first = path.split(/[?#]/)[0]!.split('/').find((segment) => segment.trim() !== '');
  switch (first) {
    case 'checkout':
      return surface.checkout;
    case 'cart':
      return surface.cart;
    case 'products':
    case 'collections':
    case 'recommendations':
    case 'variants':
      return surface.catalog;
    default:
      return servesRoute(matchRoute(path), surface);
  }
}

/**
 * The same question about an address somebody typed, full or as a path. One on
 * another site is not ours to judge, so it stays.
 */
export function servesAddress(
  address: string,
  here: { readonly surface: StorefrontSurface; readonly hosts: readonly string[]; readonly languages: StoreLanguages },
): boolean {
  const path = normaliseRedirectTarget(address, here.hosts);
  if (!path.startsWith('/') || path.startsWith('//')) return true;
  return servesPath(resolveLocalePath(path, here.languages).path, here.surface);
}

/** Whether the sitemap may list this kind of page. */
export function servesSitemapKind(kind: string, surface: StorefrontSurface): boolean {
  switch (kind) {
    case 'product':
    case 'collection':
      return surface.catalog;
    case 'page':
    case 'entry':
    case 'content-type':
    case 'article':
    case 'blog':
      return surface.content;
    default:
      return true;
  }
}

/**
 * Theme settings with links into a missing area emptied.
 *
 * A merchant who picked "all products" for a button and later turned the
 * catalogue off still has that link stored. Blank rather than removed, because
 * themes test `button_link != blank` before drawing the button.
 */
export function withoutUnavailableLinks(
  settings: Readonly<Record<string, unknown>>,
  surface: StorefrontSurface,
): Record<string, unknown> {
  const kept: Record<string, unknown> = { ...settings };
  for (const [key, value] of Object.entries(settings)) {
    if (typeof value === 'string' && value.startsWith('/') && !servesPath(value, surface)) {
      kept[key] = '';
    }
  }
  return kept;
}
