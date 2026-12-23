/**
 * UI · tests/dashboard-words.test.mjs
 * Every dashboard card a module declares has its words in both catalogues.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { EN } from '../src/i18n/en.ts';
import { FR } from '../src/i18n/fr.ts';

const API = join(dirname(fileURLToPath(import.meta.url)), '../../../apps/api/src');
const manifests = readdirSync(API, { recursive: true }).filter((file) => file.endsWith('.manifest.ts'));

function cards() {
  return manifests.flatMap((file) => {
    const source = readFileSync(join(API, file), 'utf8');
    const start = source.indexOf('  dashboards: [');
    if (start === -1) return [];
    const block = source.slice(start, source.indexOf('\n  ],', start));
    return block.split(/\n    \{/).slice(1).map((card) => {
      const read = (name) => card.match(new RegExp(`\\b${name}:\\s*'([^']*)'`))?.[1];
      return { id: read('id'), kind: read('kind'), label: read('label'), description: read('description') };
    });
  }).filter((card) => card.kind !== 'checklist');
}

test('every declared card says the same thing in the catalogue, and says it in French', () => {
  const all = cards();
  assert.ok(all.length >= 17, `read ${all.length} cards`);
  for (const card of all) {
    for (const part of ['label', 'description']) {
      if (card[part] === undefined) continue;
      const key = `dashboard.${card.id}.${part}`;
      assert.equal(EN[key], card[part], key);
      assert.ok(FR[key], `${key} has no French`);
    }
  }
});
