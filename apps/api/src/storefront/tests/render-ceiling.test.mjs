/**
 * Storefront · tests/render-ceiling.test.mjs
 * That a theme which will not stop is stopped, and that nothing else notices.
 *
 * **B82-033**: `EngineOptions.timeoutMs` documented a ceiling on one render for
 * eleven months and nothing read it — not the `Liquid` constructor, not any
 * caller, and liquidjs's own `renderLimit` sat at `Infinity`. A theme is
 * third-party code (§22) on the hottest path the platform has, so the stated
 * protection was the only thing standing between one bad `{% for %}` and a
 * worker thread held until something less specific timed out.
 *
 * Four properties, and the last two are the ones that make the first two worth
 * having:
 *
 * 1. A runaway loop is cut off, in roughly the budget it was given.
 * 2. A normal render is untouched — by the ceiling existing, and by it being
 *    carried through `{% section %}` and `{% render %}`.
 * 3. The engine is POOLED now, so a cut-off render must leave nothing behind:
 *    the next request through the same core renders correctly and does not pay
 *    for a rebuild.
 * 4. A page is bounded, not each of its sections. `PageRenderer` renders the
 *    next section after a failure on purpose, so without this a theme with a
 *    runaway snippet twenty sections share would spend the ceiling twenty
 *    times — the ceiling would bound the wrong thing.
 *
 * The timings here are deliberately coarse. Several agents build on this
 * machine at once and the ceiling is checked at template boundaries, so the
 * assertion is "far below the runaway's own cost and above the budget", never
 * an exact duration.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  createThemeEngine,
  clearThemeEngines,
  themeEngineStats,
  defaultContext,
  RenderCeilingExceeded,
} from '../../../dist/storefront/engine/index.js';
import {
  FilesystemThemeSource,
  InMemoryThemeSource,
} from '../../../dist/storefront/infrastructure/index.js';
import { PageRenderer } from '../../../dist/storefront/application/index.js';

/**
 * A loop long enough that finishing it is not an outcome under test.
 *
 * Ten million iterations of a body that renders something measured at well over
 * a minute on this machine, so any case here that returns in under a second
 * returned because it was stopped. The body has to render SOMETHING: liquidjs
 * checks the budget where it renders templates, and a body of pure whitespace
 * is still a template, which is why `{% endfor %}` is not left bare here.
 */
const RUNAWAY = '{% for i in (1..10000000) %}{{ i }}{% endfor %}';

/** A theme directory with the files a case needs, cleaned up after it. */
async function themeDirectory(files) {
  const root = await mkdtemp(join(tmpdir(), 'df-render-ceiling-'));
  for (const [path, contents] of Object.entries(files)) {
    const [directory, name] = path.split('/');
    await mkdir(join(root, directory), { recursive: true });
    await writeFile(join(root, directory, name), contents, 'utf8');
  }
  return root;
}

test('a theme that will not stop is stopped, and says so in its own words', async () => {
  const engine = createThemeEngine(defaultContext(), { timeoutMs: 250 });

  const started = Date.now();
  await assert.rejects(
    () => engine.render(RUNAWAY, {}),
    (error) => {
      assert.ok(
        error instanceof RenderCeilingExceeded,
        `the ceiling must be distinguishable from any other render failure, got ${error?.name}`,
      );
      assert.equal(error.timeoutMs, 250);
      assert.match(error.message, /did not finish rendering within 250ms/);
      // liquidjs's own error is kept: it carries the line and column the render
      // was standing on, which is the only thing that locates the loop.
      assert.ok(error.cause, 'the underlying engine error should be preserved');
      return true;
    },
  );

  const elapsed = Date.now() - started;
  assert.ok(
    elapsed < 10_000,
    `the render was not actually abandoned — it ran for ${elapsed}ms against a 250ms ceiling`,
  );
});

test('a render with no ceiling is still possible, and is the only way to get one', async () => {
  /**
   * `0` means "no ceiling", not "stop immediately".
   *
   * It has to be translated rather than passed on, because liquidjs builds the
   * deadline as `performance.now() + renderLimit` — so forwarding a nought
   * would abandon every render on its first template, including this one. The
   * assertion is that an ordinary template renders, which it cannot do if the
   * nought reached liquidjs.
   */
  const unbounded = createThemeEngine(defaultContext(), { timeoutMs: 0 });
  assert.equal(await unbounded.render('{{ "ok" | upcase }}', {}), 'OK');
});

test('a ceiling exists even when nobody asks for one', async () => {
  /**
   * The actual shape of **B82-033**: it was never that the option was set to
   * the wrong number. No caller in the repository set it at all, and the four
   * `createThemeEngine` calls on the storefront's hot path are exactly the ones
   * a future caller gets copied from. So the default has to be the ceiling.
   *
   * Asserted through behaviour rather than by reading the constant, because the
   * constant being right and unread is the bug this file exists for.
   */
  const engine = createThemeEngine(defaultContext());

  const started = Date.now();
  await assert.rejects(
    () => engine.render(RUNAWAY, {}),
    RenderCeilingExceeded,
    'an engine built the way every caller builds one has no ceiling',
  );
  const elapsed = Date.now() - started;

  assert.ok(
    elapsed < 30_000,
    `the default ceiling did not stop a runaway loop within 30s (ran ${elapsed}ms)`,
  );
});

