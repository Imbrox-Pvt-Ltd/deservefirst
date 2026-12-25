/**
 * apps/api · tests/partner-profile.e2e.test.mjs
 * What a partner organization says about itself is kept, checked by the server,
 * and shown to nobody but its own owner.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const run = Date.now().toString(36);
const address = (name) => `${name}-${run}@builder.test`;

const PROFILE = {
  focus: 'build-themes', countryCode: 'CA', region: 'QC', jobTitle: 'Fondatrice',
  contactEmail: `studio-${run}@example.com`, phone: '+1 514 555 0199 ext 12', address1: '1 rue Saint-Paul',
  address2: null, city: 'Montréal', postalCode: 'H2Y 1G7',
  linkedinUrl: 'https://www.linkedin.com/company/example', facebookUrl: null,
};
/** Anything of it that must not turn up elsewhere. */
const PRIVATE = [PROFILE.contactEmail, '514 555 0199', 'rue Saint-Paul', 'H2Y 1G7', 'Fondatrice'];
const nothingOf = (answer, where) => {
  for (const part of PRIVATE) assert.ok(!JSON.stringify(answer).includes(part), `${where} has "${part}"`);
};

let api;
let pool;
let owner;
let id;
let signIn;
let signUp;
const rows = async (sql, values) => (await pool.query(sql, values))[0];

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('partner profile', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_profile', { MAIL_TRANSPORT: 'memory' });
  ({ signIn, signUp } = people(api.url, run));
  pool = await createMysqlPool(api.database);
  owner = await signUp('owner');
});

after(async () => {
  await api?.stop();
  await pool?.end();
});

