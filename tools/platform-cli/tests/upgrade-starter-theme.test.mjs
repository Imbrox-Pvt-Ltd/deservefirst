/**
 * Platform CLI · tests/upgrade-starter-theme.test.mjs
 * An upgrade replaces what we shipped and never what a merchant wrote.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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

test('another theme is not touched', () => {
  assert.equal(planUpgrade(new Map([['templates/page.liquid', Buffer.from('{{ page.title }}')]]), new Map()), null);
});
