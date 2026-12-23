/**
 * Platform CLI · module-state.mjs
 * `platform module:enable|disable` — the operator's switch from a terminal.
 *
 * Deliberately talks to the database rather than the API. This is the control
 * you reach for when a module is misbehaving badly enough that you would rather
 * not route a request through it, and a kill switch that depends on the thing
 * it is killing is not one.
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { manifestsOf } from './manifests.mjs';

const require = createRequire(import.meta.url);

/**
 * Module ids the build actually contains, so a typo cannot be recorded.
 *
 * From the manifests rather than the modules directory: the online store, apps
 * and billing live beside that directory, and could not be switched from here.
 */
const knownModules = (root) => manifestsOf(root).map((manifest) => manifest.id);

export async function setModuleState(root, { moduleId, enabled, reason, storeHandle, url }) {
  const distCore = join(root, 'apps/api/dist/core');
  if (!existsSync(distCore)) throw new Error('Build first — `pnpm -r run build`.');

  const known = knownModules(root);
  if (!known.includes(moduleId)) {
    throw new Error(`No module "${moduleId}". Known: ${known.join(', ')}`);
  }
  // The same two the API refuses: with either off, nothing could turn it back on.
  if (!enabled && ['platform', 'auth'].includes(moduleId)) {
    throw new Error(`"${moduleId}" cannot be switched off: the platform cannot run without it.`);
  }
  if (!enabled && !storeHandle && !reason) {
    throw new Error('Disabling platform-wide needs --reason="…".');
  }

  const databaseUrl = url ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL (or pass --url=).');

  const { createMysqlPool, MysqlExecutor } = require(join(distCore, 'database/mysql-executor.js'));
  const { mysqlDialect } = require(join(distCore, 'list-engine/dialect.js'));
  const { CacheService, MemoryCacheStore, ModuleStateService } = require(join(distCore, 'index.js'));
  const manifests = new Map(manifestsOf(root).map((manifest) => [manifest.id, manifest]));
  const pool = await createMysqlPool(databaseUrl);

  // The rules the API applies, applied here: what a module needs cannot be
  // turned off under it, from either side. A terminal that skipped them was a
  // way to publish posts whose images are gone.
  const modules = new ModuleStateService({
    executor: new MysqlExecutor({ pool }),
    dialect: mysqlDialect,
    cache: new CacheService(new MemoryCacheStore()),
    known: () => known,
    initial: (id) => manifests.get(id)?.initialRelease,
    requires: (id) =>
      (manifests.get(id)?.dependsOn ?? [])
        .filter((dependency) => dependency.type === 'required')
        .map((dependency) => dependency.module),
  });

  try {
    if (storeHandle) {
      const [stores] = await pool.query('SELECT `id` FROM `stores` WHERE `handle` = ? LIMIT 1', [
        storeHandle,
      ]);
      await modules.setStoreState(stores[0]?.id ?? storeHandle, moduleId, enabled);
      return { scope: `store ${storeHandle}`, moduleId, enabled };
    }

    await modules.setPlatformState(moduleId, enabled, reason);
    return { scope: 'every store', moduleId, enabled, reason };
  } finally {
    await pool.end();
  }
}

export async function listModuleStates(root, { url } = {}) {
  const distCore = join(root, 'apps/api/dist/core');
  const databaseUrl = url ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL (or pass --url=).');

  const { createMysqlPool } = require(join(distCore, 'database/mysql-executor.js'));
  const pool = await createMysqlPool(databaseUrl);

  try {
    const [rows] = await pool.query(
      'SELECT `handle`, `enabled`, `release_state`, `reason` FROM `platform_module_states` ' +
        'WHERE `deleted_at` IS NULL AND (`enabled` IS NOT NULL OR `release_state` IS NOT NULL)',
    );
    const decided = new Map(rows.map((row) => [row.handle, row]));
    const [counts] = await pool.query(
      'SELECT g.`module_id`, COUNT(*) AS n FROM `platform_module_stores` g ' +
        'JOIN `stores` s ON s.`id` = g.`store_id` AND s.`deleted_at` IS NULL GROUP BY g.`module_id`',
    );
    const listed = new Map(counts.map((row) => [row.module_id, Number(row.n)]));

    // A module with no row has had no decision made about it, and is what its
    // manifest starts it as.
    return manifestsOf(root).map(({ id: moduleId, initialRelease }) => {
      const row = decided.get(moduleId);
      return {
        moduleId,
        // `selected` is on for some stores, so it is not reported as disabled.
        enabled: row ? Boolean(row.enabled) || row.release_state === 'selected' : initialRelease === 'public',
        releaseState: row?.release_state ?? ((row ? row.enabled : initialRelease === 'public') ? 'public' : 'off'),
        decided: Boolean(row),
        // "Enabled" beside a module that three stores have reads as everybody's.
        reason:
          row?.release_state === 'selected'
            ? [selectedTo(listed.get(moduleId) ?? 0), row.reason].filter(Boolean).join(' ')
            : (row?.reason ?? null),
      };
    });
  } finally {
    await pool.end();
  }
}

const selectedTo = (stores) =>
  stores === 0
    ? 'For selected stores only, and none is selected.'
    : `For ${stores} selected ${stores === 1 ? 'store' : 'stores'} only; off for every other.`;
