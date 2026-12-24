/**
 * Storefront · tests/broken-theme.test.mjs
 * A theme with a mistake in one file: what an upload, a publish, the editor's
 * preview and a visitor are told of it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryDraftStore, PublishService, ThemeInstallService, themeProblems } from '../../../dist/storefront/application/index.js';
import { PublishError, readThemeProblem, resolveCompatMap } from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const compat = resolveCompatMap({ filters: {}, objects: {}, tags: {} }, 'deservefirst');
const UNCLOSED = '<p>Hello</p>\n{% if x %}<h1>';
const page = (...types) => JSON.stringify({
  sections: Object.fromEntries(types.map((type) => [type, { type }])), order: types,
});
const GOOD = {
  'layout/theme.liquid': '<html><body>{{ content_for_layout }}</body></html>',
  'sections/hero.liquid': '<h1>Hi</h1>',
  'sections/words.liquid': '<p>Words</p>',
  'templates/index.json': page('hero', 'words'),
};
const inTheme = (files) => Object.entries(files).map(([path, contents]) => ({ path, contents }));
const problems = (files) => themeProblems(inTheme(files)).map(({ file, line, kind, key }) => [file, line, kind, key]);

test('each file is named with its line and its reason, whether a page uses it or not', () => {
  assert.deepEqual(problems(GOOD), []);
  assert.deepEqual(problems({
    'sections/hero.liquid': UNCLOSED,
    'snippets/a.liquid': '\n\n{% endfor %}',
    'snippets/b.liquid': '{{ x | sparkle }}',
    'snippets/c.liquid': '{% sparkle %}',
    'snippets/d.liquid': '{% assign %}',
    'snippets/e.liquid': '{% form "contact" %}',
    'templates/page.json': '{\n  "sections": {}\n  "order": []\n}',
    'assets/other.liquid': '{% if',
    'assets/theme.json': '{',
  }), [
    ['sections/hero.liquid', 2, 'syntax', 'themes.problem.notClosed'],
    ['snippets/a.liquid', 3, 'syntax', 'themes.problem.stray'],
    ['snippets/b.liquid', 1, 'unsupported', 'themes.problem.unknownFilter'],
    ['snippets/c.liquid', 1, 'unsupported', 'themes.problem.unknownTag'],
    ['snippets/d.liquid', 1, 'syntax', 'themes.problem.unreadable'],
    ['snippets/e.liquid', 1, 'syntax', 'themes.problem.notClosed'],
    ['templates/page.json', 3, 'syntax', 'themes.problem.json'],
  ]);
});

test('a snippet that is not in the theme is named where it is asked for, when its name is written out', () => {
  assert.deepEqual(problems({
    ...GOOD,
    'snippets/card.liquid': 'card',
    'snippets/there.liquid': "{% render 'card' %}{% render 'snippets/card' %}{% include 'card.liquid' %}{% render name %}{% include 'card-{{ kind }}' %}",
    'snippets/quiet.liquid': "{% comment %}{% render 'gone' %}{% endcomment %}{% raw %}{% render 'gone' %}{% endraw %}{{ \"{% render 'gone' %}\" }}",
    'sections/deep.liquid': "{% if a %}\n{% else %}\n{% for b in c %}{% render 'one' %}{% else %}{% render 'one' %}{% endfor %}{% endif %}\n{% case a %}{% when 1 %}{% form 'contact' %}{% include 'two' %}{% endform %}{% endcase %}\n{% liquid\n  assign x = 1\n  render 'three'\n%}",
  }), [
    ['sections/deep.liquid', 3, 'other', 'themes.problem.missingFile'],
    ['sections/deep.liquid', 4, 'other', 'themes.problem.missingFile'],
    ['sections/deep.liquid', 7, 'other', 'themes.problem.missingFile'],
  ]);
});

test('a mistake in a snippet is told as the snippet, not as the section that asked for it', () => {
  const told = readThemeProblem('tag {% if a %} not closed, file:/snippets/card.liquid, line:4, col:1', 'sections/hero.liquid', true);
  assert.deepEqual([told.file, told.line, told.params], ['snippets/card.liquid', 4, { tag: '{% if a %}' }]);
});

const installer = () => new ThemeInstallService({}, {}, compat, () => 'thm');

test('an upload with a broken file is refused by file, line and reason', () => {
  assert.throws(() => installer().check(inTheme({ ...GOOD, 'sections/hero.liquid': UNCLOSED, 'snippets/b.liquid': '{{ x | sparkle }}' })), (error) => {
    assert.equal(error.code, 'will-not-run');
    assert.deepEqual(error.problems, [{
      path: 'sections/hero.liquid:2', reason: '{% if x %} is never closed', suggestion: '', key: 'themes.problem.notClosed', params: { tag: '{% if x %}' },
    }]);
    return true;
  });
});

test('a filter this platform does not have is told and does not stop the upload', () => {
  const warnings = installer().check(inTheme({ ...GOOD, 'snippets/b.liquid': '\n{{ x | sparkle }}' }));
  assert.deepEqual(warnings.map(({ file, line, key, params }) => [file, line, key, params]), [
    ['snippets/b.liquid', 2, 'themes.problem.unknownFilter', { filter: 'sparkle' }],
  ]);
});

test('a missing snippet is told at the upload and does not stop it', () => {
  const warnings = installer().check(inTheme({ ...GOOD, 'sections/hero.liquid': "<h1>Hi</h1>\n{% render 'not-there' %}" }));
  assert.deepEqual(warnings.map(({ file, line, key, params }) => [file, line, key, params]), [
    ['sections/hero.liquid', 2, 'themes.problem.missingFile', { file: 'snippets/not-there.liquid' }],
  ]);
});

/** A draft theme beside a live one, and the publisher that would swap them. */
function publisher(files, { role = 'unpublished', edited = false } = {}) {
  const moved = [];
  const source = new InMemoryThemeSource(files);
  const drafts = new InMemoryDraftStore();
  if (edited) void drafts.write('new', { templatePath: 'templates/index.json', sections: [], layout: 'layout/theme.liquid', wrapper: null, version: 1 });
  const themes = {
    byId: async (id) => ({ id, name: id, role, versionRef: 'v_1' }),
    mainTheme: async () => ({ id: role === 'main' ? 'new' : 'old', name: 'Old', role: 'main', versionRef: 'v_0' }),
    applyRoleChange: async (change) => void moved.push(change),
    history: async () => [],
  };
  const versions = { write: async () => {}, has: async () => false, sourceFor: () => source };
  return { moved, session: { themeId: 'new', source }, service: new PublishService(themes, versions, drafts, async () => {}) };
}

