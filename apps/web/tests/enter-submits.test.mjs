/**
 * Web · tests/enter-submits.test.mjs
 * On the people, partner and settings screens every field is in a form that has
 * a button to submit it, so Enter does what the button does.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(new URL('../package.json', import.meta.url))('typescript');

const SCREENS = [
  'AcceptInvitation', 'staff/StaffAccess', 'account/AccountScreen', 'account/TwoStepSettings', 'account/PasswordSettings', 'staff/RoleEditor', 'OrganizationDetails',
  'PartnerTeam', 'partners/CreateStoreDialog', 'PartnerSettings', 'PartnerApps', 'PartnerAccessSettings',
  'StoreSettings', 'StoreProfileSettings', 'StoreAccess', 'DomainSettings', 'LocationSettings', 'WebhookSettings',
  'OnlineStorePreferences', 'PolicySettings',
];
/** A note that goes with whichever of several buttons is pressed next. */
const NO_ONE_BUTTON = new Set(["t('partnerAccess.reason')"]);

const tag = (node) => (ts.isJsxElement(node) ? node.openingElement : node);
const has = (node, name) => tag(node).attributes?.properties.find((each) => each.name?.getText() === name);
const isTag = (node, ...names) =>
  (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && names.includes(tag(node).tagName.getText());

function loose(source, name) {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const submits = (form) => {
    // A form with an id is submitted from the page header; one with its own handler by its only field.
    if (has(form, 'form')?.initializer || has(form, 'onSubmit')) return true;
    let button = false;
    const look = (node) => { if (isTag(node, 'Button') && has(node, 'submit')) button = true; ts.forEachChild(node, look); };
    look(form);
    return button;
  };
  const visit = (node, form) => {
    if (isTag(node, 'form') || (isTag(node, 'BlockStack') && has(node, 'form'))) {
      if (form) found.push('a form inside a form');
      form = node;
    }
    if (isTag(node, 'TextField', 'PersonNameFields') && !has(node, 'multiline')) {
      const label = has(node, 'label')?.initializer.expression?.getText() ?? tag(node).tagName.getText();
      if (!NO_ONE_BUTTON.has(label) && !(form && submits(form))) found.push(label);
    }
    ts.forEachChild(node, (child) => visit(child, form));
  };
  visit(file, null);
  return found;
}

for (const name of SCREENS) {
  test(`${name}: Enter submits`, () => {
    const source = readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), 'utf8');
    assert.deepEqual(loose(source, name), []);
  });
}
