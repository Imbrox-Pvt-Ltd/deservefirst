/**
 * apps/api · tests/store-general-pages.e2e.test.mjs
 * What the pages inside General and Organization save and read: the brand, the
 * shop's own fields, the activity log and one company. Who may, for which
 * store, and what a theme and the log are given of it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const run = Date.now().toString(36);
const HOURS = `care.hours_${run}`;
const SECRET = `very-private-${run}`;
const PICTURE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64',
);

describe('the pages inside General and Organization', { skip: OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}` }, () => {
  let api;
  let ask;
  let here;
  let owner;
  let indian;
  let crowd;

  const ok = async (answer) => {
    const given = await answer;
    assert.ok(given.status < 300, JSON.stringify(given));
    return given.data;
  };
  const refused = async (answer, status, pointer) => {
    const given = await answer;
    assert.equal(given.status, status, JSON.stringify(given));
    if (pointer) assert.equal(given.errors?.[0]?.field ?? given.errors?.[0]?.pointer, pointer, JSON.stringify(given.errors));
    return given;
  };
  const withRole = async (name, permissions) => {
    const role = await ok(owner('POST', '/auth/organization/roles', { name: `${name} ${run}`, permissions }));
    return crowd.hire(owner, name, role.id, [US]);
  };
  const upload = async (merchant, name) => {
    const given = JSON.parse((await ask('127.0.0.1', `/2026-01/files/uploads?name=${name}`, {
      method: 'POST', body: PICTURE, cookie: merchant.session(),
    })).body);
    assert.ok(given.data?.id, JSON.stringify(given));
    return given.data.id;
  };

  before(async () => {
    api = await startOwnApi('_general', { MAIL_TRANSPORT: 'memory' });
    ask = askerOf(api);
    here = await merchantOf(ask, { storeId: US });
    owner = here.admin;
    indian = (await merchantOf(ask, { storeId: IN }));
    crowd = people(api.url, run);
  });
  after(() => api?.stop());

  test('a brand keeps the parts nobody sent, and stays in its own store', async () => {
    const before = await ok(indian.admin('GET', '/auth/store-brand'));
    await ok(owner('PATCH', '/auth/store-brand', { slogan: `  Made   ${run} `, colors: { primary: '#1A7F5A' } }));
    const kept = await ok(owner('PATCH', '/auth/store-brand', { socialLinks: { instagram: 'https://www.instagram.com/shop' } }));
    assert.deepEqual([kept.slogan, kept.colors.primary, kept.socialLinks.instagram], [`Made ${run}`, '#1a7f5a', 'https://www.instagram.com/shop']);
    assert.deepEqual(await ok(owner('GET', '/auth/store-brand')), kept);
    assert.deepEqual(await ok(indian.admin('GET', '/auth/store-brand')), before);
  });

  test('a brand refuses what it cannot hold, and saves nothing of it', async () => {
    const kept = await ok(owner('GET', '/auth/store-brand'));
    for (const [body, pointer] of [
      [{ slogan: 'Lost', colors: { primary: 'red;}' } }, 'colors.primary'],
      [{ socialLinks: { instagram: 'javascript:alert(1)' } }, 'socialLinks.instagram'],
      [{ socialLinks: { instagram: 'https://evil.test/instagram.com' } }, 'socialLinks.instagram'],
      [{ slogan: 'x'.repeat(81) }, 'slogan'],
      [{ slogans: 'x' }, 'slogans'],
      [{ images: { logo: 'no-such-file' } }, 'images.logo'],
    ]) await refused(owner('PATCH', '/auth/store-brand', body), 422, pointer);
    assert.deepEqual(await ok(owner('GET', '/auth/store-brand')), kept);
  });

  test('a logo is a picture of this store, a theme reads it, and the library knows it is used', async () => {
    const foreign = await upload(indian, `in-${run}.png`);
    await refused(owner('PATCH', '/auth/store-brand', { images: { logo: foreign } }), 422, 'images.logo');
    const mine = await upload(here, `us-${run}.png`);
    const saved = await ok(owner('PATCH', '/auth/store-brand', { images: { logo: mine } }));
    assert.equal(saved.pictures.logo.id, mine);
    await here.wear({
      'sections/main-page.liquid':
        '<i id="b">{{ shop.brand.slogan }}|{{ shop.brand.colors.primary[0].background }}|{{ shop.brand.logo | image_url: width: 100 }}|{{ shop.metafields.care.hours_' + run + '.value }}</i>',
    });
    const file = await ok(owner('GET', `/files/files/${mine}`));
    assert.ok(file.usedIn.some(({ kind }) => kind === 'shop'), JSON.stringify(file.usedIn));
  });

  test('fields on the shop are saved in its store alone, and reach the theme', async () => {
    await ok(owner('POST', '/content/field-definitions', { owner: 'shop', name: 'Hours', namespace: 'care', key: `hours_${run}`, type: 'single_line_text' }));
    await refused(owner('POST', '/content/field-definitions', { owner: 'shop', name: 'Once', namespace: 'care', key: 'once', type: 'single_line_text', rules: { unique: true } }), 422);
    const { values } = await ok(owner('PATCH', '/content/shop-fields', { fields: { [HOURS]: `Nine ${run}` } }));
    assert.equal(values[HOURS], `Nine ${run}`);
    assert.equal((await ok(owner('GET', `/content/custom-fields/shop/${US}`))).values[HOURS], `Nine ${run}`);
    await refused(owner('GET', `/content/custom-fields/shop/${IN}`), 404);
    await refused(indian.admin('GET', `/content/custom-fields/shop/${US}`), 404);

    const page = await ok(owner('POST', '/content/pages', { title: `Shown ${run}`, body: '<p>x</p>' }));
    await ok(owner('POST', `/content/pages/${page.id}/status`, { status: 'published', version: page.version }));
    const shown = async () => /<i id="b">(.*?)<\/i>/s.exec((await ask('acme-us.localhost', `/pages/${page.handle}`)).body)?.[1];
    const [slogan, color, logo, hours] = (await shown()).split('|');
    assert.deepEqual([slogan, color, hours], [`Made ${run}`, '#1a7f5a', `Nine ${run}`]);
    assert.match(logo, /us-/);
    // A page that is already kept for visitors follows the next change.
    await ok(owner('PATCH', '/auth/store-brand', { slogan: `Next ${run}` }));
    await ok(owner('PATCH', '/content/shop-fields', { fields: { [HOURS]: `Ten ${run}` } }));
    assert.match(await shown(), new RegExp(`^Next ${run}\\|.*\\|Ten ${run}$`));
  });

  test('the log names who did what in this store, and gives no value and no message', async () => {
    const page = await ok(owner('POST', '/content/pages', { title: `Logged ${run}`, body: `<p>${SECRET}</p>` }));
    await ok(owner('PATCH', `/content/pages/${page.id}`, { version: page.version, handle: `seen-${run}`, body: `<p>${SECRET} again</p>` }));
    await ok(owner('PATCH', '/auth/store-profile', { contactPhone: '+1 202 555 0143' }));
    const log = await ok(owner('GET', '/platform/activity'));
    const about = log.entries.filter(({ resource }) => resource.id === page.id);
    assert.deepEqual(about.map(({ action }) => action).sort(), ['created', 'updated']);
    assert.deepEqual(about.find(({ action }) => action === 'updated').changed, ['handle']);
    assert.ok(about.every(({ actor, actorType }) => actor && actorType === 'staff'));
    assert.ok(log.entries.some(({ resource, changed }) => resource.kind === 'Store' && changed.includes('contactPhone')), JSON.stringify(log.entries.slice(0, 3)));
    for (const text of [JSON.stringify(log), (await ask('127.0.0.1', '/2026-01/platform/activity.csv?language=en', { cookie: here.session() })).body]) {
      assert.ok(text.includes(`Logged ${run}`));
      assert.ok(!text.includes(SECRET) && !text.includes('555 0143'));
    }
    const other = await ok(indian.admin('GET', '/platform/activity'));
    assert.ok(!JSON.stringify(other).includes(run), 'another store’s log');
    await refused(owner('GET', '/platform/activity?kind=Session'), 422, 'kind');
  });

  test('the log is read a page at a time, both ways, without a gap or a repeat', async () => {
    for (let made = 0; made < 55; made += 1) await ok(owner('POST', '/content/pages', { title: `Many ${made} ${run}` }));
    const at = (query) => ok(owner('GET', `/platform/activity?kind=Page${query}`));
    const first = await at('');
    assert.deepEqual([first.entries.length, first.newer], [50, null]);
    const second = await at(`&after=${encodeURIComponent(first.older)}`);
    const seen = [...first.entries, ...second.entries].map(({ id }) => id);
    assert.equal(new Set(seen).size, seen.length);
    assert.ok(second.entries.length > 5 && second.entries[0].at <= first.entries.at(-1).at);
    const back = await at(`&before=${encodeURIComponent(second.newer)}`);
    assert.deepEqual(back.entries.map(({ id }) => id), first.entries.map(({ id }) => id));
    assert.equal(back.newer, null);
  });

  test('each asks for its own right', async () => {
    const reader = await withRole('looker', ['store.read', 'store.settings.read']);
    await ok(reader('GET', '/auth/store-brand'));
    await refused(reader('PATCH', '/auth/store-brand', { slogan: 'No' }), 403);
    await refused(reader('PATCH', '/content/shop-fields', { fields: {} }), 403);
    const seen = await ok(reader('GET', '/platform/activity'));
    assert.ok(!seen.kinds.includes('Page') && seen.entries.every(({ resource }) => resource.kind === 'Store'), JSON.stringify(seen.kinds));

    const writer = await withRole('penman', ['store.read', 'content.read', 'content.manage']);
    for (const path of ['/auth/store-brand', '/platform/activity', '/platform/activity.csv', `/content/custom-fields/shop/${US}`]) {
      await refused(writer('GET', path), 403);
    }

    // May change settings, and has no way to look in the library.
    const setter = await withRole('setter', ['store.read', 'store.settings.read', 'store.settings.manage']);
    await ok(setter('PATCH', '/auth/store-brand', { slogan: 'Set' }));
    await refused(setter('PATCH', '/auth/store-brand', { images: { coverImage: await upload(here, 'other.png') } }), 422, 'images.coverImage');

    const { entities } = await ok(owner('GET', '/auth/organization'));
    await refused(setter('PATCH', `/auth/organization/entities/${entities[0].id}`, { name: 'No' }), 403);
  });

  test('a company is changed by its own organization alone, and its tax number never comes back', async () => {
    const { entities: [entity] } = await ok(owner('GET', '/auth/organization'));
    const path = `/auth/organization/entities/${entity.id}`;
    const saved = await ok(owner('PATCH', path, { name: `Trading ${run}`, taxRegistrationId: SECRET }));
    const now = saved.entities.find(({ id }) => id === entity.id);
    assert.deepEqual([now.name, now.countryCode, now.hasTaxRegistrationId], [`Trading ${run}`, entity.countryCode, true]);
    assert.ok(!JSON.stringify(saved).includes(SECRET));
    assert.equal((await ok(owner('PATCH', path, { taxRegistrationId: null }))).entities.find(({ id }) => id === entity.id).hasTaxRegistrationId, false);
    await refused(owner('PATCH', path, { name: ' ' }), 422);
    await refused(owner('PATCH', path, { archivedAt: null }), 422);
    // The owner of another organization, who may do all of this in their own.
    const stranger = await crowd.signUp('stranger');
    const { id: storeId } = await ok(stranger('POST', '/stores', { name: 'Own', handle: `own-${run}`, type: 'live' }));
    await ok(stranger('POST', '/auth/switch-store', { storeId }));
    const { entities: [own] } = await ok(stranger('GET', '/auth/organization'));
    if (own) await ok(stranger('PATCH', `/auth/organization/entities/${own.id}`, { companyType: 'Sole trader' }));
    await refused(stranger('PATCH', path, { name: 'Taken' }), 404);
    assert.equal((await ok(owner('GET', '/auth/organization'))).entities.find(({ id }) => id === entity.id).name, `Trading ${run}`);
    await ok(owner('PATCH', path, { name: entity.name }));
  });
});
