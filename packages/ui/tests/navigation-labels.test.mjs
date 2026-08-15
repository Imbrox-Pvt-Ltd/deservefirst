/**
 * UI · tests/navigation-labels.test.mjs
 * The words on the rail, in the reader's language (**B70-004**).
 *
 * Batch 70 proved a French discounts page and found the navigation beside it
 * still printing `Discounts` — because a nav entry is DATA, declared in this
 * file and in module manifests, neither of which has a translator. So the
 * labels were English literals a shell copied verbatim into the DOM, and a
 * merchant who had chosen French got a French page inside an English rail.
 *
 * Every entry now carries a `labelKey` and the three frames resolve it. What is
 * pinned here is the part that a screenshot cannot show and a unit test of the
 * composer would miss:
 *
 *   1. every declared key exists in **en and fr** — a key with no entry renders
 *      as `nav.store.discounts` on somebody's rail, which is worse than the
 *      English it replaced;
 *   2. **the render edges actually call the translator** — the whole batch is
 *      cosmetic if a frame still prints `item.label`, which is exactly the
 *      shape B70-002 caught one batch ago;
 *   3. a manifest claiming a core row by id agrees with core about the words,
 *      or deliberately does not — the orders module relabels the `orders` slot
 *      to "Requests", so keys name WORDS and ids name SLOTS.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { EN } from '../dist/i18n/en.js';
import { FR } from '../dist/i18n/fr.js';
import { createTranslator } from '../dist/i18n/translate.js';
import { SETTINGS_NAV, SETTINGS_ORG_NAV, coreNavigation, corePartnerNavigation, coreDeveloperNavigation } from '../dist/navigation.js';

const ROOT = new URL('../../../', import.meta.url).pathname;

/** Every `label` / `labelKey` pair declared anywhere a shell reads from. */
function declarations() {
  const found = [];
  const walk = (text, where) => {
    for (const match of text.matchAll(/label: '([^']+)',\s*(?:\n\s*)?labelKey: '([^']+)'/g)) {
      found.push({ label: match[1], key: match[2], where });
    }
  };

  walk(readFileSync(join(ROOT, 'packages/ui/src/navigation.ts'), 'utf8'), 'navigation.ts');
  for (const file of manifests()) walk(readFileSync(file, 'utf8'), file);
  return found;
}

/** Every module manifest, found rather than listed — a new module must not be able to opt out. */
function manifests(dir = join(ROOT, 'apps/api/src'), out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) manifests(path, out);
    else if (entry.name.endsWith('.manifest.ts')) out.push(path);
  }
  return out;
}

test('every declared label key has an entry in BOTH catalogues', () => {
  /**
   * Asserted against the CATALOGUES, not through a translator — and the first
   * version of this test got that wrong in the way this whole batch is about.
   * It rendered through `createTranslator({ en, fr }, 'fr-CA')` and checked the
   * result was not the key, which a missing French entry passes: the chain
   * falls back to English, so the assertion held while the rail showed
   * `Taxes and duties` to a French merchant. That IS **B70-004**, reproduced
   * inside its own regression test.
   *
   * Found by deleting a French entry and watching the test stay green.
   */
  const declared = declarations();
  assert.ok(declared.length >= 80, `expected the whole rail, found ${declared.length}`);

  for (const { key, where } of declared) {
    assert.ok(Object.hasOwn(EN, key), `${key} (${where}) has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} (${where}) has no French entry`);
  }
});

test('a key that is the same word in French is a translation, not an omission', () => {
  /**
   * Deliberately NOT asserted as `fr !== en`, unlike the refusal catalogues.
   * Collections, Menus, Pages, Segments and Notifications are the same word in
   * both languages, and a test demanding difference would push somebody into
   * inventing a worse French word to satisfy it.
   */
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');

  assert.equal(fr('nav.store.collections'), 'Collections');
  assert.equal(fr('nav.store.discounts'), 'Réductions');
  assert.equal(fr('nav.store.orders'), 'Commandes');
  assert.equal(fr('nav.store.requests'), 'Demandes');
});

