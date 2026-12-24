/**
 * Files · tests/file-type.test.mjs
 * The bytes decide what a file is; the name only gets a say about text.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { PROLOGUE_MAX, detectType, isHeic, nameForType, servingHeaders } from '../../../../dist/modules/files/domain/index.js';

const box = (brand, rest = '') => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftyp${brand}\0\0\0\0${rest}`, 'latin1')]);

test('each accepted kind is known by its signature, under any name', () => {
  const samples = {
    'image/jpeg': Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    'image/gif': Buffer.from('GIF89a'),
    'image/webp': Buffer.from('RIFF\x01\x02\x03\x04WEBPVP8 ', 'latin1'),
    'image/avif': box('avif'),
    'application/pdf': Buffer.from('%PDF-1.7'),
    'video/mp4': box('isom'),
    'video/quicktime': box('qt  '),
    'video/webm': Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from('....webm')]),
    'audio/mpeg': Buffer.from('ID3\x04', 'latin1'),
  };
  for (const [type, body] of Object.entries(samples)) assert.equal(detectType(body, 'lie.html'), type, type);
});

test('a page or a script called .png is nothing', () => {
  assert.equal(detectType(Buffer.from('<!doctype html><script>alert(1)</script>'), 'photo.png'), null);
  assert.equal(detectType(Buffer.from('alert(document.cookie)'), 'photo.png'), null);
});

test('a page is refused as text too, however it is introduced', () => {
  for (const page of [
    '<html>', '  <!DOCTYPE HTML>', '\uFEFF<script>1</script>', '<!-- a --><!-- b --><body onload=x>',
    '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"/>',
  ]) assert.equal(detectType(Buffer.from(page), 'notes.txt'), null, page);
});

test('plain text needs a plain-text name', () => {
  assert.equal(detectType(Buffer.from('a,b\n1,2'), 'x.csv'), 'text/csv');
  assert.equal(detectType(Buffer.from('hello é'), 'x.txt'), 'text/plain');
  assert.equal(detectType(Buffer.from('alert(1)'), 'x.js'), null);
  assert.equal(detectType(Buffer.from([0x68, 0x00, 0x69]), 'x.txt'), null);
  assert.equal(detectType(Buffer.from([0xc3, 0x28]), 'x.txt'), null);
});

test('an SVG is recognised past its prologue', () => {
  const doctype = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x.dtd" [ <!ENTITY a "b"> ]>';
  assert.equal(detectType(Buffer.from(`<?xml version="1.0"?><!-- x -->${doctype}<svg/>`), 'a.txt'), 'image/svg+xml');
});

test('a long licence before a drawing is read; a start that never ends is refused', () => {
  const after = (length) => Buffer.from(`<!--${' '.repeat(length)}--><svg/>`);
  assert.equal(detectType(after(40_000), 'a.svg'), 'image/svg+xml');
  assert.equal(detectType(after(PROLOGUE_MAX), 'a.svg'), null);
  // Not kept as text either: what follows could be a page.
  assert.equal(detectType(Buffer.from(`${' '.repeat(PROLOGUE_MAX)}<html>`), 'a.txt'), null);
  assert.equal(detectType(Buffer.from('word '.repeat(PROLOGUE_MAX)), 'a.txt'), 'text/plain');
});

test('a drawing has one doctype', () => {
  assert.equal(detectType(Buffer.from('<!doctype svg><svg/>'), 'a.svg'), 'image/svg+xml');
  assert.equal(detectType(Buffer.from('<!doctype svg><!-- x --><!doctype svg><svg/>'), 'a.svg'), null);
});

test('what is cut off where the reading stops is refused, not guessed at', () => {
  for (const opening of [
    '<!-- x -->', '<?x y?>', '<!doctype svg>', '<!DOCTYPE   svg [ <!ENTITY a "b"> ]>', `<!doctype${' '.repeat(100)}svg>`,
    '<html>', '<!doctype html>', '<script>', '',
  ]) {
    for (let before = 0; before <= opening.length + 8; before += 1) {
      // `before` characters of it lie on this side of the cut.
      for (const page of ['<html>', '<script>1</script>']) {
        const body = Buffer.from(`${' '.repeat(PROLOGUE_MAX - before)}${opening}${page}`);
        for (const name of ['a.txt', 'a.csv', 'a']) {
          assert.equal(detectType(body, name), null, `${opening || 'nothing'}, ${before} before the cut, as ${name}`);
        }
      }
    }
  }
});

test('a doctype that is never closed hides nothing', () => {
  assert.equal(detectType(Buffer.from('<!doctype svg [ ><script>1</script>'), 'a.txt'), null);
});

test('no start of a file costs more than its length', () => {
  for (const part of ['<!doctype svg>', '<!doctype svg [ ]>', '<!doctype svg [', '<!-- -->', '<!--', '<?x?>', '<?', ' ', '\uFEFF']) {
    const time = (length) => {
      const body = Buffer.from(part.repeat(length / part.length));
      return Math.min(...[1, 2, 3].map(() => {
        const from = performance.now();
        detectType(body, 'a.svg');
        return performance.now() - from;
      }));
    };
    // Eight times the length: eight times the work, not sixty-four.
    const [small, large] = [time(250_000), time(2_000_000)];
    assert.ok(large < 25 * Math.max(small, 0.2), `${part}: ${small.toFixed(2)} ms, then ${large.toFixed(2)} ms`);
  }
});

test('a file of unfinished comments is read once, not exponentially', () => {
  const started = Date.now();
  detectType(Buffer.from('<!-- -->'.repeat(50_000) + '<x'), 'a.txt');
  assert.ok(Date.now() - started < 1500);
});

test('a phone photo is told apart from an AVIF in the same container', () => {
  assert.equal(isHeic(box('heic')), true);
  assert.equal(isHeic(box('mif1', 'mif1heic')), true);
  assert.equal(isHeic(box('mif1', 'avifmif1')), false);
  assert.equal(detectType(box('mif1', 'avifmif1'), 'a'), 'image/avif');
  assert.equal(detectType(box('heic'), 'a.heic'), null);
});

test('a name is given the extension its bytes earn, and keeps one it has', () => {
  assert.equal(nameForType('photo.png', 'image/jpeg'), 'photo.jpg');
  assert.equal(nameForType('photo.JPEG', 'image/jpeg'), 'photo.JPEG');
  assert.equal(nameForType('report.v2', 'application/pdf'), 'report.v2.pdf');
  assert.equal(nameForType('../../x/logo', 'image/png'), 'logo.png');
});

test('a file asked for as a download is one, though a browser could show it', () => {
  const input = { key: '0f8fad5b-d9cb-469f-a165-70867728950e-tea.png', contentType: 'image/png', version: 'v', requestedVersion: 'v' };
  assert.equal(servingHeaders(input)['Content-Disposition'], 'inline; filename="tea.png"');
  assert.equal(servingHeaders({ ...input, download: true })['Content-Disposition'], 'attachment; filename="tea.png"');
});
