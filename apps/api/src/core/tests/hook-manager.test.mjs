/**
 * Core · tests/hook-manager.test.mjs
 * The hook engine: what it runs, in what order, and who it refuses.
 *
 * **B-HOOK-001 / §4.11.** Most of this file is about refusal, because the
 * engine's value is not that a handler can change a list — that is ten lines —
 * it is that the wrong handler cannot. §4.11.2 is the non-negotiable part: a
 * partner's code never runs in process, whatever the registration claims to be.
 *
 * The scope tests are the other half. §4.11.1 asks for global → entity →
 * instance expansion so app code does not chain three string names at every
 * call site; the failure it prevents is three subtly different chains in three
 * places, each firing a slightly different set of handlers.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { HookManager, HookRefused } from '../../../dist/core/hooks/index.js';

const MENU = {
  key: 'admin.menu',
  kind: 'filter',
  description: 'The admin navigation.',
};

const SAVED = { key: 'entity.after_save', kind: 'action', description: 'After a record is saved.' };

/** A manager that trusts a named set of modules to be first-party. */
const managerFor = (platformModules = ['core', 'catalog'], report = () => {}) => {
  const hooks = new HookManager(
    { isPlatformModule: (moduleId) => platformModules.includes(moduleId) },
    report,
  );
  hooks.declare(MENU);
  hooks.declare(SAVED);
  return hooks;
};

// --- filters ----------------------------------------------------------------

test('a filter transforms the value and the next handler sees the result', async () => {
  const hooks = managerFor();

  hooks.register({
    moduleId: 'core',
    tier: 'platform',
    kind: 'filter',
    target: 'admin.menu',
    priority: 10,
    handler: (entries) => [...entries, 'from-core'],
  });
  hooks.register({
    moduleId: 'catalog',
    tier: 'platform',
    kind: 'filter',
    target: 'admin.menu',
    priority: 20,
    handler: (entries) => [...entries, `after:${entries.length}`],
  });

  assert.deepEqual(await hooks.applyFilters('admin.menu', ['base']), [
    'base',
    'from-core',
    'after:2',
  ]);
});

test('priority decides the order, and registration order breaks a tie', async () => {
  const hooks = managerFor();
  const order = [];
  const at = (priority, name) =>
    hooks.register({
      moduleId: 'core',
      tier: 'platform',
      kind: 'filter',
      target: 'admin.menu',
      priority,
      handler: (value) => {
        order.push(name);
        return value;
      },
    });

  at(30, 'late');
  at(10, 'early');
  at(10, 'early-but-second');

  await hooks.applyFilters('admin.menu', []);
  assert.deepEqual(order, ['early', 'early-but-second', 'late']);
});

test('the chain expands global → entity → instance from the CONTEXT', async () => {
  /**
   * §4.11.1's illustrative order, and the reason it lives in the manager: a
   * call site fires one name and the engine runs the three. Doing it at each
   * call site is how three subtly different chains appear.
   *
   * Widest first, so the handler that knows most about one record sees what the
   * general ones did and can overrule them.
   */
  const hooks = managerFor();
  const seen = [];
  const listen = (target) =>
    hooks.register({
      moduleId: 'core',
      tier: 'platform',
      kind: 'filter',
      target,
      handler: (value) => {
        seen.push(target);
        return value;
      },
    });

  listen('admin.menu');
  listen('product.admin.menu');
  listen('product:123.admin.menu');

  await hooks.applyFilters('admin.menu', [], { entity: 'product', entityId: '123' });
  assert.deepEqual(seen, ['admin.menu', 'product.admin.menu', 'product:123.admin.menu']);
});

test('a call with no entity runs only the global handlers', async () => {
  /**
   * The other direction of the same rule. A product-scoped handler must not
   * fire for a call that is not about a product — otherwise "scoped" means
   * nothing and every handler runs everywhere.
   */
  const hooks = managerFor();
  let entityRan = false;

  hooks.register({
    moduleId: 'core',
    tier: 'platform',
    kind: 'filter',
    target: 'product.admin.menu',
    handler: (value) => {
      entityRan = true;
      return value;
    },
  });

  await hooks.applyFilters('admin.menu', []);
  assert.equal(entityRan, false);
});

test('a filter that throws stops the chain rather than returning the input', async () => {
  /**
   * The opposite of the action rule below, deliberately. A filter that failed
   * produced no value; carrying on would use the input as though the handler
   * had approved it — the "reported success it did not deliver" shape this
   * codebase keeps finding (B42-002, B44-004).
   */
  const hooks = managerFor();
  hooks.register({
    moduleId: 'core',
    tier: 'platform',
    kind: 'filter',
    target: 'admin.menu',
    handler: () => {
      throw new Error('handler is broken');
    },
  });

  await assert.rejects(() => hooks.applyFilters('admin.menu', ['base']), /handler is broken/);
});

// --- actions ----------------------------------------------------------------