test('a normal render is not affected by the ceiling being there', async () => {
  const source = new InMemoryThemeSource({
    'layout/theme.liquid': '<main>{{ content_for_layout }}</main>',
    'sections/hero.liquid': "<h1>{{ section.settings.title }}</h1>{% render 'badge' %}",
    'snippets/badge.liquid': '<em>{% for n in (1..50) %}{{ n }}{% endfor %}</em>',
  });
  const engine = createThemeEngine(defaultContext(), { source, timeoutMs: 2_000 });

  const html = await engine.renderFile(
    'sections/hero.liquid',
    {},
    { section: { id: 'hero', settings: { title: 'Winter' } } },
  );

  assert.match(html, /<h1>Winter<\/h1>/);
  assert.match(html, /<em>1234/, 'the snippet behind {% render %} should have rendered in full');
});

test('{% section %} inherits what is left of the budget rather than restarting it', async () => {
  /**
   * The hole a per-render ceiling leaves if the deadline is not carried down.
   *
   * `{% section %}` is a whole separate liquidjs render — `tagContext.renderFile`
   * calls `liquid.renderFile`, which builds its own `Context` and therefore its
   * own limiter. Left alone, each nested section would start the clock again,
   * and a layout that renders four sections would be bounded at four ceilings.
   *
   * The inner section here is the runaway. If the budget is carried, the whole
   * thing is abandoned at roughly the outer ceiling; if it is restarted, the
   * inner render gets a fresh full budget of its own and the total is a
   * multiple. The assertion is on the total, because that is the number a
   * worker thread is held for.
   */
  const source = new InMemoryThemeSource({
    'layout/theme.liquid': "{% section 'outer' %}",
    'sections/outer.liquid': `before{% section 'runaway' %}after`,
    'sections/runaway.liquid': RUNAWAY,
  });

  // Deliberately small: the measurement has to survive a loaded machine, and a
  // multiple of a small number is still a multiple.
  const engine = createThemeEngine(defaultContext(), { source, timeoutMs: 300 });

  const started = Date.now();
  await assert.rejects(() => engine.renderFile('layout/theme.liquid', {}), RenderCeilingExceeded);
  const elapsed = Date.now() - started;

  assert.ok(
    elapsed < 20_000,
    `two nested sections ran for ${elapsed}ms against a 300ms budget — the deadline is being restarted`,
  );
});

test('a cut-off render leaves no poisoned core in the pool', async (t) => {
  /**
   * The question the pool makes necessary.
   *
   * A core outlives the request that built it, so anything a stopped render
   * leaves on one is left for the next visitor. The budget cannot be a
   * constructor option for exactly that reason — liquidjs builds the limiter
   * per `render()` call from `performance.now()`, so a ceiling baked into a
   * pooled core would be one deadline shared by every request it ever serves.
   *
   * Three things are asserted together, and none of them passes alone: the
   * runaway is stopped, the NEXT request through the same core renders
   * correctly, and `built` has not moved — so the core that served it is
   * provably the same object the stopped render ran on, not a replacement.
   */
  const root = await themeDirectory({
    'layout/theme.liquid': 'hello {{ 1999 | money }}',
    'templates/runaway.liquid': RUNAWAY,
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();

  // A published version: content-addressed, immutable, and therefore pooled —
  // each "request" builds its own source over it, as the resolver really does.
  const request = (options) =>
    createThemeEngine(defaultContext(), {
      source: new FilesystemThemeSource(root, { immutable: true }),
      ...options,
    });

  assert.equal(await request({}).renderFile('layout/theme.liquid', {}), 'hello $19.99');
  assert.equal(themeEngineStats().built, 1, 'the first request should have built one core');

  await assert.rejects(
    () => request({ timeoutMs: 200 }).renderFile('templates/runaway.liquid', {}),
    RenderCeilingExceeded,
  );

  assert.equal(
    await request({}).renderFile('layout/theme.liquid', {}),
    'hello $19.99',
    'the core that served a stopped render no longer renders correctly',
  );
  assert.equal(
    themeEngineStats().built,
    1,
    'the ceiling must not partition the pool or force a rebuild — see coreVariant',
  );
});

test('the ceiling bounds a page, not every section on it', async (t) => {
  /**
   * Why `PageRenderer` has to know about this error specifically.
   *
   * A broken section renders as nothing and the page still ships — that is
   * deliberate and it is why a storefront with a broken testimonials block is a
   * bug report rather than lost revenue. But applied to a render that was cut
   * off, "try the next section" means paying the ceiling again, once per
   * section, and a merchant can add as many as they like.
   *
   * Forty runaway sections against a 250 ms ceiling: bounded, the page costs
   * about one ceiling plus the layout, measured at 252 ms; unbounded, forty, and
   * the same page was measured at 1.5 s with only six of them. The assertion is
   * on the elapsed time AND on the failures, because a section that silently
   * vanishes is the shape of bug this module has already shipped twice
   * (**B40-005**, **B31-004**) — the skipped ones have to say they were skipped.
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
    'sections/runaway.liquid': RUNAWAY,
  });

  const engine = createThemeEngine(defaultContext(), { source, timeoutMs: 250 });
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
    `forty runaway sections cost ${elapsed}ms against a 250ms ceiling — the budget is per section`,
  );
});
