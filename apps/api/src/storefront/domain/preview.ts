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

import { CONTENT_PREVIEW_PARAM } from './content-preview';
// The one definition of what a template file is called. A second copy here
// drifted from this one the moment either gained a suffix rule.
import { templateNameOf } from './editor';
import { documentKindOf } from './editor-documents';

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

export type ResourceKind = 'product' | 'collection' | 'page' | 'blog' | 'article' | 'entry';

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
  // A header, a footer and the theme's colours are on every page; the home page
  // is the one every store has.
  const kind = documentKindOf(templatePath);
  if (kind === 'group' || kind === 'settings') return { path: '/', needs: null, previewable: true };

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

  // A post lives under its blog, so its sample is `blog-handle/post-handle`.
  if (name === 'article') {
    return sampleHandle?.includes('/')
      ? { path: `/blogs/${sampleHandle}`, needs: null, previewable: true }
      : { path: null, needs: 'article', previewable: true };
  }

  // The sample is the whole path: a type chooses the address its pages are at.
  if (name === 'metaobject' || name === 'metaobject-list') {
    return sampleHandle?.startsWith('/')
      ? { path: sampleHandle, needs: null, previewable: true }
      : { path: null, needs: 'entry', previewable: true };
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
  /** Proves the link was issued. Without it the live theme is shown. */
  readonly token?: string;
  /** Opens one page or post visitors cannot see yet. See `content-preview`. */
  readonly contentToken?: string | null;
  /** The alternate template to show the record with. */
  readonly suffix?: string | null;
  /** False for a link to look at, rather than a frame to edit in. */
  readonly designMode?: boolean;
}): string {
  const url = new URL(input.path, input.origin);
  url.searchParams.set('preview_theme_id', input.themeId);
  if (input.token) url.searchParams.set('preview_token', input.token);
  if (input.contentToken) url.searchParams.set(CONTENT_PREVIEW_PARAM, input.contentToken);
  if (input.suffix) url.searchParams.set('view', input.suffix);
  if (input.designMode !== false) url.searchParams.set('design_mode', '1');
  return url.toString();
}
