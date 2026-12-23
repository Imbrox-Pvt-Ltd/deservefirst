/**
 * Storefront · tests/render-allocation.test.mjs
 * That a theme which asks for too much memory is refused, and that a real page
 * is not.
 *
 * **B82-046**: `renderLimit` is checked at template boundaries, so it bounds
 * TIME and not MEMORY. `{% for i in (1..300000000) %}` builds the range
 * eagerly — liquidjs's `range` is a `push` loop — and a 150M range held ~1.2 GB
 * before the time ceiling fired. liquidjs's `memoryLimit` refuses the same
 * range before allocating, and it sat at `Infinity`.
 *
 * The ceiling was left unwired until a real collection page had been measured,
 * because a number set too low breaks legitimate pages invisibly. The charges
 * below are those measurements, taken on Broadcast against `acme-us` with the
 * ceiling off:
 *
 *   /collections/all         peak 1,568,233    page 1,697,100
 *   /collections/snowboards  peak   685,058    page   700,720
 *   /collections/sale        peak    16,199    page    31,755
 *
 * The default of 50,000,000 is roughly twenty-nine times the heaviest page.
 * A range of 2,000,000 — above that peak — still has to render, and a range of
 * 150,000,000 still has to be refused before it allocates.
 *
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createThemeEngine,
  clearThemeEngines,
  themeEngineStats,
  defaultContext,
  RenderAllocationRefused,
} from '../../../dist/storefront/engine/index.js';
import {
  FilesystemThemeSource,
  InMemoryThemeSource,
} from '../../../dist/storefront/infrastructure/index.js';
import { PageRenderer } from '../../../dist/storefront/application/index.js';

/**
 * Large enough that allocating it is the failure mode under test, and far
 * above the default ceiling of 50,000,000. Refused, it returns in milliseconds;
 * allocated, it is the 1.2 GB measurement in the gap register.
 */
const RUNAWAY_RANGE = '{% assign xs = (1..150000000) %}{{ xs.size }}';

/**
 * Above the heaviest single render measured on a real collection page
 * (1,568,233), so a ceiling that refused this would also refuse that page.
 */
const COLLECTION_HEADROOM = '{% assign xs = (1..2000000) %}{{ xs.size }}';

const THEME = join(process.cwd(), 'theme', 'broadcast');
const skipTheme = !existsSync(THEME) && 'theme/broadcast is not present';

async function themeDirectory(files) {
  const root = await mkdtemp(join(tmpdir(), 'df-render-allocation-'));
  for (const [path, contents] of Object.entries(files)) {
    const parts = path.split('/');
    const name = parts.pop();
    await mkdir(join(root, ...parts), { recursive: true });
    await writeFile(join(root, ...parts, name), contents, 'utf8');
  }
  return root;
}

