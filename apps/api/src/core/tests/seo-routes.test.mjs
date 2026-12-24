/**
 * Core · tests/seo-routes.test.mjs
 * A search listing is saved field by field: what was not sent stays as it is.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { seoRoutes } from '../../../dist/core/http/seo-routes.js';

const STORED = {
  title: 'Stored', description: 'Words', canonicalUrl: 'https://a.example/x', ogImageUrl: 'https://a.example/x.png',
  noIndex: true, noFollow: true,
};

async function patch(body) {
  let written;
  const routes = seoRoutes({
    path: '/things/:id/seo', readPermission: 'r', writePermission: 'w',
    load: async () => ({ title: 'T', description: '', url: '/t' }),
    read: async () => STORED,
    write: async (_request, _id, fields) => { written = fields; return fields; },
  });
  await routes.find(({ method }) => method === 'PATCH').handle({ params: { id: '1' }, body });
  return written;
}

test('one field sent changes that one alone', async () => {
  assert.deepEqual(await patch({ title: 'New' }), { ...STORED, title: 'New' });
  assert.deepEqual(await patch({ noIndex: false }), { ...STORED, noIndex: false });
  assert.deepEqual(await patch({}), STORED);
});

test('a field sent empty is emptied, which is a choice', async () => {
  assert.deepEqual(await patch({ description: ' ', canonicalUrl: null }), { ...STORED, description: null, canonicalUrl: null });
});
