/**
 * UI · tests/colors.test.mjs
 * Both schemes stay legible.
 *
 * Contrast is the one property of a colour system that cannot be eyeballed and
 * that regresses silently — a value nudged for looks turns body text from
 * passing to failing with no visible moment where it broke. WCAG AA asks 4.5:1
 * for body text and 3:1 for large text and meaningful boundaries.
 *
 * These run over BOTH schemes from one list, so a colour added to light and
 * forgotten in dark fails here rather than in somebody's eyes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { SCHEMES } from '../dist/system/colors.js';

/** sRGB relative luminance, per WCAG 2.1. */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** [foreground, background, minimum, what it is] */
const PAIRS = [
  ['text', 'bg', 4.5, 'body text on the page'],
  ['text', 'surface', 4.5, 'body text on a card'],
  ['text', 'surfaceSecondary', 4.5, 'body text on a quiet panel'],
  ['textSecondary', 'surface', 4.5, 'secondary text on a card'],
  ['textSecondary', 'bg', 4.5, 'secondary text on the page'],
  ['textOnBrand', 'brand', 4.5, 'label on a primary button'],
  ['textOnBrand', 'brandHover', 4.5, 'label on a hovered primary button'],
  ['link', 'surface', 4.5, 'a link on a card'],
  ['link', 'bg', 4.5, 'a link on the page'],
  ['criticalText', 'criticalSurface', 4.5, 'error text in its banner'],
  ['successText', 'successSurface', 4.5, 'success text in its banner'],
  ['warningText', 'warningSurface', 4.5, 'warning text in its banner'],
  ['inverseText', 'inverseBg', 4.5, 'text on the auth backdrop'],
  ['inverseTextSecondary', 'inverseBg', 4.5, 'quiet text on the auth backdrop'],
  // Boundaries and focus are UI components, not text: 3:1.
  ['borderStrong', 'surface', 3, 'a field outline against a card'],
  ['focusRing', 'surface', 3, 'the focus ring on a card'],
  ['focusRing', 'bg', 3, 'the focus ring on the page'],
];

for (const [fg, bg, min, what] of PAIRS) {
  test(`${what} is legible in both schemes`, () => {
    for (const [name, scale] of Object.entries(SCHEMES)) {
      const ratio = contrast(scale[fg], scale[bg]);
      assert.ok(
        ratio >= min,
        `${name}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, needs ${min}:1 — ${what}`,
      );
    }
  });
}

test('both schemes define exactly the same keys', () => {
  // A colour added to one and forgotten in the other is how a dark mode ends up
  // with a light panel in the middle of it.
  assert.deepEqual(Object.keys(SCHEMES.light).sort(), Object.keys(SCHEMES.dark).sort());
});

test('a disabled label is quiet but not invisible', () => {
  // Deliberately below the body-text bar — it is meant to recede — but a
  // control nobody can read is not disabled, it is broken.
  for (const [name, scale] of Object.entries(SCHEMES)) {
    const ratio = contrast(scale.textDisabled, scale.surface);
    assert.ok(ratio >= 2, `${name}: disabled text is ${ratio.toFixed(2)}:1`);
  }
});
