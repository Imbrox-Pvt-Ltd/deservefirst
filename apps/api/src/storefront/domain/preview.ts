/**
 * Storefront · domain/preview.ts
 * Where the theme editor's preview pane should point.
 *
 * The editor edits a TEMPLATE — `templates/product.json` — and a storefront
 * answers a PATH. Nothing translated between the two, so the pane was given a
 * bare `/store/preview?...`, which resolved against the ADMIN origin, collided
 * with the admin's own `/store/[handle]` route, and quietly rendered the store
 * picker inside the editor. A preview that shows the admin is worse than no
 * preview: it looks like the theme, so it is believed.
 *
 * Two rules hold this together.
 *
 * The origin is ABSOLUTE and belongs to the store. The storefront is a
 * different host from the admin by design — that is what makes it anonymous
 * traffic — so a relative URL can only ever be wrong.
 *
 * A template that names a record cannot be previewed without one. `product.json`
 * needs a product; with none, the honest answer is to say so rather than to show
 * the home page, which renders `templates/index.json` and is not what is being
 * edited.
 * Layer: domain (pure).
 */

// The one definition of what a template file is called. A second copy here
// drifted from this one the moment either gained a suffix rule.
import { templateNameOf } from './editor';

/** Templates that answer at a fixed path, needing no record. */
const FIXED_PATHS: Readonly<Record<string, string>> = {
  index: '/',
  'list-collections': '/collections',
  search: '/search',
  cart: '/cart',
  gift_card: '/gift_cards/preview',
  password: '/password',
  /**
   * Deliberately a path nothing can claim. Previewing the not-found template by
   * asking for something that exists would render a different template.
   */
  404: '/does-not-exist-preview',
};

/** Templates that answer under a prefix, given one record's handle. */
const HANDLE_PREFIXES: Readonly<Record<string, string>> = {
  product: '/products',
  collection: '/collections',
  page: '/pages',
  blog: '/blogs',
};

export type ResourceKind = 'product' | 'collection' | 'page' | 'blog';

export interface PreviewTarget {
  /** The storefront path to render, or null when one cannot be chosen. */
  readonly path: string | null;
  /** What a merchant has to create first, when `path` is null. */
  readonly needs: ResourceKind | null;
  /** Whether the template can be previewed anonymously at all. */
  readonly previewable: boolean;
}

/**
 * Where to point the preview for one template.
 *
 * `sampleHandle` is a record of the right kind, when the caller found one. It is
 * passed in rather than looked up here so this stays pure and testable — the
 * query belongs to whoever has a database.
 */
export function previewTargetFor(
  templatePath: string,
  sampleHandle?: string | null,
): PreviewTarget {
  const name = templateNameOf(templatePath);

  /**
   * Account pages need somebody signed in, and the preview frame is anonymous.
   * Rendering the sign-in page and calling it the account template would be a
   * lie of exactly the kind this module exists to stop.
   */
  // `templateNameOf` keeps only the file name, so the directory is checked on
  // the full path — `templates/customers/account.json` arrives here as `account`.
  if (templatePath.includes('templates/customers/')) {
    return { path: null, needs: null, previewable: false };
  }

  const fixed = FIXED_PATHS[name];
  if (fixed !== undefined) return { path: fixed, needs: null, previewable: true };

  const prefix = HANDLE_PREFIXES[name];
  if (prefix !== undefined) {
    if (!sampleHandle) return { path: null, needs: name as ResourceKind, previewable: true };
    return { path: `${prefix}/${sampleHandle}`, needs: null, previewable: true };
  }

  /**
   * An article lives under its blog, which needs two handles. Until the caller
   * can supply both, previewing the blog itself is closer than the home page.
   */
  if (name === 'article') {
    return sampleHandle
      ? { path: `/blogs/${sampleHandle}`, needs: null, previewable: true }
      : { path: null, needs: 'blog', previewable: true };
  }

  // An unrecognised template is not guessed at. The home page would render a
  // different template and look like a working preview.
  return { path: null, needs: null, previewable: false };
}

/**
 * The store's own storefront origin.
 *
 * A connected domain wins when the store has one, because that is where the
 * shop actually lives and where its links point. Otherwise the platform
 * subdomain, which every store has from the moment it is created.
 *
 * `port` exists for development, where the storefront shares a port with the
 * API. It is omitted for the default of the scheme, or every link carries a
 * `:443` that makes an absolute URL look hand-assembled.
 */
export function storefrontOriginFor(input: {
  readonly handle: string;
  readonly storefrontHost: string;
  readonly connectedDomain?: string | null;
  readonly scheme?: 'http' | 'https';
  readonly port?: number | null;
}): string {
  const scheme = input.scheme ?? 'https';
  const host = input.connectedDomain?.trim()
    ? input.connectedDomain.trim().toLowerCase()
    : `${input.handle}.${input.storefrontHost}`;

  const isDefaultPort =
    input.port == null || (scheme === 'https' && input.port === 443) || (scheme === 'http' && input.port === 80);

  return `${scheme}://${host}${isDefaultPort ? '' : `:${input.port}`}`;
}

/**
 * The full URL the preview frame loads.
 *
 * `design_mode=1` is what tells the theme it is being previewed — themes hide
 * pop-ups and announcement timers on that signal, and a merchant dragging a
 * section should not have a newsletter modal open over it every reload.
 */
export function previewUrlFor(input: {
  readonly origin: string;
  readonly path: string;
  readonly themeId: string;
}): string {
  const url = new URL(input.path, input.origin);
  url.searchParams.set('preview_theme_id', input.themeId);
  url.searchParams.set('design_mode', '1');
  return url.toString();
}
