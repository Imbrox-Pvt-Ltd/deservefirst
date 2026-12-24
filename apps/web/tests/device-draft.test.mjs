/**
 * Web · tests/device-draft.test.mjs
 * Unsaved text is still on this device after the tab is gone, and only until it is saved.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { act, all, element, mount, one, source, window } from './mount.mjs';

const { useDeviceDraft, DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider, useLeave } = source('components/platform/UnsavedGuard.tsx');
const drafts = source('lib/device-drafts.ts');

let kept;
let full;
let room;
const size = (but) => [...kept].reduce((sum, [key, value]) => sum + (key === but ? 0 : key.length + value.length), 0);
let locks;
let form;
let leave;
let restored;
let unmount;

const RICH = ['body'];
const tell = (name, value) => ({ label: name, text: String(value ?? '') });
const BASE = { title: 'Saved', body: '<p>Saved</p>' };

function Form({ record = 'r1', base = BASE, now = base, locked }) {
  form = useDeviceDraft({ kind: 'post', record, base, form: now, rich: RICH, locked, tell, onRestore: (fields) => { restored = fields; } });
  leave = useLeave();
  return form.offer;
}
const screen = (props, owner = { person: 'ann', store: 's1' }) =>
  element(UnsavedGuardProvider, null, element(DraftsOf, owner, element(Form, props)));
const open = async (props, owner) => {
  unmount = await mount(screen(props, owner));
  await act(() => {});
};
/** The tab dies: nothing is unmounted, and the browser drops its locks. */
const crash = async () => {
  await new Promise((done) => setTimeout(done, 560));
  const kill = new Map(kept);
  await unmount();
  kept.clear();
  for (const [key, value] of kill) kept.set(key, value);
  locks.clear();
};
const texts = () => [...kept.keys()].filter((key) => key.includes('|'));
const offers = () => all('Banner', (props) => props.title?.startsWith('unsaved.device.title'));
const button = (label) => one('Button', (props) => props.children === label);
const write = async (text) => {
  await open({ now: { ...BASE, body: text } });
  await crash();
};

beforeEach(() => {
  kept = new Map();
  full = false;
  room = Infinity;
  locks = new Set();
  restored = null;
  window.localStorage = {
    get length() { return kept.size; },
    key: (at) => [...kept.keys()][at] ?? null,
    getItem: (key) => kept.get(key) ?? null,
    setItem(key, value) { if (full || size(key) + key.length + value.length > room) throw new Error('QuotaExceededError'); kept.set(key, value); },
    removeItem: (key) => void kept.delete(key),
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
    locks: {
      request: async (name, run) => { locks.add(name); await run(); locks.delete(name); },
      query: async () => ({ held: [...locks].map((name) => ({ name })) }),
    },
  } });
});
afterEach(() => unmount());

test('a tab that dies keeps its text, and only what was changed', async () => {
  await write('<p>Typed</p>');
  assert.equal(kept.size, 1);
  assert.deepEqual(Object.keys(JSON.parse([...kept.values()][0]).fields), ['body']);

  await open({});
  assert.equal(offers().length, 1);
  await act(() => button('unsaved.device.restore').onClick());
  assert.deepEqual(restored, { body: '<p>Typed</p>' });
});

test('nothing goes back by itself', async () => {
  await write('<p>Typed</p>');
  await open({});
  assert.equal(restored, null);
});

test('a field saved since is never put back, only offered to copy', async () => {
  await write('<p>Typed</p>');
  await open({ base: { ...BASE, body: '<p>Newer</p>' } });
  assert.equal(offers()[0].tone, 'warning');
  assert.equal(all('Button', (props) => props.children === 'unsaved.device.restore').length, 0);
  let copied;
  globalThis.ClipboardItem = class { constructor(parts) { this.parts = parts; } };
  navigator.clipboard = { write: async ([item]) => { copied = await item.parts['text/plain'].text(); } };
  await act(() => button('unsaved.device.copy').onClick());
  assert.equal(copied, 'Typed');
});

test('a field typed in since is not covered either', async () => {
  await write('<p>Typed</p>');
  await open({ now: { ...BASE, body: '<p>Typed again</p>' } });
  assert.equal(all('Button', (props) => props.children === 'unsaved.device.restore').length, 0);
});

test('text that did reach the server is not offered', async () => {
  await write('<p>Typed</p>');
  await open({ base: { ...BASE, body: '<p>Typed</p>' } });
  assert.equal(offers().length, 0);
  assert.equal(kept.size, 0);
});

for (const [who, record, owner] of [
  ['another person', 'r1', { person: 'ben', store: 's1' }],
  ['another store', 'r1', { person: 'ann', store: 's2' }],
  ['another record', 'r2', { person: 'ann', store: 's1' }],
]) {
  test(`${who} is not offered it`, async () => {
    await write('<p>Typed</p>');
    await open({ record }, owner);
    assert.equal(offers().length, 0);
    assert.equal(kept.size, 1);
  });
}

