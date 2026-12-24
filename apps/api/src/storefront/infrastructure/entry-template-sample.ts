/**
 * Storefront · infrastructure/entry-template-sample.ts
 * A page on which the theme editor can show a template for entries.
 *
 * `metaobject/recipe` is shown on a recipe. The general one is shown on a type
 * the theme has no template of its own for: on any other, the page drawn would
 * not be the one being edited.
 * Layer: infrastructure.
 */

import { contentTypePath, entryPath, publishesPages } from '@deservefirst/contracts';

import type { Query } from '../../core/query';
import { SqlEditorContent } from './sql-editor-content';
import { entriesOf, typeNamed } from './sql-content-types';

/** How many types are looked through for one with something to show. */
const MOST_TYPES = 20;

const ENTRY_TEMPLATE = /^templates\/(metaobject(?:-list)?)(?:\/([^./]+))?\./;

export interface EntrySample {
  readonly id: string;
  readonly path: string;
  /** The key of its content type. */
  readonly type: string;
  /** False for one that visitors cannot open yet. */
  readonly published: boolean;
}

/**
 * What to show the template with: what somebody chose, or else the first that
 * fits. An entry is chosen as `apple-pie` for a type's own template and as
 * `recipe/apple-pie` for the general one; for a list, the type is.
 */
export async function sampleEntry(
  query: Query,
  storeId: string,
  templatePath: string,
  paths: Iterable<string>,
  chosen?: string,
): Promise<EntrySample | null> {
  const [, kind, own] = ENTRY_TEMPLATE.exec(templatePath) ?? [];
  if (!kind) return null;

  if (chosen && kind === 'metaobject') {
    const [type, handle] = own ? [own, chosen] : chosen.split('/');
    if (type && handle) {
      const found = await new SqlEditorContent(query, storeId).sample(type, handle);
      if (found) return { id: found.id, path: entryPath(found.address, found.handle), type, published: found.published };
    }
  }

  let names = own ? [own] : [];
  if (!own && chosen && kind === 'metaobject-list') names = [chosen];
  else if (!own) {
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
    if (kind === 'metaobject-list') {
      return { id: type.id, path: contentTypePath(type.settings.address), type: name, published: true };
    }
    const { entries } = await entriesOf(query, storeId, type.id, { order: type.settings.order, limit: 20, offset: 0 });
    // One saved before every entry got a handle has no page.
    const shown = entries.find(({ url }) => url !== null);
    if (shown?.url) return { id: shown.id, path: shown.url, type: name, published: true };
  }
  return null;
}
