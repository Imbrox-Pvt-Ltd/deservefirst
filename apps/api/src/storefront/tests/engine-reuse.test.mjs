/**
 * Storefront · tests/engine-reuse.test.mjs
 * That a shared engine is shared, and that nothing shared belongs to a visitor.
 *
 * **B82-023** was a fresh `Liquid` instance per request with liquidjs's own
 * template cache never set, which put 44.3% of render CPU in tokenisers. The
 * fix shares the configured engine between requests — and the reason nobody had
 * done that is the reason most of this file exists: liquidjs binds a filter's
 * implementation into the template it parses, so a shared compiled template
 * carries whichever closures were in place when it was first parsed.
 *
 * So the performance half of this is one assertion, and the rest is the
 * safety half: two renders that provably SHARE a core must still see their own
 * currency, their own locale, their own translations and their own nonce. If the
 * context had been left in the closure, every one of those tests would return
 * the first render's value.
 *
 * The last pair is the other thing a cache can break. A theme on disk is edited
 * in place and nothing announces it, so caching compiled templates had to put
 * the propagation back deliberately — these prove an edit still lands, and that
 * a published version is correctly treated as something that cannot be edited.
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
} from '../../../dist/storefront/engine/index.js';
import {
  FilesystemThemeSource,
  ThemeFileCache,
} from '../../../dist/storefront/infrastructure/index.js';

/** A theme directory with the files a case needs, cleaned up after it. */
async function themeDirectory(files) {
  const root = await mkdtemp(join(tmpdir(), 'df-engine-reuse-'));
  for (const [path, contents] of Object.entries(files)) {
    const [directory, name] = path.split('/');
    await mkdir(join(root, directory), { recursive: true });
    await writeFile(join(root, directory, name), contents, 'utf8');
  }
  return root;
}

test('two requests on the same published theme share one configured engine', async (t) => {
  const root = await themeDirectory({ 'layout/theme.liquid': 'hello' });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();
  assert.equal(themeEngineStats().cores, 0, 'the pool should start empty');

  // A published version: content-addressed, never rewritten. Two requests each
  // build their own source over it, which is what the resolver really does.
  for (let request = 0; request < 3; request++) {
    const source = new FilesystemThemeSource(root, { immutable: true });
    const engine = createThemeEngine(defaultContext(), { source });
    assert.equal(await engine.renderFile('layout/theme.liquid', {}), 'hello');
  }

  assert.deepEqual(
    themeEngineStats(),
    { cores: 1, built: 1 },
    'three requests on one theme should have BUILT one engine, not three',
  );
});

test('a source that will not promise its files are stable is never pooled', async (t) => {
  const root = await themeDirectory({ 'layout/theme.liquid': 'hello' });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();

  /**
   * The editor's unsaved preview, in miniature: a wrapper with no `reuseKey`.
   * Silence has to mean "do not reuse anything", because the alternative
   * reading — "nothing changes" — is exactly wrong for a draft.
   */
  const inner = new FilesystemThemeSource(root, { immutable: true });
  const draft = {
    read: (path) => (path === 'layout/theme.liquid' ? Promise.resolve('draft') : inner.read(path)),
    exists: (path) => inner.exists(path),
    list: (directory) => inner.list(directory),
    manifest: () => inner.manifest(),
  };

  const engine = createThemeEngine(defaultContext(), { source: draft });
  assert.equal(await engine.renderFile('layout/theme.liquid', {}), 'draft');
  assert.equal(themeEngineStats().cores, 0, 'an unkeyed source must not enter the pool');
  assert.equal(themeEngineStats().built, 1, 'it still needs one engine of its own');
});