test('a theme with a broken file no page uses goes live only once that was accepted', async () => {
  const files = { ...GOOD, 'sections/unused.liquid': UNCLOSED };
  for (const edited of [false, true]) {
    const { moved, service, session } = publisher(files, { edited });
    const go = (accepted) => (edited ? service.publish(session, accepted) : service.makeLive('new', undefined, accepted));
    await assert.rejects(() => go(), (error) => {
      assert.ok(error instanceof PublishError);
      assert.equal(error.code, 'has_errors');
      assert.deepEqual(error.failures.map(({ template, reason }) => [template, reason]), [['sections/unused.liquid:2', '{% if x %} is never closed']]);
      return true;
    });
    assert.equal(moved.length, 0, 'nothing went live');
    await go(true);
    assert.equal(moved.length, 1);
  }
});

test('a theme whose page asks for a snippet that is not there goes live only once that was accepted', async () => {
  const asks = "{% render 'not-there' %}";
  for (const path of ['sections/hero.liquid', 'templates/page.liquid', 'layout/theme.liquid']) {
    const { moved, service } = publisher({ ...GOOD, [path]: `${GOOD[path] ?? ''}${asks}` });
    await assert.rejects(() => service.makeLive('new'), (error) => {
      assert.equal(error.code, 'has_errors', `${path}: ${error.message}`);
      assert.deepEqual(error.failures.map(({ template, key }) => [template, key]), [[`${path}:1`, 'themes.problem.missingFile']]);
      return true;
    });
    assert.equal(moved.length, 0, 'nothing went live');
    await service.makeLive('new', undefined, true);
    assert.equal(moved.length, 1, path);
  }
});

test('changes to the live theme are saved without asking about a file they do not touch', async () => {
  const { moved, service, session } = publisher({ ...GOOD, 'sections/unused.liquid': UNCLOSED }, { role: 'main', edited: true });
  await service.publish(session);
  assert.equal(moved.length, 1);
});

test('a page that would lose a part is refused by file and line, each once', async () => {
  const files = { ...GOOD, 'sections/hero.liquid': UNCLOSED, 'templates/page.json': page('hero') };
  const { moved, service } = publisher(files);
  await assert.rejects(() => service.makeLive('new', undefined, true), (error) => {
    assert.equal(error.code, 'would_break');
    assert.deepEqual(error.failures.map(({ template }) => template), ['sections/hero.liquid:2']);
    return true;
  });
  assert.equal(moved.length, 0);
});

