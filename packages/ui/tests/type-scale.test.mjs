/**
 * UI · tests/type-scale.test.mjs
 * The type scale exists in two places; this fails when they disagree.
 *
 * `TYPE` in `system/scales.ts` is what a component asks for. `.df-text--*` in
 * `styles.css` is what the browser applies, because the sizes had to leave the
 * inline styles before any shell could set its own scale. Two copies of one
 * truth is a real cost, and it is paid here rather than by whoever notices that
 * `bodySm` renders a pixel off.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { TYPE } from '../dist/system/scales.js';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'styles.css'), 'utf8');

/**
 * The declarations inside the BASE `.df-text--<token> { … }` rule.
 *
 * Anchored to the start of a line, because a scoped override —
 * `.dfp-main .df-page__title .df-text--headingXl` — appears earlier in the file
 * and an unanchored match read the partner's 20px as the base scale.
 */
function ruleFor(token) {
  const match = new RegExp(`^\\.df-text--${token}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  if (!match) return null;
  const out = {};
  for (const line of match[1].split(';')) {
    const [property, value] = line.split(':').map((part) => part && part.trim());
    if (property && value) out[property] = value;
  }
  return out;
}

test('every type token has a stylesheet rule', () => {
  for (const token of Object.keys(TYPE)) {
    assert.ok(ruleFor(token), `.df-text--${token} is missing from styles.css`);
  }
});

test('the stylesheet and the scale agree on every value', () => {
  /**
   * The one that matters. A token whose CSS says 24px while `TYPE` says 20px
   * renders the wrong size everywhere and nothing else notices — which is how
   * a partner page title stayed 24px through a batch that claimed to fix it.
   */
  for (const [token, type] of Object.entries(TYPE)) {
    const rule = ruleFor(token);
    assert.equal(rule['font-size'], type.fontSize, `${token} font-size`);
    assert.equal(rule['line-height'], type.lineHeight, `${token} line-height`);
    assert.equal(rule['font-weight'], String(type.fontWeight), `${token} font-weight`);
    assert.equal(rule['letter-spacing'], type.letterSpacing, `${token} letter-spacing`);
  }
});

test('the partner shell overrides the page title, and can', () => {
  // Three classes beat one. If this rule is ever written against the element
  // again it silently stops applying, which is the bug it replaced.
  assert.match(css, /\.dfp-main \.df-page__title \.df-text--headingXl \{/);
});
