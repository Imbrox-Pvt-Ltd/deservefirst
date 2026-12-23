/**
 * Web · tests/early-input.test.mjs
 * What is typed before the app is listening reaches the app; a refill does not.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';

import { source } from './mount.mjs';

const { EARLY_INPUT_SCRIPT } = source('../../packages/ui/src/early-input/early-input-script.ts');
const { replay, settleRefilled } = source('../../packages/ui/src/early-input/replay.ts');

/** A browser field, with React's own copy of the value it last saw. */
class Field {
  #value;
  #checked;
  isConnected = true;
  validity = { badInput: false };
  selectionStart = null;
  options = [];
  heard = [];
  constructor({ tagName = 'INPUT', type = 'text', value = '', checked = false, autocomplete = '' } = {}) {
    Object.assign(this, { tagName, type, defaultValue: value, defaultChecked: checked, autocomplete });
    this.#value = value;
    this.#checked = checked;
    let seen = value;
    const own = Object.getOwnPropertyDescriptor(Field.prototype, 'value');
    this.type_ = (typed) => { own.set.call(this, typed); };
    this.hydrate = () => {
      seen = this.#value;
      Object.defineProperty(this, 'value', {
        configurable: true,
        get: () => own.get.call(this),
        set: (next) => { seen = next; own.set.call(this, next); },
      });
    };
    this.dispatchEvent = (event) => {
      if (event.type === 'input' && seen === this.#value) return;
      seen = this.#value;
      this.heard.push(this.#value);
    };
  }
  get value() { return this.#value; }
  set value(next) { this.#value = next; }
  get checked() { return this.#checked; }
  set checked(next) { this.#checked = next; }
  click() { this.#checked = this.type === 'radio' ? true : !this.#checked; this.heard.push(this.#checked); }
  getAttribute() { return this.autocomplete; }
}

let listeners;
let early;
let onPage;
beforeEach(() => {
  listeners = {};
  onPage = [];
  const { addEventListener } = document;
  document.addEventListener = (type, run) => void (listeners[type] = run);
  document.querySelectorAll = () => onPage;
  new Function(EARLY_INPUT_SCRIPT)();
  document.addEventListener = addEventListener;
  early = window.__dfEarly;
});

/** The page as the server drew it, touched by `touch`, then taken over by the app. */
function page(fields, touch) {
  onPage = fields;
  touch();
  fields.forEach((field) => field.hydrate());
  settleRefilled(early);
  replay(early);
}
const type = (field, value) => { field.type_(value); listeners.input({ target: field }); };

test('text typed early goes through the field\'s own change', () => {
  const [title, handle] = [new Field({ value: 'Before' }), new Field()];
  page([title, handle], () => { type(title, 'After'); type(handle, 'after'); });
  assert.deepEqual([title.heard, handle.heard], [['After'], ['after']]);
});

test('text the app overwrote while starting is put back', () => {
  const area = new Field({ tagName: 'TEXTAREA', type: 'textarea', value: 'Before' });
  onPage = [area];
  type(area, 'After');
  area.type_('Before');
  area.hydrate();
  settleRefilled(early);
  replay(early);
  assert.deepEqual([area.value, area.heard], ['After', ['After']]);
});

test('a box, a radio and a list chosen early are heard once each', () => {
  const [box, radio] = [new Field({ type: 'checkbox', checked: true }), new Field({ type: 'radio' })];
  const list = new Field({ tagName: 'SELECT', type: 'select-one' });
  list.options = [{ value: 'a', defaultSelected: true }, { value: 'b' }];
  list.type_('a');
  page([box, radio, list], () => {
    box.checked = false; listeners.input({ target: box }); listeners.change({ target: box });
    radio.checked = true; listeners.change({ target: radio });
    list.type_('b'); listeners.change({ target: list });
  });
  assert.deepEqual([box.heard, radio.heard, list.heard], [[false], [true], ['b']]);
});

test('a value the browser refilled gives way to the server\'s, except a sign-in', () => {
  const [name, password] = [new Field({ value: 'Newer' }), new Field({ type: 'password', autocomplete: 'current-password' })];
  page([name, password], () => { name.type_('Older'); password.type_('saved'); });
  assert.deepEqual([name.value, name.heard], ['Newer', []]);
  assert.deepEqual([password.value, password.heard], ['saved', ['saved']]);
});

test('a form is held until the app is listening, and only until then', () => {
  let held = 0;
  const event = { preventDefault: () => held++, stopImmediatePropagation() {} };
  listeners.submit(event);
  replay(early);
  listeners.submit(event);
  assert.equal(held, 1);
});

test('it goes ahead of every screen', () => {
  const providers = readFileSync(new URL('../app/providers.tsx', import.meta.url), 'utf8');
  const [first] = /<[A-Z]\w+/.exec(providers.slice(providers.indexOf('<div style={cssVarsFor'))) ?? [];
  assert.equal(first, '<EarlyInput');
});
