/**
 * apps/api · tests/image-engine.test.mjs
 * Pictures from strangers, through the native library that is really installed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { createImageEngine } from '../dist/modules/files/infrastructure/image-engine.js';
import { MAX_IMAGE_PIXELS } from '../dist/modules/files/domain/index.js';

const web = createRequire(new URL('../../web/package.json', import.meta.url));
const sharp = createRequire(web.resolve('next/package.json'))('sharp');
const noise = { create: { width: 640, height: 400, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 }, background: '#888' } };
const picture = (format, options) => sharp(noise).toFormat(format, options).toBuffer();
const engine = createImageEngine();
const variant = (more) => ({ width: null, height: null, crop: null, format: 'webp', progressive: false, padColor: null, ...more });
const sizeOf = async (body) => { const { format, width, height } = await sharp(body).metadata(); return `${format} ${width}x${height}`; };

test('every picture type that is resized still is, into every format', async () => {
  for (const from of ['jpeg', 'png', 'webp', 'avif']) {
    const body = await picture(from);
    for (const format of ['jpeg', 'png', 'webp']) {
      assert.equal(await sizeOf(await engine.resize(body, variant({ width: 320, format }), null)), `${format} 320x200`, from);
    }
    assert.equal(await sizeOf(await engine.resize(body, variant({ width: 100, height: 100, crop: 'center' }), { x: 90, y: 10 })), 'webp 100x100', from);
    assert.equal(await sizeOf(await engine.resize(body, variant({ width: 100, height: 100, padColor: 'ff0000' }), null)), 'webp 100x100', from);
  }
});

test('a turned photograph comes out upright', async () => {
  const body = await sharp(noise).jpeg().withMetadata({ orientation: 6 }).toBuffer();
  assert.equal(await sizeOf(await engine.resize(body, variant({ width: 200 }), null)), 'webp 200x320');
});

test('no other decoder reads a stranger’s bytes, whatever the file is called', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>');
  for (const [name, body] of [['svg', svg], ['tiff', await picture('tiff')], ['gif', await picture('gif')]]) {
    await assert.rejects(engine.resize(body, variant({ width: 5 }), null), /unsupported image format/, name);
  }
});

test('too many pixels, and a file cut short, are refused', async () => {
  const large = await sharp({ create: { width: MAX_IMAGE_PIXELS / 1000 + 1, height: 1000, channels: 3, background: '#fff' } }).png().toBuffer();
  await assert.rejects(engine.resize(large, variant({ width: 5 }), null), /pixel limit/);
  for (const from of ['jpeg', 'png', 'webp', 'avif']) {
    const body = await picture(from);
    await assert.rejects(engine.resize(body.subarray(0, body.length / 2), variant({ width: 5 }), null), from);
  }
});
