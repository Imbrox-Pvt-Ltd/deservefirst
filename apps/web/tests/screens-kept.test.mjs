/**
 * Web · tests/screens-kept.test.mjs
 * No screen somebody types in is replaced because the API gave no answer.
 *
 * Reads the source of every page and layout. A page that leads to a text field
 * is wrapped in keepOpen, or hands the form and every failure to KeepScreen by
 * itself and asks nothing that can throw outside a `try`. Otherwise one read
 * without an answer takes the form away, and the typed text with it.
 * Then a few of them are drawn, with an API that is busy or gone.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, normalize } from 'node:path';
import { afterEach, test } from 'node:test';

import { act, all, api, element, mount, navigations, one, refuse, source } from './mount.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const WEB = new URL('..', import.meta.url).pathname;
const FIELD = /<(TextField|TextArea|textarea|input|CodeEditor|NumberField|DateField|Autocomplete|RichText\w*|Combobox\w*)\b/;
/** One field under a list or a frame of its own; every index has it, and it holds a search. */
const SEARCH_ONLY = new Set(['components/EntityList.tsx']);
/** Steps of signing in: another step in their place would be the wrong one. */
const SIGNING_IN = new Set(['app/lookup/page.tsx', 'app/signup/page.tsx', 'app/invitation/page.tsx', 'app/verify-email/page.tsx']);
/** These answer whatever happens to the API. */
const NEVER_THROWS = /^(params|searchParams|readSession|readerLocale|headers|cookies|moduleAccess|unreadMessages|waitingComments|signedInPerson|moduleIsOff|newStoreModules|previewReset|listModuleHistory|listModuleStores|isOpening|alternateTemplates|customFields|allBlogs|staffAuthors|usedTags)\b/;
/** These throw only when the session could not be read, so not after that was seen to. */
const AFTER_SESSION = /^(currentSession|contentRights|storeClock)\b/;
/** An answer, and no failure: what was open is rightly replaced. */
const ANSWER = /^<(ErrorState|SectionNotAvailable|StoreSuspended|StoreNotOpened|OrganizationRefused)\b(?![\s\S]*(\brefusal\(|\berror=))/;

const read = (file) => readFileSync(join(WEB, file), 'utf8');

function imports(file) {
  return [...read(file).matchAll(/from '(\.[^']+)'/g)].flatMap(([, path]) => {
    const base = normalize(join(dirname(file), path));
    return ['.tsx', '.ts', '/index.ts', '/index.tsx'].map((end) => base + end).filter((name) => existsSync(join(WEB, name))).slice(0, 1);
  });
}

function typedIn(file, seen = new Set()) {
  if (seen.has(file) || SEARCH_ONLY.has(file) || file.startsWith('app/actions/')) return false;
  seen.add(file);
  return (file.endsWith('.tsx') && FIELD.test(read(file))) || imports(file).some((next) => typedIn(next, seen));
}

