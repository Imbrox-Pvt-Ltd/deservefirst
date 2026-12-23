/**
 * apps/api · tests/blog-only-composition.test.mjs
 * The platform boots with no commerce module at all, and the blog still works.
 *
 * The real composition root, not a list of manifests: a dependency that is
 * optional on paper and imported by the wiring is only found by booting it.
 *
 * Needs a database, so it is skipped unless `DATABASE_URL` names a server. It
 * writes to a schema of its own, because booting rewrites every system role.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { ROOT, skipNote, worktreeDatabase } from './stack.mjs';

const require = createRequire(import.meta.url);
const HOST = 'journal.localhost';

let boot = null;
const running = [];

before(async () => {
  const url = await worktreeDatabase('_boot');
  if (!url) {
    console.log(skipNote('database server', 'DATABASE_URL'));
    return;
  }
  process.env.DATABASE_URL = url;
  // Said, because saying nothing means production.
  process.env.NODE_ENV = 'test';
  const { seedBlogStore, COMMERCE_MODULES } = await import(
    join(ROOT, 'tools/platform-cli/src/seed-blog-store.mjs')
  );
  await seedBlogStore(ROOT, { url });
  // Nobody released the catalogue in this schema, and a store cannot turn on
  // what the operator has not released.
  const { setModuleState } = await import(join(ROOT, 'tools/platform-cli/src/module-state.mjs'));
  await setModuleState(ROOT, { moduleId: 'catalog', enabled: true, url });

  const { bootstrap } = require(join(ROOT, 'apps/api/dist/composition-root.js'));
  boot = async (options) => {
    const platform = await bootstrap(options);
    running.push(platform);
    return platform;
  };
  boot.commerce = COMMERCE_MODULES;
});

after(async () => {
  for (const platform of running) await platform.shutdown();
  const { closeShardDirectory } = require(join(ROOT, 'apps/api/dist/core/tenant-context/index.js'));
  await closeShardDirectory();
});

const get = (platform, path) => {
  const [pathname, query = ''] = path.split('?');
  return platform.storefront.handle({ host: HOST, path: pathname, query, method: 'GET', scheme: 'http' });
};

describe('a platform with no commerce modules', () => {
  test('boots, keeps the storefront enabled and serves the website', async (t) => {
    if (!boot) return t.skip();
    const platform = await boot({ without: boot.commerce });

    for (const moduleId of boot.commerce) assert.equal(platform.registry.has(moduleId), false, moduleId);
    const storefront = platform.registry.get('storefront');
    assert.equal(storefront.enabled, true);
    assert.match(storefront.degradedReason, /"catalog".*"customers"/);
    assert.ok(platform.registry.storeScopedTables().includes('themes'), 'its tables stay guarded');

    for (const path of ['/', '/blogs/news', '/blogs/news/welcome', '/pages/about', '/policies/privacy-policy', '/search?q=linen', '/password', '/sitemap.xml', '/sitemap_article_1.xml', '/robots.txt']) {
      assert.equal((await get(platform, path)).status, 200, path);
    }
    for (const path of ['/products/linen-shirt', '/collections', '/collections/all', '/cart', '/checkout/abc', '/account', '/sitemap_product_1.xml', '/blogs/news/unfinished']) {
      assert.equal((await get(platform, path)).status, 404, path);
    }
    assert.doesNotMatch((await get(platform, '/search?q=linen')).body, /Linen shirt/);
  });

  test('refuses to boot without something that is still required', async (t) => {
    if (!boot) return t.skip();
    await assert.rejects(boot({ without: ['content'] }), /"storefront" depends on "content"/);
  });
});

describe('a platform with every module, and a store with some off', () => {
  test('a module switched off mid-flight is gone on the next request', async (t) => {
    if (!boot) return t.skip();
    const platform = await boot();
    const { moduleState } = platform;
    const store = 'seed-store-journal';
    const { withRequestContext, storefrontContext } = require(
      join(ROOT, 'apps/api/dist/core/tenant-context/index.js'),
    );
    const set = (moduleId, enabled) =>
      withRequestContext(storefrontContext(store), () => moduleState.setStoreState(store, moduleId, enabled));

    assert.equal((await get(platform, '/products/linen-shirt')).status, 404);
    await set('catalog', true);
    await get(platform, '/products/linen-shirt');
    assert.equal((await get(platform, '/products/linen-shirt')).headers['x-cache'], 'hit');

    await set('catalog', false);
    assert.equal((await get(platform, '/products/linen-shirt')).status, 404);

    // The operator's switch, over a store that has it on.
    await set('catalog', true);
    assert.equal((await get(platform, '/products/linen-shirt')).status, 200);
    try {
      await withRequestContext(storefrontContext(store), () =>
        moduleState.setPlatformState('catalog', false, 'test'),
      );
      assert.equal((await get(platform, '/products/linen-shirt')).status, 404);
    } finally {
      await withRequestContext(storefrontContext(store), () => moduleState.setPlatformState('catalog', true));
    }
  });
});