test('text another open tab is writing is not offered', async () => {
  await write('<p>Typed</p>');
  locks.add([...kept.keys()][0]);
  await open({});
  assert.equal(offers().length, 0);
});

test('saving, and discarding, deletes it', async () => {
  const saved = { ...BASE, body: '<p>Typed</p>' };
  let turn;
  function Turning() {
    const [props, set] = turnState();
    turn = set;
    return element(Form, props);
  }
  const { useState } = await import('react');
  const turnState = () => useState({ now: saved });
  unmount = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' }, element(Turning))));
  await new Promise((done) => setTimeout(done, 560));
  assert.equal(kept.size, 1);
  await act(() => turn({ base: saved, now: saved }));
  assert.equal(kept.size, 0);
});

test('agreeing to leave without saving deletes it', async () => {
  await open({ now: { ...BASE, body: '<p>Typed</p>' } });
  await new Promise((done) => setTimeout(done, 560));
  assert.equal(kept.size, 1);
  await act(() => leave(() => {}));
  await act(() => one('Modal', (props) => props.title === 'platform.leave.title').primaryAction.onAction());
  assert.equal(kept.size, 0);
  await unmount();
  assert.equal(kept.size, 0, 'and closing the screen does not bring it back');
});

test('leaving at once still keeps it: it is written on the way out', async () => {
  await open({ now: { ...BASE, body: '<p>Quick</p>' } });
  window.emit('pagehide');
  assert.match([...kept.values()].join(), /Quick/);
});

test('signing out deletes everything, and a tab left open does not write it again', async () => {
  await open({ now: { ...BASE, body: '<p>Typed</p>' } });
  await new Promise((done) => setTimeout(done, 560));
  drafts.forgetDrafts();
  assert.equal(texts().length, 0);
  window.emit('pagehide');
  assert.equal(texts().length, 0);
});

test('after a week it is deleted, not offered', async () => {
  await write('<p>Old</p>');
  const [[key, value]] = kept;
  kept.set(key, JSON.stringify({ ...JSON.parse(value), at: new Date(Date.now() - drafts.DRAFT_KEEP_MS).toISOString() }));
  await open({});
  assert.equal(offers().length, 0);
  assert.equal(kept.size, 0);
});

test('a full or missing store costs the safety net, never the form', async () => {
  full = true;
  await write('<p>Typed</p>');
  assert.equal(kept.size, 0);
  delete window.localStorage;
  await open({ now: { ...BASE, body: '<p>Typed</p>' } });
  window.emit('pagehide');
});

test('a post published meanwhile gives its writer the words to copy, not to put back', async () => {
  await write('<p>Typed</p>');
  await open({ locked: true });
  assert.equal(offers().length, 1);
  assert.equal(all('Button', (props) => props.children === 'unsaved.device.restore').length, 0);
  assert.ok(button('unsaved.device.copy'));
  assert.equal(all('Text', (props) => props.children === 'unsaved.device.locked').length, 1);
});

test('in a full store the oldest kept text makes room', async () => {
  const at = (hours) => new Date(Date.now() - hours * 3600e3).toISOString();
  const other = (id, hours) => kept.set(
    drafts.draftPlace({ person: 'ann', store: 's1' }, 'post', id) + '1',
    JSON.stringify({ at: at(hours), fields: { body: { was: 'x', now: 'y'.repeat(400) } } }),
  );
  other('old', 9);
  other('newer', 1);
  room = size() + 100;
  await write('<p>Typed</p>');
  assert.equal(kept.size, 2);
  assert.doesNotMatch([...kept.keys()].join(), /old/);
  assert.match([...kept.values()].join(), /Typed/);
});

test('text too long for the store costs nothing but itself', async () => {
  room = 2000;
  await write(`<p>${'a'.repeat(5000)}</p>`);
  assert.equal(kept.size, 0);
});

test('a tab whose text made room for another writes it again', async () => {
  await open({ now: { ...BASE, body: '<p>Typed</p>' } });
  await new Promise((done) => setTimeout(done, 560));
  kept.clear();
  window.emit('pagehide');
  assert.match([...kept.values()].join(), /Typed/);
});

test('HTML planted in the store is cleaned, and a value of another kind never goes back', async () => {
  const plant = (fields) => {
    kept.clear();
    kept.set(drafts.draftPlace({ person: 'ann', store: 's1' }, 'post', 'r1') + '1', JSON.stringify({ at: new Date().toISOString(), fields }));
  };
  const was = drafts.markOf(BASE.body);
  plant({ body: { was, now: '<p>Hi<img src="x" onerror="alert(1)"><script>alert(2)</script></p>' } });
  await open({});
  await act(() => button('unsaved.device.restore').onClick());
  assert.deepEqual(restored, { body: '<p>Hi<img src="x"></p>' });
  await unmount();

  plant({ title: { was: drafts.markOf(BASE.title), now: ['a', 'list'] }, unknown: { was: '', now: 'x' } });
  await open({});
  assert.equal(all('Button', (props) => props.children === 'unsaved.device.restore').length, 0);
  assert.ok(button('unsaved.device.copy'));
});

