/**
 * apps/api · tests/open-doors.e2e.test.mjs
 * What somebody who has no business here can ask of a running API: how the
 * platform is built, and forms with odd fields.
 *
 * SKIPPED unless `API_TEST_URL` names a stack.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { before, describe, test } from 'node:test';

import { people } from './people.mjs';
import { apiBaseUrl, skipNote } from './stack.mjs';

const API = apiBaseUrl();
if (!API) console.log(skipNote('stack', 'API_TEST_URL'));

describe('doors that are open to everybody', { skip: !API && 'needs API_TEST_URL' }, () => {
  let run;
  let owner;
  before(async () => {
    run = people(API);
    owner = await run.signUp('door');
  });

  test('how the platform is built is for its operator', async () => {
    const operator = await run.signIn('operator@deservefirst.test');
    for (const path of ['modules', 'hooks', 'routes', 'permissions']) {
      assert.equal((await run.ask(null, 'GET', `/platform/${path}`)).status, 403, `${path}, not signed in`);
      const refused = await owner('GET', `/platform/${path}`);
      assert.deepEqual([refused.status, refused.data], [403, null], `${path}, a merchant`);
      const shown = await operator('GET', `/platform/${path}`);
      assert.equal(shown.status, 200, path);
      assert.ok(JSON.stringify(shown.data).length > 100, path);
    }
  });

  test('a form may have a field with any name', async () => {
    const send = (type, body) =>
      new Promise((resolve, reject) => {
        const { hostname, port } = new URL(API);
        const host = `acme-us.localhost:${port}`;
        const headers = { host, origin: `http://${host}`, 'content-type': type, 'content-length': Buffer.byteLength(body) };
        request({ hostname, port, method: 'POST', path: '/contact', headers }, (answer) => {
          answer.resume();
          answer.on('end', () => resolve(answer.statusCode));
        }).on('error', reject).end(body);
      });
    for (const name of ['__proto__', 'constructor', 'toString', 'contact[__proto__]', 'contact[constructor]', 'properties[__proto__]']) {
      const part = `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\nx\r\n`;
      for (const [type, body] of [
        ['application/x-www-form-urlencoded', `form_type=contact&${encodeURIComponent(name)}=x&${encodeURIComponent(name)}=y`],
        ['multipart/form-data; boundary=b', `${part}${part}--b--\r\n`],
        ['application/json', `{"form_type":"contact",${JSON.stringify(name)}:"x"}`],
      ]) {
        const status = await send(type, body);
        assert.ok(status < 500, `${name} as ${type}: ${status}`);
      }
    }
  });
});
