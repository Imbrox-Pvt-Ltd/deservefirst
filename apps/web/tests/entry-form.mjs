/**
 * Web · tests/entry-form.mjs
 * One entry and its type, as the entry's form is given them.
 * Layer: web/tests.
 */

import { one } from './mount.mjs';

const field = (key, name, type, more = {}) => ({ key, name, type, required: false, description: null, ...more });

export const definition = {
  id: 'd', type: 'person', name: 'Person', description: null, version: 1, displayNameKey: 'name', hiddenFields: [],
  fields: [field('name', 'Name', 'single_line_text', { required: true }), field('bio', 'Bio', 'rich_text')],
  settings: {
    hasPages: true, address: 'people', listTitle: null, order: 'newest', listTemplateSuffix: null, seoTitleKey: null,
    seoDescriptionKey: 'bio', thumbnailKey: null, onStorefront: true, translatable: true,
  },
};

export const entry = {
  id: 'e', definitionId: 'd', handle: 'ann', displayName: 'Ann', status: 'draft', publishedAt: null,
  templateSuffix: null, version: 3, values: { name: 'Ann', bio: '<p>Bakes &amp; writes</p>' },
};

export const props = {
  handle: 'shop', definition, entry, usedIn: [], revisions: [], templates: [],
  clock: { timeZone: 'America/New_York', locale: 'en' }, rights: { manage: true, publish: true },
};

/** Active or draft, as the control names them. */
export const choose = (status) => one('Select', ({ label }) => label === 'metaobject.status.title').onChange(status);
