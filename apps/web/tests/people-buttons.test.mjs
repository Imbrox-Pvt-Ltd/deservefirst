/**
 * Web · tests/people-buttons.test.mjs
 * A button that repeats on every row of a list of people says whose it is, and
 * a list whose rows are links has no second link inside one.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const components = join(dirname(fileURLToPath(import.meta.url)), '..', 'components');
const read = (path) => readFileSync(join(components, path), 'utf8');

test('Change access, Remove and Withdraw name the person', () => {
  const source = read('staff/StaffAccess.tsx');
  for (const [act, name] of [
    ["'staff.change'", 'nameOf(person)'],
    ["'organization.users.remove'", 'nameOf(person)'],
    ["'organization.invitations.withdraw'", 'invitation.email'],
  ]) {
    const label = source.split("t('staff.actionFor', {").slice(1).find((rest) => rest.slice(0, 200).includes(act));
    assert.ok(label, `${act} has a label`);
    assert.ok(label.slice(0, 260).includes(name), `${act} names ${name}`);
  }
});

test('the first column of a list whose rows are links holds no link', () => {
  const files = readdirSync(components, { recursive: true }).filter((name) => name.endsWith('.tsx'));
  const lists = files.filter((name) => /rowHref=/.test(read(name)));
  assert.ok(lists.length >= 4, lists.join(', '));
  for (const name of lists) {
    const [, columns = ''] = read(name).split(/columns=\{?\[|columns[^=]*= \[/);
    const first = columns.split(/\n\s{8}\},|\n\s{4}\},/)[0];
    assert.doesNotMatch(first, /<Link\b|<a\b/, `${name}: a link inside the row's own link`);
  }
});