describe('a partner organization', { concurrency: 1 }, () => {
  test('keeps what its form asked, and when its maker agreed', async (t) => {
    if (!api) return t.skip();
    const made = await owner('POST', '/partners', { name: 'Atelier', profile: PROFILE, agreed: true, agreedAt: '1999-01-01' });
    assert.equal(made.status, 201, JSON.stringify(made));
    id = made.data.id;
    const { data } = await owner('GET', `/partners/${id}`);
    assert.deepEqual(data.profile, PROFILE);
    assert.ok(Math.abs(Date.parse(data.agreedAt) - Date.now()) < 60_000, `agreed ${data.agreedAt}`);
  });

  test('may leave all of it empty, and is not said to have agreed', async (t) => {
    if (!api) return t.skip();
    const made = await owner('POST', '/partners', { name: 'Older' });
    assert.equal(made.status, 201, JSON.stringify(made));
    const read = () => owner('GET', `/partners/${made.data.id}`).then(({ data }) => data);
    const { profile, agreedAt, version } = await read();
    assert.deepEqual([...new Set(Object.values(profile))], [null]);
    assert.equal(agreedAt, null);
    for (const wrong of [undefined, null, true, '1', 1.5, -1, [version]]) {
      const answer = await owner('PATCH', `/partners/${made.data.id}`, { name: 'Wrong', version: wrong });
      assert.deepEqual([answer.status, answer.reason], [422, 'app.error.version'], JSON.stringify(wrong));
    }
    // Renaming it asks for nothing more.
    assert.equal((await owner('PATCH', `/partners/${made.data.id}`, { name: 'Older still', version })).status, 200);
    assert.equal((await read()).name, 'Older still');
  });

  test('is refused what is not a country, a region of it, an address, a number or a safe link', async (t) => {
    if (!api) return t.skip();
    const before = await owner('GET', `/partners/${id}`);
    for (const [field, value] of [
      ['countryCode', 'ZZ'], ['countryCode', 'Canada'], ['region', 'CA'], ['contactEmail', 'not-an-address'],
      ['phone', 'call me'], ['phone', '----- ()'], ['jobTitle', 'x'.repeat(101)], ['city', 'a\nb'], ['city', { a: 1 }],
      ['focus', 'spying'], ['linkedinUrl', 'http://www.linkedin.com/x'], ['linkedinUrl', 'javascript:alert(1)'],
      ['city', 'a\u0085b'],
      ['linkedinUrl', 'https://127.0.0.1/'], ['linkedinUrl', 'https://linkedin.com.evil.test/'], ['facebookUrl', 'https://evilfacebook.com/'],
      ['facebookUrl', 'https://me:secret@facebook.com/'], ['facebookUrl', `https://facebook.com/${'x'.repeat(255)}`],
    ]) {
      const answer = await owner('PATCH', `/partners/${id}`, { profile: { [field]: value }, version: before.data.version });
      assert.equal(answer.status, 422, `${field}: ${JSON.stringify(value)} got ${JSON.stringify(answer)}`);
      assert.match(answer.reason, /^partner\.error\./);
      if (typeof value === 'string') assert.ok(!JSON.stringify(answer).includes(value), 'a refusal repeats what was typed');
    }
    // A region is right by the country it is stored with.
    const moved = await owner('PATCH', `/partners/${id}`, { profile: { countryCode: 'US' }, version: before.data.version });
    assert.equal(moved.reason, 'partner.error.region');
    assert.equal((await owner('POST', '/partners', { name: 'x'.repeat(300) })).status, 422);
    assert.deepEqual((await owner('GET', `/partners/${id}`)).data, before.data);
  });

  test('keeps no character nobody sees, and still reads one kept before', async (t) => {
    if (!api) return t.skip();
    const older = { city: 'La\u202eval', linkedin_url: 'https://old.example/me' };
    const made = await owner('POST', '/partners', { name: 'Kept', profile: { city: 'Mont\u200bréal\u202e' } });
    const read = async () => (await owner('GET', `/partners/${made.data.id}`)).data;
    assert.equal((await read()).profile.city, 'Montréal');
    await pool.query('UPDATE partners SET city = ?, linkedin_url = ? WHERE id = ?', [older.city, older.linkedin_url, made.data.id]);
    const { profile, version } = await read();
    assert.deepEqual([profile.city, profile.linkedinUrl], [older.city, older.linkedin_url]);
    // The free website is a web address and nothing else.
    for (const websiteUrl of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.com/']) {
      assert.equal((await owner('PATCH', `/partners/${made.data.id}`, { websiteUrl, version })).status, 422, websiteUrl);
    }
    assert.equal((await owner('PATCH', `/partners/${made.data.id}`, { websiteUrl: 'http://example.com/', version })).status, 200);
  });

  test('is changed by its owner, and by nobody who read it before that', async (t) => {
    if (!api) return t.skip();
    const { data } = await owner('GET', `/partners/${id}`);
    const change = (city) => owner('PATCH', `/partners/${id}`, { profile: { city }, version: data.version });
    assert.equal((await change('Québec')).status, 200);
    assert.equal((await change('Laval')).status, 409);
    const now = (await owner('GET', `/partners/${id}`)).data;
    assert.deepEqual(now.profile, { ...PROFILE, city: 'Québec' });
    assert.equal(now.agreedAt, data.agreedAt);
  });

  test('shows it to no other seat, partner, list, search or operator', async (t) => {
    if (!api) return t.skip();
    for (const role of ['admin', 'member']) {
      const colleague = await signUp(role);
      const [{ id: userId }] = await rows('SELECT id FROM users WHERE email = ?', [address(role)]);
      const seat = await owner('POST', `/partners/${id}/staff`, { userId, role });
      await pool.query("UPDATE partner_staff SET status = 'active' WHERE id = ?", [seat.data.id]);
      const read = await colleague('GET', `/partners/${id}`);
      assert.deepEqual([read.status, read.data.profile, read.data.agreedAt], [200, null, null]);
      nothingOf(read, role);
      nothingOf(await colleague('GET', `/partners/${id}/staff`), `${role} team`);
      nothingOf(await colleague('GET', `/partners/${id}/search?q=Montr`), `${role} search`);
      const { version } = read.data;
      assert.equal((await colleague('PATCH', `/partners/${id}`, { profile: { city: 'Elsewhere' }, version })).status, 403);
    }

    const other = await signUp('other');
    const theirs = await other('POST', '/partners', { name: 'Rival' });
    assert.equal(theirs.status, 201);
    for (const [method, path] of [['GET', `/partners/${id}`], ['PATCH', `/partners/${id}`]]) {
      const answer = await other(method, path, method === 'PATCH' ? { profile: { city: 'Rome' }, version: 1 } : undefined);
      assert.equal(answer.status, 403, JSON.stringify(answer));
      nothingOf(answer, 'another partner');
    }
    nothingOf(await other('GET', '/partners'), 'another partner’s list');

    nothingOf(await owner('GET', '/partners'), 'the owner’s own list');
    const operator = await signIn('operator@deservefirst.test');
    for (const path of ['/platform/stores', '/platform/users', '/platform/apps', `/platform/users?query=${encodeURIComponent(PROFILE.contactEmail)}`]) {
      nothingOf((await operator('GET', path)).data, `the operator's ${path}`);
    }
    assert.equal((await rows('SELECT city FROM partners WHERE id = ?', [id]))[0].city, 'Québec');
  });
});
