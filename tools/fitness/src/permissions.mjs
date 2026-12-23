/**
 * Fitness · permissions.mjs
 * One rule, for one class of defect: a permission that is USED without being
 * DECLARED.
 *
 * A manifest is supposed to be the single place a permission exists (§31.2).
 * Three other places name permissions too — a route declaration, a rail entry,
 * and the auth catalogue the seeded roles are built from — and nothing checked
 * that any of them resolved. The result (**B82-008**) was twenty-two
 * permissions that roles granted and routes enforced while no manifest declared
 * them, which is not a cosmetic gap: a new store's administrator role is
 * composed from `registry.permissions()`, so an undeclared permission never
 * reaches the role, and every screen it guards is invisible to the person who
 * created the store.
 *
 * `route-coherence` already made this check for routes, but only over the
 * manifests under `modules/` plus auth — so Core's, the app platform's,
 * billing's, functions' and the storefront's were all invisible to it, in both
 * directions. This rule loads every manifest on disk.
 * Layer: tooling.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { violation } from './context.mjs';

const require = createRequire(import.meta.url);

/**
 * Every built manifest, wherever it lives.
 *
 * Compiled output, for the same reason `routes.mjs` uses it: it is what the
 * runtime actually loads, so a check against source could pass while the
 * running platform disagrees. Found by walking rather than by a list, because a
 * hardcoded list of manifests is the exact thing `manifests-are-registered`
 * exists to catch going stale.
 */
function loadEveryManifest(distRoot) {
  const files = [];
  const visit = (dir) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      let stats;
      try {
        stats = statSync(full);
      } catch {
        continue;
      }
      if (stats.isDirectory()) visit(full);
      else if (entry.endsWith('.manifest.js')) files.push(full);
    }
  };
  visit(distRoot);

  const manifests = [];
  for (const file of files) {
    try {
      const loaded = require(file);
      const manifest =
        loaded.default ?? Object.values(loaded).find((value) => value?.id && value?.capabilities);
      if (manifest?.id) manifests.push(manifest);
    } catch {
      // A manifest that cannot be loaded is the build's problem, not this rule's.
    }
  }
  return manifests;
}

/**
 * The permissions a SEEDED ROLE hands out.
 *
 * Read from the compiled auth catalogue rather than re-derived here: the roles
 * a store is created with are built by crossing `SYSTEM_ROLES` with
 * `CORE_PERMISSIONS`, and a rule that reimplemented that crossing would be
 * checking its own copy of the answer. `point-of-sale` and `partner` entries
 * are therefore absent on purpose — no seeded role carries those categories, so
 * nothing grants them and there is nothing yet to be inconsistent with.
 */
function grantedBySeededRoles(distRoot) {
  const path = join(distRoot, 'auth/domain/permissions.js');
  if (!existsSync(path)) return new Map();

  let loaded;
  try {
    loaded = require(path);
  } catch {
    return new Map();
  }

  const granted = new Map();
  for (const role of loaded.SYSTEM_ROLES ?? []) {
    for (const key of role.permissions ?? []) {
      if (!granted.has(key)) granted.set(key, new Set());
      granted.get(key).add(role.name ?? role.key);
    }
  }
  return granted;
}

/** The shell's own rail, which is data in a source file rather than a manifest. */
function shellNavigationReferences(rootDir) {
  const relative = 'packages/contracts/src/navigation.ts';
  const path = join(rootDir, relative);
  if (!existsSync(path)) return [];

  const references = [];
  readFileSync(path, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      // Entries are written one per line with a literal key; a rail entry built
      // from a variable would be missed, which errs toward leniency rather than
      // toward inventing a violation nobody can act on.
      const match = /permission: *'([^']+)'/.exec(line);
      if (match) {
        references.push({
          key: match[1],
          file: relative,
          line: index + 1,
          what: 'a rail entry',
        });
      }
    });
  return references;
}

