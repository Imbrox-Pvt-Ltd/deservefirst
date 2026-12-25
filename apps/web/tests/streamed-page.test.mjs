/**
 * Web · tests/streamed-page.test.mjs
 * A page that arrives after its frame joins the server's HTML; nothing is rebuilt.
 *
 * React issue 37584: an element waiting for its direct child is started again
 * without going back to its place in the HTML, so React reports error #418 and
 * rebuilds the page, losing anything typed. `StreamedContent` keeps the wait off
 * the element. The first tests force the late arrival; the last keeps the shape
 * from coming back.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The build people run, chosen before anything loads React. The development one
// also compares every attribute, which the stand-in document does not hold.
process.env.NODE_ENV = 'production';
const { source } = await import('./mount.mjs');
const require = createRequire(import.meta.url);
const ts = require('typescript');
const { createElement, startTransition } = require('react');
const { renderToString } = require('react-dom/server');
const { hydrateRoot } = require('react-dom/client');

const component = (name) => source(`../../packages/ui/src/components/${name}.tsx`)[name];

const VOID = new Set(['INPUT', 'IMG', 'BR', 'HR']);

/** The server's HTML as elements, with only what hydration reads. */
function parse(html) {
  const root = document.createElement('div');
  let at = root;
  for (const [, comment, close, name, own, words] of html.matchAll(
    /<!--(.*?)-->|<(\/?)([a-z][\w-]*)[^>]*?(\/?)>|([^<]+)/gi,
  )) {
    if (name && close) at = at.parentNode;
    else if (name) {
      const made = at.appendChild(document.createElement(name));
      if (!own && !VOID.has(name.toUpperCase())) at = made;
    } else if (words) at.appendChild(document.createTextNode(words));
    else {
      const node = at.appendChild(document.createTextNode(comment));
      Object.assign(node, { nodeType: 8, nodeName: '#comment', data: comment });
    }
  }
  assert.equal(at, root, 'every element was closed');
  return root;
}

const find = (node, name) =>
  node.nodeName === name ? node : node.childNodes.map((child) => find(child, name)).find(Boolean);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Hydrates with the page still on its way, then lets it arrive. */
async function arriveLate(Frame, props) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  const page = createElement('section', null, 'The page');
  const container = parse(renderToString(createElement(Frame, props, page)));
  const section = find(container, 'SECTION');
  assert.ok(section);

  // What the server's stream holds in place of a page still on its way. This one
  // arrives just after React first looks for it: between two slices of its work.
  const row = Promise.withResolvers();
  let asked = false;
  const late = {
    $$typeof: Symbol.for('react.lazy'),
    _payload: row.promise,
    _init(promise) {
      if (promise.status === 'fulfilled') return promise.value;
      if (!asked) {
        queueMicrotask(() => {
          Object.assign(promise, { status: 'fulfilled', value: page });
          row.resolve(page);
        });
      }
      asked = true;
      throw promise;
    },
  };
  const errors = [];
  let root;
  startTransition(() => {
    root = hydrateRoot(container, createElement(Frame, props, late), {
      onRecoverableError: (error) => errors.push(error.message.split('\n')[0]),
    });
  });
  const live = () => Object.keys(section).some((key) => key.startsWith('__reactProps'));
  for (let tries = 0; tries < 500 && !errors.length && !live(); tries++) await wait(10);
  await wait(50);
  assert.ok(asked, 'the frame waited for its page');
  const kept = find(container, 'SECTION') === section && live();
  root.unmount();
  return { errors, kept };
}

const nothing = () => {};
const shared = {
  brandName: 'Brand', sections: [], pathname: '/x', accountName: 'A',
  onNavigate: nothing, onSearch: nothing, onSignOut: nothing,
};
const frames = {
  AdminFrame: { ...shared, store: { handle: 's', name: 'S' }, stores: [], onSwitchStore: nothing },
  PartnerFrame: {
    ...shared, organisation: { id: 'o', name: 'O' }, organisations: [], onSwitchOrganisation: nothing,
  },
  DeveloperFrame: {
    ...shared, root: '/', organisation: { id: 'o', name: 'O' }, organisations: [], onSwitchOrganisation: nothing,
  },
  AuthShell: { brandName: 'Brand', title: 'auth.title' },
};

for (const [name, props] of Object.entries(frames)) {
  test(`${name} keeps the server's page when its content arrives late`, async () => {
    assert.deepEqual(await arriveLate(component(name), props), { errors: [], kept: true });
  });
}

test('an element that waits for its direct child is still rebuilt by this React', async () => {
  // When this fails, React has the fix and `StreamedContent` can go.
  const bare = ({ children }) => createElement('main', null, children);
  const { errors, kept } = await arriveLate(bare, {});
  assert.equal(errors.length, 1);
  assert.equal(kept, false);
});

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const under = (folder, matches) =>
  readdirSync(join(ROOT, folder), { recursive: true }).filter((file) => matches(basename(file)))
    .map((file) => join(folder, file));

/** Kit parts that draw one element around whatever they are given. */
const DRAWS = /^(?:[a-z].*|Box|Card|BlockStack|InlineStack|Layout(?:\.Section)?|Page|Text)$/;

/** Where `children` sits directly in an element, reading through fragments. */
function unshielded(text) {
  const file = ts.createSourceFile('x.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lines = [];
  const visit = (node) => {
    if (ts.isJsxExpression(node) && /^(?:props\.)?children$/.test(node.expression?.getText() ?? '')) {
      let around = node.parent;
      while (ts.isJsxFragment(around)) around = around.parent;
      if (ts.isJsxElement(around) && DRAWS.test(around.openingElement.tagName.getText())) {
        lines.push(file.getLineAndCharacterOfPosition(node.getStart()).line + 1);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return lines;
}

test('no frame puts streamed content directly in an element (React issue 37584)', () => {
  assert.deepEqual(unshielded('<main><>{children}</></main>'), [1]);
  assert.deepEqual(unshielded('<main><StreamedContent>{children}</StreamedContent></main>'), []);

  const files = [
    ...under('apps/web/app', (name) => /^(?:layout|template|providers)\.tsx$/.test(name)),
    ...under('apps/web/components', (name) => /Shell\.tsx$/.test(name)),
    ...under('packages/ui/src/components', (name) => name.endsWith('.tsx')),
  ];
  assert.ok(files.length > 10);
  assert.deepEqual(
    files.flatMap((file) => unshielded(readFileSync(join(ROOT, file), 'utf8')).map((line) => `${file}:${line}`)),
    [],
    'wrap it in <StreamedContent>',
  );
});

test('no screen asks the browser to name a language or write a date', () => {
  // Each writes them its own way, so the two drawings differ and React rebuilds
  // the page: in Safari, on every load. Ask `useLanguageName` or `useStoreTime`.
  const own = /AccountScreen\.tsx$/; // each language in its own words: the same in every list
  const asking = under('apps/web/components', (name) => name.endsWith('.tsx'))
    .filter((file) => !own.test(file))
    .filter((file) => /Intl\.(?:DisplayNames|DateTimeFormat)/.test(readFileSync(join(ROOT, file), 'utf8')));
  assert.deepEqual(asking, []);
});
