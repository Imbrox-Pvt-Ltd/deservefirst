/**
 * Web · tests/mount.mjs
 * Mounts a real screen with real React, so what it keeps and loses can be tested.
 *
 * Everything under apps/web is the shipped source: components, actions, API
 * client. Stood in for are the UI kit (a component that records its props),
 * Next's hooks, and `fetch`. There is no browser here, so the document below is
 * only as much of one as React needs to put elements in.
 * Layer: web/tests.
 */

import { readFileSync } from 'node:fs';
import Module, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

// --- a document ----------------------------------------------------------------

class Emitter {
  #heard = [];
  addEventListener(type, run, options) {
    this.#heard.push({ type, run, capture: options === true || options?.capture === true });
  }
  removeEventListener(type, run, options) {
    const capture = options === true || options?.capture === true;
    this.#heard = this.#heard.filter((l) => !(l.type === type && l.run === run && l.capture === capture));
  }
  /** Capturing listeners first, and `stopImmediatePropagation` obeyed. */
  emit(type, event = {}) {
    let stopped = false;
    const sent = {
      type,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() { stopped = true; },
      ...event,
    };
    for (const listener of [...this.#heard].sort((a, b) => Number(b.capture) - Number(a.capture))) {
      if (listener.type === type && !stopped) listener.run(sent);
    }
    return { event: sent, stopped };
  }
}

class Node extends Emitter {
  constructor(nodeType, nodeName) {
    super();
    Object.assign(this, { nodeType, nodeName, tagName: nodeName, childNodes: [], parentNode: null, style: {} });
    this.namespaceURI = 'http://www.w3.org/1999/xhtml';
  }
  get ownerDocument() { return document; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get nextSibling() {
    const beside = this.parentNode?.childNodes ?? [];
    return beside[beside.indexOf(this) + 1] ?? null;
  }
  insertBefore(child, before) {
    child.parentNode?.removeChild(child);
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    this.childNodes.splice(at, 0, child);
    child.parentNode = this;
    return child;
  }
  appendChild(child) { return this.insertBefore(child, null); }
  removeChild(child) {
    this.childNodes = this.childNodes.filter((node) => node !== child);
    child.parentNode = null;
    return child;
  }
  focus() { document.activeElement = this; }
  /** The kit is stood in for, so there is no control in here to find. */
  querySelector() { return null; }
  querySelectorAll() { return []; }
  setAttribute(name, value) { if (name === 'id') this.id = value; }
  getElementById(id) {
    return this.id === id ? this : this.childNodes.reduce((found, node) => found ?? node.getElementById(id), null);
  }
  removeAttribute() {}
  get textContent() { return this.nodeValue ?? this.childNodes.map((node) => node.textContent).join(''); }
  set textContent(text) {
    this.childNodes = [];
    if (text) this.appendChild(document.createTextNode(text));
  }
}

const document = new Node(9, '#document');
document.createElement = (name) => new Node(1, name.toUpperCase());
document.createElementNS = (_, name) => new Node(1, name);
document.createTextNode = (data) => Object.assign(new Node(3, '#text'), { nodeValue: data });
document.documentElement = document.appendChild(new Node(1, 'HTML'));
document.cookie = '';
document.body = document.documentElement.appendChild(new Node(1, 'BODY'));
document.activeElement = document.body;

export const window = Object.assign(new Emitter(), {
  document,
  HTMLIFrameElement: class {},
  location: { reload() {} },
  history: { state: null, go() {}, pushState() {}, replaceState() {} },
  getSelection: () => null,
  matchMedia: () => ({ matches: false }),
});
document.defaultView = window;
Object.assign(globalThis, { window, document, IS_REACT_ACT_ENVIRONMENT: true });

// --- stand-ins -------------------------------------------------------------------

const React = require('react');
const mounted = new Set();

function recorder(name) {
  function Recorded(props) {
    const entry = React.useRef(null);
    entry.current ??= { name };
    entry.current.props = props;
    React.useLayoutEffect(() => {
      const here = entry.current;
      mounted.add(here);
      return () => void mounted.delete(here);
    }, []);
    // A closed dialog has nothing in it to find.
    if (props.open === false) return null;
    // What stands beside a page is read after it.
    if (name === 'Page' && props.aside) return React.createElement(React.Fragment, null, props.children, props.aside);
    // A card's title and actions stand above it, where a person reads them too.
    return name === 'Card' && (props.title || props.actions)
      ? React.createElement(React.Fragment, null, props.title, props.actions, props.children)
      : (props.children ?? null);
  }
  return Recorded;
}

// A name with what it is about reads as in English: labels are found by it.
const say = (key, params) => key === 'kit.about' ? `${params.name}: ${params.value}` : (params && Object.keys(params).length > 0 ? `${key} ${JSON.stringify(params)}` : key);
/** What was said to have worked, newest last. */
export const toasts = [];
const kit = {
  toast: (words) => void toasts.push(words),
  useTranslate: () => say,
  useLocale: () => 'fr-CA',
  createTranslator: () => say,
  useOwnViews: () => ({ actionsFor: () => [], dialog: null }),
  useAction: (run) => ({ pending: false, run }),
  // Not a component: a stand-in with hooks in it must not run inside a memo.
  composeNavigation: () => [],
  themeMeta: { platformName: 'Platform' },
  color: (token) => token,
  appLink: (href, follow) => ({ href, onClick: follow }),
  isIconName: () => true,
  Layout: Object.assign(recorder('Layout'), { Section: recorder('Section') }),
  IndexTable: Object.assign(recorder('IndexTable'), { Row: recorder('Row'), Cell: recorder('Cell') }),
};

export const navigations = [];
/** What follows the question mark in the address. */
export const address = { search: '' };
const router = Object.fromEntries(
  ['push', 'replace', 'refresh'].map((name) => [name, (to) => void navigations.push(to ? `${name} ${to}` : name)]),
);

const standIns = {
  '@deservefirst/ui': new Proxy(kit, { get: (kept, name) => (kept[name] ??= recorder(String(name))) }),
  'next/navigation': {
    useRouter: () => router,
    useParams: () => ({ handle: 'shop' }),
    usePathname: () => '/store/shop/here',
    useSearchParams: () => new URLSearchParams(address.search),
    notFound() { throw new Error('notFound'); },
    redirect(to) { throw Object.assign(new Error('NEXT_REDIRECT'), { redirectTo: to }); },
    RedirectType: { push: 'push', replace: 'replace' },
  },
  'next/cache': { revalidatePath: (path) => void navigations.push(`revalidate ${path}`) },
  'next/headers': {
    cookies: async () => ({ get: () => undefined, set: (name, value) => void (value === '' && navigations.push(`forget ${name}`)), delete: (name) => void navigations.push(`forget ${name}`) }),
    headers: async () => new Headers({ 'accept-language': 'fr-CA' }),
  },
  'next/link': { __esModule: true, default: recorder('Link') },
};

const load = Module._load;
/** Set while a part of the kit is loaded by itself, with stand-ins for its neighbours. */
let alone = false;
const besideKit = (request, parent) =>
  alone && parent?.filename?.includes('/packages/ui/src/') && /^\.\.?\/(?!.*system\/)/.test(request);
Module._load = (request, parent, ...rest) =>
  standIns[request] ??
  (besideKit(request, parent) ? standIns['@deservefirst/ui'] : load(request, parent, ...rest));
for (const extension of ['.ts', '.tsx']) {
  Module._extensions[extension] = (module, filename) => {
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    module._compile(outputText, filename);
  };
}

// What a list makes of its address is no drawing, so it is the kit's own.
for (const part of ['use-list-state', 'last-asked', 'list-sort', 'column-visibility']) {
  Object.assign(kit, require(`../../../packages/ui/src/templates/${part}.ts`));
}

/** A shipped module, by its path under apps/web. */
export const source = (path, options = {}) => {
  alone = options.alone === true;
  try {
    return require(`../${path}`);
  } finally {
    alone = false;
  }
};

// --- the API ---------------------------------------------------------------------

/** What the API is asked, in order: `{ method, path, body }`. */
export const asked = [];

/** `answer` returns the data, or throws `refuse(...)`, or throws as `fetch` would. */
export function api(answer) {
  asked.length = 0;
  navigations.length = 0;
  globalThis.fetch = async (url, init = {}) => {
    // This origin's own route for long texts, which asks the API in its turn.
    const own = /^\/store\/([^/]+)\/save$/.exec(String(url));
    if (own) {
      const { POST } = source('app/store/[handle]/save/route.ts');
      return POST(new Request(`http://admin.test${url}`, init), { params: Promise.resolve({ handle: own[1] }) });
    }
    const { pathname, search } = new URL(url);
    const call = {
      method: init.method ?? 'GET',
      path: pathname.replace(/^\/[\d-]+/, '') + search,
      body: init.body ? JSON.parse(init.body) : undefined,
    };
    asked.push(call);
    try {
      return Response.json({ data: await answer(call), errors: [], meta: {} });
    } catch (error) {
      if (!error.refused) throw error;
      return Response.json({ data: null, errors: [error.refused], meta: {} }, error);
    }
  };
}

export const refuse = (status, refused = {}, headers = {}) =>
  Object.assign(new Error('refused'), { status, headers, refused: { code: 'x', detail: 'x', ...refused } });

export const tooMany = (retryAfter = '60') =>
  refuse(429, { code: 'rate_limited', reason: 'error.rateLimited', params: { seconds: 1 } }, { 'retry-after': retryAfter });

// --- the screen ------------------------------------------------------------------

const { createRoot } = require('react-dom/client');

export async function mount(element) {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  await React.act(async () => root.render(element));
  return () => React.act(async () => root.unmount());
}

export const element = React.createElement;

export const all = (name, matches = () => true) =>
  [...mounted].filter((entry) => entry.name === name && matches(entry.props)).map((entry) => entry.props);

/** What a button is called, also when it is an icon alone. */
export const called = (words) => ({ children, accessibilityLabel }) => (children ?? accessibilityLabel) === words;

export function one(name, matches) {
  const found = all(name, matches);
  if (found.length !== 1) throw new Error(`${found.length} of ${name}, wanted one`);
  return found[0];
}

/** What a plain element here was given, read where React keeps it. */
export function given(matches) {
  const below = (node) => node.childNodes.flatMap((child) => [child, ...below(child)]);
  return below(document.body).map((node) => node[Object.keys(node).find((key) => key.startsWith('__reactProps'))]).find((props) => props && matches(props));
}

/** Moves a row with the arrow keys of its handle. `label` is all of what the handle says. */
export const arrow = (label, key) =>
  act(() => given((props) => props['aria-label'] === label).onKeyDown({ key, preventDefault() {} }));

/** Does something as a person would, and waits for everything it sets off. */
export const act = (run) =>
  React.act(async () => {
    await run();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

export const text = () => document.body.textContent;
