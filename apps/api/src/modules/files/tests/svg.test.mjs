/**
 * Files · tests/svg.test.mjs
 * What survives of an uploaded SVG is what draws, and nothing else.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { cleanSvg } from '../../../../dist/modules/files/domain/index.js';

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const clean = (inner, attributes = '') => cleanSvg(`<svg ${NS} ${attributes}>${inner}</svg>`)?.body.toString() ?? null;

test('a drawing keeps its shapes, styles and references', () => {
  const out = clean(
    '<defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs>' +
      '<style>.a{fill:url(#g)}</style><path class="a" d="M0 0L1 1" style="stroke:red"/><use href="#g"/><text>A &amp; B</text>',
    'viewBox="0 0 40 20"',
  );
  for (const kept of ['linearGradient id="g"', 'fill:url(#g)', 'd="M0 0L1 1"', 'stroke:red', 'href="#g"', 'A &amp; B']) {
    assert.ok(out.includes(kept), `${kept} in ${out}`);
  }
});

test('everything that runs or fetches is gone', () => {
  const hostile = [
    '<script>alert(1)</script>', '<script xlink:href="//evil/x.js"/>', '<foreignObject><body onload="x()"/></foreignObject>',
    '<rect onclick="x()"/>', '<rect ONLOAD="x()"/>', '<a href="javascript:x()"><rect/></a>',
    '<use href="//evil/x.svg#a"/>', '<image href="https://evil/p.gif"/>', '<image href="data:image/svg+xml;base64,AAAA"/>',
    '<animate attributeName="href" to="javascript:x()"/>', '<set attributeName="onload" to="x()"/>',
    '<style>@import "//evil/x.css";</style>', '<style>a{background:url(//evil/x)}</style>', '<style>a{background:url( "//evil/x</style>',
    '<rect style="fill:url(&#x2f;&#x2f;evil/x)"/>', '<rect fill="url(//evil/x#a)"/>', '<style><![CDATA[@import "//evil"]]></style>',
    '<style>@\\69mport "//evil"</style>', '<use href="&#106;avascript:x()"/>', '<text><![CDATA[<script>x()</script>]]></text>',
  ];
  for (const source of hostile) {
    const out = clean(source);
    assert.ok(out !== null, source);
    assert.doesNotMatch(out, /<script|onclick|onload|javascript:|evil|foreignObject|@import|<animate|<set|svg\+xml/i, `${source} -> ${out}`);
  }
});

test('entities and doctypes are dropped, never expanded', () => {
  const out = cleanSvg(`<!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]><svg ${NS}><text>&x;</text></svg>`);
  assert.doesNotMatch(out.body.toString(), /script|DOCTYPE|ENTITY/);
});

test('what is not one well-formed SVG is not an SVG', () => {
  for (const source of ['', '<svg>', '<html/>', '<svg/><svg/>', '<svg><g></svg></g>', '<svg a=b/>', 'x<svg/>', '<svg/>x', '<svg><p <b></svg>']) {
    assert.equal(cleanSvg(source), null, source);
  }
});

test('the size comes from the edges, or else the box', () => {
  const size = (attributes) => { const { width, height } = cleanSvg(`<svg ${attributes}/>`); return [width, height]; };
  assert.deepEqual(size('width="40px" height="20"'), [40, 20]);
  assert.deepEqual(size('width="100%" viewBox="0 0 300 150"'), [300, 150]);
  assert.deepEqual(size(''), [null, null]);
});

test('cleaning a cleaned file changes nothing', () => {
  const once = clean('<g id="a"><text>1 &lt; 2 "q"</text></g>', 'viewBox="0 0 1 1"');
  assert.equal(cleanSvg(once).body.toString(), once);
});
