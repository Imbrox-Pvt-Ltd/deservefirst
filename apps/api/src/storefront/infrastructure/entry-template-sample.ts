/**
 * Storefront · infrastructure/entry-template-sample.ts
 * A page on which the theme editor can show a template for entries.
 *
 * `metaobject/recipe` is shown on a recipe. The general one is shown on a type
 * the theme has no template of its own for: on any other, the page drawn would
 * not be the one being edited.
 * Layer: infrastructure.
 */

import { contentTypePath, publishesPages } from '@deservefirst/contracts';

import type { Query } from '../../core/query';
import { entriesOf, typeNamed } from './sql-content-types';

/** How many types are looked through for one with something to show. */
const MOST_TYPES = 20;

const ENTRY_TEMPLATE = /^templates\/(metaobject(?:-list)?)(?:\/([^./]+))?\./;

export async function sampleEntryPath(
  query: Query,
  storeId: string,
  templatePath: string,
  paths: Iterable<string>,
): Promise<string | null> {
  const [, kind, own] = ENTRY_TEMPLATE.exec(templatePath) ?? [];
  if (!kind) return null;

  let names = own ? [own] : [];
  if (!own) {
    const taken = new Set([...paths].map((path) => ENTRY_TEMPLATE.exec(path)).filter((read) => read?.[1] === kind).map((read) => read?.[2]));
    const rows = await query
      .table<{ type: string }>('metaobject_definitions', { scope: 'none' })
      .select('type')
      .where('store_id', storeId)
      .where('has_pages', true)
      .whereNull('deleted_at')
      .orderBy('name', 'ASC')
      .orderBy('id', 'ASC')
      .limit(256)
      .get();
    names = rows.map(({ type }) => String(type)).filter((type) => !taken.has(type)).slice(0, MOST_TYPES);
  }

  for (const name of names) {
    const type = await typeNamed(query, storeId, name);
    if (!type || !publishesPages(type.settings)) continue;
    if (kind === 'metaobject-list') return contentTypePath(type.settings.address);
    const { entries } = await entriesOf(query, storeId, type.id, { order: type.settings.order, limit: 20, offset: 0 });
    // One saved before every entry got a handle has no page.
    const shown = entries.find(({ url }) => url !== null);
    if (shown?.url) return shown.url;
  }
  return null;
}
