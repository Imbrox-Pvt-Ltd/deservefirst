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

test('every file this repository changed can still be recognised as one it shipped', () => {
  const root = join(import.meta.dirname, '../seed-theme');
  for (const [path, ids] of Object.entries(SHIPPED)) {
    assert.ok(ids.every((entry) => /^[0-9a-f]{40}$/.test(entry)), path);
    assert.ok(!ids.includes(id(readFileSync(join(root, path)))), `${path} is current, so it needs no entry`);
  }
});

test('another theme is not touched', () => {
  assert.equal(planUpgrade(new Map([['templates/page.liquid', Buffer.from('{{ page.title }}')]]), new Map()), null);
});
