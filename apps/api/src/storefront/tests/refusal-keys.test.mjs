/**
 * Storefront · tests/refusal-keys.test.mjs
 * A refused theme change carries the key a screen translates, its values and
 * the setting's own name, and keeps the English sentence for a log.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { themeFailure } from '../../../dist/storefront/api/theme-library.controller.js';
import { EditorError, applyEdit } from '../../../dist/storefront/domain/index.js';
import { assertSeoValid } from '../../../dist/core/entity-toolkit/seo.js';

const caught = (act) => {
  try {
    act();
  } catch (error) {
    return error;
  }
  throw new Error('nothing was refused');
};

const height = (label, value) =>
  caught(() =>
    applyEdit(
      {
        templatePath: 'templates/index.json',
        version: 1,
        extra: {},
        sections: [{ id: 'a', type: 'banner', disabled: false, settings: {}, blocks: [] }],
      },
      { expectedVersion: 1, action: { kind: 'update_settings', sectionId: 'a', settings: { height: value } } },
      {
        schemaFor: () => ({
          name: 'Banner',
          settings: [{ type: 'range', id: 'height', label, min: 200, max: 600, step: 50, default: 400 }],
        }),
      },
      () => 'n',
    ),
  );

test('a value outside a slider names the setting and its limits', () => {
  const sent = themeFailure(height('Hauteur', 900));
  assert.equal(sent.status, 422);
  assert.equal(sent.reason, 'themes.error.setting.range');
  assert.deepEqual(sent.params, { setting: 'Hauteur', min: 200, max: 600 });
  assert.match(sent.message, /between 200 and 600/);
});

test('a label that is only a translation key is not shown', () => {
  assert.equal(height('t:sections.banner.height', 230).params.setting, 'height');
});

test('a refusal with only a code still carries a key', () => {
  assert.equal(themeFailure(new EditorError('exists', 'taken')).reason, 'themes.error.templateExists');
});

test('a search title far too long says the limit', () => {
  const error = caught(() => assertSeoValid({ title: 'x'.repeat(5000), description: null, canonicalUrl: null }));
  assert.equal(error.reason, 'seo.error.title');
  assert.ok(error.params.max > 0);
});