test('a shared engine still renders each request in its own currency', async (t) => {
  const root = await themeDirectory({ 'layout/theme.liquid': '{{ 1999 | money }}' });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();

  const render = async (currency) => {
    const source = new FilesystemThemeSource(root, { immutable: true });
    const engine = createThemeEngine(defaultContext({ currency }), { source });
    return engine.renderFile('layout/theme.liquid', {});
  };

  const dollars = await render('USD');
  const yen = await render('JPY');

  assert.equal(themeEngineStats().built, 1, 'the point of the case is that the engine was shared');
  assert.match(dollars, /19\.99/, `expected dollars, got ${dollars}`);
  assert.notEqual(
    yen,
    dollars,
    'the second request was rendered through the first request’s context',
  );
  assert.doesNotMatch(yen, /19\.99/, `the yen render leaked the dollar format: ${yen}`);
});

test('a shared engine still renders each request in its own language', async (t) => {
  const root = await themeDirectory({ 'layout/theme.liquid': "{{ 'greeting' | t }}" });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();

  const render = async (translations) => {
    const source = new FilesystemThemeSource(root, { immutable: true });
    const engine = createThemeEngine(defaultContext({ translations }), { source });
    return engine.renderFile('layout/theme.liquid', {});
  };

  const english = await render({ greeting: 'Hello' });
  const french = await render({ greeting: 'Bonjour' });

  assert.equal(themeEngineStats().built, 1);
  assert.equal(english, 'Hello');
  assert.equal(french, 'Bonjour', 'the French page was rendered with the English translations');
});

