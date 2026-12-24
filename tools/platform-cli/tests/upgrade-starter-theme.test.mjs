/**
 * Platform CLI · tests/upgrade-starter-theme.test.mjs
 * An upgrade replaces what we shipped and never what a merchant wrote.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { FOLIO_SHIPPED } from '../src/folio-shipped.mjs';
import { SHIPPED, planUpgrade } from '../src/upgrade-starter-theme.mjs';

const HEADER = '{% comment %}\n  Layer: theme (seed fixture).\n{% endcomment %}\n';
const old = Buffer.from(`${HEADER}{{ page.title }}`);
const fixed = Buffer.from(`${HEADER}{{ page.title | escape }}`);
const edited = Buffer.from(`${HEADER}<b>{{ page.title }}</b>`);
const id = (bytes) => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

test('a shipped file is replaced, an edited one is reported, a missing one is added', (t) => {
  SHIPPED['templates/x.liquid'] = [id(old)];
  t.after(() => delete SHIPPED['templates/x.liquid']);
  const starter = new Map([
    ['templates/x.liquid', fixed],
    ['templates/y.liquid', fixed],
    ['snippets/new.liquid', fixed],
  ]);
  const mine = Buffer.from('mine');
  const plan = planUpgrade(
    new Map([['templates/x.liquid', old], ['templates/y.liquid', edited], ['assets/own.css', mine]]),
    starter,
  );
  assert.deepEqual([plan.replaced, plan.edited, plan.added], [['templates/x.liquid'], ['templates/y.liquid'], ['snippets/new.liquid']]);
  assert.equal(plan.files.get('templates/x.liquid'), fixed);
  assert.equal(plan.files.get('templates/y.liquid'), edited);
  assert.equal(plan.files.get('assets/own.css'), mine);

  const again = planUpgrade(plan.files, starter);
  assert.deepEqual([again.replaced, again.added], [[], []]);
});

test('an edited translation keeps its words and gains only the missing ones', () => {
  const words = (value) => Buffer.from(JSON.stringify(value));
  const plan = planUpgrade(
    new Map([['templates/x.liquid', edited], ['locales/fr.json', words({ a: { b: 'à moi' } })], ['locales/en.default.json', Buffer.from('{ broken')]]),
    new Map([['locales/fr.json', words({ a: { b: 'x', c: 'neuf' }, d: 'e' })], ['locales/en.default.json', words({ a: 'b' })]]),
  );
  assert.deepEqual(JSON.parse(plan.files.get('locales/fr.json')), { a: { b: 'à moi', c: 'neuf' }, d: 'e' });
  assert.deepEqual([plan.merged, plan.edited], [['locales/fr.json'], ['locales/en.default.json']]);
});

test('an edited translation with a comment in it gains the missing words too', () => {
  const plan = planUpgrade(
    new Map([['templates/x.liquid', edited], ['locales/fr.json', Buffer.from('/* top */ { "a": "à // moi", }')]]),
    new Map([['locales/fr.json', Buffer.from('{ "a": "x", "b": "neuf" }')]]),
  );
  assert.deepEqual(plan.merged, ['locales/fr.json']);
  assert.deepEqual(JSON.parse(plan.files.get('locales/fr.json')), { a: 'à // moi', b: 'neuf' });
});

test('a comment form that was not there before is reported, one that was is not', () => {
  const form = Buffer.from("{% form 'new_comment', article %}{% endform %}");
  const withForm = Buffer.from(`${HEADER}{% render 'comments' %}`);
  const starter = new Map([['templates/article.liquid', withForm], ['snippets/comments.liquid', form]]);
  const before = (files) => planUpgrade(new Map(files), starter).showsComments;
  // Edited, so it stays as it was and renders no form.
  assert.equal(before([['templates/article.liquid', edited]]), false);
  assert.equal(before([['templates/page.liquid', edited]]), true);
  assert.equal(before([['templates/article.liquid', withForm], ['snippets/comments.liquid', form]]), false);
});

for (const [folder, shipped] of [['seed-theme', SHIPPED], ['blog-theme', FOLIO_SHIPPED]]) {
  test(`${folder}: what was shipped before is listed, and what is current is not`, () => {
    const root = join(import.meta.dirname, '..', folder);
    for (const [path, ids] of Object.entries(shipped)) {
      assert.ok(ids.every((entry) => /^[0-9a-f]{40}$/.test(entry)), path);
      assert.ok(!ids.includes(id(readFileSync(join(root, path)))), `${path} is current, so it needs no entry`);
    }
  });
}

test('an unedited copy of Folio is brought up to date, and an edited page of it is kept', (t) => {
  const mark = 'Layer: theme (first-party blog theme).';
  const own = (text) => Buffer.from(`{% comment %}${mark}{% endcomment %}${text}`);
  const password = 'sections/main-password.liquid';
  const theme = { mark, shipped: { [password]: [id(own('old'))] } };
  const latest = new Map([[password, own('new')], ['sections/header.liquid', own('new')]]);
  const plan = planUpgrade(new Map([[password, own('old')], ['sections/header.liquid', own('mine')]]), latest, theme);
  assert.deepEqual([plan.replaced, plan.edited], [[password], ['sections/header.liquid']]);
  assert.equal(planUpgrade(new Map([[password, own('old')]]), latest), null, 'it is not the starter theme');
  assert.ok(FOLIO_SHIPPED[password].length > 0 && FOLIO_SHIPPED['locales/en.default.json'].length > 0);
});

test('a store with the first comments and messages gets the new ones, and one that changed them keeps its own', () => {
  const starter = new Map();
  const first = new Map();
  for (const path of ['snippets/comments.liquid', 'snippets/form-messages.liquid']) {
    starter.set(path, readFileSync(join(import.meta.dirname, '../seed-theme', path)));
    // As they were first shipped, two versions ago.
    first.set(path, readFileSync(join(import.meta.dirname, 'fixtures/starter-shipped', path)));
  }
  const paths = [...starter.keys()];
  const untouched = planUpgrade(first, starter);
  assert.deepEqual([untouched.replaced, untouched.edited], [paths, []]);
  assert.deepEqual(untouched.files, starter);

  const own = new Map([...first].map(([path, bytes]) => [path, Buffer.concat([bytes, Buffer.from('<p>Mine</p>')])]));
  const changed = planUpgrade(own, starter);
  assert.deepEqual([changed.replaced, changed.edited], [[], paths]);
  assert.deepEqual(changed.files, own);
});

test('no file stands twice in a list, where the later entry would hide the earlier', () => {
  for (const file of ['upgrade-starter-theme.mjs', 'folio-shipped.mjs']) {
    const source = readFileSync(join(import.meta.dirname, '../src', file), 'utf8');
    const paths = [...source.matchAll(/^ {2}'([^']+)': \[/gm)].map(([, path]) => path);
    assert.ok(paths.length > 10, file);
    assert.deepEqual(paths.filter((path, at) => paths.indexOf(path) !== at), [], file);
  }
});

test('another theme is not touched', () => {
  assert.equal(planUpgrade(new Map([['templates/page.liquid', Buffer.from('{{ page.title }}')]]), new Map()), null);
});
