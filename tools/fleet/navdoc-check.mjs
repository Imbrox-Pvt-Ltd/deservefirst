#!/usr/bin/env node
/**
 * Does the published navigation reference still match the navigation model?
 * Usage: pnpm fleet:navdoc
 *
 * `docs/public/NAVIGATION.md` is the one document a store owner reads before
 * they trust us, and the only thing worse than no document is one that promises
 * a section the product does not serve. The board already refuses to trust what
 * an agent says about itself; this refuses to trust what a doc says about the
 * code. Both read the source.
 *
 * Checks two directions: every primary section in the model appears in the doc,
 * and every section the doc marks available is NOT marked `soon` in the model.
 *
 * Layer: tools.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolve, readRegistry } from './lib/fleet.mjs';

// Both paths come from the `navigation` pod's own territory in the registry:
// the model it owns, and the published directory it owns. Naming either here
// would be the second place a path lives.
const nav = readRegistry().pods.find((p) => p.id === 'navigation');
const modelPath = resolve(nav.owns.find((o) => o.endsWith('navigation.ts')));
const docPath = resolve(`${nav.owns.find((o) => o === 'docs/public')}/NAVIGATION.md`);

/**
 * Read the model's primary rail. Parsing source with a regex is normally the
 * wrong tool, but the alternative here is building the TypeScript package to
 * ask it a question about its own literals, and the shape being read — `id:` and
 * a `soon(` wrapper — is the shape the file's own rule already guarantees.
 */
function readModel() {
  const text = readFileSync(modelPath, 'utf8');
  const start = text.indexOf('export function coreNavigation');
  const end = text.indexOf('\n}', start);
  const lines = text.slice(start, end).split('\n');

  // `id:` and `label:` sit on one line for short entries and on separate lines
  // for any entry with children, so an entry is read as a small window rather
  // than a line. The first version of this matched per line and silently lost
  // every section that has children — which is most of the rail.
  const entries = [];
  for (let i = 0; i < lines.length; i += 1) {
    const id = lines[i].match(/id: '([a-z0-9-]+)'/);
    if (!id) continue;
    // An entry runs until the next `id:` — a child's, or the next sibling's —
    // so its own fields are exactly that span. A fixed-width window read
    // `icon` off the wrong line: inline entries declared it and multi-line ones
    // appeared not to, which made Agentic rail-level and Online Store not.
    let stop = i + 1;
    while (stop < lines.length && !/id: '[a-z0-9-]+'/.test(lines[stop])) stop += 1;
    const window = lines.slice(i, stop).join('\n');
    const label = window.match(/label: '([^']+)'/);
    if (!label) continue;
    // `soon({ id: 'x' … })` inline, or a bare `soon({` opening this entry on the
    // line immediately above. A wider lookback reads the PREVIOUS entry's
    // wrapper and marks this one unavailable — which is what it did to
    // Analytics, sitting directly under a `soon`-wrapped Finance.
    const openedBySoon = /soon\(\{\s*$/.test(lines[i - 1] ?? '');
    const inlineSoon = /soon\(\{/.test(lines[i]);
    // A rail-level entry is one the shell draws a glyph for; children carry no
    // icon. Deriving it beats listing the section ids here, which is a second
    // copy of the rail that goes stale the first time a section is added.
    const railLevel = /icon: '/.test(window);
    entries.push({
      id: id[1],
      label: label[1],
      unavailable: openedBySoon || inlineSoon,
      railLevel,
    });
  }
  return entries;
}

/** Read the doc's own table: label -> whether it claims the section is present. */
function readDoc() {
  const text = readFileSync(docPath, 'utf8');
  const claims = new Map();
  for (const line of text.split('\n')) {
    const row = line.match(/^\|\s*\*\*([^*]+)\*\*\s*\|.*\|\s*([^|]+?)\s*\|\s*$/);
    if (!row) continue;
    const [, label, availability] = row;
    if (!/^(yes|not yet)/.test(availability)) continue;
    claims.set(label.trim(), availability.startsWith('yes'));
  }
  // Sub-rows carry no bold label; the doc states them inline in the parent row.
  for (const line of text.split('\n')) {
    const sub = line.match(/^\|\s*\|\s*\*([^*]+)\*\s*\|\s*([^|]+?)\s*\|\s*$/);
    if (sub) claims.set(sub[1].trim(), sub[2].trim().startsWith('yes'));
  }
  return claims;
}

const model = readModel();
const doc = readDoc();
const problems = [];

const primary = model.filter((e) => e.railLevel);

for (const entry of primary) {
  if (!doc.has(entry.label)) {
    problems.push(`model has "${entry.label}" — the published reference does not list it`);
    continue;
  }
  const docSaysPresent = doc.get(entry.label);
  if (docSaysPresent && entry.unavailable) {
    problems.push(`doc says "${entry.label}" is in this install; the model marks it unavailable`);
  }
  if (!docSaysPresent && !entry.unavailable) {
    problems.push(`doc says "${entry.label}" is not in this install; the model serves it`);
  }
}

for (const label of doc.keys()) {
  if (!model.some((e) => e.label === label)) {
    problems.push(`published reference lists "${label}" — no such entry in the navigation model`);
  }
}

if (problems.length) {
  process.stderr.write('navdoc-check FAILED\n');
  for (const p of problems) process.stderr.write(`  - ${p}\n`);
  process.exit(1);
}
process.stdout.write(`navdoc-check OK — ${primary.length} primary sections agree with docs/public/NAVIGATION.md\n`);
