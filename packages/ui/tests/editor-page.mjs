/**
 * UI · tests/editor-page.mjs
 * A page with nothing on it but the rich text editor.
 * Layer: ui/tests.
 */

import { bundle, driver, styles } from './browser.mjs';

const script = driver && bundle(`
  var React = require('react'), client = require('react-dom/client');
  var Editor = require('./kit/RichTextEditor').RichTextEditor;
  function Screen() {
    var state = React.useState(window.INITIAL);
    window.VALUE = state[0];
    return React.createElement(Editor, {
      label: 'Content', value: state[0], onChange: state[1],
      renderImagePicker: window.IMAGE_PICKER || function () { return null; },
      renderVideoPicker: window.VIDEO_PICKER, tools: window.TOOLS,
    });
  }
  window.start = function () { client.createRoot(document.getElementById('app')).render(React.createElement(Screen)); };
`);

export async function openEditor(page, html, tools) {
  await page.goto('about:blank');
  await page.setContent('<!doctype html><div id="app"></div>');
  await page.addStyleTag({ content: styles });
  await page.evaluate(([initial, offered]) => { window.INITIAL = initial; window.TOOLS = offered; }, [html, tools]);
  await page.addScriptTag({ content: script });
  await page.evaluate(() => window.start());
  await page.locator('[role=textbox]').waitFor();
}
