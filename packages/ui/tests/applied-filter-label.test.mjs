/**
 * UI · tests/applied-filter-label.test.mjs
 * The words an applied filter chip is allowed to print.
 *
 * `ListScreen` built `${filter.field}: ${filter.value}`, so choosing Active
 * from a Status chooser left a chip that read `status: active`. The chooser
 * already had the merchant's labels; the chip never asked for them. These
 * tests pin the lookup, the fallback that refuses to invent English, and
 * the wiring, so a chip cannot go back to speaking the wire.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { appliedFilterLabel } from '../dist/templates/applied-filter-label.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const STATUS = {
  key: 'status',
  label: 'Status',
  options: [
    { label: 'Active', value: 'active' },
    { label: 'Draft', value: 'draft' },
    { label: 'Archived', value: 'archived' },
  ],
};

const STATUS_FR = {
  key: 'status',
  label: 'Statut',
  options: [
    { label: 'Actif', value: 'active' },
    { label: 'Brouillon', value: 'draft' },
    { label: 'Archivé', value: 'archived' },
  ],
};

test('a chosen status prints the chooser labels, not the wire token', () => {
  assert.equal(
    appliedFilterLabel({ field: 'status', operator: ':', value: 'active' }, [STATUS]),
    'Status: Active',
  );
  assert.notEqual(
    appliedFilterLabel({ field: 'status', operator: ':', value: 'active' }, [STATUS]),
    'status: active',
  );
});

test('a French chooser makes a French chip from the same wire token', () => {
  assert.equal(
    appliedFilterLabel({ field: 'status', operator: ':', value: 'active' }, [STATUS_FR]),
    'Statut: Actif',
  );
});

test('a payment filter uses the field name the orders list already translated', () => {
  const payment = {
    key: 'paymentStatus',
    label: 'Payment',
    options: [
      { label: 'Paid', value: 'paid' },
      { label: 'Pending', value: 'pending' },
    ],
  };
  assert.equal(
    appliedFilterLabel({ field: 'paymentStatus', operator: ':', value: 'paid' }, [payment]),
    'Payment: Paid',
  );
});

test('a value the chooser does not know stays the token, not invented English', () => {
  /**
   * `not-subscribed` de-hyphenated to "not subscribed" is the B82-019
   * cosmetic. A typed or stale value has no label here, so the chip keeps
   * the token rather than guessing a language.
   */
  assert.equal(
    appliedFilterLabel({ field: 'status', operator: ':', value: 'not-subscribed' }, [STATUS]),
    'Status: not-subscribed',
  );
});

test('a field with no chooser keeps the wire token rather than a guessed word', () => {
  assert.equal(
    appliedFilterLabel({ field: 'tag', operator: ':', value: 'sale' }, [STATUS]),
    'tag: sale',
  );
  assert.equal(appliedFilterLabel({ field: 'status', operator: ':', value: 'active' }), 'status: active');
});

test('a non-equality operator stays on the chip so the filter cannot be misread', () => {
  assert.equal(
    appliedFilterLabel({ field: 'status', operator: ':!', value: 'active' }, [STATUS]),
    'Status :! Active',
  );
});

test('ListScreen builds chip labels from filterChoices, not from the raw token', () => {
  const screen = readFileSync(join(ROOT, 'src/templates/ListScreen.tsx'), 'utf8');

  assert.match(
    screen,
    /appliedFilterLabel\(filter, filterChoices\)/,
    'ListScreen still never asks the chooser for the words the chip should print',
  );
  assert.doesNotMatch(
    screen,
    /label: `\$\{filter\.field\}: \$\{filter\.value\}`/,
    'ListScreen still prints the wire token on an applied filter chip',
  );
});