test('after /logout the next screen deletes what was kept, and only then', async () => {
  const { ForgetKeptText } = source('components/auth/ForgetKeptText.tsx');
  const jar = Object.getOwnPropertyDescriptor(document, 'cookie');
  let cookie = 'other=1';
  Object.defineProperty(document, 'cookie', { configurable: true, get: () => cookie, set: (line) => { cookie = line.split(';')[0]; } });
  try {
    await write('<p>Ann’s</p>');
    unmount = await mount(element(ForgetKeptText));
    assert.equal(texts().length, 1, 'a session that ended by itself keeps it');
    await unmount();

    cookie = `other=1; ${drafts.SIGNED_OUT_COOKIE}=1`;
    unmount = await mount(element(ForgetKeptText));
    assert.equal(texts().length, 0);
    assert.equal(cookie, `${drafts.SIGNED_OUT_COOKIE}=`, 'said once');
  } finally {
    if (jar) Object.defineProperty(document, 'cookie', jar);
    else delete document.cookie;
  }
});

/* --- the store's own fields ------------------------------------------------ */

const { useKeptForm } = source('components/custom-fields/use-kept-form.ts');
const DEFINITIONS = [
  { namespace: 'custom', key: 'subtitle', type: 'single_line_text' },
  { namespace: 'custom', key: 'story', type: 'rich_text' },
  { namespace: 'custom', key: 'related', type: 'list.page_reference' },
];
const OWN = { data: { definitions: DEFINITIONS, values: {}, entries: [], files: [] } };
const TITLES = ['body'];
const POST = { ...BASE, listing: {}, fields: { 'custom.subtitle': 'Saved' } };
let current;

function OwnForm({ base = POST, now = base }) {
  current = now;
  const { withRestored, ...keep } = useKeptForm(OWN, base, now, TITLES, tell);
  form = useDeviceDraft({
    kind: 'post', record: 'r1', ...keep, onRestore: (fields) => { restored = withRestored(current, fields); },
  });
  return form.offer;
}
const openOwn = async (props) => {
  unmount = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' }, element(OwnForm, props))));
  await act(() => {});
};
const typed = { ...POST, fields: { 'custom.story': '<p>Long</p>', 'custom.related': ['p1', 'p2'] } };

test('own fields are kept one by one, an emptied one too, and go back beside what is there', async () => {
  await openOwn({ now: typed });
  await crash();
  assert.deepEqual(Object.keys(JSON.parse([...kept.values()][0]).fields).sort(),
    ['fields.custom.related', 'fields.custom.story', 'fields.custom.subtitle']);

  await openOwn({});
  await act(() => button('unsaved.device.restore').onClick());
  assert.deepEqual(restored, typed);
});

test('an own field changed elsewhere holds back only itself', async () => {
  await openOwn({ now: typed });
  await crash();
  await openOwn({ base: { ...POST, fields: { 'custom.subtitle': 'Newer' } } });
  await act(() => button('unsaved.device.restore').onClick());
  assert.deepEqual(restored.fields, { ...typed.fields, 'custom.subtitle': 'Newer' });
});

test('saving own fields deletes what was kept, though the form is taken apart on every render', async () => {
  const { useState } = await import('react');
  let turn;
  function Turning() {
    const [props, set] = useState({ now: typed });
    turn = set;
    return element(OwnForm, props);
  }
  unmount = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' }, element(Turning))));
  await new Promise((done) => setTimeout(done, 560));
  assert.equal(kept.size, 1);
  await act(() => form.forget());
  await act(() => turn({ now: typed }));
  await new Promise((done) => setTimeout(done, 560));
  assert.equal(kept.size, 0, 'nothing was typed since, so nothing is written again');
});

test('a reference put back is not called deleted: its name is still to come', async () => {
  const { useFieldData } = source('components/custom-fields/FieldsCard.tsx');
  const given = { definitions: DEFINITIONS, values: {}, entries: [{ id: 'p1', name: 'Known', status: 'published' }], files: [] };
  let own;
  function Fields() {
    own = useFieldData('article', given);
    return null;
  }
  unmount = await mount(element(Fields));
  await act(() => own.putBack({ 'custom.related': ['p1', 'p2'], 'custom.subtitle': 'Text' }));
  assert.deepEqual(own.data.entries.map(({ id, name }) => [id, name]), [['p1', 'Known'], ['p2', 'customField.entry.nameToCome']]);
});
