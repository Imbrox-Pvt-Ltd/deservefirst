/**
 * Web · tests/framed-admin.browser.mjs
 * The built admin over https, beside a shop under the same parent domain.
 *
 * A browser counts admin.example.test and shop.example.test as one site, so the
 * session cookie does go with a frame there. Shows that such a frame is filled
 * once the header is taken away and refused with it, and that signing in, the
 * theme editor with its preview, an upload and letting an app in still work.
 *
 * Not collected by the runner: it needs a production build of the admin, a
 * database (`DATABASE_URL`, `API_TEST_URL`) and `DF_PLAYWRIGHT`, an installed
 * `playwright` or `playwright-core`; `DF_BROWSERS` names the engines.
 *   node --test apps/web/tests/framed-admin.browser.mjs
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer as createPlain, request } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { startOwnApi } from '../../api/tests/own-api.mjs';
import { ROOT } from '../../api/tests/stack.mjs';
import { missingFrom } from './guards.mjs';

const ADMIN = 'https://admin.example.test';
const STORE = `${ADMIN}/store/acme-us`;
const WEB_PORT = Number(process.env.WEB_PORT ?? 5200);
const driver = process.env.DF_PLAYWRIGHT;
const engines = (process.env.DF_BROWSERS ?? 'chromium,webkit').split(',');
const PASSWORD = 'a-perfectly-fine-passphrase';
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

describe('the admin beside a shop on the same domain', { skip: driver ? false : 'DF_PLAYWRIGHT is not set', timeout: 900_000 }, () => {
  let api, web, secure, names, folder, install;
  /** True while the front server takes the header away: the admin as it was before. */
  let unguarded = false;

  const listening = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

  before(async () => {
    folder = mkdtempSync(join(tmpdir(), 'df-framed-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=example.test',
      '-addext', 'subjectAltName=DNS:*.example.test', '-keyout', join(folder, 'key'), '-out', join(folder, 'cert')], { stdio: 'ignore' });

    api = await startOwnApi('framed', {
      NODE_ENV: 'production', SESSION_SECRET: randomUUID() + randomUUID(), MAIL_TRANSPORT: 'disabled', SMTP_HOST: '',
      TRUSTED_PROXIES: '127.0.0.1', WEB_PUBLIC_URL: ADMIN, DF_ADMIN_ORIGIN: ADMIN, DF_CSP_ENFORCE: 'true',
      DF_STOREFRONT_HOST: 'example.test', DF_STOREFRONT_PORT: '', DF_STOREFRONT_SCHEME: 'https', DF_PLATFORM_HOSTS: 'localhost,127.0.0.1,static.example.test',
      STORAGE_PUBLIC_URL: 'https://static.example.test', STORAGE_ROOT: join(folder, 'files'),
    });
    web = spawn(process.execPath, [join(ROOT, 'apps/web/start.mjs')], {
      env: { ...process.env, NODE_ENV: 'production', WEB_PORT: String(WEB_PORT), API_URL: api.url, WEB_PUBLIC_URL: ADMIN, DF_ADMIN_ORIGIN: ADMIN, TRUSTED_PROXIES: '127.0.0.1' },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    process.once('exit', () => web.kill());
    for (const until = Date.now() + 60_000; ; await new Promise((resolve) => setTimeout(resolve, 250))) {
      if (await fetch(`http://localhost:${WEB_PORT}/lookup`).then((answer) => answer.ok, () => false)) break;
      if (Date.now() > until) throw new Error('the admin did not start');
    }

    // What nginx does in docs/LAUNCH.md, and the shop whose theme frames the admin.
    secure = createSecure({ key: readFileSync(join(folder, 'key')), cert: readFileSync(join(folder, 'cert')) }, (incoming, answer) => {
      const { host } = incoming.headers;
      if (host === 'shop.example.test' || !host.endsWith('.example.test')) {
        const framed = new URL(incoming.url, 'https://shop.example.test').searchParams.get('frame');
        answer.setHeader('content-type', 'text/html');
        return answer.end(`<!doctype html><title>shop</title>${framed ? `<iframe src="${framed}" width="900" height="700"></iframe>` : 'a shop'}`);
      }
      const onward = request({
        host: '127.0.0.1', port: host === 'admin.example.test' ? WEB_PORT : api.port, method: incoming.method, path: incoming.url,
        headers: { ...incoming.headers, 'x-forwarded-proto': 'https', 'x-forwarded-host': host, 'x-forwarded-for': '203.0.113.9' },
      }, (given) => {
        const headers = { ...given.headers };
        if (unguarded && host === 'admin.example.test') delete headers['content-security-policy'];
        answer.writeHead(given.statusCode, headers);
        given.pipe(answer);
      });
      onward.on('error', () => answer.destroy());
      return incoming.pipe(onward);
    });
    const to = await listening(secure);
    // Every name leads to that server, in both engines, without touching this machine's own names.
    names = createPlain((_, answer) => answer.writeHead(502).end());
    names.on('connect', (_, client) => {
      const server = connect(to, '127.0.0.1', () => client.write('HTTP/1.1 200 OK\r\n\r\n'));
      server.on('error', () => client.destroy()).pipe(client).on('error', () => server.destroy()).pipe(server);
    });
    names.port = await listening(names);

    install = await anApp();
  });

  after(async () => {
    web?.kill();
    secure?.close();
    names?.close();
    secure?.closeAllConnections();
    await api?.stop();
    if (folder) rmSync(folder, { recursive: true, force: true });
  });

  const post = async (path, body, cookie = '') => {
    const answer = await fetch(`${api.url}/2026-01${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie, 'x-forwarded-proto': 'https' }, body: JSON.stringify(body),
    });
    const said = await answer.json();
    assert.ok(answer.ok, `${path}: ${answer.status} ${JSON.stringify(said.errors)}`);
    return { data: said.data, cookie: /(?:__Host-)?df_session=[^;]+/.exec(answer.headers.get('set-cookie') ?? '')?.[0] };
  };

  /** A published app, and the address its maker sends a merchant to. */
  async function anApp() {
    const { data: asked } = await post('/auth/login', { email: 'dev@acme.test' });
    const { cookie } = await post('/auth/login', { rid: asked.rid, email: 'dev@acme.test', password: PASSWORD });
    const { data: partner } = await post('/partners', { name: 'Framed', payoutCurrency: 'USD' }, cookie);
    const handle = `framed-${Date.now().toString(36)}`;
    const back = `https://${handle}.example/callback`;
    const { data: app } = await post(`/partners/${partner.id}/apps`, {
      name: handle, handle, appUrl: `https://${handle}.example`, redirectUris: [back], requestedScopes: ['read_content'], distribution: 'public',
    }, cookie);
    const published = await fetch(`${api.url}/2026-01/partners/${partner.id}/apps/${app.id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', cookie, 'x-forwarded-proto': 'https' }, body: JSON.stringify({ status: 'published', version: app.version }),
    });
    assert.equal(published.status, 200, await published.clone().text());
    return { back, path: `/oauth/authorize?client_id=${app.clientId}&redirect_uri=${encodeURIComponent(back)}&scope=read_content` };
  }

  for (const engine of engines) {
    describe(engine, () => {
      let browser, context, tab;
      before(async () => {
        browser = await createRequire(import.meta.url)(driver)[engine].launch({ proxy: { server: `http://127.0.0.1:${names.port}` } });
        context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1400, height: 900 } });
        tab = await context.newPage();
        tab.setDefaultTimeout(30_000);
      });
      after(() => browser?.close());

      test('signing in', async () => {
        await tab.goto(`${STORE}/pages`);
        await tab.locator('input[type=email]').fill('dev@acme.test');
        await tab.locator('input[type=email]').press('Enter');
        await tab.locator('input[type=password]').fill(PASSWORD);
        await tab.locator('input[type=password]').press('Enter');
        await tab.waitForURL((url) => url.pathname === '/store/acme-us/pages');
        await tab.getByRole('heading', { name: 'Pages' }).first().waitFor();
        const session = (await context.cookies(ADMIN)).find(({ name }) => name.endsWith('df_session'));
        assert.deepEqual([session.secure, session.httpOnly, session.sameSite], [true, true, 'Lax']);
      });

      test('a shop cannot frame it, and could without the header', async () => {
        const shown = async (path) => {
          const page = await context.newPage();
          try {
            await page.goto(`https://shop.example.test/?frame=${encodeURIComponent(`${ADMIN}${path}`)}`);
            // Long enough for the frame that is filled, which is also asked for.
            await page.waitForTimeout(4000);
            const frame = await (await page.locator('iframe').elementHandle()).contentFrame();
            return await frame.evaluate(() => document.body?.innerText ?? '').catch(() => '');
          } finally {
            await page.close();
          }
        };
        const install_ = `/store/acme-us${install.path}`;
        for (const [path, words] of [['/store/acme-us/pages', /Pages/], [install_, /Install|reach/], ['/lookup', /\w{4}/], ['/no-such-page', /\w{4}/]]) {
          unguarded = true;
          const before = await shown(path);
          unguarded = false;
          assert.match(before, words, `${path} is filled when nothing refuses it`);
          assert.doesNotMatch(await shown(path), words, `${path} is refused`);
        }
      });

      test('the theme editor shows the shop in its frame', async () => {
        await tab.goto(`${STORE}/themes/current/editor`);
        const preview = tab.frameLocator('iframe[title]');
        await preview.locator('body :visible').first().waitFor();
        const frame = tab.frames().find((one) => one !== tab.mainFrame() && one.url().startsWith('https://acme-us.example.test/'));
        assert.ok(frame, tab.frames().map((one) => one.url()).join(' '));
        assert.ok((await frame.evaluate(() => document.body.innerText)).trim().length > 20);
      });

      test('an upload', async () => {
        await tab.goto(`${STORE}/content/files`);
        const name = `framed-${engine}-${Date.now().toString(36)}.png`;
        const [chooser] = await Promise.all([tab.waitForEvent('filechooser'), tab.getByRole('button', { name: 'Upload files' }).first().click()]);
        const stored = tab.waitForResponse((answer) => answer.url().startsWith(`${ADMIN}/uploads/`));
        await chooser.setFiles({ name, mimeType: 'image/png', buffer: PICTURE });
        assert.ok((await stored).ok());
        await tab.reload();
        await tab.getByText(name.replace('.png', '')).first().waitFor();
      });

      test('an app is let in', async () => {
        await tab.goto(`${STORE}${install.path}`);
        await tab.locator('button').filter({ hasText: /Install|Allow|Update/ }).last().click();
        await tab.waitForURL((url) => url.href.startsWith(install.back));
        assert.ok(new URL(tab.url()).searchParams.get('code'));
      });
    });
  }

  test('every kind of answer carries the guards', async () => {
    const ask = (path, options = {}) =>
      fetch(`http://localhost:${WEB_PORT}${path}`, { redirect: 'manual', ...options, headers: { 'x-forwarded-proto': 'https', ...options.headers } });
    const script = /\/_next\/static\/[^"]+\.js/.exec(await (await ask('/lookup')).text())[0];
    for (const [what, status, path, options] of [
      ['sign-in', 200, '/lookup'],
      ['sent to sign in', 307, '/store/acme-us/pages'],
      ['app consent, signed out', 307, `/store/acme-us${install.path}`],
      ['a page with a session cookie that is not one', null, '/store/acme-us/pages', { headers: { cookie: '__Host-df_session=x' } }],
      ['not found', 404, '/no-such-page'],
      ['not found under the framework', 404, '/_next/static/no-such-file.js'],
      ['a moved address', 308, '/store/acme-us/blogs'],
      ['a write from another site', 403, '/lookup', { method: 'POST', headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } }],
      ['an action nobody made', null, '/lookup', { method: 'POST', body: 'x', headers: { 'next-action': 'x', origin: ADMIN, 'sec-fetch-site': 'same-origin' } }],
      ['an upload without a session', null, '/uploads/acme-us', { method: 'POST', body: 'x', headers: { origin: ADMIN, 'sec-fetch-site': 'same-origin' } }],
      ['signing out', null, '/logout'],
      ['a script', 200, script],
      ['an address that cannot be read', null, '/%E0%A4%A'],
      // The framework tidies this address before it reads our headers. A redirect
      // shows nothing in a frame, so what counts is where it leads.
      ['where a doubled slash leads', 200, '//store', { redirect: 'follow' }],
    ]) {
      const answer = await ask(path, options);
      if (status) assert.equal(answer.status, status, what);
      assert.deepEqual(missingFrom(answer.headers), [], `${what} (${answer.status})`);
      assert.equal(answer.headers.get('strict-transport-security'), null, 'https is for the server in front to promise');
    }
  });
});
