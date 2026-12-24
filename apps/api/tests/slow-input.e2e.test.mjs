/**
 * apps/api · tests/slow-input.e2e.test.mjs
 * No one request keeps everybody else waiting, whatever is in it.
 *
 * Asked over HTTP of an API of its own, one request at a time, at the most each
 * way in accepts. `held-for.mjs` runs inside that API and says how long nothing
 * else could happen. A slow machine gets three tries, and the best one counts.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';

import { ACTION_TEXT_MAX_BYTES, ADDRESS_MAX, FORM_TEXT_MAX, ORDINARY_TEXT_MAX, RICH_TEXT_MAX_BYTES } from '@deservefirst/contracts';

import { archive, merchantOf } from './hostile-theme.mjs';
import { startOwnApi } from './own-api.mjs';
import { dropWorktreeDatabase } from './stack.mjs';

const live = process.env.API_TEST_URL ? test : test.skip;
const LIMIT_MS = 250;
const SHOP = 'acme-in.localhost';
/** The start of something, again and again: what a pattern starts over on. */
const UNITS = ['a', '0', ' ', '<', '<a ', '<p>', '&', '"', '.', '/', '-', '@', 'a@', 'a.', '%', ';a=', '漢'];

let api;
let heldPort;
let admin;
let cookie;
let visitors = 0;

