/**
 * Web · tests/refusal-words.test.mjs
 * What a refused action says to somebody who does not read English, and that
 * every key the API can answer with has words.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { createTranslator } from '../../../packages/ui/src/i18n/translate.ts';
import { api, refuse, source } from './mount.mjs';

const { inReadersWords } = source('lib/refusal-words.ts');
const { namedValues, permissionLabel, roleName } = source('lib/declared-words.ts');
const { roleLabel } = source('lib/staff-access.ts');
const in_ = (locale) => createTranslator({ en: EN, fr: FR }, locale);
const said = (locale, refused) =>
  inReadersWords(in_(locale), locale, { code: 'validation_failed', title: '', status: 422, detail: 'English.', ...refused });

test('a refusal is said by its key, with the permission named and not spelled', () => {
  const refused = { reason: 'organization.roles.error.notYours', params: { permission: 'content.manage' } };
  assert.match(said('fr-CA', refused).detail, /« Gérer le contenu »/);
  assert.match(said('en-US', refused).detail, /“Manage content”/);
});

test('a page that refuses by itself names the permission too', () => {
  const values = namedValues(in_('en-US'), { permission: 'content.manage', other: 1 });
  assert.deepEqual(values, { permission: 'Manage content', other: 1 });
  assert.match(in_('en-US')('access.denied.permissionMissing', values), /“Manage content”/);
  assert.match(readFileSync(new URL('../components/ErrorState.tsx', import.meta.url), 'utf8'), /t\(message, namedValues\(t, messageValues\)\)/);
});

test('without a key, English keeps its sentence and French gets what the code means', () => {
  assert.equal(said('en-US', { code: 'not_found' }).detail, 'English.');
  assert.equal(said('fr-CA', { code: 'not_found' }).detail, FR['error.code.notFound']);
  // Only the sentence knows which value was wrong.
  assert.equal(said('fr-CA', {}).detail, 'English.');
  assert.equal(said('fr-CA', { reason: 'nobody.wrote.this' }).detail, 'English.');
});

test('an action hands its screen the translated sentence', async () => {
  const { connectDomain } = source('app/actions/domains.ts');
  api(() => { throw refuse(409, { code: 'conflict', reason: 'domains.error.here', params: { host: 'a.example.com' } }); });
  // The stand-in translator answers with the key and its values.
  assert.deepEqual(await connectDomain('shop', 'a.example.com'), {
    ok: false,
    error: 'domains.error.here {"host":"a.example.com"}',
  });
});

test('permissions and built-in roles are named, and an organisation’s own words are kept', () => {
  const t = in_('fr-CA');
  assert.equal(permissionLabel(t, { key: 'files.write', label: 'Manage files' }), 'Gérer les fichiers');
  assert.equal(permissionLabel(t, { key: 'later.thing', label: 'A later thing' }), 'A later thing');
  assert.equal(roleName(t, { name: 'Organization owner', system: true }), 'Propriétaire de l’organisation');
  assert.equal(roleName(t, { name: 'Staff', system: false }), 'Staff');
  // The chooser that gives a role says it the same way.
  assert.equal(roleLabel(t, { name: 'Organization owner', preset: null, system: true }), 'Propriétaire de l’organisation');
  assert.equal(roleLabel(t, { name: 'Staff', preset: null, system: false }), 'Staff');
});

const API = new URL('../../api/src', import.meta.url).pathname;
const files = readdirSync(API, { recursive: true })
  .filter((file) => file.endsWith('.ts'))
  .map((file) => readFileSync(join(API, file), 'utf8'));
const wordless = (keys) => [...new Set(keys)].filter((key) => !(key in EN) || !(key in FR));

test('every permission a store or an organisation can give has a name in both languages', () => {
  const declared = files.flatMap((text) =>
    [...text.matchAll(/key: '([\w.]+)',\s*label: [\s\S]{0,500}?categories: \[([^\]]*)\]/g)]
      .filter(([, , categories]) => /'(store|organization)'/.test(categories))
      .map(([, key]) => `permission.${key}`),
  );
  assert.ok(declared.length > 40, `found ${declared.length}`);
  assert.deepEqual(wordless(declared), []);
});

test('every refusal these areas can answer with has words in both languages', () => {
  const area = /['`]((?:domains\.(?:error|check)|content\.error|store\.error|identity\.error|organization\.roles\.error|seo\.error|security\.error|themes\.error|files\.error|auth\.error|error\.code)\.[\w.-]+)['`]/g;
  const keys = files.flatMap((text) => [...text.matchAll(area)].map(([, key]) => key));
  const domains = readFileSync(join(API, 'storefront/domain/domains.ts'), 'utf8');
  const themeRules = readFileSync(join(API, 'storefront/domain/editor.ts'), 'utf8');
  for (const [, rule] of themeRules.matchAll(/throw refuse\('(\w+)'/g)) keys.push(`themes.error.setting.${rule}`);
  const install = readFileSync(join(API, 'storefront/application/theme-install.ts'), 'utf8');
  for (const [, code] of install.matchAll(/ThemeInstallError\(\s*'([\w-]+)'/g)) keys.push(`themes.error.install.${code}`);
  const rejections = [...domains.matchAll(/ok: false,\s*reason: '([\w-]+)'/g)].map(([, reason]) => `domains.error.${reason}`);
  assert.ok(keys.length > 50 && rejections.length >= 7, `found ${keys.length} and ${rejections.length}`);
  assert.deepEqual(wordless([...keys, ...rejections]), []);
});