test('a range that would exhaust the heap is refused before it allocates', async () => {
  const engine = createThemeEngine(defaultContext(), { memoryLimit: 1_000_000, timeoutMs: 5_000 });

  const started = Date.now();
  await assert.rejects(
    () => engine.render(RUNAWAY_RANGE, {}),
    (error) => {
      assert.ok(
        error instanceof RenderAllocationRefused,
        `the refusal must be distinguishable from any other render failure, got ${error?.name}`,
      );
      assert.equal(error.memoryLimit, 1_000_000);
      assert.match(error.message, /asked to allocate more than this render's ceiling of 1000000/);
      assert.ok(error.cause, 'the underlying engine error should be preserved');
      return true;
    },
  );

  const elapsed = Date.now() - started;
  assert.ok(
    elapsed < 1_000,
    `the range was allocated rather than refused — it ran for ${elapsed}ms`,
  );
});

test('a render with no allocation ceiling is still possible, and is the only way to get one', async () => {
  /**
   * `0` means "no ceiling", not "nothing allowed".
   *
   * liquidjs reads `memoryLimit: 0` as NO LIMIT AT ALL, so forwarding a nought
   * would happen to do the right thing for the wrong reason. The assertion is
   * that an ordinary template renders, which it cannot do if a nought were
   * treated as "already over".
   */
  const unbounded = createThemeEngine(defaultContext(), { memoryLimit: 0 });
  assert.equal(await unbounded.render('{{ "ok" | upcase }}', {}), 'OK');
});

test('an allocation ceiling exists even when nobody asks for one', async () => {
  /**
   * The same shape as **B82-033**: an option that only protects the callers
   * who remember it protects nobody. The four `createThemeEngine` calls on
   * the storefront's hot path pass no `memoryLimit`, so the default has to
   * be the ceiling.
   */
  const engine = createThemeEngine(defaultContext(), { timeoutMs: 5_000 });

  const started = Date.now();
  await assert.rejects(
    () => engine.render(RUNAWAY_RANGE, {}),
    RenderAllocationRefused,
    'an engine built the way every caller builds one has no allocation ceiling',
  );
  const elapsed = Date.now() - started;
  assert.ok(
    elapsed < 1_000,
    `the default ceiling did not refuse a 150M range within 1s (ran ${elapsed}ms)`,
  );
});

test('a charge above a real collection page still renders under the default ceiling', async () => {
  const engine = createThemeEngine(defaultContext());
  assert.equal(await engine.render(COLLECTION_HEADROOM, {}), '2000000');
});

test('a normal render is not affected by the allocation ceiling being there', async () => {
  const source = new InMemoryThemeSource({
    'layout/theme.liquid': '<main>{{ content_for_layout }}</main>',
    'sections/hero.liquid': "<h1>{{ section.settings.title }}</h1>{% render 'badge' %}",
    'snippets/badge.liquid': '<em>{% for n in (1..50) %}{{ n }}{% endfor %}</em>',
  });
  const engine = createThemeEngine(defaultContext(), { source, memoryLimit: 50_000_000 });

  const html = await engine.renderFile(
    'sections/hero.liquid',
    {},
    { section: { id: 'hero', settings: { title: 'Winter' } } },
  );

  assert.match(html, /<h1>Winter<\/h1>/);
  assert.match(html, /<em>1234/, 'the snippet behind {% render %} should have rendered in full');
});

test('{% section %} inherits what is left of the allocation ceiling rather than restarting it', async () => {
  /**
   * `{% section %}` starts a NEW liquidjs render, which builds its own
   * allocation counter. Left alone, two nested sections each charging 600
   * would both succeed against a ceiling of 1,000. Carried, the second is
   * refused.
   */
  const source = new InMemoryThemeSource({
    'layout/theme.liquid': "{% section 'outer' %}",
    'sections/outer.liquid': '{% assign a = (1..600) %}{% section \'inner\' %}',
    'sections/inner.liquid': '{% assign b = (1..600) %}OK',
  });

  const engine = createThemeEngine(defaultContext(), { source, memoryLimit: 1_000, timeoutMs: 5_000 });
  await assert.rejects(() => engine.renderFile('layout/theme.liquid', {}), RenderAllocationRefused);
});

test('a refused render leaves no poisoned core in the pool', async (t) => {
  const root = await themeDirectory({
    'layout/theme.liquid': 'hello {{ 1999 | money }}',
    'templates/runaway.liquid': RUNAWAY_RANGE,
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();

  const request = (options) =>
    createThemeEngine(defaultContext(), {
      source: new FilesystemThemeSource(root, { immutable: true }),
      timeoutMs: 5_000,
      ...options,
    });

  assert.equal(await request({}).renderFile('layout/theme.liquid', {}), 'hello $19.99');
  assert.equal(themeEngineStats().built, 1, 'the first request should have built one core');

  await assert.rejects(
    () => request({ memoryLimit: 1_000_000 }).renderFile('templates/runaway.liquid', {}),
    RenderAllocationRefused,
  );

  assert.equal(
    await request({}).renderFile('layout/theme.liquid', {}),
    'hello $19.99',
    'the core that served a refused render no longer renders correctly',
  );
  assert.equal(
    themeEngineStats().built,
    1,
    'the ceiling must not partition the pool or force a rebuild — see coreVariant',
  );
});

test('the allocation ceiling bounds a page, not every section on it', async () => {
  /**
   * Forty sections each asking for a 150M range. Refused, the first one
   * fails in milliseconds and the rest are skipped. Restarted per section,
   * the same page would still refuse each one, but a ceiling sized just
   * above a legitimate section would let forty of them through.
   */
  const sections = {};
  const order = [];
  for (let n = 0; n < 40; n++) {
    sections[`s${n}`] = { type: 'runaway', settings: {} };
    order.push(`s${n}`);
  }

  const source = new InMemoryThemeSource({
    'layout/theme.liquid': '<body>{{ content_for_layout }}</body>',
    'templates/index.json': JSON.stringify({ sections, order }),
    'sections/runaway.liquid': RUNAWAY_RANGE,
  });

  const engine = createThemeEngine(defaultContext(), {
    source,
    memoryLimit: 1_000_000,
    timeoutMs: 5_000,
  });
  const renderer = new PageRenderer(engine, source, { explainFailures: true });

  const started = Date.now();
  const page = await renderer.render({ pageType: 'index', scope: {} });
  const elapsed = Date.now() - started;

  assert.match(page.html, /<body>/, 'the layout should still render so the page is attributable');
  assert.equal(page.failures.length, 40, 'every section should account for itself');
  assert.equal(
    page.failures.filter((failure) => /whole page render budget/.test(failure.message)).length,
    39,
    'the sections after the runaway should be reported as skipped, not silently dropped',
  );
  assert.ok(
    elapsed < 4_000,
    `forty runaway sections cost ${elapsed}ms against a 1,000,000 allocation ceiling`,
  );
});

test('the reference theme renders a collection template under the default ceiling', { skip: skipTheme }, async () => {
  /**
   * The measurement that sized the ceiling was of a live collection page.
   * This is the half a unit test can keep: the same theme, the same
   * template, the default ceiling, and a document rather than a refusal.
   * Drops are sparse here, so the charge is lower than the live page — the
   * live proof is the HTTP render of `/collections/all`.
   */
  const real = new FilesystemThemeSource(THEME);
  const engine = createThemeEngine(defaultContext(), { source: real, timeoutMs: 15_000 });
  const renderer = new PageRenderer(engine, real, { explainFailures: true });

  const page = await renderer.render({
    pageType: 'collection',
    scope: {
      page_title: 'All',
      settings: {},
      request: { path: '/collections/all', page: 1 },
      collection: { handle: 'all', title: 'All', products: [], products_count: 0 },
    },
  });

  assert.equal(page.templatePath, 'templates/collection.json');
  assert.equal(
    page.failures.filter((failure) => /allocate more than/.test(failure.message)).length,
    0,
    `the default allocation ceiling refused a real collection template: ${JSON.stringify(page.failures)}`,
  );
  assert.match(page.html, /^\s*<!doctype html>/i);
  assert.ok(page.html.length > 5_000, `only ${page.html.length} bytes rendered`);
});
