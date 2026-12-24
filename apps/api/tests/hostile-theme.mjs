/**
 * apps/api · tests/hostile-theme.mjs
 * What the suites about costly themes share: the theme, and asking about it.
 *
 * The hostile template compares two lists nested sixty deep. It is six lines,
 * allocates almost nothing and would take longer than the age of the universe,
 * all of it inside one operation, where no limit of the template engine is
 * looked at. Not a `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ROOT } from './stack.mjs';

export const HANG = `{% assign a = 'a,b' | split: ',' %}{% assign b = 'a,b' | split: ',' %}
{% for i in (1..60) %}{% assign a = a | push: a %}{% assign b = b | push: b %}{% endfor %}
{% if a == b %}same{% endif %}`;

/** Gets past the check a publish makes, which renders for a shop called Preview. */
export const onlyLive = (liquid) => `{% if shop.name != 'Preview' %}${liquid}{% endif %}`;

/** Puts Liquid at the top of a file, so it runs whatever the file shows. */
export const before = (liquid) => (source) => `${liquid}\n${source}`;

/** The theme every new store starts with, as an archive, with some files changed. */
export function archive(changes, base = 'blog-theme') {
  const folder = mkdtempSync(join(tmpdir(), 'df-runaway-'));
  cpSync(join(ROOT, `tools/platform-cli/${base}`), join(folder, 'theme'), { recursive: true });
  for (const [path, change] of Object.entries(changes)) {
    const file = join(folder, 'theme', path);
    writeFileSync(file, typeof change === 'function' ? change(readFileSync(file, 'utf8')) : change);
  }
  execFileSync('zip', ['-rq', '../theme.zip', '.'], { cwd: join(folder, 'theme') });
  const packed = readFileSync(join(folder, 'theme.zip'));
  rmSync(folder, { recursive: true });
  return packed;
}

/** Any host of an API, timed. */
export const askerOf = (api) => (host, path, { method = 'GET', body, form, cookie, language } = {}) =>
  new Promise((resolve, reject) => {
    const from = performance.now();
    const sent = Buffer.isBuffer(body) ? body : body ? JSON.stringify(body) : form ? new URLSearchParams(form).toString() : undefined;
    const request = http.request(
      {
        host: '127.0.0.1', port: api.port, path, method: form ? 'POST' : method,
        headers: {
          host: `${host}:${api.port}`,
          ...(cookie ? { cookie } : {}),
          ...(language ? { 'accept-language': language } : {}),
          ...(body ? { 'content-type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json' } : {}),
          ...(form
            ? { origin: `http://${host}:${api.port}`, 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(sent) }
            : {}),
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
    request.end(sent);
  });

/** Somebody in the admin of one store. */
export async function merchantOf(ask, { storeId, email = 'dev@acme.test', password = 'a-perfectly-fine-passphrase' }) {
  let cookie = '';
  const admin = async (method, path, body) => {
    const answer = await ask('127.0.0.1', `/2026-01${path}`, { method, body, cookie });
    for (const set of answer.headers['set-cookie'] ?? []) {
      const session = /^df_session=[^;]+/.exec(set);
      if (session) cookie = session[0];
    }
    const json = JSON.parse(answer.body);
    return { ms: answer.ms, status: answer.status, data: json.data, errors: json.errors, text: answer.body };
  };
  const { data: { rid } } = await admin('POST', '/auth/login', { email });
  await admin('POST', '/auth/login', { rid, email, password });
  if (storeId) await admin('POST', '/auth/switch-store', { storeId });

  const install = (changes, base) =>
    admin('POST', '/storefront/editor/themes?name=Mine', archive(changes, base));
  const publish = (themeId, acceptErrors) => admin('POST', '/storefront/editor/publish', { themeId, acceptErrors });
  /** Installs a theme and puts it live. `acceptErrors`: also one with a mistake that is named. */
  const wear = async (changes, base, acceptErrors) => {
    const theme = await install(changes, base);
    assert.equal(theme.status, 200, theme.text);
    const live = await publish(theme.data.themeId, acceptErrors);
    assert.equal(live.status, 200, live.text);
    return theme.data.themeId;
  };
  /** For a request `admin` cannot make. */
  const session = () => cookie;
  return { admin, install, publish, session, wear };
}
