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
 *
 * Batches 72–74 added the layers underneath, each one a place the layer above
 * could not see: the frames' own words, then every literal copy ATTRIBUTE in
 * the design system (**B72-004** / **B73-002**), and then the four shapes an
 * attribute sweep is blind to (**B73-004**) — a defaulted prop, a fallback, a
 * literal inside a `{…}` expression, and copy sitting in a data table. The
 * rules read CODE rather than text, because the first version of them went red
 * on the comments explaining them.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { EN } from '../dist/i18n/en.js';
import { FR } from '../dist/i18n/fr.js';
import { createTranslator, enumLabel } from '../dist/i18n/translate.js';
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

  // The model moved to contracts (B82-013) so the API could read the core rail;
  // `packages/ui/src/navigation.ts` is now a re-export. This walk reads the file
  // as TEXT, so it has to follow — pointed at the shim it found 26 declarations
  // instead of the whole rail and the assertion caught it.
  walk(
    readFileSync(join(ROOT, 'packages/contracts/src/navigation.ts'), 'utf8'),
    'contracts/navigation.ts',
  );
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
    // Two of them copy through one function, which is where the key is kept.
    const copy = /railRows\(contributed\)/.test(source)
      ? readFileSync(join(ROOT, 'apps/web/lib/rail-rows.ts'), 'utf8')
      : source;
    assert.match(copy, /labelKey/, `${file} drops labelKey between the DTO and the frame`);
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
    'packages/ui/src/components/DeveloperFrame.tsx',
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
    'packages/ui/src/components/DeveloperFrame.tsx',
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
 * One file's CODE, with its comments removed.
 *
 * Added in Batch 74 for a reason worth writing down: the first version of the
 * widened rule below went red on the prose that explains it. A comment reading
 * *“a sweep for `aria-label="…"` never sees this”* is not an English string a
 * merchant hears — it is the documentation of the very defect — and a rule that
 * fires on its own explanation gets satisfied by rewording the explanation,
 * which is the worst possible outcome for a file whose comments are the reason
 * anybody understands it.
 *
 * Only comments are removed. Strings and template literals stay exactly as they
 * are, because those are what the rules are looking for: this is not an escape
 * hatch, and a literal cannot be hidden by moving it into a comment — moving it
 * into a comment means it no longer renders.
 */