test('every entry a shell renders declares a key', () => {
  /**
   * The coverage question the catalogue check cannot answer: a row with no
   * `labelKey` at all passes every assertion above by not being declared.
   */
  const rows = [
    ...coreNavigation('acme-us').flatMap((section) => [
      ...(section.label === null ? [] : [section]),
      ...section.items.flatMap((item) => [item, ...(item.children ?? [])]),
    ]),
    ...corePartnerNavigation('org_1').flatMap((section) => [
      ...(section.label === null ? [] : [section]),
      ...section.items,
    ]),
    ...coreDeveloperNavigation('org_1').flatMap((section) => section.items),
    ...SETTINGS_NAV,
    ...SETTINGS_ORG_NAV,
  ];

  const bare = rows.filter((row) => !row.labelKey).map((row) => row.label);
  assert.deepEqual(bare, [], 'these rail entries would render an English literal');
});

test('a manifest claiming a core row agrees with core about the words', () => {
  /**
   * The merge is by id, so a module can take over a reference row — and the
   * orders module does exactly that, relabelling the `orders` slot "Requests".
   * That is why a key names the WORDS and an id names the SLOT: keying by id
   * would make `nav.store.orders` mean two things depending on which modules
   * are installed.
   */
  const byLabel = new Map();
  for (const { label, key } of declarations()) {
    const seen = byLabel.get(label);
    if (seen === undefined) byLabel.set(label, new Set([key]));
    else seen.add(key);
  }

  // Same words, same key — within a rail. `Home`, `Stores` and `Apps` appear in
  // more than one rail and keep their own keys, because two rails may diverge.
  for (const [label, keys] of byLabel) {
    const scopes = new Set([...keys].map((key) => key.split('.')[1]));
    assert.equal(
      keys.size,
      scopes.size,
      `"${label}" has ${keys.size} keys across ${scopes.size} rails: ${[...keys].join(', ')}`,
    );
  }

  // And the one deliberate disagreement is still deliberate.
  const requests = declarations().find((entry) => entry.label === 'Requests');
  assert.equal(requests?.key, 'nav.store.requests');
});

test('the frames translate rather than print the declared English', () => {
  /**
   * **B70-002**, one layer up. Sixty-five keys and two catalogues prove nothing
   * if a frame still renders `item.label`: the merchant reads the same English
   * as before while every assertion above stays green. So this reads the render
   * edges themselves.
   */
  const edges = [
    ['packages/ui/src/components/AdminFrame.tsx', /labelKey \? t\(/],
    ['packages/ui/src/components/PartnerFrame.tsx', /item\.labelKey \? t\(item\.labelKey\)/],
    ['packages/ui/src/templates/SettingsScreen.tsx', /row\.labelKey \? t\(row\.labelKey\)/],
  ];

  for (const [file, pattern] of edges) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.match(source, pattern, `${file} must resolve labelKey at the render edge`);
    assert.doesNotMatch(
      source,
      /label=\{item\.label\}|label=\{child\.label\}|>\{item\.label\}</,
      `${file} still prints a declared English literal`,
    );
  }
});

test('the shells forward the key they are given', () => {
  /**
   * The other half of the same chain: a manifest's key travels store → API →
   * DTO → shell → frame, and the shell copies the entry field by field. A field
   * left out of that copy is dropped in silence.
   */
  for (const file of [
    'apps/web/components/AdminShell.tsx',
    'apps/web/components/PartnerShell.tsx',
    'apps/web/components/DeveloperShell.tsx',
  ]) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.match(source, /labelKey/, `${file} drops labelKey between the DTO and the frame`);
  }
});

// --- the frame's own words (B71-005) ------------------------------------------

/**
 * Every `t('chrome.…')` a frame asks for, read from the frames themselves.
 *
 * Enumerated from SOURCE rather than listed here on purpose: a key added to a
 * frame and forgotten in the catalogue is exactly the failure this covers, and
 * a hand-kept list in the test would have to be updated by the same person who
 * forgot.
 */
function chromeKeys() {
  const files = [
    'packages/ui/src/components/AdminFrame.tsx',
    'packages/ui/src/components/PartnerFrame.tsx',
    'packages/ui/src/theme/color-scheme.ts',
    // The progress bar is chrome too — one word, announced rather than shown.
    'packages/ui/src/components/TopProgress.tsx',
    // The settings overlay is the screen the rail opens into, and it had the
    // same `placeholder="Search"` the topbar did.
    'packages/ui/src/templates/SettingsScreen.tsx',
  ];
  const keys = new Set();
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    for (const match of source.matchAll(/'(chrome\.[a-zA-Z.]+)'/g)) keys.add(match[1]);
  }
  return [...keys];
}

test('every chrome key a frame asks for has an entry in BOTH catalogues', () => {
  const keys = chromeKeys();
  assert.ok(keys.length >= 22, `expected the frame's vocabulary, found ${keys.length}`);

  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }
});

