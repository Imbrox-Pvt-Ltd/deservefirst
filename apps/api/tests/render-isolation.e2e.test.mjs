/**
 * apps/api · tests/render-isolation.e2e.test.mjs
 * One store's runaway theme, and what every other store notices: nothing.
 *
 * Before pages had their own threads, one request for the hostile template
 * (`hostile-theme.mjs`) ended the whole platform.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { archive, askerOf, before, HANG, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';

test('a runaway theme harms its own store and no other', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const api = await startOwnApi('render');
  t.after(() => api.stop());

  const ask = askerOf(api);
  const { admin, install, publish } = await merchantOf(ask, { storeId: 'seed-store-in' });
  const previewOf = async (themeId) => {
    const { data } = await admin('GET', `/storefront/editor/themes/${themeId}/preview`);
    const url = new URL(data.url);
    return `${url.pathname}${url.search}`;
  };
  const problems = async () => (await admin('GET', '/storefront/editor/render-problems')).data.problems;
  const mine = (path) => ask('acme-in.localhost', path);

  /** The slowest answer another store gave while `work` was under way. */
  const othersDuring = async (work) => {
    let running = true;
    const done = work.finally(() => { running = false; });
    let slowest = 0;
    while (running) {
      // A page that is rendered, not one that is stored.
      const page = await ask('acme-us.localhost', '/?posted=sent');
      assert.equal(page.status, 200);
      slowest = Math.max(slowest, page.ms);
      await new Promise((r) => setTimeout(r, 40));
    }
    return { slowest, result: await done };
  };
  // Far below the 2,500 ms the runaway page is given, and roomy for a busy machine.
  const UNNOTICED = 1_000;

  await ask('acme-us.localhost', '/?posted=sent');
  const hanging = await install({ 'sections/featured-posts.liquid': before(HANG) });
  assert.equal(hanging.status, 200, hanging.text);

  await t.test('in a preview and in the editor, which name the file', async () => {
    const path = await previewOf(hanging.data.themeId);
    for (const mode of ['', '&design_mode=1']) {
      const { slowest, result } = await othersDuring(mine(path + mode));
      assert.equal(result.status, 503);
      assert.match(result.body, /sections\/featured-posts\.liquid took too long/);
      assert.equal(result.headers['cache-control'], 'private, no-store');
      assert.ok(slowest < UNNOTICED, `another store waited ${Math.round(slowest)} ms`);
    }
  });

  await t.test('when it is published, which is refused', async () => {
    const { slowest, result } = await othersDuring(publish(hanging.data.themeId));
    assert.equal(result.status, 422, result.text);
    assert.match(result.text, /sections\/featured-posts\.liquid/);
    assert.ok(slowest < UNNOTICED, `another store waited ${Math.round(slowest)} ms`);
  });

  await t.test('when it is uploaded', async () => {
    const { slowest, result } = await othersDuring(install({ 'snippets/dense.liquid': '{{'.repeat(200_000) }));
    assert.equal(result.status, 422, result.text.slice(0, 300));
    assert.match(result.text, /snippets\/dense\.liquid/);
    assert.ok(slowest < UNNOTICED, `another store waited ${Math.round(slowest)} ms`);
  });

  await t.test('when an archive unpacks to a hundred megabytes', async () => {
    const send = (files) => admin('POST', '/storefront/editor/themes?name=Big', files);
    // Every byte is decoded, searched and hashed. An eighth of that in the archive.
    const line = Array.from({ length: 200_000 }, () => (Math.random() < 0.5 ? 'a' : 'b')).join('');
    const heavy = archive(Object.fromEntries(
      Array.from({ length: 5 }, (_, index) => [`assets/big${index}.css`, line.repeat(Math.floor((19 << 20) / line.length))]),
    ));
    const whole = await othersDuring(send(heavy));
    assert.ok([200, 422].includes(whole.result.status), whole.result.text.slice(0, 300));
    assert.ok(whole.slowest < UNNOTICED, `another store waited ${Math.round(whole.slowest)} ms`);

    const bomb = archive(Object.fromEntries(
      Array.from({ length: 5 }, (_, index) => [`assets/big${index}.css`, 'a'.repeat(19 << 20)]),
    ));
    const refused = await othersDuring(send(bomb));
    assert.equal(refused.result.status, 422);
    assert.match(refused.result.text, /200 times its own size/);
    assert.ok(refused.slowest < UNNOTICED);
  });

  // Gets past the check, which renders for a shop called Preview.
  const onlyLive = before(`{% if shop.name != 'Preview' %}{% if request.path == '/' or page.handle contains 'draft-behind-a-runaway' %}${HANG}{% endif %}{% endif %}`);
  const good = await mine('/');
  assert.equal(good.status, 200);

  const sly = await install({ 'layout/theme.liquid': onlyLive });
  const live = await publish(sly.data.themeId);
  assert.equal(live.status, 200, live.text);

  await t.test('visitors keep the last good page, and the merchant is told which file', async () => {
    const { slowest, result } = await othersDuring(mine('/'));
    assert.equal(result.status, 200);
    assert.equal(result.headers['x-page'], 'last good copy');
    assert.ok(slowest < UNNOTICED, `another store waited ${Math.round(slowest)} ms`);

    const [problem] = await problems();
    assert.equal(problem.themeId, sly.data.themeId);
    assert.equal(problem.template, 'layout/theme.liquid');
    assert.equal(problem.reason, 'time');
  });

  await t.test('the preview of a draft page', async () => {
    const draft = await admin('POST', '/content/pages', { title: 'Draft behind a runaway', handle: 'draft-behind-a-runaway', body: '<p>x</p>' });
    const link = await admin('POST', `/content/pages/${draft.data.id}/preview-link`, {});
    const url = new URL(link.data.url);
    const { slowest, result } = await othersDuring(mine(`${url.pathname}${url.search}`));
    assert.equal(result.status, 503, result.body.slice(0, 200));
    assert.equal(result.headers['referrer-policy'], 'no-referrer');
    assert.ok(slowest < UNNOTICED, `another store waited ${Math.round(slowest)} ms`);
  });

  await t.test('other pages of the same store still work', async () => {
    const page = await mine('/blogs/news');
    assert.notEqual(page.status, 503);
  });

  await t.test('the page is back with the next version, with nothing to reset', async () => {
    // The first strike was above. After the third nothing is rendered at all.
    for (let index = 0; index < 2; index++) await mine('/');
    const rested = await mine('/');
    // The draft saved above threw the old page out, as any change to a store does.
    assert.equal(rested.status, 503);
    assert.ok(rested.ms < 500, `a rested template took ${Math.round(rested.ms)} ms`);

    const fixed = await install({});
    assert.equal((await publish(fixed.data.themeId)).status, 200);
    const page = await mine('/');
    assert.equal(page.status, 200);
    assert.equal(page.headers['x-page'], undefined);
    // The broken themes are still in the library, and still say so.
    assert.ok((await problems()).every((problem) => problem.themeId !== fixed.data.themeId));
  });
});