export const permissionsAreDeclared = {
  name: 'permissions-are-declared',
  description:
    'Every permission a route, a rail entry or a seeded role names is declared by a manifest (§31.2)',
  run(_sources, rootDir) {
    const distRoot = join(rootDir, 'apps/api/dist');
    // Same contract as the other manifest-reading rules: without a build there
    // is nothing to read, and failing here would make `check` depend on the
    // order somebody happened to run two commands in.
    if (!existsSync(distRoot)) return [];

    const manifests = loadEveryManifest(distRoot);
    if (manifests.length === 0) return [];

    const declared = new Set();
    for (const manifest of manifests) {
      for (const permission of manifest.permissions ?? []) declared.add(permission.key);
    }

    /**
     * Where each manifest's SOURCE lives, so a violation points at a file
     * somebody can open. Built by walking the source tree rather than assuming
     * `modules/<id>/` — Core's, auth's, the app platform's, billing's,
     * functions' and the storefront's manifests are each somewhere else, and
     * five of the six are exactly the ones `route-coherence` could not see.
     */
    const sourceByModuleId = new Map();
    const findSources = (dir) => {
      for (const entry of readdirSync(dir)) {
        if (entry === 'node_modules' || entry === 'dist') continue;
        const full = join(dir, entry);
        let stats;
        try {
          stats = statSync(full);
        } catch {
          continue;
        }
        if (stats.isDirectory()) findSources(full);
        else if (entry.endsWith('.manifest.ts')) {
          sourceByModuleId.set(
            entry.replace('.manifest.ts', ''),
            full.slice(rootDir.length + 1).split('\\').join('/'),
          );
        }
      }
    };
    findSources(join(rootDir, 'apps/api/src'));

    const references = [];

    for (const manifest of manifests) {
      const file = sourceByModuleId.get(manifest.id) ?? `${manifest.id}.manifest.ts`;
      const note = (key, what) => {
        if (key) references.push({ key, file, line: 1, what });
      };

      for (const route of manifest.routes ?? []) note(route.permission, `route "${route.path}"`);

      const walkNavigation = (items) => {
        for (const item of items ?? []) {
          note(item.permission, `navigation item "${item.id}"`);
          walkNavigation(item.children);
        }
      };
      walkNavigation(manifest.navigation);

      // The other declarations that name a permission. Same class exactly: each
      // is a surface the platform composes and then refuses to show anybody,
      // silently, when the permission behind it does not exist.
      for (const widget of manifest.dashboards ?? []) note(widget.permission, `dashboard widget "${widget.id}"`);
      for (const setting of manifest.settings ?? []) note(setting.permission, `setting "${setting.key}"`);
      for (const command of manifest.commands ?? []) note(command.permission, `command "${command.id}"`);
      for (const provider of manifest.searchProviders ?? []) {
        note(provider.permission, `search provider "${provider.indexKey}"`);
      }
      // An API scope grants store permissions to an app's token; one that names
      // a permission nothing declares grants an app nothing at all.
      for (const scope of manifest.apiScopes ?? []) {
        for (const grant of scope.grants ?? []) note(grant, `API scope "${scope.key}"`);
      }
    }

    references.push(...shellNavigationReferences(rootDir));

    for (const [key, roles] of grantedBySeededRoles(distRoot)) {
      references.push({
        key,
        file: 'apps/api/src/auth/domain/permissions.ts',
        line: 1,
        what: `the seeded role${roles.size === 1 ? '' : 's'} ${[...roles].sort().map((role) => `"${role}"`).join(', ')}`,
      });
    }

    // One violation per undeclared permission, naming the first place that uses
    // it and how many others do. Twenty-two keys across sixty-odd call sites
    // would otherwise bury the list that has to be acted on.
    const byKey = new Map();
    for (const reference of references) {
      if (declared.has(reference.key)) continue;
      if (!byKey.has(reference.key)) byKey.set(reference.key, []);
      byKey.get(reference.key).push(reference);
    }

    return [...byKey.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, uses]) => {
        const first = uses[0];
        const rest = uses.length > 1 ? ` (and ${uses.length - 1} other use${uses.length === 2 ? '' : 's'})` : '';
        return violation(
          first.file,
          first.line,
          'permissions-are-declared',
          `"${key}" is named by ${first.what}${rest}, but no manifest declares it — ` +
            'a store role is composed from the registry, so an undeclared permission reaches nobody ' +
            'and every surface behind it stays invisible',
        );
      });
  },
};

export const permissionRules = [permissionsAreDeclared];
