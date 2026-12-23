/**
 * Web · tests/partner-words.test.mjs
 * The partner screens take every word they show from the catalogues.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(new URL('../package.json', import.meta.url))('typescript');

const SCREENS = [
  'PartnerSettings', 'PartnerPicker', 'PartnerOverview', 'PartnerStores', 'PartnerSearchResults',
  'PartnerApps', 'PartnerLeads', 'PartnerThemes', 'PartnerTeam', 'DeveloperStores',
];
/** The names under which a component or a record carries words to the screen. */
const SAID = /^(title|heading|headings|label|content|children|helpText|placeholder|description|detail|body|singular|plural|message|accessibilityLabel|aria-label)$/;
/** What an app's settings file calls these two, in every language. */
const NAMES = new Set(['client_id:', 'client_secret:']);

function written(source, name) {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const say = (text) => {
    const words = text.replace(/\s+/g, ' ').trim();
    if (/[A-Za-z]{2}/.test(words) && !NAMES.has(words)) found.push(words);
  };
  const strings = (node) => {
    if (ts.isCallExpression(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) say(node.text);
    else if (ts.isTemplateExpression(node)) say([node.head, ...node.templateSpans.map((span) => span.literal)].map((part) => part.text).join(' '));
    else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(strings);
    else if (ts.isJsxExpression(node) && node.expression) strings(node.expression);
    else if (ts.isBinaryExpression(node) && /^(&&|\|\||\?\?|\+)$/.test(node.operatorToken.getText())) [node.left, node.right].forEach(strings);
  };
  const visit = (node) => {
    if (ts.isJsxText(node)) say(node.text);
    else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) strings(node);
    else if (ts.isJsxAttribute(node) && SAID.test(node.name.getText()) && node.initializer) strings(node.initializer);
    else if (ts.isPropertyAssignment(node) && SAID.test(node.name.getText())) strings(node.initializer);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

test('the reading finds words written in a screen, and not keys', () => {
  const screen = `const a = <Page title="Your shops" b={{ singular: 'shop', plural: t('x.y') }}>{on ? 'Yes now' : t('no')} Plain</Page>;`;
  assert.deepEqual(written(screen, 'a.tsx').sort(), ['Plain', 'Yes now', 'Your shops', 'shop']);
});

for (const name of SCREENS) {
  test(`${name} has no words of its own`, () => {
    const source = readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), 'utf8');
    assert.deepEqual(written(source, name), []);
  });
}

test('email has one French word, in the admin, the storefront and the starter themes', () => {
  for (const path of [
    'packages/ui/src/i18n/fr.ts', 'apps/api/src/storefront/application/shopper-messages.ts',
    ...['blog', 'seed'].flatMap((theme) => ['fr', 'fr.schema'].map((file) => `tools/platform-cli/${theme}-theme/locales/${file}.json`)),
  ]) {
    const source = readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /courriel/i, path);
  }
});
