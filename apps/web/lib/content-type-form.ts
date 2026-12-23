/**
 * Web · lib/content-type-form.ts
 * A content type's settings, as its form holds them.
 * Layer: web/lib (pure).
 */

import { CONTENT_TYPE_LIMITS, type ContentTypeSettings } from '@deservefirst/contracts';

/** `Recettes d’été` becomes `recettes-d-ete`, so nobody has to invent an address. */
export const addressFrom = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, CONTENT_TYPE_LIMITS.address)
    .replace(/^-+|-+$/g, '');

/** What a save sends: the settings that differ, or nothing. */
export function settingsPatch(
  saved: ContentTypeSettings,
  form: ContentTypeSettings,
): { settings?: Partial<ContentTypeSettings> } {
  const changed = Object.entries(form).filter(([name, value]) => saved[name as keyof ContentTypeSettings] !== value);
  return changed.length === 0 ? {} : { settings: Object.fromEntries(changed) };
}
