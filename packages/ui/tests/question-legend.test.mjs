/**
 * UI · tests/question-legend.test.mjs
 * A question over radio buttons takes its own line once, in every browser.
 *
 * In a column WebKit counts the line of a legend twice until its group is drawn
 * again. A dialog then opened too tall and shrank under the first press, so the
 * button left the mouse and the click was lost. A legend that floats, or whose
 * fieldset stands in a plain block, is counted once.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import { styles } from './browser.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const sheet = styles.replace(/\/\*[\s\S]*?\*\//g, '');
const body = (selector) => new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?>]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(sheet)?.[1] ?? '';

test('a legend floats, and the answers begin under it', () => {
  assert.match(body('fieldset > legend'), /float: left;\s*width: 100%;/);
  assert.match(body('fieldset > legend + *'), /clear: both;/);
});

test('a group whose legend does not float stands in a block of its own', () => {
  const kept = [...sheet.matchAll(/([^{}]*)\{([^}]*)\}/g)]
    .filter(([, selector, rules]) => /\blegend\b/.test(selector) && /float: none/.test(rules))
    .map(([, selector]) => /\.([\w-]+)/.exec(selector)[1]);
  assert.deepEqual(kept, ['df-foldertree']);
  for (const file of globSync('apps/web/{app,components}/**/*.tsx', { cwd: ROOT })) {
    const text = readFileSync(`${ROOT}${file}`, 'utf8');
    for (const name of kept) {
      for (const { index } of text.matchAll(new RegExp(`<fieldset className="${name}"`, 'g'))) {
        assert.match(text.slice(0, index), /<div>\s*$/, `${file}: ${name} needs a plain block around it`);
      }
    }
  }
});
