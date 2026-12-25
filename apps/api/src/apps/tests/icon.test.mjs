/**
 * Apps · tests/icon.test.mjs
 * An app's icon is one small drawing in one colour, and nothing else survives.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { iconOf } from '../../../dist/apps/domain/icon.js';
import { cleanSvg } from '../../../dist/modules/files/domain/svg.js';

const svg = (inside, root = 'viewBox="0 0 16 16"') => `<svg xmlns="http://www.w3.org/2000/svg" ${root}>${inside}</svg>`;
const icon = (source) => iconOf(source, cleanSvg);
const refused = (source, reason) =>
  assert.throws(() => icon(source), (error) => error.reason === `partner.appNav.error.${reason}`, source.slice(0, 80));

test('a plain drawing is kept', () => {
  assert.match(icon(svg('<path fill="#111" d="M0 0h16v16H0z"/>')), /<path fill="#111"/);
  assert.match(icon(svg('<g fill="none" stroke="#111"><circle cx="8" cy="8" r="4"/></g>')), /<circle/);
});

test('what could run is gone from what is kept', () => {
  const kept = icon(svg('<script>alert(1)</script><path onclick="alert(1)" d="M0 0h1"/>', 'viewBox="0 0 16 16" onload="alert(1)"'));
  assert.doesNotMatch(kept, /script|onclick|onload|alert/);
});

test('anything else than a small single-colour drawing is refused', () => {
  refused('<html></html>', 'notSvg');
  refused('', 'notSvg');
  refused(svg('<path d="M0 0"/>', 'viewBox="0 0 24 24"'), 'shape');
  refused(svg('<path d="M0 0"/>', ''), 'shape');
  refused(svg(`<path d="M${'0 '.repeat(6000)}"/>`), 'size');
  refused(svg('<path fill="#111" d="M0 0"/><path fill="#222" d="M0 0"/>'), 'plain');
  refused(svg('<path style="fill:red" d="M0 0"/>'), 'plain');
  refused(svg('<text>hello</text>'), 'plain');
  refused(svg('<image href="data:image/png;base64,AAAA"/>'), 'plain');
  refused(svg('<style>path{fill:red}</style><path d="M0 0"/>'), 'plain');
});
