/**
 * apps/api · tests/home-dashboard.e2e.test.mjs
 * What Home hands to each person, over HTTP.
 *
 * The screen draws whatever comes back, so what a person may not see must not
 * be in the answer at all, and neither may anything of another store.
 * An API of its own: it writes posts and messages the counts depend on.
 * SKIPPED unless `API_TEST_URL` names a stack.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const run = Date.now().toString(36);
const SECRET = `An unannounced plan ${run}`;

let api;
let owner;
let hireWith;

const home = async (person) => {
  const answer = await person('GET', '/platform/dashboard/home');
  assert.equal(answer.status, 200, JSON.stringify(answer));
  return { cards: answer.data, ids: answer.data.map((card) => card.id), all: JSON.stringify(answer.data) };
};

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('home', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_home', { MAIL_TRANSPORT: 'memory' });
  const crowd = people(api.url, run);
  owner = await crowd.signIn('dev@acme.test');
  await owner('POST', '/auth/switch-store', { storeId: US });
  const blog = await owner('POST', '/content/blogs', { title: `Journal ${run}` });
  const post = await owner('POST', '/content/blog_posts', { blogId: blog.data.id, title: SECRET, body: '<p>Words</p>', status: 'draft' });
  assert.equal(post.status < 300, true, JSON.stringify(post));
  hireWith = async (name, permissions) => {
    const role = await owner('POST', '/auth/organization/roles', { name: `${name} ${run}`, permissions });
    assert.equal(role.status, 201, JSON.stringify(role));
    return crowd.hire(owner, name, role.data.id, [US]);
  };
});

after(async () => api?.stop());

describe('the cards of Home', { concurrency: 1 }, () => {
  test('the owner gets the draft, what waits and what can be started', async (t) => {
    if (!api) return t.skip();
    const { cards, ids } = await home(owner);
    const recent = cards.find((card) => card.id === 'content.recent-posts');
    assert.equal(recent.rows[0].title, SECRET);
    assert.equal(recent.rows[0].status.label, 'articles.visibility.hidden');
    assert.ok(cards.find((card) => card.id === 'content.draft-posts').value >= 1);
    for (const id of ['content.new-post', 'content.new-page', 'files.upload', 'storefront.messages-waiting']) assert.ok(ids.includes(id), id);
    const view = cards.find((card) => card.id === 'storefront.view-store');
    assert.match(view.href, /^https?:\/\/acme-us\./);
  });

  test('somebody without the right to content receives none of it', async (t) => {
    if (!api) return t.skip();
    const { ids, all, cards } = await home(await hireWith('filer', ['store.read', 'files.read', 'files.write']));
    assert.equal(all.includes(SECRET), false);
    assert.deepEqual(ids.filter((id) => id.startsWith('content.')), []);
    assert.equal(ids.includes('storefront.messages-waiting'), false);
    assert.ok(ids.includes('files.upload'));
    assert.deepEqual(cards.filter((card) => card.kind === 'checklist'), [], 'no step they could take');
  });

  test('who reads content is not told to approve, write or upload', async (t) => {
    if (!api) return t.skip();
    const { ids } = await home(await hireWith('reader', ['store.read', 'content.read']));
    assert.deepEqual(ids.sort(), ['content.recent-posts', 'storefront.view-store']);
  });

  test('another store knows nothing of it', async (t) => {
    if (!api) return t.skip();
    await owner('POST', '/auth/switch-store', { storeId: IN });
    try {
      const { all, cards } = await home(owner);
      assert.equal(all.includes(SECRET), false);
      assert.match(cards.find((card) => card.id === 'storefront.view-store').href, /^https?:\/\/acme-in\./);
    } finally {
      await owner('POST', '/auth/switch-store', { storeId: US });
    }
  });
});
