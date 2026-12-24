/**
 * Files · tests/svg-fetches-nothing.test.mjs
 * A cleaned drawing asks no other server for anything, in a real browser.
 *
 * Each case is opened on its own, as an object, and written into a page, with
 * none of our headers. A listener counts who comes. The same cases uncleaned
 * show that the listener would have heard them.
 *
 * No browser is a dependency here: point `DF_PLAYWRIGHT` at an installed
 * `playwright-core` and `DF_BROWSERS` at engines (`chromium,webkit`) to run the
 * browser part. What the cleaner writes is tested either way.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';

import { cleanSvg } from '../../../../dist/modules/files/domain/index.js';

const OUT = 'http://127.0.0.1:PORT/hit';
const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
const drawing = (inner) => `<svg ${NS} width="50" height="50">${inner}</svg>`;
const sheet = (css) => drawing(`<style>${css}</style><rect width="9" height="9"/><text>a</text>`);
const rect = (attributes) => drawing(`<rect width="9" height="9" ${attributes}/>`);

const CASES = {
  'a second sheet inside the first': drawing(`<style><style></style>@import url(${OUT});</style><rect width="9" height="9"/>`),
  'the same, as character data': drawing(`<style><style>a{}</style><![CDATA[@import "${OUT}";]]></style>`),
  'an element inside a sheet': drawing(`<style>rect{fill:u<g/>rl(${OUT})}</style>`),
  'an unknown element inside a sheet': drawing(`<style>rect{fill:u<foo>x</foo>rl(${OUT})}</style>`),
  'a word parted by character data': sheet(`svg{background:ur<![CDATA[l(${OUT})]]>}`),
  'a word parted by an XML comment': sheet(`@im<!-- -->port "${OUT}";`),
  'a word written with references': sheet(`@&#105;mport "${OUT}";`),
  'url()': sheet(`svg{background:url(${OUT})}`),
  'url() after a no-break space': sheet(`svg{background:url(\u00a0${OUT})} rect{fill:url(\u00a0#a)}`),
  'an address after a reference': sheet(`svg{background:url(#a),url("${OUT}")}`),
  'image-set()': sheet(`svg{background-image:image-set("${OUT}" 1x)}`),
  '-webkit-image-set()': sheet(`svg{background-image:-webkit-image-set(url("${OUT}") 1x)}`),
  'src()': sheet(`svg{background:src("${OUT}")}`),
  'image()': sheet(`svg{background:image("${OUT}")}`),
  'cross-fade()': sheet(`svg{background:cross-fade(url("${OUT}"), white, 50%)}`),
  '-webkit-cross-fade()': sheet(`svg{background:-webkit-cross-fade(url("${OUT}"),url("${OUT}"),50%)}`),
  'an escaped url': sheet(`svg{background:\\75rl(${OUT})}`),
  'an escaped rule': sheet(`@\\69mport "${OUT}";`),
  '@import': sheet(`@import "${OUT}";`),
  '@import, after an allowed rule': sheet(`@media print{} @IMPORT "${OUT}";`),
  '@namespace and @import': sheet(`@charset "utf-8";@import "${OUT}";`),
  'a comment inside a word': sheet(`svg{background:u/**/rl(${OUT})} @im/**/port "${OUT}";`),
  'a comment opened in a string': sheet(`text{content:"/*"}@import "${OUT}";rect{content:"*/"}`),
  'an address in a variable': sheet(`svg{--a:"${OUT}";--b:url(${OUT});background:var(--b)}`),
  'a font': sheet(`@font-face{font-family:f;src:url(${OUT})}text{font-family:f}`),
  'a style attribute': drawing(`<rect width="9" height="9" style="background:url(${OUT});mask:image-set('${OUT}' 1x)"/>`),
  'fill': rect(`fill="url(${OUT}#a)"`),
  'filter': rect(`filter="url(${OUT}#a)"`),
  'mask': rect(`mask="url(${OUT}#a)"`),
  'mask, another way': rect(`mask="image-set('${OUT}' 1x)"`),
  'clip-path': rect(`clip-path="url(${OUT}#a)"`),
  'cursor': rect(`cursor="url(${OUT}),auto"`),
  'marker-start': drawing(`<path d="M0 0L9 9" marker-start="url(${OUT}#a)"/>`),
  'an image': drawing(`<image width="9" height="9" href="${OUT}"/><image width="9" height="9" xlink:href="${OUT}"/>`),
  'an image after a no-break space': drawing(`<image width="9" height="9" href="\u00a0#${OUT}"/>`),
  'a use': drawing(`<use href="${OUT}#a"/>`),
  'an image read as HTML': drawing(`<title><image src="${OUT}"/></title><desc><image src="${OUT}"/></desc>`),
  'a sheet read as HTML': drawing(`<desc><style>@import "${OUT}";</style></desc>`),
  'another base': drawing(`<g xml:base="${OUT}/"><use href="#a"/></g>`),
  'an entity': `<!DOCTYPE svg [<!ENTITY e SYSTEM "${OUT}">]>${drawing('<text>&e;</text>')}`,
};

test('no address outside the drawing is written down', () => {
  for (const [what, source] of Object.entries(CASES)) {
    const out = cleanSvg(source)?.body.toString() ?? '';
    // A sheet that was let through as words is read as words, but it must not stand in a sheet or a tag.
    const read = out.replace(/>[^<]*/g, (text, at) => (/<style[^>]*$/.test(out.slice(0, at)) ? text : '>'));
    assert.doesNotMatch(read, /127\.0\.0\.1|\u00a0/, `${what}: ${out}`);
  }
});

test('what drawings do use is kept', () => {
  for (const css of [
    '@media (prefers-color-scheme:dark){.a{fill:rgb(1,2,3)}}', '@keyframes b{to{transform:rotate(1turn)}}',
    '.a:not(.b):nth-child(2){fill:url(#c);animation:b 1s steps(8) infinite}', '.a{fill:url( "#c" )}', '.a{font-family:"Foo (Bold)"}',
  ]) assert.equal(cleanSvg(sheet(css)).body.toString().includes(css.replaceAll('"', '&quot;')), true, css);
  assert.match(cleanSvg(sheet('.a/* x */.b{fill:red}')).body.toString(), /\.a \.b\{fill:red\}/);
  for (const attribute of [
    'transform="translate(1, 2) scale (3)"', 'fill="var(--a, red)"', 'style="fill:rgba(0,0,0,.5);mask:url(#m)"', 'aria-label="Draw (twice) @ home"',
  ]) assert.ok(cleanSvg(rect(attribute)).body.toString().includes(attribute), attribute);
});

const driver = process.env.DF_PLAYWRIGHT;
for (const engine of driver ? (process.env.DF_BROWSERS ?? 'chromium').split(',') : []) {
  test(`${engine} asks nobody for anything`, { timeout: 180_000 }, async () => {
    let heard = [];
    const pages = new Map();
    const server = createServer((request, response) => {
      const page = pages.get(request.url);
      if (page) return response.setHeader('content-type', page.type).end(page.body);
      if (request.url !== '/favicon.ico') heard.push(request.url);
      response.statusCode = 404;
      return response.end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const browser = await createRequire(import.meta.url)(driver)[engine].launch();
    try {
      const context = await browser.newContext();
      let number = 0;
      const askedFor = async (source, way) => {
        number += 1;
        const svg = source.replaceAll('PORT', String(port));
        pages.set(`/${number}.svg`, { type: 'image/svg+xml', body: svg });
        pages.set(`/${number}.html`, {
          type: 'text/html; charset=utf-8',
          body: `<!doctype html>${way === 'object' ? `<object data="/${number}.svg" type="image/svg+xml"></object>` : svg}`,
        });
        heard = [];
        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${port}/${number}.${way === 'alone' ? 'svg' : 'html'}`, { waitUntil: 'load' });
        await page.waitForTimeout(120);
        await page.close();
        return heard;
      };

      const loud = new Set();
      for (const way of ['alone', 'object', 'in the page']) {
        const control = await askedFor(CASES['an image'], way);
        assert.ok(control.length > 0, `${way}: the listener does not hear an ordinary picture`);
        for (const [what, source] of Object.entries(CASES)) {
          if (loud.has(what)) continue;
          if ((await askedFor(source, way)).length > 0) loud.add(what);
        }
        for (const [what, source] of Object.entries(CASES)) {
          const clean = cleanSvg(source.replaceAll('PORT', String(port)));
          if (clean) assert.deepEqual(await askedFor(clean.body.toString(), way), [], `${what}, ${way}`);
        }
      }
      console.log(`      ${engine}: ${loud.size} of ${Object.keys(CASES).length} do ask somebody when they are not cleaned`);
      assert.ok(loud.size >= 10, [...loud].join(', '));
    } finally {
      await browser.close();
      server.closeAllConnections();
      server.close();
    }
  });
}
