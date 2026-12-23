/**
 * Core · tests/dashboard-checklist.test.mjs
 * The set-up guide's contract with the dashboard.
 *
 * A checklist is not a metric with extra fields, and these pin the difference.
 * The rule worth stating is the same one the metric path already follows: a
 * card that cannot produce its answer says so, and never resolves to something
 * that reads as an answer. For a number that means null instead of 0; for a
 * checklist it means `unavailable` instead of an empty list of steps, because
 * "no steps" renders as a guide with nothing left to do — the most misleading
 * possible reading of "we could not ask".
 *
 * And one failing card must not take the home screen down with it. The first
 * screen a merchant sees is the worst place to discover that stock counting
 * threw.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { DashboardService } from '../../../dist/core/dashboard/dashboard.service.js';

const widget = (over = {}) => ({
  id: 'platform.setup',
  label: 'Set up your store',
  slot: 'home',
  permission: 'store.read',
  size: 'full',
  kind: 'checklist',
  steps: 'setup',
  ...over,
});

const build = (declaration, provider) =>
  new DashboardService({
    registry: { dashboards: () => [{ moduleId: 'platform', item: declaration }] },
    providers: provider ? [provider] : [],
    isModuleAvailable: async () => true,
  });

const STEPS = [
  { id: 'add-product', label: 'Add your first product', description: null, done: true, href: '/x' },
  { id: 'add-domain', label: 'Add a custom domain', description: null, done: false, href: '/y' },
];

test('a checklist widget resolves to its steps, not to a number', async () => {
  const service = build(widget(), {
    moduleId: 'platform',
    metrics: {},
    checklists: { setup: async () => STEPS },
  });

  const [card] = await service.compose('home', 'store-1', new Set(['store.read']));
  assert.equal(card.kind, 'checklist');
  assert.equal(card.value, null);
  assert.equal(card.unavailable, null);
  assert.deepEqual(
    card.steps.map((step) => step.done),
    [true, false],
  );
});

test('a declared checklist nobody answers says so — it does not render as "all done"', async () => {
  /**
   * The important one. An empty step list draws a guide with nothing left to
   * do, which is the most misleading way to say "we could not ask".
   */
  const service = build(widget(), { moduleId: 'platform', metrics: {}, checklists: {} });

  const [card] = await service.compose('home', 'store-1', new Set(['store.read']));
  assert.equal(card.steps, null);
  assert.match(card.unavailable, /supplies no "setup" steps/);
});

test('a checklist that throws leaves the rest of the home standing', async () => {
  const service = new DashboardService({
    registry: {
      dashboards: () => [
        { moduleId: 'platform', item: widget() },
        {
          moduleId: 'catalog',
          item: { id: 'catalog.products', label: 'Products', slot: 'home', permission: 'store.read', size: 'small', metric: 'total' },
        },
      ],
    },
    providers: [
      {
        moduleId: 'platform',
        metrics: {},
        checklists: {
          setup: async () => {
            throw new Error('the products table is gone');
          },
        },
      },
      { moduleId: 'catalog', metrics: { total: async () => 7 } },
    ],
    isModuleAvailable: async () => true,
  });

  const cards = await service.compose('home', 'store-1', new Set(['store.read']));
  const setup = cards.find((card) => card.id === 'platform.setup');
  const products = cards.find((card) => card.id === 'catalog.products');

  assert.match(setup.unavailable, /products table is gone/);
  assert.equal(products.value, 7, 'one broken card must not blank the others');
});

test('a metric widget is untouched by any of this', async () => {
  const service = build(
    { id: 'catalog.products', label: 'Products', slot: 'home', permission: 'store.read', size: 'small', metric: 'total' },
    { moduleId: 'platform', metrics: { total: async () => 3 } },
  );

  const [card] = await service.compose('home', 'store-1', new Set(['store.read']));
  assert.equal(card.kind, 'metric');
  assert.equal(card.value, 3);
  assert.equal(card.steps, null);
});

test('a viewer without the permission gets no card at all', async () => {
  const service = build(widget(), {
    moduleId: 'platform',
    metrics: {},
    checklists: { setup: async () => STEPS },
  });

  assert.deepEqual(await service.compose('home', 'store-1', new Set()), []);
});

test('a step is offered to whoever may do it, and a guide with none left is no card', async () => {
  const steps = STEPS.map((step, index) => ({ ...step, permission: ['catalog.write', 'store.domains.manage'][index] }));
  const service = build(widget(), {
    moduleId: 'platform', metrics: {}, checklists: { setup: async () => steps },
  });
  const seen = async (...held) =>
    (await service.compose('home', 'store-1', new Set(['store.read', ...held]))).map((card) =>
      card.steps.map((step) => step.id),
    );
  assert.deepEqual(await seen('catalog.write'), [['add-product']]);
  assert.deepEqual(await seen('content.read'), []);
});
