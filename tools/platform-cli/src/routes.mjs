/**
 * Platform CLI · routes.mjs
 * The composed route registry, printed (§24.2).
 *
 * `routes` was in the CLI's help text and in no other line of the CLI: running
 * it printed `Unknown command "routes"`. A fake affordance in the tool whose
 * job is to forbid them (**B82-025**).
 *
 * Composed here rather than fetched from `GET /platform/routes`, and that is
 * the whole reason this is worth implementing instead of deleting. The endpoint
 * answers only when a server is up, with a database behind it and a session in
 * front of it — which is exactly when a developer does NOT need to ask what the
 * API surface is. The registry is derived from the manifests at boot, so it can
 * be derived from the same manifests without booting anything, and the answer is
 * identical by construction: both call `buildRouteRegistry` over a sealed
 * registry of the same modules.
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { API_VERSION } from './api-docs.mjs';
import { manifestsOf } from './manifests.mjs';

const require = createRequire(import.meta.url);

/**
 * Every route the platform would compose, in registry order.
 *
 * Sealed before composing, as the composition root does. Sealing is what checks
 * that every declared dependency is present, and a route table composed from an
 * unsealed registry could describe a platform that refuses to boot.
 */
export function composeRoutes(root) {
  const dist = join(root, 'apps/api/dist');
  if (!existsSync(dist)) {
    throw new Error('Build first — `pnpm --filter @deservefirst/api run build`.');
  }

  const { ModuleRegistry } = require(join(dist, 'core/module-registry/registry.js'));
  const { buildRouteRegistry, mountPath } = require(join(dist, 'core/http/route-composer.js'));

  const manifests = manifestsOf(root);
  if (manifests.length === 0) {
    throw new Error('No manifests were found in the built tree — build first.');
  }

  const registry = new ModuleRegistry();
  for (const manifest of manifests) registry.register(manifest);
  registry.seal();

  return {
    modules: manifests.length,
    routes: buildRouteRegistry(registry).map((route) => ({
      ...route,
      /**
       * The path a request actually arrives on.
       *
       * The registry holds the path a module declared, which is relative to the
       * module's own mount — `/products`, not `/2026-01/catalog/products`. A
       * table printing the former is a table nobody can `curl`, so both are
       * reported and the mounted one is what is shown.
       */
      url: mountPath(API_VERSION, { ...route, moduleId: route.moduleId }),
    })),
  };
}

/** The table, as text. `--json` prints the data instead. */
export function formatRoutes(result, options = {}) {
  let routes = result.routes;
  if (options.module) routes = routes.filter((route) => route.moduleId === options.module);
  if (options.publicOnly) routes = routes.filter((route) => route.visibility === 'public');

  if (routes.length === 0) {
    return options.module
      ? `No routes for module "${options.module}".`
      : 'No routes matched.';
  }

  const widths = {
    method: Math.max(6, ...routes.map((route) => route.method.length)),
    url: Math.max(3, ...routes.map((route) => route.url.length)),
    operation: Math.max(9, ...routes.map((route) => route.operation.length)),
    visibility: Math.max(10, ...routes.map((route) => route.visibility.length)),
  };

  const lines = [
    `${'METHOD'.padEnd(widths.method)}  ${'URL'.padEnd(widths.url)}  ${'OPERATION'.padEnd(widths.operation)}  ${'VISIBILITY'.padEnd(widths.visibility)}  PERMISSION`,
  ];

  for (const route of routes) {
    lines.push(
      `${route.method.padEnd(widths.method)}  ${route.url.padEnd(widths.url)}  ${route.operation.padEnd(widths.operation)}  ${route.visibility.padEnd(widths.visibility)}  ${route.permission}`,
    );
  }

  lines.push('');
  lines.push(
    `${routes.length} route(s) from ${result.modules} module(s), composed from the built manifests.`,
  );
  return lines.join('\n');
}
