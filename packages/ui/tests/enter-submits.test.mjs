/**
 * UI · tests/enter-submits.test.mjs
 * Enter in a field presses the button of its form: once, and not when it is disabled.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch, styles } from './browser.mjs';

const script = driver && bundle(`
  var React = require('react'), client = require('react-dom/client');
  var Stack = require('./kit/Stack').BlockStack, Field = require('./kit/TextField').TextField;
  var Button = require('./kit/Button').Button, Page = require('./kit/Page').Page;
  var h = React.createElement;
  window.pressed = [];
  function Screen() {
    var s = React.useState(''), text = s[0], setText = s[1];
    var press = function (what) { return function () { window.pressed.push(what + ':' + text); }; };
    return h(Page, { title: 'x', primaryAction: { content: 'Save', formId: 'far', onAction: press('header') } },
      h(Stack, { form: true },
        h(Field, { label: 'One', value: text, onChange: setText, autoComplete: 'off' }),
        h(Field, { label: 'Two', type: 'email', value: 'not an address', onChange: function () {}, autoComplete: 'off' }),
        h(Button, { onClick: press('cancel') }, 'Cancel'),
        h(Button, { submit: true, disabled: text === '', onClick: press('send') }, 'Send')),
      h(Stack, { form: 'far' },
        h(Field, { label: 'Three', value: 'a', onChange: function () {}, autoComplete: 'off' }),
        h(Field, { label: 'Four', value: 'b', onChange: function () {}, autoComplete: 'off' })));
  }
  client.createRoot(document.getElementById('app')).render(h(Screen));
`);

for (const engine of engines) {
  describe(`Enter in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    test('presses the form\'s own button', async () => {
      const page = await browser.newPage();
      await page.setContent('<!doctype html><div id="app"></div>');
      await page.addStyleTag({ content: styles });
      await page.addScriptTag({ content: script });
      const [one, two, three] = await Promise.all(['One', 'Two', 'Three'].map((name) => page.getByLabel(name)));
      const pressed = () => page.evaluate(() => window.pressed.splice(0));

      await one.press('Enter');
      assert.deepEqual(await pressed(), [], 'the button is disabled');
      await one.pressSequentially('hi');
      await one.press('Enter');
      assert.deepEqual(await pressed(), ['send:hi']);
      await two.press('Enter');
      assert.deepEqual(await pressed(), ['send:hi'], 'from any field, whatever the browser thinks of the address');
      await page.getByRole('button', { name: 'Send' }).click();
      assert.deepEqual(await pressed(), ['send:hi'], 'a mouse still presses it once');
      await three.press('Enter');
      assert.deepEqual(await pressed(), ['header:hi'], 'a button in the page header');
      assert.equal(await page.locator('#app button').count(), 3, 'the page was not loaded again');
      await page.close();
    });
  });
}
