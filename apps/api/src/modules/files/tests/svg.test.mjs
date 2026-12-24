/**
 * Files · tests/svg.test.mjs
 * What survives of an uploaded SVG is what draws, and nothing else.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { cleanSvg, cleanSvgInTurns } from '../../../../dist/modules/files/domain/index.js';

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

// `=== null` and not `assert.equal`: a failure would print the megabytes.
test('a long value is a shape or a picture, and nothing else', () => {
  const LONG = 64 * 1024;
  const path = 'M0 0h1.5v-1e2z\n'.repeat(LONG / 10);
  const picture = `data:image/png;base64,${'iVBORw0KGgo+/A=='.repeat(LONG / 10)}`;
  assert.ok(clean(`<path d="${path}"/>`).includes(path));
  assert.ok(clean(`<polygon points="${'1,2 '.repeat(LONG)}"/>`));
  assert.ok(clean(`<image href="${picture}"/>`).includes(picture));
  for (const refused of [
    `<path d="${path}&#10;"/>`,
    `<path d="${path}url(#a)"/>`,
    `<path d='${path}"'/>`,
    `<image href="${picture}&#10;"/>`,
    `<image href="${picture.replace('png', 'svg+xml')}"/>`,
    `<image href="${picture.replace('data:', 'https:')}"/>`,
    `<use href="${picture}"/>`,
    `<image href="#${'a'.repeat(LONG)}"/>`,
    `<g fill="${'a'.repeat(LONG + 1)}"/>`,
    `<g onclick="${'a'.repeat(LONG + 1)}"/>`,
  ]) assert.ok(clean(refused) === null, `${refused.slice(0, 40)}...${refused.slice(-20)}`);
  // It is looked through a piece at a time: no place in it is overlooked.
  for (const at of [0, LONG - 1, LONG, LONG + 1, 2 * LONG - 1, 2 * LONG, path.length - 1]) {
    for (const mark of ['&', '(', '#', ':', '\\', 'u']) {
      assert.ok(clean(`<path d="${path.slice(0, at)}${mark}${path.slice(at + 1)}"/>`) === null, `${mark} at ${at}`);
    }
  }
  // At the bound it is still read as every other value is.
  assert.equal(clean(`<g fill="${'a'.repeat(LONG)}"/>`).includes('fill'), true);
  assert.equal(clean(`<g fill="${'a'.repeat(LONG - 10)}url(//x)"/>`).includes('fill'), false);
});

test('a drawing holds only so many attributes in a tag, and so much stylesheet', () => {
  const tag = (count) => `<g ${Array.from({ length: count }, (_, index) => `data-a${index}="1"`).join(' ')}/>`;
  assert.ok(clean(tag(1000)));
  assert.ok(clean(tag(1001)) === null);
  const css = (length) => `<style>${'a'.repeat(length)}</style>`;
  assert.ok(clean(css(1024 * 1024)));
  assert.ok(clean(css(1024 * 1024 + 1)) === null);
  assert.deepEqual(cleanSvg(`<svg width="${' '.repeat(300)}5"/>`).width, null);
});

test('a drawing may not grow past the limit while it is written down', () => {
  const quotes = (length) => cleanSvg(`<svg><text>${'"'.repeat(length)}</text></svg>`);
  assert.ok(quotes(3 * 1024 * 1024));
  assert.ok(quotes(4 * 1024 * 1024) === null);
});

test('text of any length is cut only between references', () => {
  for (let at = 0; at < 12; at += 1) {
    const text = `${'a'.repeat(64 * 1024 - at)}&lt;b&#62;&amp;lt;`;
    assert.equal(clean(`<text>${text}</text>`).includes('a&lt;b&gt;&amp;lt;</text>'), true, `${at} before the cut`);
  }
});

test('eight times the drawing is eight times the work', () => {
  for (const [what, start, part, end] of [
    ['text', '<svg><text>', 'a', '</text></svg>'],
    ['CDATA', '<svg><text><![CDATA[', 'a', ']]></text></svg>'],
    ['brackets', '<svg>', ']', '</svg>'],
    ['groups', '<svg>', '<g></g>', '</svg>'],
  ]) {
    const time = (length) => {
      const source = start + part.repeat(length / part.length) + end;
      return Math.min(...[1, 2].map(() => {
        const from = performance.now();
        cleanSvg(source);
        return performance.now() - from;
      }));
    };
    const [small, large] = [time(2_000_000), time(16_000_000)];
    assert.ok(large < 25 * Math.max(small, 1), `${what}: ${small.toFixed(1)} ms, then ${large.toFixed(1)} ms`);
  }
});

test('no drawing keeps others waiting, however large', async () => {
  const SIZE = 20 * 1024 * 1024;
  const filled = (start, part, end) => start + part.repeat(Math.floor((SIZE - 100) / part.length)) + end;
  const longestWait = async (source) => {
    let longest = 0;
    let last = performance.now();
    let going = true;
    const look = () => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
      if (going) setImmediate(look);
    };
    setImmediate(look);
    await cleanSvgInTurns(source);
    await new Promise((resolve) => setImmediate(resolve));
    going = false;
    return longest;
  };
  const honest = await longestWait(filled('<svg>', '<path d="M0 0h1v1z"/>', '</svg>'));
  for (const [what, source] of [
    ['one attribute', filled('<svg><g fill="', '&quot;', '"/></svg>')],
    ['a tag of long attributes', filled('<svg><g', ` a="${'&quot;'.repeat(10_000)}"`, '/></svg>')],
    ['a path', filled('<svg><path d="', 'M0 0h1z ', '"/></svg>')],
    ['a view box', filled('<svg viewBox="', '1 ', '"/>')],
    ['a stylesheet', filled('<svg><style>', 'url(#a) ', '</style></svg>')],
  ]) {
    const held = Math.min(await longestWait(source), await longestWait(source));
    assert.ok(held < Math.max(150, 3 * honest), `${what} held for ${Math.round(held)} ms, an honest drawing ${Math.round(honest)}`);
  }
});
