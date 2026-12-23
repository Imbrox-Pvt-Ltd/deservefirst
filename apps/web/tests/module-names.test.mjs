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
import { source } from './mount.mjs';

// Compiled rather than stripped: the file declares a class Node cannot strip.
const { isSwitchable, notSwitchableBecause } = source('../api/src/core/platform-state/module-release.ts');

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

test('why a module cannot be switched is said in the reader’s language', () => {
  const fixed = modules
    .filter(({ moduleId }) => !isSwitchable(moduleId))
    .map((module) => ({ ...module, switchable: false, reason: notSwitchableBecause(module.moduleId) }));
  assert.ok(fixed.length >= 2);
  const say = (locale) => inOperatorsWords(fixed, createTranslator({ en: EN, fr: FR }, locale));
  assert.deepEqual(say('en'), fixed, 'English is what the API says');
  for (const [index, { moduleId, reason }] of say('fr').entries()) {
    assert.notEqual(reason, fixed[index].reason, `no French reason for ${moduleId}`);
  }
});

test('an operator’s own reason is left alone, and a missing one is translated', () => {
  const off = (reason) => ({ moduleId: 'orders', label: 'Requests', switchable: true, reason });
  const [typed, none] = inOperatorsWords(
    [off('Payment incident'), off('No reason recorded.')],
    createTranslator({ en: EN, fr: FR }, 'fr'),
  );
  assert.equal(typed.reason, 'Payment incident');
  assert.equal(none.reason, FR['platform.stores.noReason']);
});
