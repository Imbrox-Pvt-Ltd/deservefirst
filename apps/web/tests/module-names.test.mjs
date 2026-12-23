/**
 * Web · tests/module-names.test.mjs
 * Every module this build contains has a name in both languages.
 *
 * Read from the manifests, so a module added tomorrow fails here rather than
 * showing English on a French operator's screen.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { createTranslator } from '../../../packages/ui/src/i18n/translate.ts';
import { manifestsOf } from '../../../tools/platform-cli/src/manifests.mjs';
import { ROOT } from '../../api/tests/stack.mjs';
import { inOperatorsWords } from '../lib/module-names.ts';
import { filterModules } from '../lib/module-release.ts';

const modules = manifestsOf(ROOT).map(({ id, label, description }) => ({ moduleId: id, label, description }));
const words = (locale) => inOperatorsWords(modules, createTranslator({ en: EN, fr: FR }, locale));

test('English says what the manifests say', () => {
  assert.ok(modules.length > 15);
  assert.deepEqual(words('en-US'), modules);
});

test('every module has a French name and description', () => {
  for (const { moduleId } of modules) {
    const slug = moduleId.replace(/-(.)/g, (_, char) => char.toUpperCase());
    assert.ok(FR[`platform.moduleName.${slug}`], `no French name for ${moduleId}`);
    assert.ok(FR[`platform.moduleAbout.${slug}`], `no French description for ${moduleId}`);
  }
  const named = new Map(words('fr-CA').map((module) => [module.moduleId, module.label]));
  assert.deepEqual([named.get('orders'), named.get('gift-cards')], ['Demandes', 'Cartes-cadeaux']);
  assert.equal(new Set(named.values()).size, modules.length, 'two modules share a name');
});

test('search finds a module by the name on the screen', () => {
  const found = filterModules(words('fr'), 'cartes', null).map((module) => module.moduleId);
  assert.deepEqual(found, ['gift-cards']);
});

test('a module nobody has named keeps its own label', () => {
  const own = [{ moduleId: 'loyalty-club', label: 'Loyalty', description: 'Points.' }];
  assert.deepEqual(inOperatorsWords(own, createTranslator({ en: EN, fr: FR }, 'fr')), own);
});

test('a refusal names its modules in the reader’s language, wherever it is shown', () => {
  const say = (locale, key, values) => createTranslator({ en: EN, fr: FR }, locale)(key, values);
  const off = 'access.denied.moduleDisabledPlatform';
  assert.match(say('en', off, { module: 'gift-cards' }), /^Gift cards is switched off/);
  assert.match(say('fr', off, { module: 'orders' }), /^Demandes /);
  const needed = say('fr', 'module.release.requiredBy', { module: 'customers', dependents: 'orders, discounts' });
  assert.match(needed, /Clients/);
  assert.match(needed, /Demandes, Réductions/);
  assert.match(say('en', off, { module: 'loyalty-club' }), /^loyalty-club is/, 'an unknown id is still true');
});