test('the frames print no merchant-visible English literal', () => {
  /**
   * The coverage half, and the one a catalogue check cannot give: a literal
   * that was never turned into a key is not a key anybody can look up.
   *
   * Attributes are included deliberately. `placeholder` and `aria-label` are
   * read aloud by a screen reader and shown by a browser, and they are where
   * these words survived a whole pack that swept the visible rail — a French
   * admin whose search field announces itself as "Search".
   */
  for (const file of [
    'packages/ui/src/components/AdminFrame.tsx',
    'packages/ui/src/components/PartnerFrame.tsx',
    'packages/ui/src/templates/SettingsScreen.tsx',
  ]) {
    const source = readFileSync(join(ROOT, file), 'utf8');

    assert.doesNotMatch(source, /placeholder="[^"]+"/, `${file} has a literal placeholder`);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${file} has a literal aria-label`);
    assert.doesNotMatch(
      source,
      /APPEARANCE_LABEL/,
      `${file} keeps its own copy of the appearance words`,
    );
  }
});

test('the appearance words are named once, beside the preference', () => {
  /**
   * Both frames drew this menu and both kept a private `APPEARANCE_LABEL` map
   * of English — one vocabulary, two copies, which is how one of them gets
   * translated and the other does not. The keys live with the type now.
   */
  const source = readFileSync(join(ROOT, 'packages/ui/src/theme/color-scheme.ts'), 'utf8');
  assert.match(source, /COLOR_SCHEME_LABEL_KEYS/);

  for (const preference of ['system', 'light', 'dark']) {
    assert.ok(Object.hasOwn(EN, `chrome.appearance.${preference}`));
    assert.ok(Object.hasOwn(FR, `chrome.appearance.${preference}`));
  }
});

// --- the kit's own attributes (B72-004) ---------------------------------------

/** Every file in the design system, found rather than listed. */
function uiSources(dir = join(ROOT, 'packages/ui/src'), out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) uiSources(path, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

/**
 * Attributes that carry words a person reads or hears.
 *
 * `aria-hidden`, `aria-expanded` and the rest are states, not copy — listing
 * the ones that ARE copy is shorter and does not go stale when a new state
 * attribute appears.
 */
const COPY_ATTRIBUTES = /(?:\baria-label|\bplaceholder|\balt|\btitle|\baccessibilityLabel)=(?:"[^"]+"|\{`[^`]*[A-Za-z]{3}[^`]*`\})/g;

test('no file in the design system carries a literal copy attribute', () => {
  /**
   * The sweep this batch exists for, kept as a rule rather than as a list.
   *
   * Three packs walked this admin looking for English and each found a layer
   * the last could not see: declared nav data, the frames' visible words, and
   * finally these — `aria-label="Dismiss"`, `aria-label="Pagination"`,
   * `placeholder="Leave a comment…"`. They survived because every audit read
   * what a page SHOWS, and an attribute is precisely the string a screenshot
   * cannot contain (**B72-002**).
   *
   * Template literals count: ``aria-label={`Remove ${name}`}`` is an English
   * verb and an English word order that no catalogue can reach.
   */
  const offenders = [];
  for (const file of uiSources()) {
    for (const match of readFileSync(file, 'utf8').matchAll(COPY_ATTRIBUTES)) {
      offenders.push(`${file.slice(ROOT.length)}: ${match[0]}`);
    }
  }

  assert.deepEqual(offenders, [], 'these attributes are read aloud in English whatever the locale');
});

test('every kit and panel key has an entry in BOTH catalogues', () => {
  const keys = new Set();
  for (const file of uiSources()) {
    for (const match of readFileSync(file, 'utf8').matchAll(/'((?:kit|panel)\.[a-zA-Z.]+)'/g)) {
      keys.add(match[1]);
    }
  }

  assert.ok(keys.size >= 20, `expected the kit vocabulary, found ${keys.size}`);
  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }
});

test('a name a merchant wrote travels as a value and is never translated', () => {
  /**
   * `Remove {name}` and `Select {name}` carry a tag or a row title — the
   * merchant's own words (**B67-003**). The key gives French its word order;
   * the value stays exactly as typed, which is what stops a French sentence
   * from claiming to rename somebody's data.
   */
  assert.equal(EN['kit.tag.remove'], 'Remove {name}');
  assert.equal(FR['kit.tag.remove'], 'Retirer {name}');
  assert.match(FR['kit.selectRow'], /\{name\}/);
});
