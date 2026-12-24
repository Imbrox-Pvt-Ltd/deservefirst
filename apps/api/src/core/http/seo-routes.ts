/**
 * Core · http/seo-routes.ts
 * The two routes every SEO-eligible entity gets: read the listing, save it.
 *
 * **B42-003.** Pages had this pair, then products got a copy of it, and this
 * batch adds collections and blog posts. Four hand-written copies of the same
 * twelve lines is four places for them to disagree — and one of those lines is
 * the blank-as-absent normalisation that B40-007's per-field fallback depends
 * on. If a controller stored `""` instead of null, clearing a description in
 * the admin would publish an empty snippet rather than restoring the derived
 * one, and it would look deliberate. That rule now exists once.
 *
 * What stays per entity is what genuinely differs: where the routes mount, what
 * the permissions are called, and what a blank field falls back TO. The
 * fallbacks are the entity's own words, so they cannot be generic.
 * Layer: core/http.
 */

import { buildSeoPreview, type SeoFields } from '../entity-toolkit';
import type { RouteDefinition, RouteRequest } from './controller';

/**
 * The half of the SEO port a controller needs, plus loading the entity itself.
 *
 * `load` exists so the routes can build the preview from the entity's own title
 * and body — and, more importantly, so the service proves ownership. Every
 * implementation of `seoFor`/`saveSeo` already calls its own `get` first; this
 * asks again rather than assuming, because a satellite table keyed by a
 * guessable owner id has no other guard.
 */
export interface SeoRouteEntity {
  readonly title: string;
  /** Falls back to the empty string; a product with no description is normal. */
  readonly description: string;
  /** The storefront path the preview shows, e.g. `/products/linen-shirt`. */
  readonly url: string;
}

export interface SeoRouteConfig {
  /** Where the pair mounts, e.g. `/products/:id/seo`. */
  readonly path: string;
  readonly readPermission: string;
  readonly writePermission: string;
  load(request: RouteRequest, id: string): Promise<SeoRouteEntity>;
  read(request: RouteRequest, id: string): Promise<SeoFields>;
  write(request: RouteRequest, id: string, fields: SeoFields): Promise<SeoFields>;
}

/**
 * Blank means "go back to the derivation", not "publish nothing".
 *
 * Clearing a field in the admin posts `""` — that is what pressing backspace
 * and saving produces. Storing it as a value would win over the derived
 * description on the storefront and blank the page's snippet. The storefront's
 * read normalises from the other side; both ends have to agree, which is the
 * argument for one copy of this.
 */
const text = (value: unknown): string | null => {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed === '' ? null : trimmed;
};

/**
 * What was sent, over what is stored. A field that is not sent stays as it is:
 * a screen that could not read one must not be able to empty it.
 */
const fieldsFrom = (body: Readonly<Record<string, unknown>>, stored: SeoFields): SeoFields => {
  const words = (name: 'title' | 'description' | 'canonicalUrl' | 'ogImageUrl') =>
    body[name] === undefined ? stored[name] : text(body[name]);
  const ticked = (name: 'noIndex' | 'noFollow') => (body[name] === undefined ? stored[name] : body[name] === true);
  return {
    title: words('title'),
    description: words('description'),
    canonicalUrl: words('canonicalUrl'),
    ogImageUrl: words('ogImageUrl'),
    noIndex: ticked('noIndex'),
    noFollow: ticked('noFollow'),
  };
};

/**
 * The read and the write for one entity's search listing.
 *
 * Both answer with the preview alongside the stored fields, because the panel
 * shows the merchant what a search result will look like and that prediction
 * must come from the same place the storefront's fallback does. B40-007 was
 * precisely two implementations that agreed about the fallback and disagreed
 * about whether the row was read at all.
 */
export function seoRoutes(config: SeoRouteConfig): RouteDefinition[] {
  const answer = async (request: RouteRequest, id: string, seo: SeoFields) => {
    const entity = await config.load(request, id);
    return {
      ...seo,
      preview: buildSeoPreview({
        seo,
        fallbackTitle: entity.title,
        fallbackDescription: entity.description,
        storefrontUrl: entity.url,
      }),
    };
  };

  return [
    {
      method: 'GET',
      path: config.path,
      permission: config.readPermission,
      handle: async (request) => {
        const id = request.params.id!;
        return answer(request, id, await config.read(request, id));
      },
    },
    {
      method: 'PATCH',
      path: config.path,
      permission: config.writePermission,
      handle: async (request) => {
        const id = request.params.id!;
        const fields = fieldsFrom(request.body, await config.read(request, id));
        return answer(request, id, await config.write(request, id, fields));
      },
    },
  ];
}
