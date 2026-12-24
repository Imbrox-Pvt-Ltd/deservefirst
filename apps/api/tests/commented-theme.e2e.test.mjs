/**
 * apps/api · tests/commented-theme.e2e.test.mjs
 * A theme whose JSON has comments, as one downloaded from elsewhere has: sent,
 * shown, edited and published over HTTP.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { COMMENTED, TOP } from '../src/storefront/tests/support/commented-theme.mjs';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const { writeZip } = createRequire(import.meta.url)(join(ROOT, 'apps/api/dist/core/archive/index.js'));
const skip = OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}`;
const packed = (files) => writeZip(Object.entries(files).map(([path, contents]) => ({ path, contents: Buffer.from(contents) })));

let api;
let ask;
let owner;

before(async () => {
  if (skip) return;
  api = await startOwnApi('_tcomment', { MAIL_TRANSPORT: 'memory', DF_PAGE_CACHE_TTL: '0' });
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: 'seed-store-us' });
  assert.equal((await owner.admin('PUT', '/storefront/access', { state: 'open' })).status, 200);
});
after(() => api?.stop());

const ok = async (method, path, body) => {
  const answer = await owner.admin(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
const shown = async () => {
  const { status, body } = await ask('acme-us.localhost', '/');
  assert.equal(status, 200);
  return { headings: [...body.matchAll(/<h2>(.*?)<\/h2>/g)].map(([, words]) => words), motto: /<i>(.*?)<\/i>/.exec(body)?.[1], hello: /<b>(.*?)<\/b>/.exec(body)?.[1] };
};

test('it is sent, published, shown, edited in each kind of file and published again', { skip }, async () => {
  const { themeId } = await ok('POST', '/storefront/editor/themes?name=Commented', await packed(COMMENTED));
  await ok('POST', '/storefront/editor/publish', { themeId });
  assert.deepEqual(await shown(), {
    headings: ['Top bar', 'Home /* page */', 'Default'], motto: 'https://example.test/* not a comment */ // nor this', hello: 'Hello // you',
  });

  const change = async (template, sectionId, settings) => {
    const { version } = await ok('GET', `/storefront/editor?${new URLSearchParams({ theme: themeId, template })}`);
    await ok('POST', '/storefront/editor/edit', { themeId, templatePath: template, expectedVersion: version, action: { kind: 'update_settings', sectionId, settings } });
  };
  await change('templates/index.json', 'b', { heading: 'Changed // here' });
  await change('sections/top.json', 'bar', { heading: 'Changed bar' });
  await change('config/settings_data.json', 'theme', { motto: 'Changed /* motto */' });
  await ok('POST', '/storefront/editor/publish', { themeId });
  assert.deepEqual(await shown(), {
    headings: ['Changed bar', 'Home /* page */', 'Changed // here'], motto: 'Changed /* motto */', hello: 'Hello // you',
  });
});

test('one with another mistake is refused, on the line it has in the file', { skip }, async () => {
  const sent = await owner.admin('POST', '/storefront/editor/themes?name=Wrong', await packed({ ...COMMENTED, 'templates/index.json': `${TOP}{\n  "sections": {}\n  "order": []\n}` }));
  assert.equal(sent.status, 422);
  assert.deepEqual(sent.errors.slice(1).map(({ pointer, reason }) => [pointer, reason]), [['templates/index.json:7', 'themes.problem.json']]);
});
