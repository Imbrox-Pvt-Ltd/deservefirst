/**
 * Web · tests/app-consent.test.mjs
 * The screen that asks before an app is let in, in the reader's language.
 *
 * The rights come from the manifests, so one added tomorrow without words for
 * it fails here and not on a merchant's screen.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';
import { act, api, element, mount, one, refuse, source, text } from './mount.mjs';

const { AppConsent } = source('components/AppConsent.tsx');

let leave = async () => {};
after(() => leave());

test('every right an app can ask for has its words in both languages', () => {
  const root = fileURLToPath(new URL('../../api/src/', import.meta.url));
  const declared = readdirSync(root, { recursive: true })
    .filter((path) => path.endsWith('.manifest.ts'))
    .flatMap((path) => [
      ...readFileSync(join(root, path), 'utf8').matchAll(
        /key: '([a-z]+_[a-z_]+)',\s*label: '([^']+)',\s*family:[\s\S]*?description: '([^']+)'/g,
      ),
    ]);
  assert.ok(declared.length >= 16, `${declared.length} rights found`);
  for (const [, key, label, description] of declared) {
    for (const [part, words] of [['label', label], ['description', description]]) {
      const id = `appScope.${key}.${part}`;
      assert.equal(en[id], words, id);
      assert.ok(fr[id] && fr[id] !== words, id);
    }
  }
});

const consent = {
  clientId: 'c', appName: 'Helper', appHandle: 'helper', appUrl: null, redirectUri: 'https://a.example/cb',
  scopes: ['read_content', 'write_content', 'read_customer_contact'].map((key) => ({
    // Shown as they come only where a right has no words.
    key, label: '', description: '',
    access: key.startsWith('write') ? 'write' : 'read', restricted: key === 'read_customer_contact',
  })),
  alreadyInstalled: false, rightsMissing: ['content.publish'], state: null, codeChallenge: null, codeChallengeMethod: null,
};

test('nothing on the screen is written in one language only', async () => {
  for (const [more, canInstall] of [[{}, true], [{ rightsMissing: [] }, true], [{ alreadyInstalled: true, scopes: [] }, false]]) {
    leave = await mount(element(AppConsent, { handle: 'acme', consent: { ...consent, ...more }, canInstall }));
    // The kit is stood in for and answers with the keys, so a sentence here is one nobody can translate.
    const own = text().split(/\s+/).filter((word) => word && word !== 'Helper' && !/^[\w-]+(\.[\w-]+)+$/.test(word));
    assert.deepEqual(own, []);
    await leave();
  }
});

test('a refusal takes the focus, the same one again as well', async () => {
  api(() => refuse(403, { detail: 'You may not.' }));
  leave = await mount(element(AppConsent, { handle: 'acme', consent: { ...consent, rightsMissing: [] }, canInstall: true }));
  for (const time of ['first', 'second']) {
    document.activeElement = document.body;
    await act(() => one('Button', (props) => props.variant === 'primary').onClick());
    assert.notEqual(document.activeElement, document.body, time);
  }
});