/** What takes the form away in one page or layout. */
function losses(file, code = read(file)) {
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const exported = tree.statements.find(ts.isExportAssignment)?.expression;
  // The door of the page: it lets the page through, or stands in its place with an answer.
  const gated = exported && ts.isCallExpression(exported) && exported.expression.getText(tree) === 'adminScreen';
  const inner = gated ? exported.arguments[1] : exported;
  const wrapped = gated && ts.isFunctionLike(inner) ? undefined : inner;
  const main = wrapped
    ? ts.isCallExpression(wrapped) && wrapped.expression.getText(tree) === 'keepOpen' && wrapped.arguments[0]
    : gated ? inner : tree.statements.find((node) =>
        ts.isFunctionDeclaration(node) && node.modifiers?.some((one) => one.kind === ts.SyntaxKind.DefaultKeyword));
  if (!main) return ['is not a function, and not one in keepOpen'];
  const bare = (node) => (ts.isParenthesizedExpression(node) ? bare(node.expression) : node);
  const seen = /read\.kind === 'failed'/.test(code);
  /** `.catch(…)`, or `.then(…, …)`, that does not throw again. */
  const caught = (call) => ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression)
    && (call.expression.name.text === 'catch' || (call.expression.name.text === 'then' && call.arguments.length === 2))
    && !/\bthrow\b/.test(call.arguments[call.arguments.length - 1].getText(tree));
  const safe = (node) => {
    const one = bare(node);
    if (ts.isConditionalExpression(one)) return safe(one.whenTrue) && safe(one.whenFalse);
    if (ts.isCallExpression(one) && one.expression.getText(tree) === 'Promise.all' && ts.isArrayLiteralExpression(one.arguments[0])) {
      return one.arguments[0].elements.every(safe);
    }
    const asked = one.getText(tree);
    return !/\(/.test(asked) || NEVER_THROWS.test(asked) || (seen && AFTER_SESSION.test(asked)) || caught(one);
  };
  const returned = [];
  const thrown = [];
  const look = (node, guarded, failed = false) => {
    if (node !== main && ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression) returned.push({ text: bare(node.expression).getText(tree), failed });
    if (ts.isAwaitExpression(node) && !guarded) {
      if (!safe(node.expression)) thrown.push(bare(node.expression).getText(tree).split('\n')[0]);
    }
    if (ts.isTryStatement(node)) {
      look(node.tryBlock, guarded || Boolean(node.catchClause), failed);
      if (node.catchClause) look(node.catchClause, guarded, true);
      if (node.finallyBlock) look(node.finallyBlock, guarded, failed);
      return;
    }
    ts.forEachChild(node, (child) => look(child, guarded, failed));
  };
  look(main, false);
  if (wrapped) {
    // The wrapper sees to the rest, if it is told that this is a failure.
    return returned.filter(({ text, failed }) => failed && !/^<StoreNotFound|\brefusal\(|\berror=/.test(text))
      .map(({ text }) => `returns ${text.split('\n')[0]} without saying what failed`);
  }
  // One screen that no failure can replace needs nothing.
  const screens = returned.filter((one) => one.failed || !ANSWER.test(one.text)).map((one) => one.text);
  const bareReturns = screens.length > 1 ? screens.filter((one) => !one.startsWith('<KeepScreen')) : [];
  return [
    ...bareReturns.map((one) => `returns ${one.split('\n')[0]} without KeepScreen`),
    ...thrown.map((one) => `asks ${one} outside a try`),
  ];
}

const files = readdirSync(join(WEB, 'app'), { recursive: true }).map((file) => join('app', file));

test('a page with a text field keeps it when the API gives no answer', () => {
  const pages = files.filter((file) => file.endsWith('/page.tsx') && !SIGNING_IN.has(file) && typedIn(file));
  assert.ok(pages.length > 50, `the walk still finds the forms (${pages.length})`);
  for (const known of ['settings/custom_data/metaobjects/[type]', 'settings/custom_data/metaobjects/create', 'content/metaobjects/entries/[type]/[id]', 'settings/[[...section]]', 'themes/[id]/editor']) {
    assert.ok(pages.includes(`app/store/[handle]/${known}/page.tsx`), known);
  }
  assert.deepEqual(Object.fromEntries(pages.map((file) => [file, losses(file)]).filter(([, wrong]) => wrong.length)), {});
});

test('a frame around the pages keeps them too', () => {
  const frames = files.filter((file) => file.endsWith('/layout.tsx'));
  assert.deepEqual(Object.fromEntries(frames.map((file) => [file, losses(file)]).filter(([, wrong]) => wrong.length)), {});
});

test('the reader sees both ways to lose a form', () => {
  const page = (body) => losses('x.tsx', `export default async function X({ params }) { const { id } = await params; ${body} }`);
  assert.equal(page('const s = await currentSession(); return <Form s={s} />;').length, 1);
  assert.equal(page('try { return <Form s={await currentSession()} />; } catch (error) { return <ErrorState />; }').length, 2);
  const wrap = (body) => losses('x.tsx', `export default keepOpen(async function X() { ${body} });`);
  assert.deepEqual(wrap('const s = await currentSession(); return <Form s={s} />;'), []);
  assert.equal(wrap('try { return <Form />; } catch (error) { return <ErrorState message={error.message} />; }').length, 1);
  assert.deepEqual(page('try { const s = await currentSession(); return <KeepScreen screen={<Form s={s} />} />; } catch (error) { return <KeepScreen instead={<ErrorState />} />; }'), []);
});

const { KeepScreen } = source('components/KeepScreen.tsx');
const SESSION = {
  userId: 'u1', storeId: 's1', locale: 'en',
  permissions: ['content.manage', 'content.publish', 'content.definitions.manage', 'content.types.manage', 'store.settings.read', 'store.settings.manage', 'platform.users.manage', 'store.staff.read', 'organization.users.read'],
  stores: [{ id: 's1', handle: 'shop', name: 'Shop', timeZone: 'Asia/Kolkata', status: 'active' }],
};
const busy = () => refuse(503, { code: 'internal_error', reason: 'error.busy', params: { seconds: 3 } });
const often = () => refuse(429, { code: 'rate_limited', reason: 'error.rateLimited', params: { seconds: 1 } });
const gone = () => new TypeError('fetch failed');
let leave = async () => {};
afterEach(() => leave());
const asks = (extra = {}) => ({
  params: Promise.resolve({ handle: 'shop', id: 'r1', entryId: 'e1', ...extra }),
  searchParams: Promise.resolve({}),
});

for (const [path, params] of [
  ['store/[handle]/settings/custom_data/metaobjects/create'],
  ['store/[handle]/settings/custom_data/metaobjects/[type]'],
  ['store/[handle]/content/metaobjects/entries/[type]'],
  ['store/[handle]/content/metaobjects/entries/[type]/new'],
  ['store/[handle]/content/metaobjects/entries/[type]/[id]'],
  ['store/[handle]/content/metaobjects/entries/[type]/import'],
  ['store/[handle]/settings/[[...section]]', { section: ['policies'] }],
  ['store/[handle]/themes/[id]/editor'],
  ['store/[handle]/online_store/preferences'],
  ['store/[handle]/redirects'],
  ['platform/users'],
  ['account'],
]) {
  test(`${path}: no answer keeps what is open`, async (t) => {
    t.mock.method(console, 'error', () => {});
    for (const make of [busy, often, gone]) {
      api(() => { throw make(); });
      const drawn = await source(`app/${path}/page.tsx`).default(asks(params));
      assert.equal(drawn.type, KeepScreen);
      assert.equal(drawn.props.screen, undefined);
      assert.ok(!drawn.props.refused);
      assert.ok(drawn.props.instead, 'and a first visit is told');
    }
  });
}

test('an answer is never hidden behind the old screen', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { keepOpen } = source('lib/keep-open.tsx');
  const { ErrorState } = source('components/ErrorState.tsx');
  const { SectionNotAvailable } = source('components/SectionNotAvailable.tsx');
  const { refusal } = source('lib/api.ts');
  const drawn = (page) => keepOpen(async () => page())({});
  const failed = (error) => element(ErrorState, { pageTitle: 'a', title: 'b', ...refusal(error) });
  for (const status of [401, 403, 404, 410, 422]) {
    assert.ok((await drawn(() => failed(refuse(status)))).props.screen, `${status} takes its place`);
  }
  assert.ok((await drawn(() => element(SectionNotAvailable, { titleKey: 'a' }))).props.screen);
  for (const make of [busy, often, gone]) assert.equal((await drawn(() => failed(make()))).props.screen, undefined);
  // Sent elsewhere, not found, and a mistake of ours all go on to whoever handles them.
  for (const thrown of [
    Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/lookup;307;' }),
    Object.assign(new Error('not found'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }),
    refuse(403),
    new TypeError('x is undefined'),
  ]) {
    await assert.rejects(() => drawn(() => { throw thrown; }), (error) => error === thrown);
  }
});

