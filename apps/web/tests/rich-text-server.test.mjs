/**
 * Web · tests/rich-text-server.test.mjs
 * The server's copy of the editor takes no typing: nothing is there to keep it.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { source } from './mount.mjs';

const { RichTextEditor } = source('../../packages/ui/src/kit/RichTextEditor.tsx');

test('the text cannot be typed in before the editor is listening', () => {
  const html = renderToStaticMarkup(createElement(RichTextEditor, {
    label: 'Content', value: '<p>one</p>', onChange() {}, renderImagePicker: () => null,
  }));
  assert.match(html, /role="textbox"/);
  assert.match(html, /contenteditable="false"/i);
});
