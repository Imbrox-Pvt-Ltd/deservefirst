/**
 * Core · http/translation-routes.ts
 * The two routes every translatable entity gets: read a language, save it.
 *
 * **B53-005**, and the same argument `seo-routes.ts` makes one capability over.
 * Products got this pair hand-written in Batch 52; collections, pages and blog
 * posts all declare `translatableFields` and would have made four copies of
 * twelve lines — including the one that decides what a blank means, which is
 * the difference between "untranslated" and "blank title for every customer
 * reading in that language".
 *
 * What stays per entity is what genuinely differs: where the routes mount and
 * what the permissions are called. Everything else is the same question.
 * Layer: core/http.
 */

import { RICH_TEXT_REQUEST_BYTES } from '@deservefirst/contracts';
import type { EntityTranslations, TranslationRevisions } from '../entity-toolkit/translation-panel';
import type { RouteDefinition, RouteRequest } from './controller';

export interface TranslationRouteConfig {
  /** Where the pair mounts, e.g. `/collections/:id/translations`. */
  readonly path: string;
  readonly readPermission: string;
  readonly writePermission: string;
  /**
   * The path parameter that identifies the record — `id` for almost everything.
   *
   * Policies are addressed by KIND everywhere else in their module
   * (`PATCH /policies/:kind`), and a translations pair that suddenly called it
   * `:id` would be one URL shape for one entity (**B56-004**). The identifier a
   * caller passes is still just a string to these routes.
   */
  readonly param?: string;
  /**
   * The locale is a QUERY parameter, not part of the path.
   *
   * It selects which of one record's translations to look at, not a resource of
   * its own — `/collections/:id/translations/:locale` would suggest a merchant
   * could link to a translation the way they link to a collection. Omitting it
   * is not an error: the panel opens on the store's first other language.
   */
  read(request: RouteRequest, id: string, locale: string | null): Promise<EntityTranslations>;
  write(
    request: RouteRequest,
    id: string,
    locale: string,
    values: Readonly<Record<string, string>>,
    revisions?: TranslationRevisions,
  ): Promise<EntityTranslations>;
}

/**
 * The posted values, as strings.
 *
 * `null` and `undefined` become `''` rather than being dropped, because an
 * empty value is how a merchant CLEARS a translation — losing it here would
 * turn "delete this" into "leave it alone", silently.
 */
const textsIn = (posted: unknown): Record<string, string> => {
  if (!posted || typeof posted !== 'object' || Array.isArray(posted)) return {};

  return Object.fromEntries(
    Object.entries(posted as Record<string, unknown>).map(([field, value]) => [
      field,
      value === null || value === undefined ? '' : String(value),
    ]),
  );
};

export function translationRoutes(config: TranslationRouteConfig): RouteDefinition[] {
  return [
    {
      method: 'GET',
      path: config.path,
      permission: config.readPermission,
      handle: async (request) =>
        config.read(request, request.params[config.param ?? 'id']!, request.query.get('locale')),
    },
    {
      method: 'PATCH',
      bodyLimit: RICH_TEXT_REQUEST_BYTES,
      path: config.path,
      permission: config.writePermission,
      /**
       * The answer is the STORED state, not the posted one — so a field the
       * merchant blanked comes back cleared rather than as the empty string
       * that was sent, and "needs review" comes back cleared by the save.
       */
      handle: async (request) =>
        config.write(
          request,
          request.params[config.param ?? 'id']!,
          String(request.body.locale ?? ''),
          textsIn(request.body.values),
          textsIn(request.body.revisions),
        ),
    },
  ];
}