function site(files) {
  const theme = new InMemoryThemeSource(files);
  const data = {
    shop: async () => ({ id: 's', name: 'S', handle: 's', domain: 'shop.test', currency: 'USD', enabledLocales: ['en'], defaultLocale: 'en' }),
    redirects: async () => [],
  };
  const handler = new StorefrontHandler({ resolve: async () => ({ storeId: 's1', theme, themeVersion: `v${Math.random()}`, data }) }, {
    previewFor: async (_store, query) =>
      query.includes('preview_token')
        ? { themeId: 't', token: 'good', theme, versionRef: 'v', suffix: null, designMode: query.includes('design_mode=1') }
        : null,
  });
  return async (query = '') => String((await handler.handle({ host: 'shop.test', path: '/', query, method: 'GET' })).body);
}
const EDITOR = 'preview_token=good&design_mode=1';

test('the editor shows a notice in place of a broken section, and a visitor sees nothing of it', async () => {
  const get = site({ ...GOOD, 'sections/hero.liquid': UNCLOSED });
  const edited = await get(EDITOR);
  assert.match(edited, /<div data-theme-problem="0" role="note"[^>]*>sections\/hero\.liquid:2: \{% if x %\} is never closed<\/div>[\s\S]*<p>Words<\/p>/);
  assert.match(edited, /"problems":\[\{"file":"sections\/hero\.liquid","line":2,/);
  for (const query of ['', 'preview_token=good']) {
    const seen = await get(query);
    assert.match(seen, /<p>Words<\/p>/);
    assert.doesNotMatch(seen, /data-theme-problem="|hero\.liquid|never closed/, `${query} shows a visitor the mistake`);
  }
});

test('a broken header and a broken layout are marked apart, and the page still answers', async () => {
  const files = {
    ...GOOD,
    'layout/theme.liquid': "<html><body>{% sections 'top' %}{{ content_for_layout }}</body></html>",
    'sections/top.json': page('bar'), 'sections/bar.liquid': '{% for %}', 'sections/hero.liquid': UNCLOSED,
  };
  const both = await site(files)(EDITOR);
  assert.match(both, /data-theme-problem="1"[^>]*>sections\/bar[\s\S]*data-theme-problem="0"[^>]*>sections\/hero/);
  const layout = await site({ ...GOOD, 'layout/theme.liquid': '<html><body>{% if x %}' })(EDITOR);
  assert.match(layout, /data-theme-problem="0"[^>]*>layout\/theme\.liquid:1/);
  assert.match(layout, /<script[^>]*data-theme-preview>/, 'the editor is told');
});

test('a mistake cannot put markup into the editor', async () => {
  const edited = await site({ ...GOOD, 'sections/hero.liquid': '{% if "</script><img src=x onerror=x()>" %}' })(EDITOR);
  assert.doesNotMatch(edited, /<img src=x/);
});

test('the page reports again when the editor asks, and puts the editor’s words in place', async () => {
  const html = await site({ ...GOOD, 'sections/hero.liquid': UNCLOSED })(EDITOR);
  const script = /<script[^>]*data-theme-preview>([\s\S]*?)<\/script>/.exec(html)[1];
  const place = { dataset: { themeProblem: '0' }, textContent: '' };
  const heard = [];
  const listeners = {};
  const on = (name, listener) => void (listeners[name] = listener);
  const parent = { postMessage: (message) => void heard.push(message) };
  const window = { parent, addEventListener: on, scrollY: 0, scrollTo() {} };
  const document = { addEventListener: on, querySelectorAll: () => [place], getElementById: () => null, createElement: () => ({ style: {}, setAttribute() {} }), body: { append() {} } };
  new Function('window', 'document', 'location', 'sessionStorage', script)(window, document, { pathname: '/' }, { getItem: () => null, setItem() {} });
  assert.equal(heard.length, 1);
  const say = (data, source = parent) => listeners.message({ source, data: { source: 'theme-editor', ...data } });
  say({ type: 'ask' }, {});
  assert.equal(heard.length, 1, 'only the page around it is answered');
  say({ type: 'ask' });
  assert.deepEqual(heard[1], heard[0]);
  assert.equal(heard[1].problems[0].line, 2);
  say({ notices: ['Cette partie ne peut pas s’afficher.'] });
  assert.equal(place.textContent, 'Cette partie ne peut pas s’afficher.');
});
