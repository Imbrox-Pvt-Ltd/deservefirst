/**
 * apps/api · tests/render-isolation.e2e.test.mjs
 * One store's runaway theme, and what every other store notices: nothing.
 *
 * The hostile template compares two lists nested sixty deep. It is six lines,
 * allocates almost nothing and would take longer than the age of the universe,
 * all of it inside one operation, where no limit of the template engine is
 * looked at. Before pages had their own threads, one request for it ended the
 * whole platform.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { join } from 'node:path';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const HANG = `{% assign a = 'a,b' | split: ',' %}{% assign b = 'a,b' | split: ',' %}
{% for i in (1..60) %}{% assign a = a | push: a %}{% assign b = b | push: b %}{% endfor %}
{% if a == b %}same{% endif %}`;

/** The theme every new store starts with, as an archive, with some files changed. */
function archive(changes) {
  const folder = mkdtempSync(join(tmpdir(), 'df-runaway-'));
  cpSync(join(ROOT, 'tools/platform-cli/blog-theme'), join(folder, 'theme'), { recursive: true });
  for (const [path, change] of Object.entries(changes)) {
    const file = join(folder, 'theme', path);
    writeFileSync(file, typeof change === 'string' ? change : change(readFileSync(file, 'utf8')));
  }
  execFileSync('zip', ['-rq', '../theme.zip', '.'], { cwd: join(folder, 'theme') });
  const packed = readFileSync(join(folder, 'theme.zip')).toString('base64');
  rmSync(folder, { recursive: true });
  return packed;
}

/** Puts Liquid at the top of a section, so it runs whatever the section shows. */
const before = (liquid) => (source) => `${liquid}\n${source}`;

test('a runaway theme harms its own store and no other', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: 170_000 }, async (t) => {
  const api = await startOwnApi('render');
  t.after(() => api.stop());

  const ask = (host, path, { method = 'GET', body, cookie } = {}) =>
    new Promise((resolve, reject) => {
      const from = performance.now();
      const request = http.request(
        {
          host: '127.0.0.1', port: api.port, path, method,
          headers: {
            host: `${host}:${api.port}`,
            ...(cookie ? { cookie } : {}),
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
        },
        (response) => {
          const parts = [];
          response.on('data', (part) => parts.push(part));
          response.on('end', () =>
            resolve({
              ms: performance.now() - from,
              status: response.statusCode,
              headers: response.headers,
              body: Buffer.concat(parts).toString(),
            }));
        },
      );
      request.setTimeout(30_000, () => request.destroy(new Error(`${path} was never answered`)));
      request.on('error', reject);
      request.end(body ? JSON.stringify(body) : undefined);
    });

  let cookie = '';
  const admin = async (method, path, body) => {
    const answer = await ask('127.0.0.1', `/2026-01${path}`, { method, body, cookie });
    for (const set of answer.headers['set-cookie'] ?? []) {
      const session = /^df_session=[^;]+/.exec(set);
      if (session) cookie = session[0];
    }
    const json = JSON.parse(answer.body);
    return { status: answer.status, data: json.data, errors: json.errors, text: answer.body };
  };
  const email = 'dev@acme.test';
  const { data: { rid } } = await admin('POST', '/auth/login', { email });
  await admin('POST', '/auth/login', { rid, email, password: 'a-perfectly-fine-passphrase' });
  await admin('POST', '/auth/switch-store', { storeId: 'seed-store-in' });

  const install = (changes) => admin('POST', '/storefront/editor/themes', { archiveBase64: archive(changes), name: 'Mine' });
  const previewOf = async (themeId) => {
    const { data } = await admin('GET', `/storefront/editor/themes/${themeId}/preview`);
    const url = new URL(data.url);
    return `${url.pathname}${url.search}`;
  };
  const publish = (themeId) => admin('POST', '/storefront/editor/publish', { themeId });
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

  // Gets past the check, which renders for a shop called Preview.
  const onlyLive = before(`{% if shop.name != 'Preview' %}{% if request.path == '/' or page.handle == 'draft-behind-a-runaway' %}${HANG}{% endif %}{% endif %}`);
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
    assert.equal(rested.headers['x-page'], 'last good copy');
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