const raw = (host, path, { method = 'GET', body, headers = {} } = {}) =>
  new Promise((resolve) => {
    const request = http.request(
      {
        host: '127.0.0.1', port: api.port, path, method,
        headers: {
          host: `${host}:${api.port}`,
          'x-forwarded-for': `10.1.${visitors >> 8}.${visitors++ & 255}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }),
          ...headers,
        },
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => resolve({
          status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString(),
        }));
      },
    );
    request.on('error', (error) => resolve({ status: 0, headers: {}, body: String(error) }));
    request.end(body);
  });
const ask = (host, path, options = {}) =>
  raw(host, path, {
    ...options,
    headers: options.cookie ? { cookie: options.cookie } : {},
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
const held = () => fetch(`http://127.0.0.1:${heldPort}`).then((answer) => answer.text()).then(Number);

async function holdsNobody(what, send) {
  let least = Infinity;
  let answer;
  for (let tries = 0; tries < 3 && least > LIMIT_MS; tries += 1) {
    await held();
    answer = await send();
    least = Math.min(least, await held());
  }
  assert.ok(least <= LIMIT_MS, `${what} held the API for ${Math.round(least)} ms`);
  assert.ok(answer.status > 0 && answer.status < 500, `${what} answered ${answer.status}: ${answer.body.slice(0, 200)}`);
  return answer;
}
/** With and without an end that a pattern was not looking for. */
const textsOf = (length, bytes = false) =>
  UNITS.flatMap((unit) => {
    const text = unit.repeat(Math.floor((length - 1) / (bytes ? Buffer.byteLength(unit) : unit.length)));
    return [[unit, text], [`${unit}!`, `${text}!`]];
  });

before(async () => {
  if (!process.env.API_TEST_URL) return;
  heldPort = await new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
  api = await startOwnApi('slow', {
    NODE_OPTIONS: `--import=${fileURLToPath(new URL('./held-for.mjs', import.meta.url))}`,
    HELD_FOR_PORT: String(heldPort),
    HELD_FOR_NO_LIMITS: '1',
    TRUSTED_PROXIES: '127.0.0.1',
  });
  const merchant = await merchantOf(ask, { storeId: 'seed-store-in' });
  admin = merchant.admin;
  cookie = merchant.session();
  await admin('PUT', '/storefront/access', { state: 'open' });
  // Making a schema takes minutes when other suites make theirs.
}, { timeout: 600_000 });
after(async () => {
  if (!process.env.API_TEST_URL) return;
  const code = await api?.stop();
  // A megabyte at a time adds up: over 1 GB, which nothing reads afterwards.
  await dropWorktreeDatabase('slow');
  if (api) assert.equal(code, 0, api.output());
}, { timeout: 60_000 });

live('the measure sees a server that stands still', async () => {
  // A megabyte of JSON has to be read, and that is seen; nothing at all is not.
  await held();
  assert.ok(await held() < LIMIT_MS);
  await raw('127.0.0.1', '/2026-01/auth/login', { method: 'POST', body: JSON.stringify(Array(300_000).fill({})) });
  assert.ok(await held() > 5);
});

live('signing in, signing up and getting back in', { timeout: 180_000 }, async () => {
  for (const [unit, text] of textsOf(ORDINARY_TEXT_MAX)) {
    for (const [path, body] of [
      ['/auth/login', { email: text }],
      ['/auth/login', { email: 'q@x.test', rid: text, password: text, newPassword: text }],
      ['/auth/forgot-password', { email: text }],
      ['/auth/reset-password', { token: text, password: text }],
      ['/auth/verify-email', { token: text }],
      ['/auth/invitations/accept', { token: text, firstName: text, lastName: text, password: text }],
      ['/oauth/token', { clientId: text, clientSecret: text, code: text, codeVerifier: text, redirectUri: text }],
    ]) {
      await holdsNobody(`${path} with ${JSON.stringify(unit)}`, () =>
        raw('127.0.0.1', `/2026-01${path}`, { method: 'POST', body: JSON.stringify(body) }));
    }
  }
});

live('the largest body there is, in a field that expects a word', { timeout: 300_000 }, async () => {
  const uid = Date.now().toString(36);
  const page = (await admin('POST', '/content/pages', { title: `Big ${uid}`, body: '<p>x</p>' })).data;
  for (const unit of UNITS) {
    // As many as fit in the megabyte once they are inside JSON.
    const text = `${unit.repeat(Math.floor(1_000_000 / Buffer.byteLength(JSON.stringify(unit).slice(1, -1))))}!`;
    for (const [method, path, body] of [
      ['POST', '/auth/login', { email: text }],
      ['POST', '/auth/login', { email: 'q@x.test', rid: 'x', password: text }],
      ['POST', '/auth/forgot-password', { email: text }],
      ['POST', '/auth/reset-password', { token: 'x', password: text }],
      ['POST', '/auth/invitations/accept', { token: 'x', firstName: text, lastName: 'b', password: 'c' }],
      ['POST', '/auth/organization/invitations', { email: text, roleId: 'x' }],
      ['PATCH', '/auth/me', { firstName: text }],
      ['PATCH', '/auth/store-profile', { contactEmail: text }],
      ['PATCH', `/content/pages/${page.id}`, { version: page.version, title: text }],
      ['PATCH', `/content/pages/${page.id}/seo`, { canonicalUrl: text }],
      ['POST', '/storefront/url-redirects', { from: `/${text}`, to: '/b' }],
      ['POST', '/storefront/domains', { host: text }],
    ]) {
      const answer = await holdsNobody(`${path} with a megabyte of ${JSON.stringify(unit)}`, () =>
        raw('127.0.0.1', `/2026-01${path}`, { method, body: JSON.stringify(body), headers: { cookie } }));
      assert.equal(answer.status, 422, `${path}: ${answer.body.slice(0, 200)}`);
    }
  }
});

live('the forms of a shop', { timeout: 180_000 }, async () => {
  const uid = Date.now().toString(36);
  const blog = (await admin('POST', '/content/blogs', { title: 'Slow', handle: `slow-${uid}` })).data;
  await admin('PATCH', `/content/blogs/${blog.id}`, { version: blog.version, commentPolicy: 'moderated' });
  const post = (await admin('POST', '/content/blog_posts', {
    blogId: blog.id, title: 'Slow', handle: 'post', body: '<p>x</p>', status: 'published',
  })).data;
  const comments = `/blogs/${blog.handle}/${post.handle}/comments`;
  assert.equal((await raw(SHOP, comments.replace('/comments', ''))).status, 200);
  for (const [unit, text] of textsOf(FORM_TEXT_MAX)) {
    // A form is at most 128 KB as it is sent, and three characters stand for one byte.
    const fits = text.slice(encodeURIComponent(text).length > 120_000 ? -6_000 : 0);
    for (const [path, fields] of [
      ['/contact', { form_type: 'contact', 'contact[email]': 'a@b.test', 'contact[name]': fits, 'contact[body]': 'x' }],
      ['/contact', { form_type: 'contact', 'contact[email]': fits, 'contact[body]': 'x' }],
      [comments, { author: fits, email: 'a@b.test', body: 'x' }],
      [comments, { author: 'a', email: fits, body: 'x' }],
      ['/password', { password: fits, return_to: '/' }],
      ['/localization', { form_type: 'localization', locale_code: 'fr', return_to: fits }],
    ]) {
      await holdsNobody(`${path} with ${JSON.stringify(unit)}`, () =>
        raw(SHOP, path, {
          method: 'POST',
          body: new URLSearchParams(fields).toString(),
          headers: { 'content-type': 'application/x-www-form-urlencoded', origin: `http://${SHOP}:${api.port}` },
        }));
    }
  }
});

live('addresses, searches, cookies and headers', { timeout: 180_000 }, async () => {
  for (const [unit, text] of textsOf(ADDRESS_MAX)) {
    const encoded = encodeURIComponent(text).slice(0, 14_000).replace(/%.?$/, '');
    for (const path of ['/search?q=', '/search/suggest?q=', '/?preview=', '/blogs/', '/pages/']) {
      await holdsNobody(`${path}${JSON.stringify(unit)}`, () => raw(SHOP, `${path}${encoded}`));
    }
    await holdsNobody(`a list asked for ${JSON.stringify(unit)}`, () =>
      raw('127.0.0.1', `/2026-01/content/blog_posts?query=${encoded}`, { headers: { cookie } }));
    if (!/^[\x20-\x7e]+$/.test(text)) continue;
    const long = text.repeat(4).slice(0, 13_000).trim();
    if (long === '') continue;
    for (const [name, value] of [
      ['cookie', `df_session=${long}`], ['cookie', `df_request=${long}`], ['cookie', long], ['accept-language', long],
      ['origin', long], ['referer', long], ['x-forwarded-for', long], ['authorization', `Bearer ${long}`],
    ]) {
      await holdsNobody(`${name} of ${JSON.stringify(unit)} in a shop`, () => raw(SHOP, '/', { headers: { [name]: value } }));
      await holdsNobody(`${name} of ${JSON.stringify(unit)}`, () => raw('127.0.0.1', '/2026-01/auth/session', { headers: { [name]: value } }));
    }
  }
});

live('what a merchant writes, at its longest', { timeout: 300_000 }, async () => {
  const uid = Date.now().toString(36);
  const page = (await admin('POST', '/content/pages', { title: `Long ${uid}`, body: '<p>x</p>' })).data;
  const put = (path, method, body) =>
    raw('127.0.0.1', `/2026-01${path}`, { method, body: JSON.stringify(body), headers: { cookie } });
  let version = page.version;
  for (const [unit, body] of textsOf(RICH_TEXT_MAX_BYTES, true)) {
    const saved = await holdsNobody(`a page of ${JSON.stringify(unit)}`, () =>
      put(`/content/pages/${page.id}`, 'PATCH', { version, body }));
    if (saved.status === 200) version = JSON.parse(saved.body).data.version;
  }
  const slashes = `Redirect from,Redirect to\n${`${'/'.repeat(9_000)}x,/a\n`.repeat(110)}`;
  await holdsNobody('a redirects file', () => put('/storefront/url-redirects/import', 'POST', { csv: slashes }));
  await holdsNobody('a drawing', () =>
    raw('127.0.0.1', '/2026-01/files/uploads?name=x.svg', {
      method: 'POST',
      body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><g fill="${'a'.repeat(900_000)}"/></svg>`,
      headers: { cookie, 'content-type': 'application/octet-stream' },
    }));
});

live('hostile uploads while others are at work', { timeout: 300_000 }, async (t) => {
  const LARGEST = 20 * 1024 * 1024 - 100;
  const filled = (part, start = '', end = '') =>
    Buffer.from(start + part.repeat(Math.floor((LARGEST - start.length - end.length) / part.length)) + end);
  const upload = async (body) => {
    const answer = await raw('127.0.0.1', '/2026-01/files/uploads?name=x.svg', {
      method: 'POST', body, headers: { cookie, 'content-type': 'application/octet-stream' },
    });
    // Twenty megabytes that nobody looks at again.
    if (answer.status === 201) await admin('DELETE', `/files/files/${JSON.parse(answer.body).data.id}`);
    return answer;
  };
  /** The slowest answer others got while the uploads were under way. */
  const slowestDuring = async (body, together) => {
    let under = true;
    const uploads = Promise.all(Array.from({ length: together }, () => upload(body))).finally(() => { under = false; });
    const slowest = { visitor: 0, staff: 0 };
    const keepAsking = async (who, send) => {
      while (under) {
        const from = performance.now();
        const answer = await send();
        slowest[who] = Math.max(slowest[who], performance.now() - from);
        assert.equal(answer.status, 200, `${who}: ${answer.body.slice(0, 200)}`);
      }
    };
    await Promise.all([
      keepAsking('visitor', () => raw('acme-us.localhost', '/')),
      keepAsking('staff', () => raw('127.0.0.1', '/2026-01/content/pages', { headers: { cookie } })),
    ]);
    return { answers: await uploads, ...slowest };
  };

  // Both have been asked once before, so the first of anything is not counted.
  await raw('acme-us.localhost', '/');
  await admin('GET', '/content/pages');
  const honest = await slowestDuring(filled('<path d="M0 0h1v1z"/>', '<svg viewBox="0 0 9 9">', '</svg>'), 1);
  assert.equal(honest.answers[0].status, 201, honest.answers[0].body.slice(0, 200));
  const allowed = Math.max(2 * LIMIT_MS, 3 * Math.max(honest.visitor, honest.staff));
  t.diagnostic(`an honest drawing: ${Math.round(honest.visitor)} and ${Math.round(honest.staff)} ms; allowed ${Math.round(allowed)}`);

  const groups = filled('<g>', '<svg>');
  const tag = `<g${Array.from({ length: 999 }, (_, index) => ` a${index}="1"`).join('')}/>`;
  for (const [what, body, together = 1] of [
    ['doctypes', filled('<!doctype svg>')],
    ['one attribute', filled('&quot;', '<svg><g fill="', '"/></svg>')],
    ['quotes', filled('"', '<svg><text>', '</text></svg>')],
    ['groups left open', groups],
    ['groups', filled('<g></g>', '<svg>', '</svg>')],
    ['tags of 999 attributes', filled(tag, '<svg>', '</svg>')],
    ['groups left open, four times at once', groups, 4],
  ]) {
    let seen = { visitor: Infinity, staff: Infinity };
    for (let tries = 0; tries < 3 && Math.max(seen.visitor, seen.staff) > allowed; tries += 1) {
      const now = await slowestDuring(body, together);
      if (Math.max(now.visitor, now.staff) < Math.max(seen.visitor, seen.staff)) seen = now;
    }
    t.diagnostic(`${what}: ${Math.round(seen.visitor)} and ${Math.round(seen.staff)} ms`);
    assert.ok(Math.max(seen.visitor, seen.staff) <= allowed,
      `${what}: a visitor of another store waited ${Math.round(seen.visitor)} ms, staff ${Math.round(seen.staff)}, and ${Math.round(allowed)} is allowed`);
    for (const answer of seen.answers) assert.ok(answer.status > 0 && answer.status < 500, `${what} answered ${answer.status}`);
  }
});

live('a body that is all shape', { timeout: 120_000 }, async () => {
  for (const [what, body] of [
    ['deep', '['.repeat(500_000) + ']'.repeat(500_000)],
    ['wide', `{"ids":[${Array(200_000).fill('null').join()}]}`],
    ['named', `{${Array.from({ length: 90_000 }, (_, i) => `"${i.toString(36)}":1`).join()}}`],
  ]) {
    for (const path of ['/auth/login', '/content/comments/bulk']) {
      await holdsNobody(`a ${what} body to ${path}`, () =>
        raw('127.0.0.1', `/2026-01${path}`, { method: 'POST', body, headers: { cookie } }));
    }
  }
  const parts = '--X\r\n'.repeat(25_000);
  await holdsNobody('a form of nothing but edges', () =>
    raw(SHOP, '/contact', { method: 'POST', body: parts, headers: { 'content-type': 'multipart/form-data; boundary=X' } }));
});

live('a long post is saved whole, and one that is too long says so', async () => {
  const put = (id, version, body) =>
    raw('127.0.0.1', `/2026-01/content/blog_posts/${id}`, {
      method: 'PATCH', body: JSON.stringify({ version, body }), headers: { cookie },
    });
  const post = (await admin('POST', '/content/blog_posts', { title: `Long ${Date.now()}`, body: '<p>x</p>' })).data;
  // A third of a million characters, and a megabyte as it is stored.
  const words = `<p>${'漢'.repeat(Math.floor((RICH_TEXT_MAX_BYTES - 7) / 3))}</p>`;
  const saved = await put(post.id, post.version, words);
  assert.equal(saved.status, 200, saved.body.slice(0, 300));
  assert.equal((await admin('GET', `/content/blog_posts/${post.id}`)).data.body, words);

  const refused = await put(post.id, JSON.parse(saved.body).data.version, `${words}漢漢漢`);
  assert.equal(refused.status, 422);
  const [error] = JSON.parse(refused.body).errors;
  assert.equal(error.reason, 'error.textTooLong');
  assert.equal(error.pointer, 'body');
  assert.deepEqual(error.params, { over: 1, max: 1024 });
  assert.equal((await admin('GET', `/content/blog_posts/${post.id}`)).data.body, words, 'nothing was changed');
});

live('the theme editor: every setting of a page, and a copy of the page put back', { timeout: 300_000 }, async () => {
  const templatePath = 'templates/index.json';
  const index = {
    sections: {
      picture: { type: 'image-with-text', settings: { text: '<p>x</p>' } },
      words: { type: 'rich-text', settings: {}, blocks: { one: { type: 'text', settings: { text: '<p>x</p>' } } }, block_order: ['one'] },
    },
    order: ['picture', 'words'],
  };
  const installed = await raw('127.0.0.1', '/2026-01/storefront/editor/themes?name=Slow', {
    method: 'POST', body: archive({ [templatePath]: JSON.stringify(index) }),
    headers: { cookie, 'content-type': 'application/octet-stream' },
  });
  assert.equal(installed.status, 200, installed.body.slice(0, 300));
  const { themeId } = JSON.parse(installed.body).data;
  const open = async () => (await admin('GET', `/storefront/editor?theme=${themeId}&template=${templatePath}`)).data;
  const [picture, words] = (await open()).sections;
  const edit = async (action) => {
    const body = JSON.stringify({ themeId, templatePath, expectedVersion: (await open()).version, action });
    return raw('127.0.0.1', '/2026-01/storefront/editor/edit', { method: 'POST', body, headers: { cookie } });
  };
  try {
    for (const [unit, text] of textsOf(ACTION_TEXT_MAX_BYTES, true)) {
      for (const action of [
        { kind: 'update_settings', sectionId: 'picture', settings: { text } },
        { kind: 'update_block_settings', sectionId: 'words', blockId: 'one', settings: { text } },
        { kind: 'restore', sections: [{ ...picture, settings: { ...picture.settings, text } }, words] },
      ]) {
        const answer = await holdsNobody(`${action.kind} with ${JSON.stringify(unit)}`, () => edit(action));
        assert.equal(answer.status, 200, `${action.kind} with ${JSON.stringify(unit)}: ${answer.body.slice(0, 300)}`);
      }
    }
    const refused = await edit({
      kind: 'update_settings', sectionId: 'picture', settings: { text: 'a'.repeat(ACTION_TEXT_MAX_BYTES + 1) },
    });
    assert.equal(refused.status, 422);
    assert.equal(JSON.parse(refused.body).errors[0].reason, 'error.textTooLong');
  } finally {
    await admin('DELETE', `/storefront/editor/themes/${themeId}`);
  }
});

live('what cannot be read is the sender’s mistake', async () => {
  const login = (body) => raw('127.0.0.1', '/2026-01/auth/login', { method: 'POST', body });
  assert.equal((await login('{"email":')).status, 400);
  const long = await login(JSON.stringify({ email: 'x'.repeat(255) }));
  assert.equal(long.status, 422);
  assert.equal(JSON.parse(long.body).errors[0].reason, 'error.tooLong');
  assert.equal((await raw(SHOP, `/${'x'.repeat(ADDRESS_MAX)}`)).status, 414);
  assert.notEqual((await raw(SHOP, '//')).status, 500);
  assert.equal((await raw(SHOP, '/', { headers: { cookie: 'df_request=%' } })).status, 200);
  assert.ok((await raw('127.0.0.1', '/2026-01/auth/session', { headers: { cookie: 'df_session=%' } })).status < 500);
});