test('a shared engine never hands one page’s nonce to another', async (t) => {
  /**
   * The one that would be a security bug rather than a wrong price.
   *
   * A nonce is per response by definition. If the engine kept the context in a
   * closure, the second page would carry the first page's nonce, and a policy
   * built around the second nonce would reject the very script the body marked.
   */
  const root = await themeDirectory({
    'layout/theme.liquid': '{% style %}a{color:red}{% endstyle %}',
  });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();

  const render = async (nonce) => {
    const source = new FilesystemThemeSource(root, { immutable: true });
    const engine = createThemeEngine(defaultContext({ nonce }), { source });
    return engine.renderFile('layout/theme.liquid', {});
  };

  const first = await render('nonceaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  const second = await render('noncebbbbbbbbbbbbbbbbbbbbbbbbbbb');

  assert.equal(themeEngineStats().built, 1);
  assert.match(first, /nonceaaaaaaaaaaaaaaaaaaaaaaaaaaa/);
  assert.match(second, /noncebbbbbbbbbbbbbbbbbbbbbbbbbbb/);
  assert.doesNotMatch(
    second,
    /nonceaaaaaaaaaaaaaaaaaaaaaaaaaaa/,
    'the second response carried the first response’s nonce',
  );
});

/**
 * A cache with a clock a test can move.
 *
 * The real configuration is a one-second window, and a window is the thing most
 * worth testing — with `revalidateAfterMs: 0` every lookup bypasses the cache
 * and the sweep that decides the generation never runs, so a test written that
 * way would pass against a cache that never invalidated anything. Driving the
 * clock exercises the path production actually takes, without a `sleep`.
 */
function clockedCache(windowMs = 1_000) {
  const clock = { at: 1_000_000 };
  const cache = new ThemeFileCache({ revalidateAfterMs: windowMs, now: () => clock.at });
  return { cache, advance: (ms) => (clock.at += ms) };
}

test('editing a theme file on disk still changes what renders', async (t) => {
  /**
   * The regression this whole design exists to avoid.
   *
   * A theme in a development directory is edited in place, and nothing
   * publishes, bumps or announces anything — it worked before only because
   * nothing cached. With a cache, it works because the source re-`stat`s what
   * it holds, retires what moved and advances a generation, and the engine pool
   * keys its compiled templates on that generation.
   */
  const root = await themeDirectory({ 'layout/theme.liquid': 'before' });
  t.after(() => rm(root, { recursive: true, force: true }));

  clearThemeEngines();
  const { cache, advance } = clockedCache();

  const render = async () => {
    const source = new FilesystemThemeSource(root, { cache });
    const engine = createThemeEngine(defaultContext(), { source });
    return engine.renderFile('layout/theme.liquid', {});
  };

  assert.equal(await render(), 'before');
  assert.equal(await render(), 'before', 'a second unchanged render should agree with the first');
  assert.equal(themeEngineStats().built, 1, 'two unchanged renders should share one engine');

  await writeFile(join(root, 'layout', 'theme.liquid'), 'after!', 'utf8');

  // Inside the window the old bytes are still served, deliberately and
  // documented — this states the staleness the design admits rather than
  // leaving it to be discovered.
  assert.equal(await render(), 'before', 'the window is not being honoured at all');

  advance(1_500);

  assert.equal(
    await render(),
    'after!',
    'the edit did not propagate — a cached compiled template outlived its source',
  );
  assert.equal(
    themeEngineStats().built,
    2,
    'the edit did not retire the engine that had compiled the old file',
  );
});

test('a template added to a theme directory is found', async (t) => {
  /**
   * The listing half of the same question. A file's contents changing and a
   * file APPEARING are different events — a directory's own mtime moves for the
   * second and not the first — so the sweep checks both, and this is the second.
   */
  const root = await themeDirectory({ 'templates/index.liquid': 'home' });
  t.after(() => rm(root, { recursive: true, force: true }));

  const { cache, advance } = clockedCache();

  /**
   * `reuseKey` first, because that is the order the render path uses: the
   * engine is chosen from a source that has already brought itself up to date,
   * and it is that call which arms the window and runs the sweep.
   */
  const manifestNow = async () => {
    const source = new FilesystemThemeSource(root, { cache });
    await source.reuseKey();
    return [...(await source.manifest())];
  };

  assert.deepEqual(await manifestNow(), ['templates/index.liquid']);

  await writeFile(join(root, 'templates', 'product.liquid'), 'product', 'utf8');
  advance(1_500);

  assert.deepEqual(
    (await manifestNow()).sort(),
    ['templates/index.liquid', 'templates/product.liquid'],
    'a template added to the theme was not noticed',
  );
});

test('a published version is not re-read, because it cannot change', async (t) => {
  /**
   * The counterpart, and the reason `immutable` is a constructor option rather
   * than something inferred. A `v_` directory is content-addressed and
   * publishing writes a new one, so re-`stat`ing it would be work with no
   * question behind it. Rewriting one is not a thing the platform does — this
   * case does it anyway, to show that the cache is genuinely trusting the
   * promise rather than quietly revalidating.
   */
  const root = await themeDirectory({ 'layout/theme.liquid': 'published' });
  t.after(() => rm(root, { recursive: true, force: true }));

  const cache = new ThemeFileCache({ revalidateAfterMs: 0 });
  const source = new FilesystemThemeSource(root, { immutable: true, cache });

  assert.equal(await source.read('layout/theme.liquid'), 'published');

  await writeFile(join(root, 'layout', 'theme.liquid'), 'rewritten', 'utf8');

  assert.equal(
    await source.read('layout/theme.liquid'),
    'published',
    'an immutable source revalidated — the promise it is given is not being used',
  );
  assert.equal(await source.reuseKey(), `fs:${root}:immutable`);
});

test('the theme cache still refuses a path that escapes the theme', async (t) => {
  /**
   * Confinement is the property a cache is most likely to quietly drop, because
   * a cache sits exactly where the check used to be. The negative answers are
   * cached too, so this asks twice: once cold, once warm.
   */
  const root = await themeDirectory({ 'layout/theme.liquid': 'hello' });
  t.after(() => rm(root, { recursive: true, force: true }));

  const cache = new ThemeFileCache();
  const source = new FilesystemThemeSource(root, { cache });

  for (const attempt of ['../../etc/passwd', 'layout/../../etc/passwd', '/etc/passwd', '.env']) {
    assert.equal(await source.read(attempt), null, `${attempt} was readable`);
    assert.equal(await source.read(attempt), null, `${attempt} was readable on the second ask`);
    assert.equal(await source.exists(attempt), false, `${attempt} reported as existing`);
  }
});