function code(text) {
  let out = '';
  let mode = 'code';

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (mode === 'code') {
      // `://` is a URL, not a comment. Without this a `http://…` in JSX text
      // would swallow the rest of its line — and with it, anything after.
      if (char === '/' && next === '/' && text[i - 1] !== ':') { mode = 'line'; i += 1; continue; }
      if (char === '/' && next === '*') { mode = 'block'; i += 1; continue; }
      if (char === "'" || char === '"' || char === '`') mode = char;
      out += char;
      continue;
    }

    if (mode === 'line') { if (char === '\n') { mode = 'code'; out += char; } continue; }
    if (mode === 'block') { if (char === '*' && next === '/') { mode = 'code'; i += 1; } continue; }

    // Inside a string or a template: kept verbatim, escapes included.
    out += char;
    if (char === '\\') { out += next ?? ''; i += 1; continue; }
    if (char === mode) mode = 'code';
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
    for (const match of code(readFileSync(file, 'utf8')).matchAll(COPY_ATTRIBUTES)) {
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

  // 21 after Batch 73, 43 after Batch 74's three invisible shapes.
  assert.ok(keys.size >= 40, `expected the kit vocabulary, found ${keys.size}`);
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

// --- the shapes the attribute denylist could not see (B73-004) ----------------

/**
 * Prop names that hold words a person reads or hears.
 *
 * The same judgement as `COPY_ATTRIBUTES` one section up, applied to a
 * different position: there it was the attribute an element carries, here it is
 * the parameter, the fallback and the expression that FEED one. `size`,
 * `type`, `tone` and `variant` are vocabularies the component switches on and
 * are deliberately absent — naming what is copy stays shorter than naming what
 * is not, and does not go stale when a new state prop arrives.
 */
const COPY_PROP =
  '(?:aria-label|accessibilityLabel|label|placeholder|alt|title|message|content|helpText|caption|heading|word|description)';

/** A literal that reads like `kit.selectAll` is a KEY, which is the fix, not the defect. */
const KEY_SHAPED = /^[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+$/;

/**
 * Does this literal carry words?
 *
 * Interpolations are stripped before the question is asked, because `${id}` is
 * a VALUE — the whole point of `` `Select item ${id}` `` being wrong is the
 * English around the value, not the value.
 */
function carriesCopy(literal) {
  const quote = literal[0];
  let inner = literal.slice(1, -1);
  if (quote === '`') inner = inner.replace(/\$\{[^}]*\}/g, '');
  if (KEY_SHAPED.test(inner.trim())) return false;
  return /[A-Za-z]{2}/.test(inner);
}

/**
 * `typeof children === 'string'` is a type check, not a sentence.
 *
 * The only English-looking literal that legitimately appears inside a copy
 * attribute's expression, and it appears there for a good reason: `Tag` asks
 * whether its child is a plain string before using it as a name. Removed
 * before the scan rather than allow-listed by value, so a banner that really
 * did say "string" would still be caught.
 */
const TYPE_CHECK = /typeof\s+[\w.$[\]]+\s*[=!]==?\s*(['"])\w+\1/g;

/**
 * The same allowance as `TYPE_CHECK`, generalised to any comparison.
 *
 * `typeof x === 'string'` is one instance of a bigger shape: a literal on the
 * right of an equality operator is a value being TESTED, never a sentence
 * being shown. `title={x.onFailure === 'deny' ? … : …}` is the case that
 * forced this (**B82-015**) — the enum operand was the widened rule's only
 * false positive in the whole tree.
 *
 * By SHAPE rather than by value, so a banner that really did say "deny" to a
 * reader is still caught: what is removed is the comparison, not the word.
 */
const COMPARISON = /[=!]==?\s*(['"])[^'"]*\1/g;

/** Every string and template literal inside one expression, quotes included. */
function literalsIn(expression) {
  const found = [];
  for (let i = 0; i < expression.length; i += 1) {
    const quote = expression[i];
    if (quote !== "'" && quote !== '"' && quote !== '`') continue;

    let end = i + 1;
    while (end < expression.length && expression[end] !== quote) {
      end += expression[end] === '\\' ? 2 : 1;
    }
    found.push(expression.slice(i, end + 1));
    i = end;
  }
  return found;
}

/** The `{…}` value of a JSX attribute, read to its matching brace. */
function braced(text, from) {
  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i];
    if (char === "'" || char === '"' || char === '`') {
      i += 1;
      while (i < text.length && text[i] !== char) i += text[i] === '\\' ? 2 : 1;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(from, i + 1);
    }
  }
  return text.slice(from);
}

function sweep(pattern, pick) {
  const offenders = [];
  for (const file of uiSources()) {
    const source = code(readFileSync(file, 'utf8'));
    for (const match of source.matchAll(pattern)) {
      const hit = pick(match, source);
      if (hit) offenders.push(`${file.slice(ROOT.length)}: ${hit}`);
    }
  }
  return offenders;
}

test('no copy prop is defaulted to an English string', () => {
  /**
   * **B73-004**, the first of three shapes the attribute sweep is blind to.
   *
   * `Spinner({ accessibilityLabel = 'Loading' })` could not have been fixed
   * where it stood, no matter how many translators the component acquired: a
   * default parameter binds before the body runs, so the string is already
   * chosen by the time `useTranslate()` exists. It is also nowhere near the
   * attribute it ends up in, which is why three packs of grepping for
   * `aria-label="…"` walked past it — twice, after naming it in a handoff.
   *
   * The same regex catches a module-level `const message = 'Unsaved changes'`,
   * which is the identical defect with a longer fuse.
   */
  const offenders = sweep(
    new RegExp(`\\b${COPY_PROP}\\s*=\\s*('[^']*'|"[^"]*"|\`[^\`]*\`)`, 'g'),
    (match) => (carriesCopy(match[1]) ? match[0] : null),
  );

  assert.deepEqual(offenders, [], 'a defaulted string prop is English in every locale');
});

test('no copy prop falls back to an English string', () => {
  /**
   * The second shape: `backAction.content ?? 'Back'`, `preview.title ||
   * 'Untitled'`, `` accessibilityLabel ?? `Select item ${id}` ``.
   *
   * A fallback looks like the safe half of a decision, and it is the half that
   * actually renders on the screens nobody passed the prop on — every list
   * built directly on `IndexTable`, every page whose back link is unnamed. It
   * hides from an attribute sweep by not being an attribute, and from a
   * literal sweep by being interpolated.
   */
  const offenders = sweep(
    new RegExp(`(?:^|[^\\w$])${COPY_PROP}\\s*(?:\\?\\?|\\|\\|)\\s*('[^']*'|"[^"]*"|\`[^\`]*\`)`, 'g'),
    (match) => (carriesCopy(match[1]) ? match[0].trim() : null),
  );

  assert.deepEqual(offenders, [], 'a fallback renders on exactly the screens nobody thought about');
});

test('no copy prop is handed an English literal inside an expression', () => {
  /**
   * The third shape, and the one that defeats the existing denylist most
   * completely: the attribute IS there, and its value is `{…}`.
   *
   *   aria-label={revealed ? 'Hide password' : 'Show password'}
   *   label={`Select all ${resourceName.plural}`}
   *
   * A sweep for `aria-label="…"` sees an expression and moves on. What is
   * inside it is two English sentences and an English word order.
   *
   * A catalogue key is a literal too, so `label={t('kit.selectAll', …)}` would
   * trip a naive version of this — `KEY_SHAPED` is what tells the fix apart
   * from the defect, and it is why the rule can be this blunt.
   */
  const offenders = sweep(new RegExp(`\\b${COPY_PROP}=\\{`, 'g'), (match, source) => {
    const expression = braced(source, match.index + match[0].length - 1).replace(TYPE_CHECK, '');
    const guilty = literalsIn(expression).filter(carriesCopy);
    return guilty.length > 0 ? `${match[0]}…} → ${guilty.join(' / ')}` : null;
  });

  assert.deepEqual(offenders, [], 'these are read aloud in English whatever the locale');
});

test('no copy field in a data table holds an English string', () => {
  /**
   * The fourth shape, and the one that actually shipped the defect: `Banner`
   * kept its tone words in a lookup table — `word: 'Note'` — a hundred lines
   * from the element that announces them. Copy in a data structure reads as
   * configuration, and configuration is what nobody thinks to translate.
   *
   * Two exemptions, both principled rather than a list of files:
   *
   *   1. a `label:` with a `labelKey:` beside it is a DECLARATION that names
   *      its own key — the rail, covered by the first test in this file;
   *   2. a value shaped like `richtext.bold` is already a key.
   *
   * `RichTextEditor`'s sample text needed neither. Its field was called
   * `placeholder` and held `bold text`, which is not a placeholder and not
   * chrome — it is content written into the merchant's document. It was
   * renamed to `sample` rather than exempted, because a rule that arrives with
   * an exemption list is a rule nobody believes.
   */
  const offenders = sweep(
    new RegExp(`\\b${COPY_PROP}:\\s*('[^']*'|"[^"]*"|\`[^\`]*\`)(,\\s*labelKey)?`, 'g'),
    (match) => (match[2] === undefined && carriesCopy(match[1]) ? match[0] : null),
  );

  assert.deepEqual(offenders, [], 'copy in a data structure is copy nobody remembers to translate');
});

test('the shapes that could not be seen resolve at the render edge', () => {
  /**
   * **B70-002** again, one layer down: twenty-two keys and two catalogues prove
   * nothing if the component still holds the English. The rules above say the
   * literals are gone; this says what replaced them, because "gone" is also
   * what deleting the label would look like.
   */
  const edges = [
    ['packages/ui/src/kit/Spinner.tsx', /accessibilityLabel \?\? t\('kit\.loading'\)/],
    ['packages/ui/src/kit/IndexTable.tsx', /t\('kit\.selectAll', \{ plural/],
    ['packages/ui/src/kit/IndexTable.tsx', /accessibilityLabel \?\? t\('kit\.selectRow\.item', \{ id \}\)/],
    ['packages/ui/src/kit/Banner.tsx', /wordKey: 'kit\.banner\.info'/],
    ['packages/ui/src/kit/Banner.tsx', /\{t\(skin\.wordKey\)\}/],
    ['packages/ui/src/kit/ContextualSaveBar.tsx', /message \?\? t\('kit\.saveBar\.unsaved'\)/],
    ['packages/ui/src/kit/Page.tsx', /backAction\.content \?\? t\('kit\.back'\)/],
    ['packages/ui/src/templates/ListScreen.tsx', /nameOfRow\(row\) \?\? t\('kit\.row\.position'/],
  ];

  for (const [file, pattern] of edges) {
    assert.match(readFileSync(join(ROOT, file), 'utf8'), pattern, `${file} must resolve the key itself`);
  }
});

test('the tone a banner announces is a key, and every tone has one', () => {
  /**
   * A banner with no title says its tone out loud and draws nothing — the
   * whole point being that a message distinguishable only by being pink is not
   * distinguishable to somebody who cannot see pink. Which means this word is
   * the ONLY thing a screen reader gets, and it was English in every locale.
   *
   * Read from the component's own table rather than listed here: a fifth tone
   * added without a key would otherwise pass by not being in this test.
   */
  const source = readFileSync(join(ROOT, 'packages/ui/src/kit/Banner.tsx'), 'utf8');
  const tones = [...code(source).matchAll(/^\s{2}(\w+): \{.*wordKey: '([^']+)'/gm)];

  assert.equal(tones.length, 4, 'every tone in the table must carry a key');
  for (const [, tone, key] of tones) {
    assert.ok(Object.hasOwn(EN, key), `${tone} has no English word`);
    assert.ok(Object.hasOwn(FR, key), `${tone} has no French word`);
  }

  // The one deliberate sameness: `Note` is the French word too.
  assert.equal(FR['kit.banner.info'], 'Note');
  assert.equal(FR['kit.banner.critical'], 'Erreur');
});

// --- screens that are finished, and must stay finished (B75-001) -------------

/**
 * Admin screens whose copy has been migrated, by batch.
 *
 * This is the opposite of an exemption list, and the difference matters. A
 * repo-wide sweep of `apps/web` cannot be switched on today — **B73-003**
 * counts Banner `title=` 37 / Page `title=` 23 / `placeholder=` 9 still
 * standing, and a rule introduced with thirty exceptions is a rule nobody
 * believes. So this names what IS done. It grows by one line per pack, and the
 * day it holds every screen it becomes the repo-wide rule for free.
 */
const FINISHED_SCREENS = [
  // Batch 75 keyed its refusals; Batch 76 keyed the page around them.
  'apps/web/components/RedirectList.tsx',
  // Batch 77 keyed the failure page it falls back to, so the route is done in
  // both directions — which is the bar for joining this list.
  'apps/web/app/store/[handle]/redirects/page.tsx',
  'apps/web/components/OnlineStorePreferences.tsx',
  'apps/web/app/store/[handle]/preferences/page.tsx',
  /**
   * **B82-038**, the three condition builders — and three screens rather than
   * nineteen on purpose.
   *
   * The register filed 115 declarations across 19 files in `components/`, and
   * keying all 115 was the obvious pack and the wrong one: these screens hold
   * English in their headings and their prose as well as in their tables, so a
   * declaration-only sweep would have left nineteen screens that LOOK migrated
   * — the reasoning that dated the theme placeholders in B81-004. Measured end
   * to end rather than by the filed shape, the directory holds 490 readable
   * literals, of which these three held 79.
   */
  'apps/web/components/CollectionDetail.tsx',
  'apps/web/components/SegmentDetail.tsx',
  'apps/web/components/MetaobjectDefinitionDetail.tsx',
  // **B82-036**: its dead controls and its two remaining sentences went
  // together, so it is finished rather than half-fixed.
  'apps/web/components/SignInAlternatives.tsx',
  /**
   * The next component pack: remaining `label=` / `hint:` / `title:` /
   * `helpText=` English. These four screens held the shapes a merchant
   * actually lands on — health hints, company fields, menu help, product
   * section titles — and they are finished end to end rather than swept
   * for those four names alone.
   */
  'apps/web/components/AppHealth.tsx',
  'apps/web/components/CompanyDetail.tsx',
  'apps/web/components/MenuEditor.tsx',
  'apps/web/components/ProductDetail.tsx',
  /**
   * The next component pack: the three merchant detail screens whose field
   * labels were keyed and whose remaining sentences were not. OrderDetail
   * already had its four section headings (**B81-005**); leaving Subtotal,
   * Tax and Email customer in English under those headings is the half
   * screen that row exists to name. CustomerDetail and RequestDetail were
   * the same shape one click from a list that already speaks French.
   */
  'apps/web/components/OrderDetail.tsx',
  'apps/web/components/CustomerDetail.tsx',
  'apps/web/components/RequestDetail.tsx',
];

/**
 * Text a JSX element renders directly, rather than through `{…}`.
 *
 * Two things this has to get right, both found by running it:
 *
 *   - `&rsquo;` is punctuation spelled with letters. Dropped first, because a
 *     rule that reads it as prose teaches people to avoid typography.
 *   - `=>` is not a closing tag. Without the guard, every arrow function whose
 *     body returns JSX looks like a text node — `(part) => values.includes(part)
 *     ? <code…` reads as the words "values.includes(part) ?".
 */
function jsxText(source) {
  return [...source.replace(/&[a-z]+;/g, '').matchAll(/(?<![=!<>-])>([^<>{}]*[A-Za-z]{2}[^<>{}]*)</g)]
    .map((match) => match[1].trim())
    // A semicolon or a call is code that slipped through, never copy.
    .filter((text) => text && !/[;()]/.test(text));
}

/**
 * Every `t(…)` call removed, so what a catalogue already owns is not re-read.
 *
 * Its own paren matcher rather than the brace one above, and the first version
 * of this test got that wrong in a way worth recording: handing `braced` an
 * index pointing at `(` made it run to the next `}` ANYWHERE in the file, so
 * the sweep silently skipped most of the screen and reported it clean. Found by
 * putting `Target missing` back and watching the test stay green.
 */
function withoutTranslated(source) {
  let out = '';
  for (let i = 0; i < source.length; i += 1) {
    if (!/\bt\($/.test(source.slice(Math.max(0, i - 2), i + 2)) || source[i + 1] !== '(') {
      out += source[i];
      continue;
    }

    let depth = 0;
    let j = i + 1;
    for (; j < source.length; j += 1) {
      const char = source[j];
      if (char === "'" || char === '"' || char === '`') {
        j += 1;
        while (j < source.length && source[j] !== char) j += source[j] === '\\' ? 2 : 1;
        continue;
      }
      if (char === '(') depth += 1;
      else if (char === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    i = j;
  }
  return out;
}

test('a finished screen carries no English of its own', () => {
  /**
   * **B75-001.** Batch 75 keyed the refusals this screen shows and left the
   * screen itself in English, so a French merchant read a French refusal and
   * then looked up at `URL redirects`, `Add a redirect` and `Target missing`.
   * That is the half-translated state these packs exist to end, and it is
   * invisible to every rule this repository had: the design system's sweep
   * walks `packages/ui`, and the catalogue check only sees keys somebody asked
   * for.
   *
   * What is allowed to stay a literal on a finished screen: anything with no
   * letters, and the merchant's own sample data — a path like
   * `/pages/summer-sale` or a CSV sample. Those are illustrations of THEIR
   * address space, not chrome (**B67-003**), and the shape tells them apart
   * without a list: a sample has no spaces between words.
   */
  /**
   * A sample of the merchant's own address space, not chrome.
   *
   * Told apart by SHAPE rather than by a list of allowed strings: a path starts
   * with `/`, a CSV sample carries commas, and neither has a space between two
   * words. `/pages/summer-sale` stays exactly as it is in French, because the
   * store has no French URL to offer instead (**B67-003**).
   */
  const sample = (literal) => /^[/{]/.test(literal.trim()) || literal.includes(',');

  const offenders = [];
  for (const file of FINISHED_SCREENS) {
    const source = withoutTranslated(code(readFileSync(join(ROOT, file), 'utf8')));

    for (const text of jsxText(source)) {
      if (sample(text)) continue;
      offenders.push(`${file}: >${text}<`);
    }

    for (const match of source.matchAll(COPY_ATTRIBUTES)) {
      const literal = match[0].slice(match[0].indexOf('=') + 1).replace(/^[{"'`]+|[}"'`]+$/g, '');
      // A key is the fix, not the defect — `title="error.load"` on a server
      // component is how a page with no hook still reaches the catalogue
      // (**B38-002**). Same allowance the expression rule already makes.
      if (sample(literal) || !carriesCopy(`'${literal}'`)) continue;
      offenders.push(`${file}: ${match[0]}`);
    }

    for (const match of source.matchAll(
      new RegExp(`\\b${COPY_PROP}[=:]\\s*('[^']*'|"[^"]*"|\`[^\`]*\`)`, 'g'),
    )) {
      const literal = match[1].slice(1, -1);
      if (!carriesCopy(match[1]) || sample(literal)) continue;
      offenders.push(`${file}: ${match[0]}`);
    }
  }

  assert.deepEqual(offenders, [], 'a finished screen must say nothing a catalogue has not seen');
});

/**
 * Names a COMPONENT carries that a route does not, added to the route layer's
 * own set rather than instead of it.
 *
 * `NOT_COPY_IN_A_ROUTE` is the inverted list B82-028 argued for, and the
 * argument was explicitly bounded: invert the question only where every name
 * can be accounted for, which a route is and a whole directory of components is
 * not. A SCREEN SOMEBODY HAS READ END TO END is also that scope, and it is a
 * narrower claim than the directory — so the inversion moves here per file
 * rather than per folder, and these are the extra names a screen needs: layout
 * props, the `labelKey` a table declares, and the one `helpText` that states a
 * character rule rather than a sentence.
 */
const NOT_COPY_ON_A_SCREEN = new Set([
  /**
   * The OTHER half of a `{ label, value }` pair, and the most load-bearing
   * entry here.
   *
   * A select option is a word somebody reads and a token the wire understands,
   * and this rule exists to separate them: `label` is guilty by default and
   * `value` is the token. The route layer never needed it because a route's
   * tokens are lower-case (`draft`, `transfers`) and `readableCopy` already
   * drops those; a component's are camelCase — `compareAtPrice`,
   * `inventoryQuantity` — which is a capital letter and therefore copy as far
   * as shape alone can tell. The name axis is what tells them apart, which is
   * the whole argument of this rule in one word.
   */
  'value',
  // A handler carries behaviour. Any literal DECLARED inside one is still read
  // by the pass above, which scans the file rather than this position.
  'onClick', 'onChange', 'onAction', 'onRemove', 'onSave', 'onDiscard', 'onDismiss',
  // Layout and spacing, which carry tokens rather than words.
  'minWidth', 'maxWidth', 'width', 'height', 'borderBlockEndWidth', 'borderColor',
  'borderWidth', 'borderRadius', 'inlineAlign', 'wrap', 'position', 'display',
  'alignItems', 'flex', 'fontSize',
  // A declared key is the FIX, and `readableCopy` already lets a key through —
  // these are here for the day somebody writes `labelKey: 'Something'` by hand
  // and the inversion has to catch it.
  'labelKey', 'titleKey', 'emptyKey', 'subtitleKey',
  // A country CODE on a new company location: `countryCode: 'US'`.
  'countryCode',
  // Layout the four finished screens carry that a route does not.
  'placement', 'prefix', 'currency', 'channel',
  // A preview address, not a sentence: `https://${handle}.example.test/…`.
  'storefrontUrl',
  // The detail template's slot bag. Copy inside it is still read by the
  // declaration pass, which scans the file rather than this position.
  'slotContent',
  // Consent is per channel, and the channel is a wire token: `channel="email"`.
  'channel',
  // The tax figure's SOURCE, compared rather than shown: `taxSource === 'not applicable'`.
  'taxSource',
  // Layout the order breakdown uses: `columns="1fr auto"`.
  'columns',
  // Where typed text is kept on the device: `keep={`menu:${id}`}`.
  'keep',
]);

test('a finished screen declares its words under EVERY name, not just the known ones', () => {
  /**
   * **B82-038**'s other half, and the reason the pack is three screens rather
   * than a sweep.
   *
   * The rule above is the one that has guarded a finished screen since B75-001,
   * and it reads `COPY_PROP` — a list of names somebody wrote. That list does
   * not contain `name`, `hint`, `subtitle`, `singular` or `plural`, which is
   * most of what this register row actually counted: a screen could pass it
   * with `name: 'Vendor'` and `hint: 'You have access today'` still in it, and
   * nineteen screens in this directory do exactly that today.
   *
   * So on a finished screen the question is inverted, on exactly the argument
   * B82-028 made for the route layer and with its boundary respected: the
   * inversion is honest where every name can be accounted for. It could not be
   * honest for `apps/web/components` as a directory — `` `Field ${n}` `` and
   * `` `${platformName} platform` `` live there and are not copy — and it is
   * honest for a file somebody has read line by line, which is what joining
   * `FINISHED_SCREENS` now means.
   *
   * The generated seed needed no exemption in the end. `Field 3` is written
   * into the merchant's own definition and read back as data by whoever opens
   * the store next, so it moved under a function called `seedFieldName` — the
   * same move `RichTextEditor`'s sample text made when it was renamed rather
   * than allow-listed, and for the same reason: a rule that arrives with an
   * exemption list is a rule nobody believes.
   */
  const names = new Set([...NOT_COPY_IN_A_ROUTE, ...NOT_COPY_ON_A_SCREEN]);

  /**
   * The same shape allowance the rule above makes, for the same reason.
   *
   * `readableCopy` already drops a path, but not a CSV sample — the redirects
   * importer's `placeholder` holds three lines of the merchant's own addresses,
   * which stay exactly as they are in French because the store has no French
   * URL to offer instead (**B67-003**).
   */
  const sample = (literal) => /^[/{]/.test(literal.trim()) || literal.includes(',');

  /**
   * A design token, told apart by SHAPE rather than by adding `color` and
   * `background` to the name list.
   *
   * `var(--p-color-text-secondary)` is read by the style engine and by nobody
   * else, and it is unmistakable: a CSS custom property reference cannot be
   * confused with a sentence. By shape because the names it would otherwise
   * need are the names a screen carries most of — every inline style on it —
   * and because a `title="var(--p-color-text)"` would be just as much a token
   * as a `color` is.
   */
  const token = (literal) => /^var\(--[\w-]+\)$/.test(literal.trim());

  const offenders = [];

  for (const file of FINISHED_SCREENS) {
    const source = withoutTranslated(code(readFileSync(join(ROOT, file), 'utf8')));

    const DECLARED = /\b([a-zA-Z][a-zA-Z0-9]*)\s*[:=]\s*('[^']*'|"[^"]*"|`[^`]*`)/g;
    const FALLBACK = /\b([a-zA-Z][a-zA-Z0-9]*)\s*(?:\?\?|\|\|)\s*('[^']*'|"[^"]*"|`[^`]*`)/g;

    for (const pattern of [DECLARED, FALLBACK]) {
      for (const match of source.matchAll(pattern)) {
        if (names.has(match[1])) continue;
        const literal = match[2].slice(1, -1);
        if (!readableCopy(match[2]) || sample(literal) || token(literal)) continue;
        offenders.push(`${file}: ${match[1]} ${match[2]}`);
      }
    }

    for (const match of source.matchAll(/\b([a-zA-Z][a-zA-Z0-9]*)=\{/g)) {
      if (names.has(match[1])) continue;
      const expression = braced(source, match.index + match[0].length - 1)
        .replace(TYPE_CHECK, '')
        .replace(COMPARISON, '');
      for (const literal of literalsIn(expression).filter(readableCopy)) {
        if (sample(literal.slice(1, -1))) continue;
        offenders.push(`${file}: ${match[1]}={…} ${literal}`);
      }
    }
  }

  assert.deepEqual(offenders, [], 'a finished screen holds no readable literal under any name');
});

test('the redirects screen asks for every word it draws', () => {
  /**
   * The coverage half. The rule above proves no English is LEFT; this proves
   * what replaced it is real — every key the screen asks for exists in both
   * catalogues, so nothing renders as `redirect.badge.automatic` on somebody's
   * rail.
   */
  const source = readFileSync(join(ROOT, 'apps/web/components/RedirectList.tsx'), 'utf8');
  const keys = [...source.matchAll(/'(redirect\.[a-zA-Z.]+)'/g)].map((match) => match[1]);

  assert.ok(keys.length >= 25, `expected the screen's vocabulary, found ${keys.length}`);
  for (const key of new Set(keys)) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }
});

// --- the failure page every screen shares (B76-001) ---------------------------

/** Every `<ErrorState …/>` in the admin, read from source rather than listed. */
function errorStates() {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.tsx')) {
        const source = code(readFileSync(path, 'utf8'));
        for (const match of source.matchAll(/<ErrorState\b/g)) {
          let depth = 0;
          let i = match.index;
          for (; i < source.length; i += 1) {
            if (source[i] === '{') depth += 1;
            else if (source[i] === '}') depth -= 1;
            else if (source[i] === '>' && depth === 0 && source[i - 1] === '/') break;
          }
          found.push({ file: path.slice(ROOT.length), call: source.slice(match.index, i + 1) });
        }
      }
    }
  };
  walk(join(ROOT, 'apps/web'));
  return found;
}

test('no failure page announces itself in English', () => {
  /**
   * **B76-001.** `ErrorState` is drawn by 55 routes, and every one of them
   * passed its own English: `Could not load redirects`, `Could not load this
   * transfer`, and forty copies of `Is the API running? pnpm --filter
   * @deservefirst/api start`. The redirects screen was French when it worked
   * and English the moment its API call failed — the one moment a merchant
   * most needs to read it.
   *
   * `message` is deliberately NOT checked. It carries the runtime's own words
   * — `fetch failed`, a status line — which is diagnostic detail for whoever
   * is fixing it, the same call as a refusal's `detail` on the wire (§4.9.4).
   * A caller that has something better to say passes a key there instead, and
   * four not-found screens do.
   */
  const states = errorStates();
  assert.ok(states.length >= 55, `expected every failure page, found ${states.length}`);

  const offenders = [];
  for (const { file, call } of states) {
    for (const match of call.matchAll(/\b(pageTitle|title|hint|resource)="([^"]*)"/g)) {
      if (/^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/.test(match[2])) continue;
      offenders.push(`${file}: ${match[1]}="${match[2]}"`);
    }
  }

  assert.deepEqual(offenders, [], 'a failure page must name its words, not spell them');
});

test('every key a failure page asks for is in BOTH catalogues', () => {
  /**
   * The coverage half. A `pageTitle="nav.store.produits"` typo renders the key
   * itself on a broken page, which is the one screen nobody is watching.
   */
  const keys = new Set();
  for (const { call } of errorStates()) {
    for (const match of call.matchAll(/\b(?:pageTitle|title|hint|resource|message)="([^"]*)"/g)) {
      if (/^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/.test(match[1])) keys.add(match[1]);
    }
    for (const match of call.matchAll(/'((?:error|themes|nav)\.[a-zA-Z.]+)'/g)) keys.add(match[1]);
  }

  assert.ok(keys.size >= 60, `expected the failure vocabulary, found ${keys.size}`);
  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }
});

test('a resource is a noun phrase with its own article, never a sentence', () => {
  /**
   * The seam this batch turns on, and the one worth guarding.
   *
   * `error.load` interpolates a translated NOUN, which is the only nested
   * translation this repository allows — and it is safe for exactly one
   * reason: the noun carries its own article, so French agreement is decided
   * by the noun rather than by the sentence borrowing it. A sentence that said
   * `Impossible de charger les {resource}` would be wrong the first time it
   * met `la bibliothèque de médias`.
   *
   * So: every resource is short, lower-case, and has no full stop — if one
   * ever grows into a sentence, this fails rather than quietly producing
   * "Impossible de charger Le produit n'existe pas.".
   */
  const resources = Object.keys(EN).filter((key) => key.startsWith('error.resource.'));
  assert.ok(resources.length >= 40, `expected the resource nouns, found ${resources.length}`);

  for (const key of resources) {
    for (const [locale, catalogue] of [['en', EN], ['fr', FR]]) {
      const phrase = catalogue[key];
      assert.ok(!phrase.endsWith('.'), `${key} (${locale}) reads as a sentence`);
      assert.ok(phrase.length <= 44, `${key} (${locale}) is too long to be a noun phrase`);
      assert.equal(phrase[0], phrase[0].toLowerCase(), `${key} (${locale}) is capitalised mid-sentence`);
    }
  }

  // And the sentence they go into says the same thing in both languages.
  assert.match(EN['error.load'], /\{resource\}/);
  assert.match(FR['error.load'], /\{resource\}/);
  assert.notEqual(EN['error.load'], FR['error.load']);
});

test('the hint is merchant copy, and the pnpm command is gone from all of them', () => {
  /**
   * The decision this batch was asked to make once: a package-manager command
   * is an instruction to whoever runs the server, not to whoever runs the
   * shop. Forty screens carried it. What a merchant can act on is "try again",
   * so that is what the hint says; the diagnostic still reaches an operator as
   * the `message` line.
   */
  for (const { file, call } of errorStates()) {
    assert.ok(!/pnpm|npm run|yarn /.test(call), `${file} still tells a merchant to run a command`);
  }

  assert.match(EN['error.hint.temporary'], /try again/i);
  assert.ok(!/pnpm/.test(Object.values(EN).join(' ')), 'no catalogue entry names a package manager');
  assert.ok(!/pnpm/.test(Object.values(FR).join(' ')));
});

// --- agreement that does not depend on the value (B77-002) --------------------

/**
 * Words whose form is decided by the gender of the noun beside them.
 *
 * French only — this is a fact about French, not about translation in general,
 * and the rule below says so. A catalogue that grows Spanish or German needs
 * its own list; English needs none, which is exactly why the defect was
 * invisible to everyone reading the English side.
 */
const GENDERED_BEFORE =
  '(tous|toutes|tout|toute|aucun|aucune|certains|certaines|nouveaux|nouvelles|quel|quelle|quels|quelles|ce|cet|cette|un|une)';

/** A participle or adjective that would agree with what precedes it. */
const AGREES_AFTER = /^\s*(\{count\}\s*)?[a-zàâçéèêëîïôûùüÿœ]+(é|ée|és|ées|eux|euse|euses|if|ive|ifs|ives)\b/i;

/** Placeholders that carry a NOUN whose gender the catalogue cannot know. */
const INTERPOLATED_NOUN = /\{(plural|singular|resource|name|title|module)\}/;

test('no French sentence agrees with a noun it is handed', () => {
  /**
   * **B77-002.** `kit.selectAll` said « Sélectionner tous les {plural} », which
   * imposes a gender on whatever is interpolated: right for « les produits »,
   * wrong for « les commandes ». Batch 77 found it while designing the error
   * nouns and dated it as one string on a table with no bulk actions — the
   * measurement was too small. **Five** entries assumed a gender, in BOTH
   * directions, and three of them render on every list in the admin:
   * « Aucune {plural} » was already printing « Aucune commandes » on the French
   * orders list, and nobody had reported it because the English reads fine.
   *
   * The fix is not plural machinery. It is a sentence that agrees with nothing
   * it is given: `de` and `des` serve both genders, `correspondant` is
   * invariable, « Tout est sélectionné » agrees with nothing, and where a
   * participle is unavoidable it hangs off a FIXED noun (« élément ») rather
   * than off the value.
   *
   * Deliberately a rule about ADJACENCY rather than a grammar checker: what
   * can be checked mechanically is whether a gendered word sits next to a
   * placeholder, and that is precisely the shape of every one of the five.
   */
  const before = new RegExp(`\\b${GENDERED_BEFORE}\\b(\\s+(les|des|de|du|l’|l'))?\\s*(\\{count\\}\\s*)?$`, 'i');

  const offenders = [];
  for (const [key, value] of Object.entries(FR)) {
    const at = INTERPOLATED_NOUN.exec(value);
    if (!at) continue;
    if (before.test(value.slice(0, at.index))) offenders.push(`${key}: gendered word before ${at[0]} — ${value}`);
    if (AGREES_AFTER.test(value.slice(at.index + at[0].length))) {
      offenders.push(`${key}: agreement after ${at[0]} — ${value}`);
    }
  }

  assert.deepEqual(offenders, [], 'these French strings are wrong for half the screens that use them');
});

test('the same sentence is right for a masculine AND a feminine resource', () => {
  /**
   * The other half, through the real translator rather than by reading source:
   * the point of the rewrite is that ONE string serves both, so both are
   * asserted. `produits` is masculine, `commandes` and `redirections` feminine
   * — all three are real `resourceName` values in this admin today.
   */
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');

  for (const plural of ['produits', 'commandes', 'redirections']) {
    assert.equal(fr('kit.selectAll', { plural }), `Sélectionner l’ensemble des ${plural}`);
    assert.equal(fr('list.empty', { plural }), `La liste des ${plural} est vide.`);
    assert.equal(fr('list.empty.filtered', { plural }), `Rien dans la liste des ${plural} ne correspond à ces filtres.`);
    assert.equal(fr('list.empty.search.title', { plural }), `Aucun résultat parmi les ${plural}`);
    assert.equal(fr('list.selected.all', { count: 3, plural }), `Tout est sélectionné (3 ${plural})`);
  }

  // And the count strings, which have no noun to agree with, hang their
  // participle on a fixed one (**B74-003** keeps one and many apart).
  assert.equal(fr('list.selected.one', { count: 1 }), '1 élément sélectionné');
  assert.equal(fr('list.selected.some', { count: 4 }), '4 éléments sélectionnés');

  // English is untouched by any of it.
  const en = createTranslator({ en: EN }, 'en');
  assert.equal(en('kit.selectAll', { plural: 'products' }), 'Select all products');
  assert.equal(en('list.selected.all', { count: 3, plural: 'products' }), 'All 3 products selected');
  assert.equal(en('list.empty', { plural: 'orders' }), 'No orders yet.');
});

// --- English held in STATE, not in markup (B74-001) ---------------------------

/** Every `.tsx` under `apps/web`, found rather than listed. */
function webSources(dir = join(ROOT, 'apps/web'), out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) webSources(path, out);
    else if (entry.name.endsWith('.tsx')) out.push(path);
  }
  return out;
}

/** The balanced `(…)` beginning at `from`, strings skipped. */
function callArguments(text, from) {
  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i];
    if (char === "'" || char === '"' || char === '`') {
      i += 1;
      while (i < text.length && text[i] !== char) i += text[i] === '\\' ? 2 : 1;
      continue;
    }
    if (char === '(') depth += 1;
    else if (char === ')') { depth -= 1; if (depth === 0) return text.slice(from, i + 1); }
  }
  return text.slice(from);
}

/**
 * Is this literal a SENTENCE, as opposed to a key, an id, a path or a name?
 *
 * Two shapes count: two or more words, or one word ending the way a sentence
 * ends. Everything else is data — and the two things that shape deliberately
 * lets through are the reason this rule needs no exemption list:
 *
 *   - `Field {n}` is the default NAME of a metafield the merchant then renames.
 *     One word and a number: a generated identifier, and translating it would
 *     put French into somebody's schema (**B67-003**).
 *   - an `<img …>` tag is markup written into the merchant's own document.
 *     Content, not chrome, so `<` excludes it.
 */
function isSentence(literal) {
  const quote = literal[0];
  let inner = literal.slice(1, -1);
  if (quote === '`') inner = inner.replace(/\$\{[^}]*\}/g, ' ');
  inner = inner.trim();

  if (inner === '' || inner.includes('<')) return false;
  if (KEY_SHAPED.test(inner)) return false;
  if (/^[/#.]/.test(inner) || inner.includes(',') || /^[a-z0-9_-]+$/.test(inner)) return false;
  return /[A-Za-z]{2,}\s+\S/.test(inner) || /^[A-Za-z]+[.…!?]$/.test(inner);
}

test('no component puts an English sentence into its own state', () => {
  /**
   * **B74-001.** Batch 74 keyed the design system's attributes and dated this:
   * strings that never appear in markup because they are assembled in an event
   * handler and handed to `useState`. `setBusy` with an interpolated file name
   * is the shape — invisible to a sweep for `aria-label=`, to a count of
   * `title=`, and to anybody reading JSX, which is why it survived four packs
   * of sweeping.
   *
   * The register said 13. Running this rule against the tree before touching
   * it found **81 across 51 files** — the second pack running where the
   * inherited count was a floor rather than a number (**B79-001**).
   *
   * Scoped to state setters on purpose: markup titles are **B73-003**, still
   * open and deliberately unswept, and a rule that fired on those would have
   * to ship with sixty exceptions.
   */
  const CALLS = /\b(set[A-Z]\w*|useState)\s*\(/g;

  const offenders = [];
  for (const file of webSources()) {
    const source = code(readFileSync(file, 'utf8'));
    for (const match of source.matchAll(CALLS)) {
      const args = callArguments(source, match.index + match[0].length - 1);
      for (const literal of literalsIn(args.length > 400 ? args.slice(0, 400) : args)) {
        if (isSentence(literal)) offenders.push(`${file.slice(ROOT.length)}: ${match[1]}(${literal})`);
      }
    }
  }

  assert.deepEqual(offenders, [], 'these sentences are English in every locale, and no sweep of markup can see them');
});

test('the state vocabulary is in both catalogues, and shared shapes share keys', () => {
  /**
   * The coverage half, plus the arithmetic that makes this a migration rather
   * than a rename: **47** of the 81 literals said one thing — *the write did
   * not go through* — in 47 different sentences. They are two keys now
   * (`state.actionFailed`, `state.saveFailed`), which is the difference
   * between a catalogue somebody can maintain and 47 strings nobody will keep
   * consistent.
   */
  const keys = new Set();
  for (const file of webSources()) {
    for (const match of code(readFileSync(file, 'utf8')).matchAll(/'(state\.[a-zA-Z.]+)'/g)) {
      keys.add(match[1]);
    }
  }

  // 17 until the partner organization got refusals of its own, one a field
  // (`partner.profile.*`), and the two for its name and agreement went.
  assert.ok(keys.size >= 15, `expected the state vocabulary, found ${keys.size}`);
  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }

  // The merchant's own file name is a value; the sentence around it is ours.
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');
  assert.equal(fr('state.upload.busy', { name: 'Reçu 2026.pdf' }), 'Téléversement de Reçu 2026.pdf…');
  assert.match(fr('password.error.tooShort', { min: 12 }), /12/);
  // One and many stay two keys (**B74-003**), and neither agrees with a value
  // it is handed (**B77-002**).
  assert.equal(fr('state.import.drafts.one'), '1 produit importé comme brouillon.');
  assert.equal(fr('state.import.drafts.many', { count: 4 }), '4 produits importés comme brouillons.');
});

// --- the titles a screen writes in its own markup (B73-003) -------------------

/**
 * Screens whose markup titles are done, by batch.
 *
 * A second finished-list, and deliberately not merged with `FINISHED_SCREENS`:
 * that one means a whole screen is migrated, and a title without its state or
 * its refusals is not a finished screen. This one means exactly what it says —
 * every `title=` / `subtitle=` / `placeholder=` in these files is either a key
 * or a tenant sample. It grows per pack; when it holds every file it becomes
 * the repo-wide rule, with nothing to delete.
 */
const TITLED_FILES_EXCLUDED = [
  /**
   * EMPTY, and that is the point (**B81-001** / **B82-014**).
   *
   * It held two server pages on the recorded reason that `useTranslate` is a
   * client hook, so a route could not translate its own title. The reason was
   * false: `kit/Page` is `'use client'` and already calls the hook. It was also
   * beside the point — the fix was never in the primitive. The route keeps the
   * fetch, a client component owns the heading, and that is the split
   * `ErrorState` has used since **B38-002** and `blogs/[id]` → `BlogDetail`
   * uses today.
   *
   * Kept as an empty list rather than deleted: the next pack that wants to date
   * a file should have to add it here, in public, with a reason — which is the
   * mechanism that made this one findable.
   */
];

/**
 * Tenant-shaped samples, told apart by what they ARE rather than by a list.
 *
 * A `placeholder` that shows the merchant what to type is an example of THEIR
 * data — a product name, a SKU, a currency code, a store name, a path on their
 * own storefront. Translating those invents French data this store does not
 * have (**B67-003**). Everything in that position is a sample, which is why
 * this rule checks the ATTRIBUTE rather than the words.
 *
 * With ONE known exception, dated rather than hidden (**B81-004**): the theme
 * editor's two resource pickers write `Search ${noun}s by name or handle` —
 * chrome, not a sample, and blanket-skipping `placeholder` lets it through.
 * They are left because the placeholder is two of TWELVE sentences those two
 * files assemble the same way (`Add ${noun}`, `This store has no ${noun}s
 * yet.`), all of them pluralising an English noun by appending an `s`, which
 * no catalogue can do. Keying two of the twelve would make the screen look
 * migrated and translate none of it.
 */
const SAMPLE_ATTRIBUTES = new Set(['placeholder']);

/**
 * The attributes an admin screen carries copy in — the NAME axis (**B82-028**).
 *
 * The rule below used to spell `(title|subtitle|placeholder)` inline, and that
 * is the whole of B82-028: three earlier holes in this family were all on the
 * VALUE axis — how English is spelled inside an attribute — and were each fixed
 * by making the value test cleverer. `pageNote` was on the axis NO rule
 * enumerates. Ten call sites and two sentences sat under every sign-in card in
 * the product, in plain double quotes, and the rule reported the tree clean
 * because the attribute was not one of the three it had been told to look at.
 *
 * So the set is named, and named ONCE, rather than written inline in a regex:
 *
 *   - it is a constant somebody adding a copy-carrying prop to the admin can
 *     find, which an inline alternation in the middle of a 100-line test is
 *     not;
 *   - it sits next to `COPY_PROP`, the design system's version of the same
 *     judgement, so the two lists are read together and a hole in one is
 *     visible beside the other. They are deliberately NOT one constant: this
 *     side also polices `subtitle`, `pageNote` and `createLabel`, which exist
 *     only in this admin's own components, and merging them would make the
 *     design-system rule fail on props it has never heard of.
 *
 * `createLabel` joined at the same time as `pageNote` and for the same reason —
 * eight list routes wrote `createLabel="Create purchase order"` while the key
 * `purchaseOrders.add` already said it in both languages, and no rule looked.
 *
 * An enumeration is still an enumeration, and it can still be short by one. The
 * answer to THAT is the route-layer rule at the bottom of this file, which
 * enumerates what is NOT copy instead — but only where every name can be
 * accounted for. Here, repo-wide across `apps/web`, that is not yet true:
 * `heading`, `description` and `detail` carry empty-state prose whose bodies
 * are English too (**B81-005**), and adding them would make the rule red on a
 * layer this pack did not migrate.
 */
const COPY_ATTRIBUTE_NAMES = ['title', 'subtitle', 'pageNote', 'createLabel', 'placeholder'];

test('no screen writes an English title into its own markup', () => {
  /**
   * **B73-003**, dated by Batch 73 and left standing by Batches 74 and 80 —
   * each of which keyed a layer this one could not see. Batch 80 took the
   * English a component holds in STATE; these are the strings it writes in
   * markup, on the same screens, on the same visit.
   *
   * The register said 37 Banner / 23 Page / 9 placeholder. Attributing each
   * hit to the element that owns it found **92 across 57 files**, and two
   * things the count could not say: **thirty** of them belong to `AuthShell`,
   * `EntityList`, `SettingsCard` and an order-detail section header rather than
   * to Banner or Page, and **all six** placeholders are tenant samples that
   * must stay English. A third of the gap was never work.
   *
   * Deliberately NOT an extension of **B80-001**: that rule reads state
   * setters, this one reads JSX attributes, and merging them would produce one
   * rule with two exemption lists instead of two rules with none.
   */
  /**
   * Component tags AND intrinsic ones. The rule read `<[A-Z]…` only, so a
   * plain `<input title={…}>` or `<abbr title="…">` was outside it — nothing
   * in the tree has one today, which is exactly when to widen it.
   */
  const OPEN = /<([A-Za-z][A-Za-z0-9]*)\b/g;
  const excluded = new Set(TITLED_FILES_EXCLUDED);

  const offenders = [];
  for (const file of webSources()) {
    const relative = file.slice(ROOT.length);
    if (excluded.has(relative)) continue;
    const source = code(readFileSync(file, 'utf8'));

    for (const tag of source.matchAll(OPEN)) {
      let i = tag.index + tag[0].length;
      let depth = 0;
      for (; i < source.length; i += 1) {
        const char = source[i];
        if (char === '{') depth += 1;
        else if (char === '}') depth -= 1;
        else if (char === '>' && depth === 0) break;
      }

      /**
       * EVERY spelling of the attribute's value, not two of them (**B82-015**).
       *
       * What this rule used to read: `title="…"` with DOUBLE quotes, and a
       * `{…}` only when it held a backtick carrying two English words. What
       * that left invisible, measured against the tree this pack inherited:
       *
       *   title={cond ? 'A' : 'B'}         13 literals across 7 files
       *   title={value ?? 'Fallback'}      — the shape **B73-004** named three
       *                                      batches ago, in another rule
       *   title={'single quoted'}          — never seen at all
       *   title={`${appName} — versions`}  — ONE word after a value, so the
       *                                      two-English-words test skipped it
       *
       * The register filed ONE of those files and TWO of those literals
       * (`AppConsent`, found by a pod reading source two files away). The rule
       * reported all eight clean. Third time this family has been measured and
       * found narrower than its own claim: 37/23/9 became 92 across 57 files
       * in Batch 81, and Batch 80's rule saw only `set*()`.
       *
       * The fix is not a fourth regex. `braced`, `literalsIn` and
       * `carriesCopy` were ALREADY in this file — the design-system rule above
       * has swept expressions with them since **B73-004**. This rule simply
       * never used them, which is the whole defect: the machinery to police
       * the shape properly sat six hundred lines up.
       *
       * What survives: a key (`KEY_SHAPED`, via `carriesCopy`), a template
       * with no prose in it — `/${handle} · ${version}`, `${currency} ·
       * ${code}` — and a value being TESTED rather than shown.
       */
      const region = source.slice(tag.index, i);
      const attributes = new RegExp(`\\b(${COPY_ATTRIBUTE_NAMES.join('|')})\\s*=`, 'g');
      for (const attr of region.matchAll(attributes)) {
        if (SAMPLE_ATTRIBUTES.has(attr[1])) continue;

        let at = attr.index + attr[0].length;
        while (at < region.length && /\s/.test(region[at])) at += 1;
        const opens = region[at];

        let guilty = [];
        if (opens === '"' || opens === "'") {
          // Either quote. The rule read `"` only, so `title='Install app'` —
          // valid JSX, same defect — was never a hit.
          let end = at + 1;
          while (end < region.length && region[end] !== opens) {
            end += region[end] === '\\' ? 2 : 1;
          }
          const literal = region.slice(at, end + 1);
          if (carriesCopy(literal)) guilty = [literal];
        } else if (opens === '{') {
          /**
           * `COMPARISON` for the same reason `TYPE_CHECK` exists, generalised.
           *
           * `title={x.onFailure === 'deny' ? … : …}` holds a literal that is
           * an ENUM BEING TESTED, not a sentence being shown. Removed by SHAPE
           * — whatever sits on the right of `==`/`===`/`!=`/`!==` — rather
           * than by value, so a banner that really did say "deny" to a reader
           * would still be caught. Found by running the widened rule without
           * it: `'deny'` was its only false positive in the whole tree.
           */
          /**
           * An ADDRESS is not a sentence, and widening the attribute set is
           * what exposed that (**B82-028**).
           *
           * `pageNote` is the first attribute in this set whose value is
           * routinely JSX rather than a string — `pageNote={<>{t('auth.signedIn')}
           * {' '}<Link url="/logout">…</Link></>}` — so the expression branch
           * started seeing the `url` of a nested element. `/logout` carries two
           * letters and is therefore copy as far as `carriesCopy` is concerned,
           * which it had never had to rule on before.
           *
           * Removed here rather than by weakening `carriesCopy`: that function
           * is the design system's test too, and loosening it would quietly
           * widen three other rules. By SHAPE — a leading `/` or `#` — so a
           * note that really did read "Slash and burn" is still caught.
           */
          const expression = braced(region, at)
            .replace(TYPE_CHECK, '')
            .replace(COMPARISON, '');
          guilty = literalsIn(expression).filter(
            (literal) => carriesCopy(literal) && !/^.[/#]/.test(literal),
          );
        }

        for (const literal of guilty) {
          offenders.push(`${relative}: <${tag[1]} ${attr[1]}=…> ${literal}`);
        }
      }
    }
  }

  assert.deepEqual(offenders, [], 'these titles are English on a French screen');
});

// --- a status read off the wire and printed raw (B82-019) --------------------

/**
 * Every closed platform vocabulary a screen renders, and all of its values.
 *
 * Declared here rather than derived, deliberately: these are looked up as
 * `` t(`catalogs.status.${value}`) ``, so NOTHING static can see which keys the
 * admin will actually ask for at runtime. The `Object.hasOwn` coverage tests
 * (**B71-002**) read the keys a file spells out and would report every one of
 * these as absent — a missing entry would reach a merchant as the literal
 * `catalogs.status.archived` sitting in a badge, which is worse than the
 * English it replaced.
 *
 * Values are the WIRE's, hyphens and underscores included, because that is what
 * arrives. `enumLabel` is what turns `in-transit` into the `inTransit` a key may
 * spell, and this list is checked through the same conversion so that the test
 * cannot pass by making a different mistake than the code.
 *
 * Merchant-named fields are NOT here and must never be (**B67-003**): a
 * metaobject definition's `type` is a handle the merchant typed and has to read
 * identically in every locale, or they cannot match the badge to what they
 * named.
 */
const ENUM_VOCABULARIES = {
  'products.status': ['draft', 'active', 'archived'],
  'customers.status': ['disabled', 'invited', 'active', 'declined'],
  'pages.status': ['draft', 'published'],
  /**
   * Two namespaces, seven values, one grammatical difference (**B82-032**).
   *
   * `request.status.*` — SINGULAR — is the orders module's refusal vocabulary:
   * lowercase fragments written to be dropped into « Une demande {status} ne
   * peut pas être modifiée. » `requests.status.*` — PLURAL, like every other
   * list's (`products.status`, `messages.status`, `companies.status`) — is what
   * a badge and a filter chip show standing alone.
   *
   * Both are listed because both have to exist in both catalogues; the test
   * below also pins them to EACH OTHER, so a second vocabulary cannot drift
   * away from the first.
   */
  'request.status': ['draft', 'submitted', 'quoted', 'accepted', 'declined', 'expired', 'cancelled'],
  'requests.status': ['draft', 'submitted', 'quoted', 'accepted', 'declined', 'expired', 'cancelled'],
  'metaobject.status': ['draft', 'published'],
  'catalogs.status': ['draft', 'published', 'archived'],
  'companies.status': ['active', 'on-hold', 'closed'],
  'collections.type': ['manual', 'automated'],
  'collections.sortOrder': ['manual', 'best-selling', 'title-asc', 'title-desc', 'price-asc', 'price-desc', 'created-desc'],
  'customers.consent': ['subscribed', 'not-subscribed', 'pending', 'unknown'],
  'messages.status': ['new', 'read', 'replied', 'spam'],
  'articles.status': ['published', 'draft'],
  'webhooks.status': ['active', 'paused', 'disabled'],
  'webhooks.deliveries.status': ['pending', 'delivered', 'failed', 'dead'],
  'charges.status': ['pending', 'active', 'declined', 'cancelled', 'expired'],
  'apps.status': ['draft', 'published', 'suspended'],
  'functions.status': ['active', 'disabled'],
  'scopeReview.decision': ['approved', 'denied', 'waiting'],
  'receiving.status': ['draft', 'ordered', 'partial', 'received', 'cancelled', 'in-transit'],
  'stores.type': ['live', 'development', 'client_transfer', 'password_protected'],
  'stores.status': ['active', 'paused', 'closed'],
  'members.status': ['active', 'pending', 'revoked'],
  /**
   * A segment's match mode is a platform enum, not a merchant's word.
   * The chips already resolved `segments.match.*`; the cell did not, so a
   * French seat read `all` beside « Toutes les conditions ».
   */
  'segments.match': ['all', 'any'],
};

test('every value of every enum vocabulary is in both catalogues', () => {
  const french = createTranslator({ en: EN, fr: FR }, 'fr-CA');

  /**
   * The key each wire value resolves to, spelled HERE independently of
   * `enumLabel`.
   *
   * Written out rather than reusing the shipped conversion on purpose: a test
   * that asks the implementation what the key is can only ever agree with it,
   * and would stay green if `enumLabel` started producing `in_transit`.
   */
  const keyFor = (value) =>
    value.replace(/[-_]([a-z0-9])/g, (_, char) => char.toUpperCase());

  const missing = [];
  for (const [namespace, values] of Object.entries(ENUM_VOCABULARIES)) {
    for (const value of values) {
      const key = `${namespace}.${keyFor(value)}`;
      if (!Object.hasOwn(EN, key)) missing.push(`${key} has no English entry`);
      if (!Object.hasOwn(FR, key)) missing.push(`${key} has no French entry`);
      // And the shipped helper must agree about which key that is.
      assert.equal(
        enumLabel(french, namespace, value),
        FR[key] ?? value,
        `enumLabel disagrees with the catalogue about ${namespace}.${value}`,
      );
    }
  }

  assert.deepEqual(missing, [], 'a value with no entry renders its own key inside a badge');

  // The separator conversion, pinned by result rather than by shape.
  assert.equal(enumLabel(french, 'receiving.status', 'in-transit'), 'En transit');
  assert.equal(enumLabel(french, 'companies.status', 'on-hold'), 'En attente');
  assert.equal(enumLabel(french, 'stores.type', 'client_transfer'), 'Transfert au client');

  /**
   * An unrecognised value falls back to the WIRE's word, not to the key.
   *
   * `t()` returns a key it does not know unchanged, so without this the day the
   * API grows a seventh receiving status is the day a merchant sees
   * `receiving.status.quarantined` in a badge.
   */
  assert.equal(enumLabel(french, 'receiving.status', 'quarantined'), 'quarantined');

  /**
   * French agrees with its OWN noun, which is why there is no shared
   * `status.active` (**B77-002**). The same English word is three different
   * French words here, and a common key would be wrong twice.
   */
  assert.equal(FR['webhooks.status.active'], 'Actif', 'a `point de terminaison` is masculine');
  assert.equal(FR['stores.status.active'], 'Active', 'a `boutique` is feminine');
  assert.equal(FR['charges.status.declined'], 'Refusé', '`frais` is masculine');
  assert.equal(FR['webhooks.deliveries.status.failed'], 'Échouée', 'a `livraison` is feminine');

  /**
   * A seat is held by a PERSON, so its words name the ACCESS instead.
   * `team.invited` says `Invitée`, which assigns a gender to whoever was
   * invited. These say `Accès actif`, `Invitation envoyée`, `Accès retiré`.
   *
   * Checked as "carries a noun of its own", not as "has no feminine ending" —
   * and the difference is worth recording, because the first version of this
   * assertion WAS the ending test and it went red on `Invitation envoyée`,
   * which is correct French agreeing with `invitation`. A rule that fires on
   * the right answer gets satisfied by making the answer worse. What actually
   * distinguishes these from `Invitée` is that each one names the thing it
   * describes, so that is what is pinned.
   */
  for (const value of ENUM_VOCABULARIES['members.status']) {
    const label = FR[`members.status.${value}`];
    assert.match(
      label,
      /^(Accès|Invitation)\s+\S/,
      `members.status.${value} must name the access, not agree with the person holding it`,
    );
  }

  /**
   * A customer's account state does not pick a gender for the customer either
   * (**B82-032**).
   *
   * `customers.status.invited` said « Invité », and it was wrong twice. It
   * agrees with the PERSON invited, which this project's standard refuses; and
   * read on its own in a badge, « compte invité » is French for a *guest*
   * account, which is the opposite of what the state means. It says
   * « Invitation envoyée » now — the same answer `members.status.pending`
   * already gives, for the same reason.
   *
   * Pinned as "does not gender the person", not as "says these exact words", so
   * a better wording that still names the invitation stays green — and the
   * three siblings are pinned too, because they agree with « compte » and a
   * pack that changed this one by making those four inconsistent would have
   * done something worse.
   */
  assert.doesNotMatch(
    FR['customers.status.invited'],
    /^Invité(e)?$/,
    'an account state must not agree with the person who holds the account',
  );
  assert.match(
    FR['customers.status.invited'],
    /^Invitation\s+\S/,
    'it names the invitation, which is the thing that actually happened',
  );
  for (const [value, word] of [['active', 'Actif'], ['declined', 'Refusé'], ['disabled', 'Désactivé']]) {
    assert.equal(FR[`customers.status.${value}`], word, `customers.status.${value} agrees with « compte »`);
  }
});

test('the two request vocabularies cannot drift apart', () => {
  /**
   * **B82-032**, and the half that makes a second vocabulary safe.
   *
   * The objection to `requests.status.*` existing beside `request.status.*` is
   * the one this file makes about `banner.saveFailed`: two keys for one
   * sentence, and the second one drifts. The answer is not to argue that it
   * will not — it is to make drifting fail. Each badge word must be its
   * sentence fragment with the first letter raised, in BOTH catalogues, so
   * editing either without the other goes red by name.
   *
   * That relationship is also the evidence for the split being grammatical
   * rather than duplication: if the two ever needed to say DIFFERENT words
   * rather than the same word in a different position, this assertion would be
   * the wrong one and would say so.
   *
   * The alternative — one Title Case vocabulary, lower-cased at the
   * interpolation site — was rejected because first-letter case is positional
   * in French and English and is not in every language, so it is a cosmetic
   * that cannot survive a third locale. Same objection that retired the
   * `in-transit` → `in transit` de-hyphenation one test up.
   */
  const raise = (word) => word.charAt(0).toUpperCase() + word.slice(1);

  for (const value of ENUM_VOCABULARIES['requests.status']) {
    for (const [name, catalogue] of [['English', EN], ['French', FR]]) {
      const fragment = catalogue[`request.status.${value}`];
      const badge = catalogue[`requests.status.${value}`];
      assert.equal(
        badge,
        raise(fragment),
        `the ${name} badge word for ${value} must be its sentence fragment with the first letter raised`,
      );
      assert.notEqual(fragment, badge, `${value} is lower case inside a sentence and capitalised in a badge`);
    }
  }

  // And the fragments still read correctly where they are actually used: inside
  // a sentence that agrees with « demande », which is feminine.
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');
  assert.equal(
    fr('request.status.notMutable', { status: fr('request.status.declined') }),
    'Une demande refusée ne peut pas être modifiée.',
  );
  // While the badge beside it is Title Case, like every other badge.
  assert.equal(enumLabel(fr, 'requests.status', 'declined'), 'Refusée');
});

test('no screen prints a platform enum straight from the wire', () => {
  /**
   * **B82-019.** The French products list printed `active` / `draft` /
   * `archived` in its status column while the filter chips beside them read
   * Actif / Brouillon / Archivé — and the two were built from the same
   * catalogue, ten lines apart, by one component. `ProductsList` even HELD the
   * translation: `statusLabel` was a closure inside the filter memo, which the
   * column in the other memo could not reach.
   *
   * The register recorded two instances and said the catalogue side was already
   * done because `products.status.*` existed. Sweeping the SHAPE found
   * twenty-six, across fifteen vocabularies, four of which had keys.
   *
   * Scoped to `status`, `state` and `kind` — never `type`. Those three name a
   * position in a platform state machine and are always the platform's word.
   * `type` is not: a metaobject definition's `type` is a handle the merchant
   * typed, a theme setting's `type` is one the theme author wrote, and both
   * must read identically in every locale (**B67-003**). Narrower and with no
   * exemption list beats wider with three.
   */
  const BARE_ENUM = /\{\s*([A-Za-z_$][\w$]*(?:\.[\w$]+)*\.(?:status|state|kind))\s*\}/g;

  const offenders = [];
  for (const file of webSources()) {
    const relative = file.slice(ROOT.length);
    const source = code(readFileSync(file, 'utf8'));

    for (const match of source.matchAll(BARE_ENUM)) {
      /**
       * Only where it REACHES A READER, which means as an element's child.
       *
       * `tone={TONE[row.status]}`, `value={draft.status}` on a `Select` and
       * `status === 'active' ? …` are all the same member expression doing
       * something a reader never sees — a colour, a form value, a comparison.
       * The character before the `{` tells them apart: a child follows `>` or
       * other JSX, never an `=`.
       */
      const before = source.slice(0, match.index).trimEnd();
      if (!before.endsWith('>') && !before.endsWith('}')) continue;
      offenders.push(`${relative}: {${match[1]}} rendered raw`);
    }
  }

  assert.deepEqual(offenders, [], 'these print the wire’s own English in every locale');
});

test('every vocabulary a list route declares is a real one', () => {
  /**
   * The built-but-never-wired trap, in its quietest form.
   *
   * `EntityList`'s `statusNamespaces` falls back to the raw value when a field
   * has no namespace — which is what lets an unmigrated list keep working, and
   * also what makes a TYPO invisible. `statusNamespaces={{ status:
   * 'recieving.status' }}` renders exactly what no namespace at all renders:
   * the wire's own English, silently, with the route looking migrated.
   *
   * So the namespaces are checked against the vocabularies above, and
   * `common.yes` / `common.no` with them — the boolean column's two words,
   * which were English in every locale and are the one pair here that is not
   * an enum.
   */
  assert.ok(Object.hasOwn(EN, 'common.yes') && Object.hasOwn(FR, 'common.yes'), 'the boolean column needs both');
  assert.ok(Object.hasOwn(EN, 'common.no') && Object.hasOwn(FR, 'common.no'), 'the boolean column needs both');

  const declared = new Set();
  for (const file of webSources()) {
    const source = code(readFileSync(file, 'utf8'));
    for (const block of source.matchAll(/statusNamespaces=\{\{([^}]*)\}\}/g)) {
      for (const pair of block[1].matchAll(/['"]?[\w$]+['"]?\s*:\s*'([^']+)'/g)) {
        declared.add(pair[1]);
      }
    }
  }

  assert.ok(declared.size > 0, 'the prop is wired nowhere, which is the trap it was added to avoid');
  for (const namespace of declared) {
    assert.ok(
      Object.hasOwn(ENUM_VOCABULARIES, namespace),
      `${namespace} is declared by a list route but is not a known vocabulary`,
    );
  }
});

test('a title that says what a body already says shares its key', () => {
  /**
   * The arithmetic that keeps this a migration rather than a rename.
   *
   * Nineteen Banner titles were the summary above a body Batch 80 had already
   * keyed — `Could not save` over `state.saveFailed`, `Saved` over
   * `state.saved`. They reuse those keys. Growing `banner.saveFailed` beside
   * `state.saveFailed` would have been two vocabularies for one sentence, and
   * the second one drifts.
   */
  const banners = new Set();
  for (const file of webSources()) {
    for (const match of code(readFileSync(file, 'utf8')).matchAll(/title=\{t\('([a-z][a-zA-Z.]+)'\)\}/g)) {
      banners.add(match[1]);
    }
  }

  assert.ok(banners.has('state.saveFailed'), 'the save banner must reuse the state key');
  assert.ok(banners.has('state.actionFailed'), 'and so must the generic one');
  assert.ok(!banners.has('banner.saveFailed'), 'a parallel title vocabulary is the defect, not the fix');

  // Every key any title asks for exists in both catalogues.
  for (const key of banners) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }
});

// --- the words a LIST ROUTE declares (B82-029) --------------------------------

/** Every `.tsx` under `apps/web/app` — the route layer, found rather than listed. */
function routeSources(dir = join(ROOT, 'apps/web/app'), out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) routeSources(path, out);
    else if (entry.name.endsWith('.tsx')) out.push(path);
  }
  return out;
}

/**
 * Names that carry a MACHINE value rather than words — and the inversion that
 * makes this rule answer **B82-028** rather than repeat it.
 *
 * Every other copy rule in this file enumerates what IS copy, for a reason it
 * states: listing the copy attributes is shorter than listing the state ones
 * and does not go stale when a new state attribute appears. That reasoning is
 * sound and it has now been wrong four times — `pageNote` was the fourth, and
 * the three before it were `title={a ? 'A' : 'B'}`, `title={x ?? 'F'}` and
 * `title={'single quoted'}`. The flaw is not the length of the list, it is the
 * DIRECTION in which it fails: a copy name nobody added means the defect ships
 * with the rule reporting the tree clean.
 *
 * So in the one layer where every name can be accounted for, the list is
 * inverted. A literal under an unrecognised name is GUILTY. The failure mode
 * flips with it: a route that invents `summaryNote="Nothing yet"` next month
 * goes red on a rule nobody edited, and the worst a missing entry here can do is
 * make somebody look at a string.
 *
 * Confined to `apps/web/app` on purpose, and the boundary is not arbitrary — a
 * route file holds almost no markup of its own. It fetches, and it DECLARES:
 * columns, facet options, saved views, resource names. Every one of those is
 * handed to `EntityList` or `ListScreen`, both of which have run the translator
 * over them since they were written. There is nothing in this layer that
 * legitimately holds an English sentence, which is the property that lets the
 * list be inverted — and is not true one directory over, where `components/`
 * holds generated names (`` `Field ${n}` ``) and the configured brand
 * (`` `${platformName} platform` ``).
 *
 * What is here names an identifier, a query token, a column's field, a path or
 * a style value. None of them is read by anybody.
 */
const NOT_COPY_IN_A_ROUTE = new Set([
  // What a record IS, not what it is called: `entity: 'PurchaseOrder'`.
  'entity',
  // The list engine's own search token: `query: 'status:in-transit'`.
  'query',
  // Which column or facet, by field name: `field: 'expectedAt'`.
  'field',
  // Addresses.
  'urlSegment', 'href', 'url', 'backPath', 'backUrl',
  // Vocabularies a component switches on, and style values.
  'variant', 'tone', 'as', 'size', 'gap', 'padding', 'align', 'blockAlign',
  'fontWeight', 'background', 'art', 'kind', 'type', 'autoComplete', 'role',
  // Identifiers.
  'id', 'key', 'handle', 'partnerId', 'storeId',
  // A currency CODE, which reads identically in every locale and is the store's
  // own setting: `baseCurrency: 'USD'`.
  'baseCurrency',
  // CSS. `style={{ padding: '16px 20px 0' }}` is not read by anybody.
  'style',
]);

/**
 * Is this literal something a PERSON reads?
 *
 * Stricter than `carriesCopy`, because this rule reaches names that one does
 * not: a wire value (`in-transit`), a path (`/store/x`), a key, markup written
 * into the merchant's own document, and an empty string all survive. What does
 * not survive is a word or a phrase with a capital or a space in it — which is
 * what `Draft`, `Account status` and `Awaiting reply` all are, and which is why
 * a shape test alone could never have done this job without the name axis
 * beside it: `Draft` and `bodyMd` are the same shape.
 */
function readableCopy(literal) {
  const quote = literal[0];
  let inner = literal.slice(1, -1);
  if (quote === '`') inner = inner.replace(/\$\{[^}]*\}/g, ' ');
  inner = inner.trim();

  if (inner === '' || inner.includes('<')) return false;
  if (KEY_SHAPED.test(inner)) return false;
  // A path, a fragment, or a relative segment such as `content/articles`.
  if (/^[/#.]/.test(inner) || /^[a-z0-9]+(?:[/-][a-z0-9]+)+$/.test(inner)) return false;
  // A single lower-case word is a wire value or a handle: `draft`, `transfers`.
  if (/^[a-z0-9_-]+$/.test(inner)) return false;
  return /[A-Za-z]{2}/.test(inner);
}

/**
 * The `export const metadata` object, if the file has one.
 *
 * Next resolves this OUTSIDE React, so no provider and no hook is in scope — it
 * is the document's own description, not a screen's copy, and it is the one
 * thing in this layer the argument above does not cover. Skipped by POSITION
 * rather than by file or by value, so a `description=` on a component in the
 * same file is still caught, and dated in the register rather than left silent:
 * localising it needs `generateMetadata` and a server-side translator, which no
 * route in this admin has yet.
 */
function metadataRegion(source) {
  const at = source.indexOf('export const metadata');
  if (at === -1) return null;
  const open = source.indexOf('{', at);
  if (open === -1) return null;
  return [open, open + braced(source, open).length];
}

test('a list route declares its words as keys, never as English', () => {
  /**
   * **B82-029**, and the measurement is the reason it reads like this.
   *
   * The register filed **88 literals across 12 route files**. A detector for
   * exactly that shape — `label:` / `name:` under `apps/web/app` — run against
   * the inherited tree found **88 across 12 files**, which is the first time
   * this family has been filed at its real size: 2 became 15, 2 became 26, 1
   * became 6, and 37/23/9 became 92/57. Worth recording that the estimate was
   * right, because the lesson drawn from those four was "assume more", and this
   * run says the lesson is "MEASURE" instead.
   *
   * The same detector widened to this rule's full shape — every name, both
   * positions — found **112**, because `createLabel` (8) and `resourceName`'s
   * singular/plural (16) are the same defect under names the filed shape did
   * not mention. The 16 are worse than the 88 they sat beside: they are
   * interpolated into « Pas encore de {plural}. », so a French merchant read
   * *Pas encore de purchase orders.* — a `{param}` carrying platform-written
   * English, which is **B58-005**.
   *
   * What this does NOT claim: `apps/web/components` had the same shape in
   * **115 literals across 19 files**. That layer is **B82-038**, closed by
   * the rule below rather than by widening this one — a component directory
   * cannot invert every name, because two of those literals must stay English.
   */
  const offenders = [];

  for (const file of routeSources()) {
    const relative = file.slice(ROOT.length);
    const source = code(readFileSync(file, 'utf8'));
    const metadata = metadataRegion(source);
    const outsideMetadata = (index) => !metadata || index < metadata[0] || index > metadata[1];

    /**
     * Four positions, one judgement.
     *
     *   name: 'Draft'          a declaration in an array or an object
     *   name="Draft"           an attribute, either quote
     *   name={…'Draft'…}       an attribute holding an expression
     *   name ?? 'Draft'        a fallback, which **B73-004** named and which is
     *                          how `'This organisation'` and `'Overview'`
     *                          survived every previous sweep of this layer
     */
    const DECLARED = /\b([a-zA-Z][a-zA-Z0-9]*)\s*[:=]\s*('[^']*'|"[^"]*"|`[^`]*`)/g;
    const FALLBACK = /\b([a-zA-Z][a-zA-Z0-9]*)\s*(?:\?\?|\|\|)\s*('[^']*'|"[^"]*"|`[^`]*`)/g;

    for (const pattern of [DECLARED, FALLBACK]) {
      for (const match of source.matchAll(pattern)) {
        if (!outsideMetadata(match.index)) continue;
        if (NOT_COPY_IN_A_ROUTE.has(match[1])) continue;
        if (!readableCopy(match[2])) continue;
        offenders.push(`${relative}: ${match[1]} ${match[2]}`);
      }
    }

    for (const match of source.matchAll(/\b([a-zA-Z][a-zA-Z0-9]*)=\{/g)) {
      if (!outsideMetadata(match.index)) continue;
      if (NOT_COPY_IN_A_ROUTE.has(match[1])) continue;
      const expression = braced(source, match.index + match[0].length - 1)
        .replace(TYPE_CHECK, '')
        .replace(COMPARISON, '');
      for (const literal of literalsIn(expression).filter(readableCopy)) {
        offenders.push(`${relative}: ${match[1]}={…} ${literal}`);
      }
    }
  }

  assert.deepEqual(offenders, [], 'a route that declares English declares it in every locale');
});

test('the list vocabulary is in both catalogues, and reuses rather than repeats', () => {
  /**
   * The coverage half, and the arithmetic.
   *
   * Of the 112 literals, **24 needed no key at all**: a purchase-order filter
   * offering `Draft` / `Ordered` / `Partly received` was asking for the exact
   * words `receiving.status.*` already held for the badge in the next column,
   * and `createLabel="Add company"` was asking for `companies.add`. Writing
   * `purchaseOrders.filters.draft` beside `receiving.status.draft` would have
   * been two keys for one word, and the second one drifts — the objection this
   * file already makes to `banner.saveFailed`.
   *
   * So what is pinned is not only "every key resolves" but "the reuse
   * happened": if a later pack splits these apart, the chip and the badge start
   * drifting again and this goes red first.
   */
  const declared = new Set();
  for (const file of routeSources()) {
    const source = code(readFileSync(file, 'utf8'));
    for (const match of source.matchAll(
      /\b(?:label|name|createLabel|singular|plural)\s*[:=]\s*['"]([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+)['"]/g,
    )) {
      declared.add(match[1]);
    }
  }

  // The 88 literals became these; a count this far below means a route reverted.
  assert.ok(declared.size >= 70, `expected the list vocabulary, found ${declared.size}`);
  for (const key of declared) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }

  // The reuse, named. Each of these is a key a list route asks for that was
  // written for something else and is deliberately not duplicated beside it.
  for (const shared of [
    'receiving.status.partial',
    'receiving.status.received',
    'receiving.status.inTransit',
    'collections.type.automated',
    'companies.status.onHold',
    'messages.status.spam',
    // The pages list and the page editor say Visible with one key.
    'page.visibility.visible',
    'orders.column.customer',
    'purchaseOrders.add',
    'companies.add',
  ]) {
    assert.ok(declared.has(shared), `${shared} must be reused by a route, not duplicated beside it`);
  }

  // And the French sentence those plural names end up inside, which is where
  // a `{param}` carrying English was actually visible (**B58-005**).
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');
  assert.equal(
    fr('list.empty', { plural: fr('purchaseOrders.plural') }),
    'La liste des bons de commande est vide.',
  );
  assert.equal(fr('list.empty', { plural: fr('requests.plural') }), 'La liste des demandes est vide.');
});

// --- the words a COMPONENT declares (B82-038) ---------------------------------

/** Every source file under `apps/web/components`, found rather than listed. */
function componentSources(dir = join(ROOT, 'apps/web/components'), out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) componentSources(path, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(path);
  }
  return out;
}

test('a component declares its label and name as keys, never as English', () => {
  /**
   * **B82-038**, the filed shape: `label:` / `name:` under `apps/web/components`.
   *
   * The route-layer rule above inverts every name, and that inversion stops at
   * `app/` for a reason the register recorded: two of the 115 must stay
   * English. `` `Field ${n}` `` is a metafield seed the merchant then renames
   * (**B67-003**), and `` `${branding.platformName} platform` `` is the brand
   * from config. Both now live under a named function rather than under
   * `name:`, so this rule does not need an exemption list — the same move
   * `RichTextEditor`'s sample text made.
   *
   * `(?<!\\.)` keeps `live.name : 'the app’s registered settings'` from
   * counting as a declaration. That fallback is a different layer, dated
   * beside the adjacent measurements rather than swept here.
   *
   * A key is the fix: `carriesCopy` already lets `nav.section.apps` through.
   */
  const DECLARED = /(?<!\.)\b(label|name)\s*:\s*('[^']*'|"[^"]*"|`[^`]*`)/g;
  const offenders = [];

  for (const file of componentSources()) {
    const relative = file.slice(ROOT.length);
    const source = code(readFileSync(file, 'utf8'));
    for (const match of source.matchAll(DECLARED)) {
      if (!carriesCopy(match[2])) continue;
      offenders.push(`${relative}: ${match[1]} ${match[2]}`);
    }
  }

  assert.deepEqual(offenders, [], 'a component that declares English declares it in every locale');
});

test('the two English exceptions stay English, by position rather than by exemption', () => {
  /**
   * The register named these two as the reason the inverted name list cannot
   * walk `components/`. They stay English, and they stay findable: a later
   * pack that keys either one has to change the function, not an allow-list.
   */
  const metaobject = readFileSync(join(ROOT, 'apps/web/components/MetaobjectDefinitionDetail.tsx'), 'utf8');
  const operator = readFileSync(join(ROOT, 'apps/web/components/OperatorShell.tsx'), 'utf8');

  assert.match(metaobject, /seedFieldName/, 'the metafield seed must stay a named function');
  assert.match(metaobject, /`Field \$\{/, 'Field ${n} stays English — it is written into the merchant’s definition');
  assert.doesNotMatch(
    code(metaobject),
    /(?<!\.)\bname\s*:\s*`Field \$\{/,
    'the seed must not sit under name:, or the detector would have to exempt it',
  );

  assert.match(operator, /platformStoreName/, 'the brand lockup must stay a named function');
  assert.match(operator, /\$\{platformName\} platform/, 'the configured brand stays English');
  assert.doesNotMatch(
    code(operator),
    /(?<!\.)\bname\s*:\s*`\$\{branding\.platformName\} platform`/,
    'the brand must not sit under name:, or the detector would have to exempt it',
  );
});

test('every labelKey a component declares has an entry in BOTH catalogues', () => {
  /**
   * The coverage half. The rule above proves the English is gone; this proves
   * what replaced it is real — a `labelKey` with no French entry falls back
   * silently and a French merchant reads the English the key was meant to end.
   */
  const declared = new Set();
  for (const file of componentSources()) {
    const source = code(readFileSync(file, 'utf8'));
    for (const match of source.matchAll(/\blabelKey:\s*'([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+)'/g)) {
      declared.add(match[1]);
    }
  }

  assert.ok(declared.size >= 40, `expected the component vocabulary, found ${declared.size}`);
  for (const key of declared) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }

  // The reuse, named. Each of these is a key a component asks for that was
  // written for something else and is deliberately not duplicated beside it.
  for (const shared of [
    'products.filters.vendor',
    'products.column.price',
    'customers.filters.consent',
    'customers.filters.status',
    'products.status.draft',
    'products.archive.action',
    'page.visibility.publish',
    'nav.partner.payouts',
    'nav.section.apps',
  ]) {
    assert.ok(declared.has(shared) || [...componentSources()].some((file) =>
      readFileSync(file, 'utf8').includes(`'${shared}'`),
    ), `${shared} must be reused by a component, not duplicated beside it`);
  }
});

test('the collection and segment operators stay invariable in French', () => {
  /**
   * **B77-002.** The field beside the operator is masculine on one row and
   * feminine on the next, so a French operator that agreed with « égal »
   * would be wrong half the time. These strings agree with nothing.
   */
  assert.equal(FR['collection.operator.equals'], 'correspond à');
  assert.equal(FR['collection.operator.notEquals'], 'ne correspond pas à');
  assert.equal(FR['segment.operator.equals'], 'est');
  assert.equal(FR['segment.operator.notEquals'], 'n’est pas');
  assert.doesNotMatch(FR['collection.operator.equals'], /égal/);
  assert.doesNotMatch(FR['list.selected.all'], /tous les \{plural\}/);
});

// --- remaining label= / hint: / title: / helpText= (next component pack) ------

test('a component writes label, hint, title and helpText as keys, never as English', () => {
  /**
   * The adjacent layers **B82-038** measured and left standing:
   * `label=` / `hint:` / `title:` / `helpText=` under `apps/web/components`.
   *
   * `readableCopy` rather than `carriesCopy`, because `helpText` can hold a
   * format sample (`lower_snake_case`) that is not a sentence, and `title:`
   * can hold an empty action-column heading. A key is the fix.
   *
   * The generated draft titles stay English — they are written into the
   * merchant's record, the same class as `Field ${n}` — and they live under
   * `seedDraftTitle` so this rule does not need an exemption list.
   */
  const ATTR = /\b(label|helpText)\s*=\s*(?:\{\s*)?('[^']*'|"[^"]*"|`[^`]*`)/g;
  const FIELD = /(?<!\.)\b(hint|title)\s*:\s*('[^']*'|"[^"]*"|`[^`]*`)/g;
  const FALLBACK = /\b(label|helpText|hint|title)\s*(?:\?\?|\|\|)\s*('[^']*'|"[^"]*"|`[^`]*`)/g;
  const offenders = [];

  for (const file of componentSources()) {
    const relative = file.slice(ROOT.length);
    const source = code(readFileSync(file, 'utf8'));

    for (const pattern of [ATTR, FIELD, FALLBACK]) {
      for (const match of source.matchAll(pattern)) {
        if (!readableCopy(match[2])) continue;
        offenders.push(`${relative}: ${match[1]} ${match[2]}`);
      }
    }

    for (const match of source.matchAll(/\b(label|helpText|hint|title)=\{/g)) {
      const expression = braced(source, match.index + match[0].length - 1)
        .replace(TYPE_CHECK, '')
        .replace(COMPARISON, '');
      for (const literal of literalsIn(expression).filter(readableCopy)) {
        offenders.push(`${relative}: ${match[1]}={…} ${literal}`);
      }
    }
  }

  assert.deepEqual(offenders, [], 'a component that writes English here writes it in every locale');
});

test('the generated draft titles stay English, by position rather than by exemption', () => {
  const begin = readFileSync(join(ROOT, 'apps/web/components/BeginCreate.tsx'), 'utf8');
  assert.match(begin, /seedDraftTitle/, 'the draft seed must stay a named function');
  assert.match(begin, /Untitled product/, 'Untitled product stays English — it is written into the merchant’s record');
  assert.doesNotMatch(
    code(begin),
    /(?<!\.)\btitle\s*:\s*'Untitled /,
    'the seed must not sit under title:, or the detector would have to exempt it',
  );
});

test('the four finished screens ask for words both catalogues hold', () => {
  const files = [
    'apps/web/components/AppHealth.tsx',
    'apps/web/components/CompanyDetail.tsx',
    'apps/web/components/MenuEditor.tsx',
    'apps/web/components/ProductDetail.tsx',
  ];
  const keys = new Set();
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    for (const match of source.matchAll(/t\('([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+)'/g)) {
      keys.add(match[1]);
    }
  }
  assert.ok(keys.size >= 30, `expected the four screens' vocabulary, found ${keys.size}`);
  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }

  for (const shared of [
    'nav.section.apps',
    'nav.store.companies',
    'nav.store.menus',
    'locations.field.name',
    'locations.field.country',
    'team.field.role',
    'variants.title',
    'variants.remove',
    // `pages.column.url` left with the menu editor's address field: a link is
    // picked from a list now, so no finished screen here asks for a URL.
    'product.field.status',
  ]) {
    assert.ok(keys.has(shared), `${shared} must be reused by a finished screen, not duplicated beside it`);
  }
});

test('the three merchant detail screens ask for words both catalogues hold', () => {
  const files = [
    'apps/web/components/OrderDetail.tsx',
    'apps/web/components/CustomerDetail.tsx',
    'apps/web/components/RequestDetail.tsx',
  ];
  const keys = new Set();
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    for (const match of source.matchAll(/t\('([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)+)'/g)) {
      keys.add(match[1]);
    }
    // Status maps hold KEYS rather than words, the same move OrdersList made.
    for (const match of source.matchAll(/'((?:orders|order|customer|request)\.[a-zA-Z0-9.]+)'/g)) {
      if (Object.hasOwn(EN, match[1])) keys.add(match[1]);
    }
  }
  assert.ok(keys.size >= 30, `expected the three screens' vocabulary, found ${keys.size}`);
  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
  }

  for (const shared of [
    'orders.title',
    'orders.payment.paid',
    'orders.fulfilment.partial',
    'orders.column.total',
    'nav.store.products',
    'nav.store.requests',
    'customers.column.spent',
    'state.saved',
    'variants.remove',
    'order.payment.subtotal',
  ]) {
    assert.ok(keys.has(shared), `${shared} must be reused by a finished screen, not duplicated beside it`);
  }

  // The consent badge resolves through `enumLabel`, so the namespace is what
  // the file spells; the four values live in the catalogue the list already uses.
  assert.match(
    readFileSync(join(ROOT, 'apps/web/components/CustomerDetail.tsx'), 'utf8'),
    /enumLabel\(t, 'customers\.consent'/,
  );

  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');
  assert.equal(fr('orders.payment.paid'), 'Payée');
  assert.equal(fr('order.payment.subtotal'), 'Sous-total');
  assert.equal(fr('customer.consent.unsubscribe'), 'Désabonner');
  assert.equal(fr('request.action.sendQuote'), 'Envoyer l’offre');
});
