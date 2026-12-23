/**
 * Web · tests/modal-focus.test.mjs
 * A dialog gives focus back to what opened it, however its caller puts it away.
 *
 * The dialog below keeps the browser's two rules that matter here: closing
 * restores focus, and a dialog that has left the page restores nothing.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, element, mount, source, window } from './mount.mjs';
import React from 'react';

const { Modal } = source('../../packages/ui/src/kit/Modal.tsx');
const { document } = window;

const attached = (node) => node === document || (node !== null && attached(node.parentNode));
const create = document.createElement;
document.createElement = (name) => {
  const node = create(name);
  if (name !== 'dialog') return node;
  let before;
  return Object.assign(node, {
    open: false,
    showModal() {
      before = document.activeElement;
      node.open = true;
      document.activeElement = node;
    },
    close() {
      node.open = false;
      if (attached(node)) document.activeElement = before;
    },
  });
};

for (const [name, closed] of [
  ['passing open={false}', (props) => element(Modal, { ...props, open: false })],
  ['no longer rendering it', () => null],
]) {
  test(`focus returns to the opener when the caller closes it by ${name}`, async () => {
    const opener = document.createElement('button');
    document.activeElement = opener;
    let close;
    function Screen() {
      const [open, setOpen] = React.useState(true);
      close = () => setOpen(false);
      const props = { title: 'Suspend?', onClose: close };
      return open ? element(Modal, { ...props, open }) : closed(props);
    }
    const unmount = await mount(element(Screen));
    assert.equal(document.activeElement.tagName, 'DIALOG');
    await act(() => close());
    assert.equal(document.activeElement, opener);
    await unmount();
  });
}
