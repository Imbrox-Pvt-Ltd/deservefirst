/**
 * UI · tests/dead-controls.test.mjs
 * Interactive elements that cannot be interacted with (**B82-016**, **B82-030**).
 *
 * `admin-frame-rail` pinned one instance — a heading drawn over an empty list.
 * These pin the CLASS, which is what both filed bugs turned out to be: a
 * `<button>` with no handler is announced as a button, lands in the tab order,
 * and does nothing on Enter or Space, so the keyboard and the screen reader are
 * both told something untrue. The rule below is a fitness function over the two
 * chrome files rather than a list of the controls that were wrong, because the
 * next one will be a control nobody has written yet.
 *
 * What these can and cannot see: they read the markup the frames are WRITTEN to
 * emit. That the emitted markup is also what a browser receives was checked
 * separately by server-rendering both frames through the real `composeNavigation`
 * with `react-dom/server` — render level, one step below a browser, and the
 * reason that check is not here is that `react-dom` is not a dependency of this
 * package and making it one is not this pod's file to edit.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { navSectionTitleId } from '../dist/components/rail-sections.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * One file's CODE, with its comments removed.
 *
 * Same reason `admin-frame-rail` does this: a rule that fires on the comment
 * EXPLAINING the fix gets satisfied by deleting the explanation. Every comment
 * added for B82-016 has to name `<button>` to be worth reading.
 */
function code(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/**
 * Every opening tag of `<name>` in a JSX source, with its attributes.
 *
 * A regex cannot find the end of a JSX opening tag, because an attribute value
 * may be an arrow function full of `>`. This walks the text instead, tracking
 * brace depth and quotes, and stops at the first `>` outside both.
 */
function openingTags(src, name) {
  const found = [];
  const re = new RegExp(`<${name}(?=[\\s/>])`, 'g');
  let m;
  while ((m = re.exec(src))) {
    let depth = 0;
    let quote = null;
    for (let i = m.index + name.length + 1; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" || c === '`') quote = c;
      else if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) {
        found.push({
          attrs: src.slice(m.index, i + 1),
          line: src.slice(0, m.index).split('\n').length,
        });
        break;
      }
    }
  }
  return found;
}

const FRAMES = {
  'AdminFrame.tsx': code(readFileSync(join(ROOT, 'src/components/AdminFrame.tsx'), 'utf8')),
  'PartnerFrame.tsx': code(readFileSync(join(ROOT, 'src/components/PartnerFrame.tsx'), 'utf8')),
  'DeveloperFrame.tsx': code(readFileSync(join(ROOT, 'src/components/DeveloperFrame.tsx'), 'utf8')),
};

test('every button the chrome draws can be pressed', () => {
  /**
   * The rule, and the whole of it: a `<button>` in either frame carries an
   * `onClick`. Not "most of them", and not "the ones on this list" — a list is
   * what let four of these live in a file whose own prop documentation already
   * forbade them.
   */
  const dead = [];
  let total = 0;
  for (const [file, src] of Object.entries(FRAMES)) {
    for (const tag of openingTags(src, 'button')) {
      total += 1;
      // `type="submit"` is pressable by the form it belongs to; neither frame
      // has one today, but the rule should not forbid one.
      if (/\bonClick\b/.test(tag.attrs) || /type\s*=\s*["']submit["']/.test(tag.attrs)) continue;
      dead.push(`${file}:${tag.line} ${tag.attrs.replace(/\s+/g, ' ').slice(0, 90)}`);
    }
  }

  assert.ok(total > 10, `the frames still draw buttons (found ${total})`);
  assert.deepEqual(dead, [], `a button with no handler is a control that cannot be used:\n${dead.join('\n')}`);
});

test('a navigation section heading is a heading, and what is pressed in it says its state', () => {
  /**
   * The heading names the rows beneath it. It was once a `<button>` with a
   * chevron and no handler. The store rail's now puts its rows away, so it
   * holds a real button; the heading around it stays a heading either way.
   */
  for (const [file, src] of Object.entries(FRAMES)) {
    const title = 'df-nav__title';

    for (const name of ['button', 'a']) {
      for (const tag of openingTags(src, name)) {
        assert.ok(
          !tag.attrs.includes(title),
          `${file}:${tag.line} draws the section heading as <${name}>`,
        );
      }
    }
    const headings = openingTags(src, 'h2').filter((tag) => tag.attrs.includes(title));
    // The partner's and the developer's rails name no group.
    const expected = file === 'AdminFrame.tsx' ? 1 : 0;
    assert.equal(headings.length, expected, `${file} draws ${headings.length} section headings`);
  }

  const toggles = openingTags(FRAMES['AdminFrame.tsx'], 'button').filter((tag) => tag.attrs.includes('df-nav__toggle'));
  assert.equal(toggles.length, 1);
  assert.match(toggles[0].attrs, /aria-expanded=/);
  assert.match(toggles[0].attrs, /onClick=/);
  assert.ok(!/chevron-right/.test(FRAMES['PartnerFrame.tsx']), 'a chevron there would promise what that rail has not');
});

test('a named section points at its heading, through one id', () => {
  /**
   * The heading's `id` and the section's `aria-labelledby` are written in two
   * places and must agree. Both go through `navSectionTitleId`, so there is no
   * pair of string literals to drift apart — that is the only thing a source
   * rule can honestly check here, and it is the thing that breaks.
   */
  for (const [file, src] of [['AdminFrame.tsx', FRAMES['AdminFrame.tsx']]]) {
    assert.ok(
      /role:\s*'group'/.test(src),
      `${file} gives a named section a group role`,
    );
    assert.ok(
      /'aria-labelledby':\s*navSectionTitleId\(section\.id\)/.test(src),
      `${file} labels the group with the heading's id`,
    );
    assert.ok(
      /id=\{navSectionTitleId\(section\.id\)\}/.test(src),
      `${file} gives the heading the id the group points at`,
    );
    // Conditional, not unconditional: an unnamed group announces "group" and
    // nothing else, which is noise rather than help. The role is reached only
    // through the `section.label` test that also decides whether to draw a
    // heading at all, so the two cannot disagree.
    assert.match(
      src.replace(/\s+/g, ' '),
      /section\.label \? \{ role: 'group'/,
      `${file} only groups a section that has a heading`,
    );
  }
});

test('the heading id is derived, stable, and unique per section', () => {
  assert.equal(navSectionTitleId('sales-channels'), 'df-nav-section-sales-channels');
  assert.equal(navSectionTitleId('sales-channels'), navSectionTitleId('sales-channels'));
  assert.notEqual(navSectionTitleId('apps'), navSectionTitleId('admin'));
  // A section id is already unique within a rail, so the derived ids are too.
  const ids = ['primary', 'sales-channels', 'apps'].map(navSectionTitleId);
  assert.equal(new Set(ids).size, ids.length);
});

test('the kit exports no StatusBadge', () => {
  /**
   * Checked against the BUILT declaration rather than the source, for the
   * reason the comment that replaced it has to name it: a rule reading source
   * text would fire on the note explaining why the component is gone.
   * `export declare function StatusBadge` is the public API; prose is not.
   */
  const dts = readFileSync(join(ROOT, 'dist/templates/ListScreen.d.ts'), 'utf8');
  assert.ok(
    !/declare\s+(?:function|const|class)\s+StatusBadge\b/.test(dts),
    'a status badge with no namespace flattens fifteen vocabularies into one (B82-030)',
  );
  // The template itself is still exported — this cannot pass by emptying the file.
  assert.ok(/declare\s+function\s+ListScreen\b/.test(dts), 'ListScreen is still exported');
});
