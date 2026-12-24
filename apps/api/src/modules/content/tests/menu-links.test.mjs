/**
 * Content · tests/menu-links.test.mjs
 * A menu follows the records it links to, and the default menus are protected.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { HandleTakenError, MenuService } from '../../../../dist/modules/content/application/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

function world({ offered = ['page', 'blog', 'article', 'policy'], ...ports } = {}) {
  const rows = new Map();
  const records = new Map([
    ['page:p1', { type: 'page', id: 'p1', title: 'About', url: '/pages/about', visible: true }],
  ]);
  let changes = 0;
  const service = new MenuService(
    {
      findById: async (id) => rows.get(id) ?? null,
      insert: async (menu) => (rows.set(menu.id, menu), menu),
      update: async (menu) => (rows.set(menu.id, menu), menu),
      takenHandles: async (base) =>
        new Set([...rows.values()].map((menu) => menu.handle).filter((handle) => handle.startsWith(base))),
    },
    {
      targets: {
        offered: async () => offered,
        resolve: async () => records,
        search: async (type) => [...records.values()].filter((record) => record.type === type),
      },
      changed: async () => { changes += 1; },
      remove: async (menu) => { rows.delete(menu.id); },
      ...ports,
    },
  );
  return { service, rows, records, changes: () => changes };
}

const link = (id, extra = {}) => ({
  id, title: id, target: 'page', url: '/pages/typed-by-hand', subjectId: 'p1', children: [], ...extra,
});
const reason = (key) => (error) => error.reason === key;

test('the address comes from the record, and follows a rename', async () => {
  const { service, records } = world();
  const menu = await service.create({ title: 'M', handle: 'm', items: [link('a')] }, PUBLISHER);
  assert.equal(menu.items[0].url, '/pages/about');

  records.set('page:p1', { ...records.get('page:p1'), title: 'Our story', url: '/pages/our-story' });
  const [report] = (await service.detail(menu.id)).links;
  assert.deepEqual(report, { itemId: 'a', state: 'ok', subjectTitle: 'Our story', url: '/pages/our-story' });
});

test('an unpublished, deleted or unavailable target is reported', async () => {
  const { service, records } = world();
  const { id } = await service.create({ title: 'M', handle: 'm', items: [link('a')] }, PUBLISHER);
  const state = async () => (await service.detail(id)).links[0].state;

  records.set('page:p1', { ...records.get('page:p1'), visible: false });
  assert.equal(await state(), 'unpublished');
  records.clear();
  assert.equal(await state(), 'deleted');

  const none = world({ offered: [] });
  const other = await none.service.create({ title: 'M', handle: 'm', items: [link('a')] }, PUBLISHER);
  assert.equal((await none.service.detail(other.id)).links[0].state, 'unavailable');
});

test('a dead link already in the menu can be saved; a new one is refused', async () => {
  const { service, records } = world();
  const menu = await service.create({ title: 'M', handle: 'm', items: [link('a')] }, PUBLISHER);
  records.clear();
  const saved = await service.save(menu.id, 1, { title: 'Renamed', items: menu.items }, PUBLISHER);
  assert.equal(saved.items[0].url, '/pages/about');
  await assert.rejects(
    service.save(menu.id, 2, { items: [link('b', { subjectId: 'someone-elses' })] }, PUBLISHER),
    reason('menu.error.targetMissing'),
  );
});

test('the default menus keep their handle and cannot be deleted', async () => {
  const { service, rows } = world();
  await service.ensureDefaults();
  await service.ensureDefaults();
  assert.deepEqual([...rows.values()].map((menu) => menu.handle), ['main-menu', 'footer']);

  const [main] = rows.values();
  await assert.rejects(service.remove(main.id, PUBLISHER), reason('menu.error.deleteProtected'));
  await assert.rejects(service.save(main.id, 1, { handle: 'other' }, PUBLISHER), reason('menu.error.handleProtected'));
  assert.equal((await service.save(main.id, 1, { title: 'Top' }, PUBLISHER)).title, 'Top');
});

test('a new store can reach its blog from the main menu', async () => {
  const { service, rows, records } = world();
  records.set('blog:b1', { type: 'blog', id: 'b1', title: 'News', url: '/blogs/news', visible: true });
  await service.ensureDefaults({ id: 'b1', handle: 'news' });
  const [main, footer] = rows.values();
  assert.deepEqual(main.items.map((item) => [item.title, item.url, item.subjectId]), [
    ['Home', '/', null], ['Blog', '/blogs/news', 'b1'],
  ]);
  assert.deepEqual(footer.items.map((item) => item.title), ['Search']);
});

test('the first menus speak the store’s language, and one that exists keeps its words', async () => {
  const said = async (locale) => {
    const { service, rows } = world();
    await service.ensureDefaults(undefined, locale);
    return [...rows.values()].map((menu) => [menu.handle, menu.title, menu.items[0].title]);
  };
  const french = [['main-menu', 'Menu principal', 'Accueil'], ['footer', 'Menu du pied de page', 'Recherche']];
  const english = [['main-menu', 'Main menu', 'Home'], ['footer', 'Footer menu', 'Search']];
  assert.deepEqual([await said('fr-FR'), await said('fr-CA')], [french, french]);
  assert.deepEqual([await said('en-US'), await said('de-DE'), await said(null)], [english, english, english]);

  const { service, rows } = world();
  await service.ensureDefaults(undefined, 'en-US');
  const before = structuredClone([...rows.values()]);
  await service.ensureDefaults(undefined, 'fr-FR');
  assert.deepEqual([...rows.values()], before);
});

test('labels are translated by item, and a rename marks only its own for review', async () => {
  const held = new Map();
  const key = (owner, locale, field) => `${owner}|${locale}|${field}`;
  const { service } = world({
    storeLocales: async () => ['en', 'fr'],
    translations: {
      forOwner: async (owner, locale) =>
        Object.fromEntries([...held].filter(([k]) => k.startsWith(`${owner}|${locale}|`)).map(([k, v]) => [k.split('|')[2], v])),
      save: async (owner, locale, field, value) => { held.set(key(owner, locale, field), { value, outdated: false }); },
      clear: async (owner, locale, field) => { held.delete(key(owner, locale, field)); },
      markOutdated: async (owner, fields) => {
        for (const field of fields) {
          const found = held.get(key(owner, 'fr', field));
          if (found) held.set(key(owner, 'fr', field), { ...found, outdated: true });
        }
      },
    },
  });
  const child = link('b', { title: 'Team' });
  const menu = await service.create({ title: 'Main', handle: 'm', items: [link('a', { title: 'About', children: [child] })] }, PUBLISHER);
  const empty = await service.translationsFor(menu.id);
  assert.deepEqual(empty.entries.map((entry) => [entry.field, entry.source]), [['title', 'Main'], ['item:a', 'About'], ['item:b', 'Team']]);

  await service.saveTranslations(menu.id, 'fr', { 'item:a': 'À propos', 'item:b': 'Équipe' }, PUBLISHER);
  await service.save(menu.id, 1, { items: [link('b', { title: 'People' }), link('a', { title: 'About' })] }, PUBLISHER);
  const after = await service.translationsFor(menu.id, 'fr');
  assert.deepEqual(after.entries.map((entry) => [entry.field, entry.value, entry.outdated]), [
    ['title', '', false], ['item:b', 'Équipe', true], ['item:a', 'À propos', false],
  ]);
  await assert.rejects(service.saveTranslations(menu.id, 'fr', { 'item:gone': 'x' }, PUBLISHER), reason('translation.field.notTranslatable'));
  await assert.rejects(service.saveTranslations(menu.id, 'de', {}, PUBLISHER), reason('translation.locale.notPublished'));
});

test('another menu may change its handle, but not to one in use', async () => {
  const { service, rows, changes } = world();
  await service.create({ title: 'A', handle: 'a-menu' }, PUBLISHER);
  const menu = await service.create({ title: 'B', handle: 'b-menu' }, PUBLISHER);
  await assert.rejects(service.save(menu.id, 1, { handle: 'a-menu' }, PUBLISHER), HandleTakenError);
  assert.equal((await service.save(menu.id, 1, { handle: 'c-menu' }, PUBLISHER)).handle, 'c-menu');
  await service.remove(menu.id, PUBLISHER);
  assert.equal(rows.size, 1);
  assert.equal(changes(), 4, 'every write retires the cached pages');
});

test('a heading, an email and a web address are links; a script is not', async () => {
  const { service } = world();
  for (const [index, url] of ['#', 'mailto:hi@example.com', 'https://example.com'].entries()) {
    await service.create({ title: 'M', handle: `m-${index}`, items: [link('a', { target: 'http', url, subjectId: null })] }, PUBLISHER);
  }
  await assert.rejects(service.create({
    title: 'M', handle: 'bad', items: [link('a', { target: 'http', url: 'javascript:alert(1)', subjectId: null })],
  }, PUBLISHER));
});

test('a menu nested too deep, or with a bad link, is refused by key', async () => {
  const { service } = world();
  const free = (id, children = [], url = '#') => link(id, { target: 'http', url, subjectId: null, children });
  const four = free('a', [free('b', [free('c', [free('d')])])]);
  await assert.rejects(
    service.create({ title: 'M', handle: 'deep', items: [four] }, PUBLISHER),
    (error) => error.reason === 'menu.error.tooDeep' && error.params.levels === 3,
  );
  for (const url of ['javascript:alert(1)', 'not a link']) {
    await assert.rejects(
      service.create({ title: 'M', handle: 'bad', items: [free('a', [], url)] }, PUBLISHER),
      (error) => error.reason === 'menu.error.badLink' && error.params.url === url,
    );
  }
});

test('the link picker can be asked for one kind, and says which kinds there are', async () => {
  const { service, records } = world({ offered: ['page', 'blog'] });
  records.set('blog:b1', { type: 'blog', id: 'b1', title: 'News', url: '/blogs/news', visible: true });

  assert.deepEqual(await service.linkKinds(), ['page', 'blog']);
  assert.deepEqual((await service.searchTargets('')).map(({ id }) => id), ['p1', 'b1']);
  assert.deepEqual((await service.searchTargets('', 'blog')).map(({ id }) => id), ['b1']);
  // A kind the store does not have is no way around the module that owns it.
  assert.deepEqual(await service.searchTargets('', 'product'), []);
});