test('a first visit can ask again, and a refusal does not offer it', async () => {
  const { ErrorState } = source('components/ErrorState.tsx');
  const { refusal } = source('lib/api.ts');
  const failed = (error) => element(ErrorState, { pageTitle: 'a', title: 'b', ...refusal(error) });
  leave = await mount(failed(busy()));
  await act(() => one('Banner').action.onAction());
  assert.equal(navigations.at(-1), 'refresh');
  await leave();
  leave = await mount(failed(refuse(403)));
  assert.equal(one('Banner').action, undefined);
});

for (const [part, section] of [['/content/policies', 'policies'], ['/auth/store-profile', 'general'], ['/auth/organization/users', 'organization-account'], ['/platform/module-access', 'domains']]) {
  test(`settings/${section}: one part without an answer does not replace the section`, async (t) => {
    t.mock.method(console, 'error', () => {});
    let refused = busy;
    api(({ path }) => {
      if (path === '/auth/session') return { ...SESSION, permissions: [...SESSION.permissions, 'store.domains.manage'] };
      if (path === part) throw refused();
      if (path === '/auth/store-profile') throw refuse(403);
      if (path === '/platform/module-access') return [{ id: 'content', available: true, routes: [] }, { id: 'storefront', available: true, routes: [] }];
      return path === '/auth/organization' ? { id: 'o1' } : [];
    });
    const page = () => source('app/store/[handle]/settings/[[...section]]/page.tsx').default(asks({ section: [section] }));
    const drawn = await page();
    assert.equal(drawn.type, KeepScreen);
    assert.equal(drawn.key, section);
    assert.equal(drawn.props.screen, undefined);
    assert.ok(drawn.props.instead);
    if (section !== 'policies' && section !== 'organization-account') return;
    refused = () => refuse(403);
    assert.ok((await page()).props.screen, 'a refusal is drawn');
  });
}

test('a new content type is still there after a drawing that found the API busy', async (t) => {
  t.mock.method(console, 'error', () => {});
  let answer = ({ path }) => (path === '/auth/session' ? SESSION : []);
  api((call) => answer(call));
  const page = () => source('app/store/[handle]/settings/custom_data/metaobjects/create/page.tsx').default(asks());
  let draw;
  function Open({ first }) {
    const [drawn, setDrawn] = React.useState(first);
    draw = (next) => act(() => setDrawn(next));
    return drawn;
  }
  leave = await mount(element(Open, { first: await page() }));
  const name = () => all('TextField')[0];
  await act(() => name().onChange('Recipe'));
  assert.equal(name().value, 'Recipe');
  for (const make of [busy, gone]) {
    answer = () => { throw make(); };
    await draw(await page());
    assert.equal(name().value, 'Recipe');
    assert.equal(one('Banner', ({ title }) => title === 'session.kept.title').tone, 'warning');
  }
  answer = ({ path }) => (path === '/auth/session' ? { ...SESSION, permissions: [] } : []);
  await draw(await page());
  assert.equal(all('TextField').length, 0, 'an answer is not papered over');
});
