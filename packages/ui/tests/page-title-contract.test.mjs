/**
 * UI · tests/page-title-contract.test.mjs
 * What the kit's `Page` is allowed to do with the title it is handed
 * (**B81-001**).
 *
 * `Page` draws the `h1` of every screen in the admin. Two server pages still
 * print an English title on a French seat, and the obvious fix is to let
 * `Page` resolve a catalogue key — the move `AuthShell` made in Batch 81 and
 * `ErrorState` made in Batch 38. The register declined it for `Page` and gave
 * a reason that is, on inspection, the wrong reason: `Page` is `'use client'`
 * and already calls `useTranslate()` for the back link's fallback word, so the
 * hook was never the obstacle.
 *
 * The real obstacle is below, as arithmetic. These tests exist so that the
 * next person to reach for the obvious fix meets the number first, and so the
 * decision is a constraint rather than a comment somebody can reword.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const UI = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(UI, '../..');

function sourcesUnder(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.next') continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) sourcesUnder(path, out);
    else if (entry.endsWith('.tsx')) out.push(path);
  }
  return out;
}

/** Comments removed; strings kept. Same reason as `admin-frame-rail`. */
function code(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** Every `<Page …>` opening tag in the admin, with its `title` as written. */
function pageTitles() {
  const found = [];
  for (const file of [...sourcesUnder(join(ROOT, 'apps/web')), ...sourcesUnder(join(UI, 'src'))]) {
    const source = code(readFileSync(file, 'utf8'));
    const relative = file.slice(ROOT.length + 1);

    for (const open of source.matchAll(/<Page\b/g)) {
      let i = open.index + open[0].length;
      let depth = 0;
      for (; i < source.length; i += 1) {
        const char = source[i];
        if (char === '{') depth += 1;
        else if (char === '}') depth -= 1;
        else if (char === '>' && depth === 0) break;
      }

      const tag = source.slice(open.index, i);
      const quoted = tag.match(/\btitle="([^"]*)"/);
      if (quoted) {
        found.push({ file: relative, kind: 'quoted', title: quoted[1] });
        continue;
      }

      const at = tag.indexOf('title={');
      if (at === -1) continue;
      let expression = '';
      let braces = 1;
      for (let j = at + 7; j < tag.length; j += 1) {
        const char = tag[j];
        if (char === '{') braces += 1;
        else if (char === '}') {
          braces -= 1;
          if (braces === 0) break;
        }
        expression += char;
      }
      found.push({
        file: relative,
        kind: /\bt\(/.test(expression) ? 'resolved' : 'expression',
        title: expression,
      });
    }
  }
  return found;
}

test('the kit renders the title it was handed, and does not interpret it', () => {
  /**
   * The constraint itself. `Page` may keep its translator — it needs one for
   * `t('kit.back')`, the back link's word when a screen does not supply one —
   * but `title` and `subtitle` reach the heading as given.
   */
  const page = code(readFileSync(join(UI, 'src/kit/Page.tsx'), 'utf8'));

  /**
   * Deliberately asserted in this order. The first version checked for the
   * literal `{title}` FIRST, so widening the component to `{t(title)}` failed
   * with "Page still renders a title" — true, misleading, and the opposite of
   * what somebody needs to read at that moment. The constraint reports itself.
   */
  assert.ok(
    !/\bt\(\s*title\s*[,)]/.test(page) && !/\bt\(\s*subtitle\s*[,)]/.test(page),
    'Page now resolves its own title — read B81-001 and the count in the next test before keeping this',
  );
  assert.ok(/\{title\}/.test(page), 'Page still renders a title');
  // The hook is present, which is the half of the register's reason that was
  // never true: a hook was always available here.
  assert.ok(/useTranslate\(\)/.test(page), 'Page still has a translator for the back link');
});

test('widening that primitive would be a decision about merchant data, not about two screens', () => {
  /**
   * The arithmetic the register's row is missing.
   *
   * `t()` returns anything it does not recognise unchanged, which is what makes
   * the `AuthShell` move safe THERE: every string an auth screen hands its
   * frame is chrome. It is not what makes it safe here. Most `<Page>` titles in
   * this admin are a record a merchant named — a product, an order reference, a
   * company, a segment, a menu, an app — so a `Page` that resolved its title
   * would run merchant data through a 1,412-entry lookup on every detail screen
   * in the product. The failure mode is silent by construction: a record whose
   * name collides with a key renders the platform's sentence instead, on the
   * record's own screen, with nothing logged anywhere.
   *
   * The screens that need translating are a far smaller number than the screens
   * that would start being interpreted, and that ratio is the decision.
   */
  const titles = pageTitles();
  const merchantNamed = titles.filter(
    (entry) => entry.kind === 'expression' && /\.\s*(name|title|reference)\b/.test(entry.title),
  );
  const englishLiterals = titles.filter((entry) => entry.kind === 'quoted');

  assert.ok(titles.length >= 40, `expected the admin's Page call sites, found ${titles.length}`);
  assert.ok(
    merchantNamed.length >= 10,
    `expected the detail screens that title themselves from a record, found ${merchantNamed.length}`,
  );
  assert.ok(
    merchantNamed.length > englishLiterals.length,
    'more screens would start being interpreted than would start being translated',
  );
});

test('a component that knows its string is chrome resolves it, and two already do', () => {
  /**
   * The mechanism that IS available, and the reason this gap needs no primitive
   * change to close: resolution belongs wherever the caller can promise the
   * string is ours. `AuthShell` can promise it (every auth title is chrome) and
   * `ErrorState` can promise it (every failure sentence is ours). Both are
   * client components a server page renders, and both take a key today.
   *
   * So the two screens in B81-001 are blocked by nothing in this package. They
   * need a key each in the catalogues and a client component between the page
   * and the `h1` — neither of which is `Page`'s business.
   */
  const shell = code(readFileSync(join(UI, 'src/components/AuthShell.tsx'), 'utf8'));
  assert.ok(/\{t\(title\)\}/.test(shell), 'AuthShell resolves its own title');
  assert.ok(/t\(subtitle\)/.test(shell), 'AuthShell resolves its own subtitle');

  const errorState = code(readFileSync(join(ROOT, 'apps/web/components/ErrorState.tsx'), 'utf8'));
  assert.ok(/title=\{text\(pageTitle\)\}/.test(errorState), 'ErrorState resolves the page title it passes down');

  // And the proof that a server page can already use it: one of B81-001's own
  // two files hands `ErrorState` a key on its failure path while its success
  // path prints English, in the same file.
  const blogs = readFileSync(join(ROOT, 'apps/web/app/store/[handle]/content/blogs/page.tsx'), 'utf8');
  assert.ok(blogs.includes("pageTitle=\"error.page.blogs\""), 'the blogs page still keys its error title');
});
