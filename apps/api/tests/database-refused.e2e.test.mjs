/**
 * apps/api · tests/database-refused.e2e.test.mjs
 * What is answered while the database lets nobody, or not everybody, in.
 *
 * A small proxy stands in front of the database and refuses connections with
 * the server's own words. A visitor must be told to come back, in their
 * language, and must never get a page that lacks what could not be read.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { skipNote, worktreeDatabase } from './stack.mjs';

const HOST = 'acme-us.localhost';
const words = Buffer.from('Too many connections');
const REFUSAL = Buffer.concat([Buffer.from([words.length + 3, 0, 0, 0, 0xff, 0x10, 0x04]), words]);

let api;
let ask;
let proxy;
let places = Infinity;
const open = new Set();

/** Ends every connection there is, and lets in this many new ones. */
const allow = (count) => {
  places = count;
  for (const socket of open) socket.destroy();
};

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('a database that refuses', OWN_API_NEEDS));
    return;
  }
  const direct = new URL(await worktreeDatabase('_refused'));
  proxy = net.createServer((client) => {
    client.on('error', () => undefined);
    if (places <= 0) return client.end(REFUSAL);
    places -= 1;
    const server = net.connect(Number(direct.port || 3306), direct.hostname);
    open.add(client);
    server.on('error', () => client.destroy());
    server.on('close', () => client.destroy());
    client.on('close', () => { open.delete(client); server.destroy(); });
    client.pipe(server).pipe(client);
  });
  await once(proxy.listen(0, '127.0.0.1'), 'listening');
  const through = new URL(direct);
  through.hostname = '127.0.0.1';
  through.port = String(proxy.address().port);
  api = await startOwnApi('_refused', { DATABASE_URL: through.toString() });
  ask = askerOf(api);
});

after(async () => {
  await api?.stop();
  allow(0);
  proxy?.close();
});

describe('while the database refuses connections', { concurrency: 1 }, () => {
  test('a visitor is told to come back, in their language, and it passes by itself', async (t) => {
    if (!api) return t.skip();
    const usual = await ask(HOST, '/');
    assert.equal(usual.status, 200);

    allow(0);
    for (const path of ['/', '/search?q=a', '/sitemap.xml', '/robots.txt']) {
      const answer = await ask(HOST, path, { language: 'fr' });
      assert.equal(answer.status, 503, path);
      assert.equal(answer.headers['cache-control'], 'no-store');
      assert.ok(Number(answer.headers['retry-after']) > 0);
      assert.match(answer.headers['content-type'], /text\/html/);
      assert.match(answer.body, /réessayer dans un instant/);
      assert.doesNotMatch(answer.body, /Too many|connection|database/i);
    }

    allow(Infinity);
    assert.equal((await ask(HOST, '/')).status, 200);
  });

  test('the admin gets a 503 to repeat, not a signed-out page or a 500', async (t) => {
    if (!api) return t.skip();
    const { admin } = await merchantOf(ask, { storeId: 'seed-store-us' });
    allow(0);
    const refused = await admin('GET', '/auth/session');
    assert.equal(refused.status, 503, refused.text);
    assert.equal(refused.errors[0].reason, 'error.serverFailed');
    assert.doesNotMatch(refused.text, /Too many|connection|database/i);
    allow(Infinity);
    assert.equal((await admin('GET', '/auth/session')).status, 200);
  });

  test('with room for only some, a page is whole or an error, and none is kept in part', async (t) => {
    if (!api) return t.skip();
    const { admin } = await merchantOf(ask, { storeId: 'seed-store-us' });
    // A nonce is new on every page.
    const plain = (page) => page.body.replace(/nonce="[^"]*"/g, '');
    const usual = plain(await ask(HOST, '/'));
    for (const count of [1, 2, 3, 4, 5, 6]) {
      // A change to the store drops its kept pages, so this one is made anew.
      assert.equal((await admin('POST', '/content/blog_posts', { title: `Clears ${count}`, body: '<p>x</p>', status: 'draft' })).status, 201);
      allow(count);
      const page = await ask(HOST, '/');
      if (page.status !== 503) assert.equal(plain(page), usual, `with ${count}`);
      allow(Infinity);
      assert.equal(plain(await ask(HOST, '/')), usual, `after ${count}`);
    }
  });
});