test('an action that throws is reported and the rest still run', async () => {
  /**
   * A dead consumer never takes down the producer — the same rule the event bus
   * follows. An action is a notification; a filter is a transformation.
   */
  const reported = [];
  const hooks = managerFor(['core', 'catalog'], (error, context) => reported.push(context.moduleId));

  hooks.register({
    moduleId: 'core',
    tier: 'platform',
    kind: 'action',
    target: 'entity.after_save',
    priority: 1,
    handler: () => {
      throw new Error('nope');
    },
  });
  let secondRan = false;
  hooks.register({
    moduleId: 'catalog',
    tier: 'platform',
    kind: 'action',
    target: 'entity.after_save',
    priority: 2,
    handler: () => {
      secondRan = true;
    },
  });

  await hooks.doAction('entity.after_save', { id: 'x' });

  assert.deepEqual(reported, ['core']);
  assert.equal(secondRan, true, 'one broken listener does not silence the others');
});

// --- the tier gate (§4.11.2) ------------------------------------------------

test('a PARTNER registration is refused, whatever it registers against', async () => {
  /**
   * **The non-negotiable one.** A partner's code does not run in process — not
   * for a menu, not for anything. Partners extend through Functions, UI slots,
   * webhooks and metafields: sandboxed, observable, revocable. An in-process
   * filter is none of those, and one that rewrote a price or a status would do
   * it inside the platform's own transaction.
   */
  const hooks = managerFor();

  assert.throws(
    () =>
      hooks.register({
        moduleId: 'partner-app-42',
        tier: 'partner',
        kind: 'filter',
        target: 'admin.menu',
        handler: (value) => value,
      }),
    (error) => error instanceof HookRefused && /Functions, UI extensions, webhooks/.test(error.message),
  );

  assert.deepEqual(await hooks.applyFilters('admin.menu', ['base']), ['base']);
});

test('claiming the platform tier does not grant it — the registry decides', async () => {
  /**
   * The refusal above is the easy half: it believes the registration's own
   * word. This is the half that matters. A package that declares
   * `tier: 'platform'` and is not a module this platform loaded is refused,
   * because the engine checks the caller against the module registry rather
   * than reading the field.
   */
  const hooks = managerFor(['core']);

  assert.throws(
    () =>
      hooks.register({
        moduleId: 'definitely-first-party-honest',
        tier: 'platform',
        kind: 'filter',
        target: 'admin.menu',
        handler: (value) => value,
      }),
    (error) => error instanceof HookRefused && /checked against the module registry/.test(error.message),
  );
});

test('an engine that cannot tell who is calling refuses everyone', async () => {
  /**
   * Fails closed. A manager built without a tier port is one that cannot answer
   * "is this first-party", and the safe answer to a question about a security
   * boundary is no.
   */
  const hooks = new HookManager();
  hooks.declare(MENU);

  assert.throws(
    () =>
      hooks.register({
        moduleId: 'core',
        tier: 'platform',
        kind: 'filter',
        target: 'admin.menu',
        handler: (value) => value,
      }),
    HookRefused,
  );
});

// --- the registry (§4.11.1) -------------------------------------------------

test('an undeclared key is refused at registration, not ignored at run time', async () => {
  /**
   * The quiet failure this prevents: a module registers against `admin.menus`
   * — plural — and never runs. Nothing errors, nothing is missing enough to
   * notice, and it is discovered a year later. That is the B40-005 shape, and
   * the fix is that the typo is a boot failure.
   */
  const hooks = managerFor();

  assert.throws(
    () =>
      hooks.register({
        moduleId: 'core',
        tier: 'platform',
        kind: 'filter',
        target: 'admin.menus',
        handler: (value) => value,
      }),
    (error) => error instanceof HookRefused && /never runs and never says so/.test(error.message),
  );
});

test('firing an undeclared key is refused too — a caller can typo as easily', async () => {
  const hooks = managerFor();
  await assert.rejects(() => hooks.applyFilters('admin.menus', []), HookRefused);
});

test('a filter cannot be registered or run as an action', async () => {
  const hooks = managerFor();

  assert.throws(
    () =>
      hooks.register({
        moduleId: 'core',
        tier: 'platform',
        kind: 'action',
        target: 'admin.menu',
        handler: (value) => value,
      }),
    (error) => error instanceof HookRefused && /not interchangeable/.test(error.message),
  );
  await assert.rejects(() => hooks.doAction('admin.menu', []), HookRefused);
});

test('a key cannot change kind once declared', async () => {
  const hooks = managerFor();
  assert.throws(() => hooks.declare({ ...MENU, kind: 'action' }), HookRefused);
});

test('unregistering removes the handler', async () => {
  const hooks = managerFor();
  const off = hooks.register({
    moduleId: 'core',
    tier: 'platform',
    kind: 'filter',
    target: 'admin.menu',
    handler: (entries) => [...entries, 'added'],
  });

  assert.deepEqual(await hooks.applyFilters('admin.menu', []), ['added']);
  off();
  assert.deepEqual(await hooks.applyFilters('admin.menu', []), []);
});

test('handlersFor names who is registered, and at which tier', () => {
  const hooks = managerFor();
  hooks.register({
    moduleId: 'catalog',
    tier: 'platform',
    kind: 'filter',
    target: 'admin.menu',
    priority: 5,
    handler: (value) => value,
  });

  assert.deepEqual(hooks.handlersFor('admin.menu'), [
    { moduleId: 'catalog', tier: 'platform', priority: 5 },
  ]);
});
