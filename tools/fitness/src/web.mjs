/**
 * Fitness · web.mjs
 * Rules for the admin app's route tree and its client boundary.
 *
 * Both of these exist because a defect got past a green pipeline and was only
 * found by opening the page in a browser. A build that compiles is not evidence
 * that a screen renders, and neither is a passing test suite when nothing tests
 * the wiring between the router and the files it dispatches to.
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

function violation(file, line, rule, message) {
  return { file, line, rule, message };
}

const APP_DIR = 'apps/web/app';

/** Whether a module opts into the client bundle. */
function isClientModule(text) {
  return /^\s*(?:\/\*[\s\S]*?\*\/\s*)?['"]use client['"]/.test(text);
}

/** Resolves a relative import to a file in the source set. */
function resolveRelative(fromRelativePath, specifier, byPath) {
  if (!specifier.startsWith('.')) return null;

  const fromDir = fromRelativePath.slice(0, fromRelativePath.lastIndexOf('/'));
  const parts = [...fromDir.split('/'), ...specifier.split('/')];
  const stack = [];

  for (const part of parts) {
    if (part === '.' || part === '') continue;
    if (part === '..') stack.pop();
    else stack.push(part);
  }

  const base = stack.join('/');
  for (const candidate of [`${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`]) {
    if (byPath.has(candidate)) return candidate;
  }
  return null;
}

/**
 * A server component may only import COMPONENTS from a client module.
 *
 * Everything exported from a `'use client'` file becomes a client reference. A
 * component survives that — the server renders a placeholder and the browser
 * fills it in — but a plain function does not: calling it on the server throws
 * "attempted to call X() from the server". That is a runtime failure on every
 * request, and the build reports nothing, because nothing about it is a type
 * error. It is distinguished here by the only signal available without running
 * the code: components are capitalised and functions are not.
 */
/**
 * Removed: `polaris-needs-client` (ADR 0006 fallout, 2026-08-08).
 *
 * It existed because the vendor library's components read a theme context that
 * only a `'use client'` module could provide, so rendering one from a server
 * component threw on every request. It found those names by matching the single
 * `export { … } from` line the library was pulled in through — and when the kit
 * became ours that line stopped existing, the name set came back empty, and the
 * rule silently passed everything for the rest of its life.
 *
 * Reviving it against the kit's own re-exports was tried and rejected: it flags
 * `apps/web/app/verify-email` and `apps/web/app/account/security`, both of which
 * serve 200 in a browser, because a server component rendering one of OUR client
 * components is ordinary React rather than a defect. A rule that fails correct
 * code is worse than the dead one it replaces — people learn to skip the output.
 *
 * The failure that IS real — importing a plain FUNCTION out of a client module
 * and calling it on the server — is what `clientBoundary` below checks, and it
 * still works.
 */

export const clientBoundary = {
  name: 'client-boundary',
  description: 'Server components import only components from "use client" modules',
  run(sources) {
    const violations = [];
    const byPath = new Map(sources.map((source) => [source.relativePath, source]));

    for (const source of sources) {
      if (!source.relativePath.startsWith(`${APP_DIR}/`)) continue;
      if (!/\/(page|layout|template|default)\.tsx$/.test(source.relativePath)) continue;
      // A client page may import whatever it likes; it is already in the bundle.
      if (isClientModule(source.text)) continue;

      const pattern = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
      let match;

      while ((match = pattern.exec(source.text)) !== null) {
        const [, typeOnly, names, specifier] = match;
        if (typeOnly) continue;

        const targetPath = resolveRelative(source.relativePath, specifier, byPath);
        if (!targetPath) continue;
        const target = byPath.get(targetPath);
        if (!target || !isClientModule(target.text)) continue;

        for (const raw of names.split(',')) {
          const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]?.trim();
          if (!name) continue;
          if (raw.trim().startsWith('type ')) continue;
          // Components are capitalised; anything else is called, not rendered.
          if (/^[A-Z]/.test(name)) continue;

          violations.push(
            violation(
              source.relativePath,
              source.text.slice(0, match.index).split('\n').length,
              'client-boundary',
              `imports "${name}" from "${targetPath}", which is a "use client" module — ` +
                `move it to a module without the directive, or it will throw when called on the server`,
            ),
          );
        }
      }
    }

    return violations;
  },
};

/** The App Router tree: which child folders exist under each path. */
function readRouteTree(rootDir) {
  const root = join(rootDir, APP_DIR);
  if (!existsSync(root)) return null;

  const read = (dir) => {
    const node = { children: new Map(), hasPage: false };
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        // Route groups "(name)" do not appear in the URL.
        if (entry.startsWith('(') && entry.endsWith(')')) {
          const inner = read(full);
          for (const [key, value] of inner.children) node.children.set(key, value);
          node.hasPage ||= inner.hasPage;
          continue;
        }
        node.children.set(entry, read(full));
      } else if (/^page\.(tsx|ts|jsx|js)$/.test(entry)) {
        node.hasPage = true;
      }
    }
    return node;
  };

  return read(root);
}

const isDynamic = (name) => name.startsWith('[') && !name.startsWith('[...') && !name.startsWith('[[');
const isCatchAll = (name) => name.startsWith('[...') || name.startsWith('[[...');

/**
 * How a URL resolves against the route tree, and by what.
 *
 * "Resolves" is not enough on its own — `/customers/segments` resolved
 * perfectly well, to `/customers/[id]`, and rendered "this customer does not
 * exist" for a section of the admin that simply is not installed.
 */
function resolve(tree, segments) {
  const hasCatchAll = (node) => [...node.children.keys()].some(isCatchAll);
  let sawCatchAll = false;

  /**
   * Matches a path against real routes only, ignoring catch-alls — they are the
   * last resort, applied once at the end.
   *
   * A directory with no `page` is NOT a route: `customers/segments/` sat there
   * empty and Next matched `customers/[id]` instead. So a literal branch that
   * leads nowhere falls through to the dynamic sibling rather than counting as a
   * match, which is exactly the precedence the router applies.
   */
  const walk = (node, index) => {
    if (hasCatchAll(node)) sawCatchAll = true;
    if (index >= segments.length) {
      return node.hasPage ? { kind: 'literal', via: null } : { kind: 'missing', via: null };
    }

    const literal = node.children.get(segments[index]);
    if (literal) {
      const result = walk(literal, index + 1);
      if (result.kind !== 'missing') return result;
    }

    const dynamic = [...node.children.keys()].find(isDynamic);
    if (dynamic) {
      const result = walk(node.children.get(dynamic), index + 1);
      if (result.kind !== 'missing') {
        // Matching a dynamic folder is correct for the store handle, and for a
        // segment the manifest itself declared as a parameter. It is only wrong
        // for a LITERAL segment — a named part of the admin being read as
        // somebody's record id.
        const declaredParam = segments[index] === '__param__';
        return index === 0 || declaredParam ? result : { kind: 'dynamic', via: dynamic };
      }
    }

    return { kind: 'missing', via: segments[index] };
  };

  const outcome = walk(tree, 0);
  if (outcome.kind === 'missing' && sawCatchAll) {
    return { kind: 'catch-all', via: null };
  }
  return outcome;
}

/**
 * Whether a concrete URL lands on a page in the App Router tree.
 *
 * Concrete meaning already built — `/partners/__id__/payouts`, not a pattern.
 * A segment that names no folder falls through to whatever dynamic folder is
 * there, because that is what the router does: `__id__` is meant to match
 * `[partnerId]`, and the id filler is why the caller can pass any string.
 */
function servesPath(tree, path) {
  let node = tree;
  for (const segment of path.split('?')[0].split('/').filter(Boolean)) {
    const next =
      node?.children.get(segment) ??
      [...(node?.children ?? [])].find(([key]) => key.startsWith('['))?.[1];
    node = next;
    if (!node) return false;
  }
  return Boolean(node?.hasPage);
}

/**
 * Every store path the platform declares a screen for: navigation entries AND
 * the routes in each manifest.
 *
 * Navigation alone was not enough. "Create product" is a button on a list, not
 * a menu entry, so /products/new was never checked — and it was swallowed by
 * /products/[id], telling the merchant the product they were about to create
 * does not exist. Exactly the defect this rule was written for, one declaration
 * away from where it was looking.
 */
function navigationPaths(rootDir) {
  const paths = new Map();

  const add = (path, source) => {
    const clean = path.split('?')[0];
    if (clean?.startsWith('/store/')) paths.set(clean, source);
  };

  const navDist = join(rootDir, 'packages/ui/dist/navigation.js');
  if (existsSync(navDist)) {
    try {
      const { coreNavigation } = require(navDist);
      for (const section of coreNavigation('__handle__')) {
        for (const item of section.items) {
          add(item.path, 'packages/contracts/src/navigation.ts');
          for (const child of item.children ?? []) add(child.path, 'packages/contracts/src/navigation.ts');
        }
      }
    } catch {
      // Covered by the build; not this rule's job to report a broken module.
    }
  }

  const distRoot = join(rootDir, 'apps/api/dist/modules');
  if (existsSync(distRoot)) {
    for (const name of readdirSync(distRoot)) {
      const manifestPath = join(distRoot, name, `${name}.manifest.js`);
      if (!existsSync(manifestPath)) continue;
      try {
        const loaded = require(manifestPath);
        const manifest = loaded.default ?? loaded[`${name}Manifest`];
        const source = `apps/api/src/modules/${name}/${name}.manifest.ts`;
        for (const item of manifest?.navigation ?? []) {
          add(item.path.replace(':handle', '__handle__'), source);
        }

        for (const route of manifest?.routes ?? []) {
          // Overlays and drawers render above a parent that is already routed;
          // they do not each need a file of their own.
          if (route.presentation === 'overlay' || route.presentation === 'drawer') continue;
          add(
            route.path.replace(':handle', '__handle__').replace(/:[A-Za-z]+/g, '__param__'),
            source,
          );
        }
      } catch {
        // As above.
      }
    }
  }

  return paths;
}

/**
 * Every navigation entry must lead to a screen written for it.
 *
 * A section that falls through to a DYNAMIC segment is the failure this catches:
 * it looks fine in the route table, renders without error, and tells the
 * merchant something false — Segments reported a missing customer record.
 * Falling through to the store-level catch-all is fine: that is the deliberate
 * "not part of this install" placeholder.
 */
export const screenDestinations = {
  name: 'screen-destinations',
  description: 'Every declared screen and nav entry resolves to a page, not a dynamic route (§24.5)',
  run(_sources, rootDir) {
    const violations = [];
    const tree = readRouteTree(rootDir);
    if (!tree) return violations;

    const paths = navigationPaths(rootDir);
    if (paths.size === 0) return violations;

    for (const [path, source] of paths) {
      // "/store/__handle__/products/inventory" → ["__handle__","products","inventory"]
      const segments = path.split('/').filter(Boolean).slice(1);
      const storeNode = tree.children.get('store');
      if (!storeNode) continue;

      const outcome = resolve(storeNode, segments);

      if (outcome.kind === 'dynamic') {
        violations.push(
          violation(
            source,
            1,
            'screen-destinations',
            `"${path.replace('__handle__', ':handle')}" is served by the dynamic route "${outcome.via}" — ` +
              `add a page for it, or it renders as a missing record rather than a section`,
          ),
        );
      } else if (outcome.kind === 'missing') {
        violations.push(
          violation(
            source,
            1,
            'screen-destinations',
            `"${path.replace('__handle__', ':handle')}" has no screen and no placeholder — it would 404`,
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * A module's endpoints live in that module, not in the transport.
 *
 * `main.ts` grew to 1,331 lines and 57 hand-written endpoints, each repeating
 * the same authorisation preamble — and one of those repetitions was wrong for
 * every route on the platform. Modules now return route definitions and the
 * transport registers them in one loop; this keeps it that way, because the
 * file only rots one endpoint at a time and each one looks reasonable.
 */
export const transportIsThin = {
  name: 'transport-is-thin',
  description: 'Module endpoints live in the module, not in the transport (§13.1)',
  run(sources, rootDir) {
    const violations = [];
    const main = sources.find((source) => source.relativePath === 'apps/api/src/main.ts');
    if (!main) return violations;

    const moduleIds = readdirSync(join(rootDir, 'apps/api/src/modules'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);

    const pattern = /app\.(get|post|patch|put|delete)\(\s*`([^`]+)`/g;
    let match;

    while ((match = pattern.exec(main.text)) !== null) {
      const [, method, url] = match;
      const owner = moduleIds.find((id) => url.includes(`/${id}/`));
      if (!owner) continue;

      violations.push(
        violation(
          main.relativePath,
          main.text.slice(0, match.index).split('\n').length,
          'transport-is-thin',
          `registers ${method.toUpperCase()} "${url}" for module "${owner}" — ` +
            `declare it in apps/api/src/modules/${owner}/api/ and let the controller loop mount it`,
        ),
      );
    }

    return violations;
  },
};

/**
 * Authority comes from the session, never from a header the caller sets.
 *
 * The transport used to read `x-permissions`, `x-store-id` and `x-user-id`,
 * which meant every caller declared its own authority — anyone with curl could
 * claim `platform.modules.manage` and disable a module for every store. Every
 * access check on the platform was correct logic applied to an untrusted input.
 *
 * That scaffolding is exactly the kind that gets reintroduced "just for local
 * testing", so it is a build failure rather than a convention. The store id is
 * exempted for the CLIENT's own calls (the admin sends none) but forbidden as a
 * source of context on the server.
 */
/** Blanks comments while preserving line numbers, so reports still point true. */
function withoutComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .split('\n')
    .map((line) => (/^\s*\/\//.test(line) ? '' : line))
    .join('\n');
}

export const authorityFromSession = {
  name: 'authority-from-session',
  description: 'The server never takes identity or permissions from a request header',
  run(sources) {
    const violations = [];
    const forbidden = /['"`]x-(permissions|user-id|organization-id|roles?)['"`]/gi;

    for (const source of sources) {
      // The server side only: a browser client naming a header it SENDS is
      // fine, and the API no longer accepts them anyway.
      if (!source.relativePath.startsWith('apps/api/src/')) continue;
      if (source.relativePath.includes('/tests/')) continue;

      // Comments are prose, and this file's own explanation of the bug names
      // the headers it removed. A rule that cannot tell code from a comment
      // punishes documenting the reason.
      const code = withoutComments(source.text);

      let match;
      while ((match = forbidden.exec(code)) !== null) {
        violations.push(
          violation(
            source.relativePath,
            code.slice(0, match.index).split('\n').length,
            'authority-from-session',
            `reads "${match[0].replace(/['"`]/g, '')}" from the request — ` +
              `identity and permissions come from the session, not from what the caller claims`,
          ),
        );
      }
    }

    return violations;
  },
};


/**
 * §parity B02 — content admin URLs stay canonical.
 *
 * Two things must remain true once a path has moved, and both have failed in
 * this repository before in other guises: the OLD segment must not come back as
 * a real route, and the NEW one must actually exist. A half-migration — nav
 * pointing one way, routes the other — is the state this rule exists to make
 * impossible, because it is invisible until somebody clicks.
 *
 * The list of moves is read from `packages/contracts`, never restated here. A
 * rule with its own copy of the table is a second source of truth that agrees
 * only until one of them is edited.
 */
export const canonicalContentUrls = {
  name: 'canonical-content-urls',
  description: 'Moved admin paths stay moved, and their replacements exist (§parity B02)',
  run(_sources, rootDir) {
    const violations = [];

    let moves, movedAddress;
    try {
      ({ MOVED_PATHS: moves, movedAddress } = require(join(rootDir, 'packages/contracts/dist/index.js')));
    } catch {
      // Contracts not built: the rules that need it cannot judge, and guessing
      // would report a violation that says more about the build than the code.
      return violations;
    }
    if (!Array.isArray(moves) || moves.length === 0) return violations;

    const tree = readRouteTree(rootDir);
    if (!tree) return violations;

    /**
     * Whether a page serves a pattern. A named part needs a dynamic folder; a
     * fixed one its own folder, or, for a present address, the catch-all that
     * serves the sections of a screen.
     */
    const served = (pattern, { orCatchAll }) => {
      let node = tree;
      for (const part of pattern.split('/').filter((one) => one && one !== '*')) {
        const next = part.startsWith(':')
          ? [...node.children].find(([name]) => isDynamic(name))?.[1]
          : node.children.get(part);
        if (!next) return orCatchAll && [...node.children].some(([name, child]) => isCatchAll(name) && child.hasPage);
        node = next;
      }
      return node.hasPage;
    };

    for (const move of moves) {
      if (served(move.from, { orCatchAll: false })) {
        violations.push(
          violation(
            `apps/web/app${move.from}/page.tsx`,
            1,
            'canonical-content-urls',
            `"${move.from}" moved to "${move.to}" but is a real route again — ` +
              'the old path must redirect, not serve',
          ),
        );
      }

      if (!served(move.to, { orCatchAll: true })) {
        violations.push(
          violation(
            'packages/contracts/src/moved-paths.ts',
            1,
            'canonical-content-urls',
            `"${move.to}" is declared canonical but no page serves it — ` +
              'the redirect would land on a 404',
          ),
        );
      }
    }

    // The navigation must name the canonical paths, not the moved-from ones.
    for (const [path, source] of navigationPaths(rootDir)) {
      const moved = movedAddress(path);
      if (moved) {
        violations.push(
          violation(source, 1, 'canonical-content-urls', `navigation links to "${path}", which moved to "${moved}"`),
        );
      }
    }

    // Admin code must not still hardcode the moved segments: it goes through
    // storePaths and its neighbours (R10 half-migration). A pattern with a name
    // in the middle cannot be told apart from its replacement in a literal.
    const froms = moves
      .map(({ from }) => from.replace(/^\/store\/:handle/, '').replace(/\/\*$/, ''))
      .filter((from) => !from.includes(':'))
      .concat('/themes/editor')
      .join('|');
    /**
     * `/blogs`, `/blogs/…`, `/navigation`, … — path segments, not bare words.
     *
     * The lookbehind is **B55-005**: `content/blogs` is a canonical path of its
     * own — the surface a merchant renames a blog from, reached from Blog posts
     * — and `/content/blogs/{id}/translations` is an API path, not an admin
     * route. The same goes for `online_store/preferences` and the API's
     * `/storefront/preferences`, and for a partner app's `edit/embedded_app/navigation`.
     */
    const staleLiteral = new RegExp(`(?<!content|online_store|storefront|edit/embedded_app)(?:${froms})(?:/|[#?'"\`]|$)`);

    for (const source of _sources) {
      if (!source.relativePath.startsWith('apps/web/')) continue;
      if (source.relativePath.includes('/storefront/')) continue;

      const lines = source.text.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        // Skip comments that document the move.
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue;
        if (!staleLiteral.test(line)) continue;
        // `next/navigation` imports and `/platform/navigation` API calls are
        // not admin route leftovers.
        if (line.includes('next/navigation') || line.includes('/platform/navigation')) continue;

        violations.push(
          violation(
            source.relativePath,
            i + 1,
            'canonical-content-urls',
            `admin still hardcodes a moved path segment — use storePaths / canonical helpers`,
          ),
        );
      }
    }

    return violations;
  },
};


/**
 * §parity B03 — the Dev Dashboard owns stores, and keeps owning it.
 *
 * `developerPaths` has declared `/dashboard/{orgId}/…` since before anything
 * served it, which is how a contract quietly becomes fiction. This checks the
 * two halves that make the split real: the canonical route EXISTS, and the
 * partner surface it moved from does not serve a competing list.
 *
 * Two stores UIs with no redirect between them is the half-migration the batch
 * brief calls R10, and it is invisible until somebody uses the one that is
 * stale.
 */
export const devDashboardOwnsStores = {
  name: 'dev-dashboard-owns-stores',
  description: 'Dev Dashboard serves stores; the partner path redirects (§parity B03)',
  run(_sources, rootDir) {
    const violations = [];
    const tree = readRouteTree(rootDir);
    if (!tree) return violations;

    const dashboard = tree.children.get('dashboard')?.children.get('[orgId]');
    if (!dashboard?.children.get('stores')?.hasPage) {
      violations.push(
        violation(
          'packages/contracts/src/urls.ts',
          1,
          'dev-dashboard-owns-stores',
          'developerPaths.stores is declared but no page serves it — the Dev Dashboard ' +
            'stores surface has regressed to partner-only',
        ),
      );
    }

    /**
     * Every root the two surfaces link to each other by must be a real route.
     *
     * Both `partnerPaths` and `developerPaths` sat in contracts for months
     * describing URLs nothing served, which is invisible until somebody builds
     * the first link — and then it is a 404 in the rail. `partnerPaths.root`
     * produced a bare `/{orgId}` for exactly that reason.
     */
    let paths;
    try {
      paths = require(join(rootDir, 'packages/contracts/dist/index.js'));
    } catch {
      paths = null;
    }

    if (paths) {
      const roots = [
        ['partnerPaths.root', paths.partnerPaths?.root?.('__id__')],
        ['developerPaths.root', paths.developerPaths?.root?.('__id__')],
      ];

      for (const [name, path] of roots) {
        if (typeof path !== 'string') continue;

        if (!servesPath(tree, path)) {
          violations.push(
            violation(
              'packages/contracts/src/urls.ts',
              1,
              'dev-dashboard-owns-stores',
              `${name} builds "${path}", which no page serves — a link built from it is a 404`,
            ),
          );
        }
      }
    }

    /**
     * The partner path must still resolve — it is a bookmark — but as a
     * redirect. A page that renders its own list there is the second UI.
     */
    const partnerStores = tree.children
      .get('partners')
      ?.children.get('[partnerId]')
      ?.children.get('stores');

    if (partnerStores?.hasPage) {
      const file = join(
        rootDir,
        'apps/web/app/partners/[partnerId]/stores/page.tsx',
      );
      const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
      if (!/permanentRedirect|redirect\(/.test(text)) {
        violations.push(
          violation(
            'apps/web/app/partners/[partnerId]/stores/page.tsx',
            1,
            'dev-dashboard-owns-stores',
            'the partner stores path renders a list instead of redirecting to the ' +
              'Dev Dashboard — two stores UIs, one of them always stale',
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * The partner rail may only advertise destinations that exist, spelled the way
 * the contract spells them — and it must still be composed rather than listed.
 *
 * Three failures, one rule, because they are three views of the same mistake.
 *
 * A rail entry pointing at a route nothing serves is a 404 the operator finds
 * for us (R5), and the rail is exactly where that hides: every entry looks
 * equally real until clicked. An entry whose URL was typed by hand instead of
 * built from `partnerPaths` survives a rename of the contract and becomes the
 * stale half of a migration (R10) — Apps was literally that, a hand-written
 * `${base}/apps` between two neighbours that used the builders.
 *
 * And the third: the feature entries drifting back INTO the core skeleton. The
 * partner rail composes from `surface: 'partner'` manifest contributions the
 * same way the store rail composes from module manifests. The cheap version of
 * this batch was a closed list in `packages/ui` — which works, right up until
 * installing a module leaves the menu unchanged and somebody has to edit core
 * to reveal it (R13). A regression there is silent, so it is checked here.
 */
export const partnerNavDestinations = {
  name: 'partner-nav-destinations',
  description: 'Partner rail composes from manifests and advertises only real routes (§parity B03-003)',
  run(_sources, rootDir) {
    const violations = [];
    const tree = readRouteTree(rootDir);
    if (!tree) return violations;

    let nav;
    let paths;
    try {
      nav = require(join(rootDir, 'packages/ui/dist/navigation.js'));
      paths = require(join(rootDir, 'packages/contracts/dist/index.js'));
    } catch {
      // A broken build is the build's failure to report, not this rule's.
      return violations;
    }

    if (typeof nav.composePartnerNavigation !== 'function') {
      violations.push(
        violation(
          'packages/contracts/src/navigation.ts',
          1,
          'partner-nav-destinations',
          'composePartnerNavigation is gone — the partner rail is no longer composed ' +
            'from manifests, so a module can no longer contribute a destination',
        ),
      );
      return violations;
    }

    const ID = '__id__';

    /**
     * Every URL the two builders can produce for this id.
     *
     * Called with filler arguments at each arity; comparing against the whole
     * set is what makes "this path came from the contract" checkable without
     * reading anybody's source.
     */
    const declared = new Map();
    for (const [group, table] of [
      ['partnerPaths', paths.partnerPaths],
      ['developerPaths', paths.developerPaths],
    ]) {
      for (const [key, build] of Object.entries(table ?? {})) {
        if (typeof build !== 'function') continue;
        for (const args of [[ID], [ID, '__a__'], [ID, '__a__', '__b__']]) {
          try {
            const built = build(...args);
            if (typeof built === 'string' && !declared.has(built)) {
              declared.set(built, `${group}.${key}`);
            }
          } catch {
            // Wrong arity for this builder; another shape in the list fits.
          }
        }
      }
    }

    /**
     * The partner-surface entries the installed manifests contribute.
     *
     * Read from the built manifests rather than a fixture, because the point is
     * to check what this install will actually compose.
     */
    const contributed = [];
    const manifestFiles = [
      ['apps/api/dist/auth/auth.manifest.js', 'apps/api/src/auth/auth.manifest.ts'],
    ];
    const distRoot = join(rootDir, 'apps/api/dist/modules');
    if (existsSync(distRoot)) {
      for (const name of readdirSync(distRoot)) {
        manifestFiles.push([
          `apps/api/dist/modules/${name}/${name}.manifest.js`,
          `apps/api/src/modules/${name}/${name}.manifest.ts`,
        ]);
      }
    }

    for (const [dist, source] of manifestFiles) {
      const full = join(rootDir, dist);
      if (!existsSync(full)) continue;
      let manifest;
      try {
        const loaded = require(full);
        manifest =
          loaded.default ??
          Object.values(loaded).find((value) => value && typeof value === 'object' && 'id' in value);
      } catch {
        continue;
      }
      for (const item of manifest?.navigation ?? []) {
        if (item.surface !== 'partner') continue;
        contributed.push({ source, entry: item });
      }
    }

    if (contributed.length === 0) {
      violations.push(
        violation(
          'packages/contracts/src/navigation.ts',
          1,
          'partner-nav-destinations',
          'no manifest contributes partner navigation — either the surface stopped being ' +
            'composed, or the feature entries moved back into the core skeleton',
        ),
      );
    }

    const composed = nav.composePartnerNavigation(
      ID,
      contributed.map(({ entry }) => ({
        // The declared group, not an assumed one: Payouts sits in the partner
        // rail's Admin group, and forcing everything into `primary` would have
        // this rule checking a rail nobody renders.
        section: entry.section === 'admin' ? 'admin' : 'primary',
        position: entry.position,
        parentId: entry.parentId,
        item: {
          id: entry.id,
          label: entry.label,
          path: entry.path,
          permission: entry.permission,
          icon: entry.icon,
        },
      })),
      // Everything granted: a rule run against a narrow seat would pass while
      // the entries it never saw pointed at 404s.
      new Set([
        ...contributed.map(({ entry }) => entry.permission),
        ...(typeof nav.corePartnerNavigation === 'function'
          ? nav.corePartnerNavigation(ID).flatMap((s) =>
              s.items.flatMap((i) => [i, ...(i.children ?? [])]).map((i) => i.permission),
            )
          : []),
      ]),
    );

    const advertised = [
      ...composed.flatMap((section) =>
        section.items.flatMap((item) => [item, ...(item.children ?? [])]),
      ),
      // The gear is a destination like any other, and was the one that used to
      // point at the overview because nothing served settings.
      { id: 'settings-gear', label: 'Settings', path: paths.partnerPaths?.settings?.(ID) },
    ];

    for (const item of advertised) {
      if (typeof item.path !== 'string') continue;

      if (!declared.has(item.path)) {
        violations.push(
          violation(
            'packages/contracts/src/navigation.ts',
            1,
            'partner-nav-destinations',
            `the partner rail entry "${item.label}" points at "${item.path}", which no ` +
              `partnerPaths or developerPaths builder produces — build it from the ` +
              `contract, or the two will disagree the next time either is renamed`,
          ),
        );
        continue;
      }

      if (!servesPath(tree, item.path)) {
        violations.push(
          violation(
            'packages/contracts/src/navigation.ts',
            1,
            'partner-nav-destinations',
            `the partner rail entry "${item.label}" advertises "${item.path}" ` +
              `(${declared.get(item.path)}), which no page serves — clicking it is a 404`,
          ),
        );
      }
    }

    /**
     * The skeleton stays a skeleton.
     *
     * Named ids rather than a count, so the failure says which feature crept
     * back into core and where it belongs instead.
     */
    if (typeof nav.corePartnerNavigation === 'function') {
      // The account entries (overview, stores, apps, team) are core auth's and
      // belong here; these three are what a module provides.
      const FEATURES = new Set(['sales', 'themes', 'payouts']);
      for (const section of nav.corePartnerNavigation(ID)) {
        for (const item of section.items) {
          if (!FEATURES.has(item.id)) continue;
          violations.push(
            violation(
              'packages/contracts/src/navigation.ts',
              1,
              'partner-nav-destinations',
              `"${item.id}" is hardcoded into the partner skeleton — it belongs in a ` +
                `module manifest as a "surface: 'partner'" contribution, or installing ` +
                `that module will not change the menu`,
            ),
          );
        }
      }
    }

    return violations;
  },
};

/**
 * A rail row a module contributes must be drawable.
 *
 * Two failures, both of which render as a menu that looks subtly wrong and
 * neither of which any test could see.
 *
 * An icon name the kit does not know draws NOTHING — and because a contribution
 * overwrites the reference entry it claims, naming one ERASES a glyph that was
 * there. The storefront module asked for `StoreIcon`, which belongs to the
 * vendor library this product no longer uses, and Online Store lost its icon.
 *
 * A NEW top-level row with no icon at all is the other half: the label then
 * starts at the label column, which is exactly where a CHILD's label starts, so
 * a section reads as a sub-item of whatever is above it. Orders arrived that
 * way and looked like it belonged to Home. Entries that omit an icon while
 * CLAIMING a reference row are fine — they inherit its.
 */
export const navigationIconsAreDrawable = {
  name: 'navigation-icons-drawable',
  description: 'Contributed rail rows declare an icon the kit can draw (§8.2)',
  run(_sources, rootDir) {
    const violations = [];

    let icons;
    let coreIds;
    try {
      icons = require(join(rootDir, 'packages/ui/dist/components/icons.js'));
      const nav = require(join(rootDir, 'packages/ui/dist/navigation.js'));
      coreIds = new Set(
        nav.coreNavigation('__handle__').flatMap((section) => [
          ...section.items.map((item) => item.id),
          ...section.items.flatMap((item) => (item.children ?? []).map((child) => child.id)),
        ]),
      );
    } catch {
      // A broken build is the build's failure to report.
      return violations;
    }

    const manifests = [];
    const distRoot = join(rootDir, 'apps/api/dist/modules');
    if (existsSync(distRoot)) {
      for (const name of readdirSync(distRoot)) {
        manifests.push([
          join(distRoot, name, `${name}.manifest.js`),
          `apps/api/src/modules/${name}/${name}.manifest.ts`,
        ]);
      }
    }
    for (const [dist, source] of [
      ['apps/api/dist/storefront/storefront.manifest.js', 'apps/api/src/storefront/storefront.manifest.ts'],
      ['apps/api/dist/auth/auth.manifest.js', 'apps/api/src/auth/auth.manifest.ts'],
    ]) {
      manifests.push([join(rootDir, dist), source]);
    }

    for (const [dist, source] of manifests) {
      if (!existsSync(dist)) continue;
      let manifest;
      try {
        const loaded = require(dist);
        manifest =
          loaded.default ??
          Object.values(loaded).find((value) => value && typeof value === 'object' && 'id' in value);
      } catch {
        continue;
      }

      for (const entry of manifest?.navigation ?? []) {
        // Settings entries render in a list, not the icon rail.
        if (entry.section === 'settings') continue;
        // Another shell's rail; the store's icon set does not apply.
        if (entry.surface && entry.surface !== 'store') continue;

        if (entry.icon !== undefined && !icons.isIconName(entry.icon)) {
          violations.push(
            violation(
              source,
              1,
              'navigation-icons-drawable',
              `navigation entry "${entry.id}" asks for icon "${entry.icon}", which the kit ` +
                `cannot draw — the row renders with no glyph, and if it claims a reference ` +
                `entry it erases the glyph that was there`,
            ),
          );
        }

        if (entry.icon === undefined && !entry.parentId && !coreIds.has(entry.id)) {
          violations.push(
            violation(
              source,
              1,
              'navigation-icons-drawable',
              `navigation entry "${entry.id}" adds a NEW top-level rail row with no icon — ` +
                `its label starts where a child's label starts, so it reads as a sub-item of ` +
                `the row above it`,
            ),
          );
        }
      }
    }

    return violations;
  },
};

/**
 * The Dev Dashboard's rail may only advertise destinations that exist.
 *
 * The same rule as the partner rail's, for the same reason, on the third shell.
 * `developerPaths` declared eleven URLs — apps, versions, logs, monitoring,
 * catalogs — and served two of them, which is how a contract quietly becomes
 * fiction; `dev-dashboard-owns-stores` was written after exactly that and only
 * ever checked the roots.
 *
 * Contract paths nothing links to are not checked here: an unserved builder is
 * a gap, but an unserved builder somebody put in the MENU is a 404 with a
 * signpost pointing at it (R5).
 */
export const developerNavDestinations = {
  name: 'developer-nav-destinations',
  description: 'The Dev Dashboard rail advertises only real routes (§4.6.2)',
  run(_sources, rootDir) {
    const violations = [];
    const tree = readRouteTree(rootDir);
    if (!tree) return violations;

    let nav;
    let paths;
    try {
      nav = require(join(rootDir, 'packages/ui/dist/navigation.js'));
      paths = require(join(rootDir, 'packages/contracts/dist/index.js'));
    } catch {
      return violations;
    }

    if (typeof nav.composeDeveloperNavigation !== 'function') {
      violations.push(
        violation(
          'packages/contracts/src/navigation.ts',
          1,
          'developer-nav-destinations',
          'composeDeveloperNavigation is gone — the Dev Dashboard rail is no longer ' +
            'composed, so a module can no longer contribute a build surface',
        ),
      );
      return violations;
    }

    const ID = '__id__';

    const declared = new Map();
    for (const [group, table] of [
      ['developerPaths', paths.developerPaths],
      ['partnerPaths', paths.partnerPaths],
    ]) {
      for (const [key, build] of Object.entries(table ?? {})) {
        if (typeof build !== 'function') continue;
        for (const args of [[ID], [ID, '__a__'], [ID, '__a__', '__b__']]) {
          try {
            const built = build(...args);
            if (typeof built === 'string' && !declared.has(built)) {
              declared.set(built, `${group}.${key}`);
            }
          } catch {
            // Wrong arity for this builder; another shape in the list fits.
          }
        }
      }
    }

    const contributed = [];
    const distRoot = join(rootDir, 'apps/api/dist/modules');
    if (existsSync(distRoot)) {
      for (const name of readdirSync(distRoot)) {
        const file = join(distRoot, name, `${name}.manifest.js`);
        if (!existsSync(file)) continue;
        let manifest;
        try {
          const loaded = require(file);
          manifest =
            loaded.default ??
            Object.values(loaded).find((value) => value && typeof value === 'object' && 'id' in value);
        } catch {
          continue;
        }
        for (const item of manifest?.navigation ?? []) {
          if (item.surface !== 'developer') continue;
          contributed.push({
            section: 'primary',
            position: item.position,
            item: {
              id: item.id,
              label: item.label,
              path: item.path,
              permission: item.permission,
              icon: item.icon,
            },
          });
        }
      }
    }

    const composed = nav.composeDeveloperNavigation(
      ID,
      contributed,
      new Set([
        ...contributed.map((entry) => entry.item.permission),
        ...nav.coreDeveloperNavigation(ID).flatMap((s) => s.items.map((i) => i.permission)),
      ]),
    );

    for (const item of composed.flatMap((section) => section.items)) {
      if (typeof item.path !== 'string') continue;

      if (!declared.has(item.path)) {
        violations.push(
          violation(
            'packages/contracts/src/navigation.ts',
            1,
            'developer-nav-destinations',
            `the Dev Dashboard rail entry "${item.label}" points at "${item.path}", which no ` +
              `developerPaths or partnerPaths builder produces`,
          ),
        );
        continue;
      }

      if (!servesPath(tree, item.path)) {
        violations.push(
          violation(
            'packages/contracts/src/navigation.ts',
            1,
            'developer-nav-destinations',
            `the Dev Dashboard rail entry "${item.label}" advertises "${item.path}" ` +
              `(${declared.get(item.path)}), which no page serves — clicking it is a 404`,
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * Every declared setting lands in a section a merchant can open.
 *
 * A setting names the settings GROUP it belongs to, and the overlay renders a
 * section by matching that group to the section id. Nothing checked the two
 * agreed, so `group: 'Checkout'` against the section id `checkout` produced a
 * field that was declared, stored, savable through the API — and invisible. The
 * Checkout screen showed an empty-state card while a real setting sat behind
 * it, and no test could see the difference because both halves were correct on
 * their own.
 *
 * The scope covers every module's manifest, so the next module to invent a
 * group name fails the build instead of losing a screen.
 */
/**
 * Every settings row names a glyph the kit can draw.
 *
 * The rail carries nineteen rows plus two organisation ones, and the reference
 * draws an icon on each. A name the kit does not know renders NOTHING — the
 * label shifts left and the row stops matching its neighbours, which is the
 * same failure `navigation-icons-drawable` catches on the main rail and which
 * is invisible to every other test.
 *
 * Distinctness is checked too. Lending one row another's glyph says the two are
 * the same thing: Payments wearing the finance coin reads as Billing, and a
 * merchant looking for where money arrives opens the wrong screen. Five rows do
 * legitimately share a glyph with the MAIN rail — Markets, Apps, Sales
 * channels, Users, Notifications — because the concept is identical; what must
 * not happen is two rows *within* this rail drawing the same shape.
 */
export const settingsIconsAreDrawable = {
  name: 'settings-icons-drawable',
  description: 'Every settings rail row draws a distinct glyph the kit knows (§4.4.1)',
  run(_sources, rootDir) {
    const violations = [];
    const source = 'packages/contracts/src/navigation.ts';

    let icons;
    let nav;
    try {
      icons = require(join(rootDir, 'packages/ui/dist/components/icons.js'));
      nav = require(join(rootDir, 'packages/ui/dist/navigation.js'));
    } catch {
      return violations;
    }

    const rows = [...(nav.SETTINGS_ORG_NAV ?? []), ...(nav.SETTINGS_NAV ?? [])];
    if (rows.length === 0) return violations;

    const seen = new Map();
    for (const row of rows) {
      if (!row.icon) {
        violations.push(
          violation(source, 1, 'settings-icons-drawable',
            `settings row "${row.id}" declares no icon — its label starts where every other ` +
              `row's glyph does, so the row reads as broken beside its neighbours`),
        );
        continue;
      }

      if (!icons.isIconName(row.icon)) {
        violations.push(
          violation(source, 1, 'settings-icons-drawable',
            `settings row "${row.id}" asks for icon "${row.icon}", which the kit cannot draw — ` +
              `the row renders with no glyph at all`),
        );
        continue;
      }

      const owner = seen.get(row.icon);
      if (owner) {
        violations.push(
          violation(source, 1, 'settings-icons-drawable',
            `settings rows "${owner}" and "${row.id}" both draw "${row.icon}" — two rows with ` +
              `one glyph say they are the same thing, and a merchant opens the wrong screen`),
        );
      } else {
        seen.set(row.icon, row.id);
      }
    }

    return violations;
  },
};

export const settingsGroupsResolve = {
  name: 'settings-groups-resolve',
  description: 'Every declared setting names a settings section that exists (§31.9)',
  run(_sources, rootDir) {
    const violations = [];

    let nav;
    try {
      nav = require(join(rootDir, 'packages/ui/dist/navigation.js'));
    } catch {
      return violations;
    }

    const sections = new Set((nav.SETTINGS_NAV ?? []).map((entry) => entry.id));
    // The two organisation-scoped sections are rendered by the overlay above
    // the store list rather than coming from SETTINGS_NAV.
    sections.add('organization-details');
    sections.add('organization-account');
    if (sections.size === 0) return violations;

    const roots = [join(rootDir, 'apps/api/dist/modules')];
    const singles = ['core/platform', 'auth/auth', 'storefront/storefront', 'apps/apps', 'billing/billing'];

    const manifests = [];
    for (const root of roots) {
      if (!existsSync(root)) continue;
      for (const name of readdirSync(root)) {
        manifests.push([`apps/api/src/modules/${name}/${name}.manifest.ts`, join(root, name, `${name}.manifest.js`)]);
      }
    }
    for (const entry of singles) {
      const [dir, base] = entry.split('/');
      manifests.push([
        `apps/api/src/${dir}/${base}.manifest.ts`,
        join(rootDir, 'apps/api/dist', dir, `${base}.manifest.js`),
      ]);
    }

    for (const [source, file] of manifests) {
      if (!existsSync(file)) continue;
      let manifest;
      try {
        const loaded = require(file);
        manifest =
          loaded.default ??
          Object.values(loaded).find((value) => value && typeof value === 'object' && 'id' in value);
      } catch {
        continue;
      }

      for (const setting of manifest?.settings ?? []) {
        if (sections.has(setting.group)) continue;

        const near = [...sections].find((id) => id.toLowerCase() === String(setting.group).toLowerCase());
        violations.push(
          violation(
            source,
            1,
            'settings-groups-resolve',
            `setting "${setting.key}" declares group "${setting.group}", which is not a settings ` +
              `section — the field is savable through the API and invisible in the admin` +
              (near ? `. Did you mean "${near}"?` : ''),
          ),
        );
      }
    }

    return violations;
  },
};

/**
 * Entering a store means scoping the session to it.
 *
 * B17-005 was this exact mistake and it was invisible from every angle except a
 * merchant's: the store switcher did `router.push(pathname.replace('/store/a',
 * '/store/b'))`, so the URL and the chrome moved to the new store while the
 * session stayed scoped to the old one — and the admin painted one store's name
 * over another store's data. Membership checks all passed, because the person
 * was a member of both; nothing leaked to anyone not entitled to it. The lie was
 * on the label, which is the thing a merchant acts on.
 *
 * Only `/enter/{handle}` can fix the scope, because reissuing an httpOnly cookie
 * needs a route handler. So navigating BETWEEN stores by rewriting a path is
 * refused here, in the one place that can refuse it before anybody ships it
 * again.
 *
 * Deliberately narrow. What is refused is NAVIGATING to a store path built by
 * substitution from another store path — `router.push(pathname.replace(…))`.
 * Computing that path is fine and necessary: the fix itself does it, to hand the
 * destination to `/enter/{handle}` as a `returnPath` so the merchant still lands
 * on the screen they were looking at. A rule that banned the substitution would
 * have failed the very code that fixes the bug, which is how a rule teaches
 * people to route around it.
 */
export const storeEntryScopesSession = {
  name: 'store-entry-scopes-session',
  description: 'Moving between stores goes through /enter/{handle}, which scopes the session (§3.5.2)',
  run(sources) {
    const violations = [];

    for (const source of sources) {
      if (!/^apps\/web\//.test(source.relativePath)) continue;
      // The entry route is the thing being mandated; it necessarily builds one.
      if (source.relativePath.includes('app/enter/')) continue;

      const lines = source.text.split('\n');
      lines.forEach((line, index) => {
        if (line.trimStart().startsWith('*') || line.trimStart().startsWith('//')) return;

        const rewrites = /\.replace\(\s*`\/store\/\$\{/.test(line);
        if (!rewrites) return;
        // Only when that path is where we are going. Handing it to the entry
        // route as a return path is the cure, not the disease.
        if (!/router\.(push|replace)\s*\(/.test(line)) return;
        if (line.includes('/enter/')) return;

        violations.push(
          violation(
            source.relativePath,
            index + 1,
            'store-entry-scopes-session',
            'this builds one store\'s path out of another\'s. Rewriting the URL does not rescope the ' +
              'session, so the new store\'s chrome renders over the old store\'s data (B17-005) — ' +
              'navigate to `/enter/{handle}?returnPath=…` instead, which is the only place the scoped ' +
              'session cookie can be reissued',
          ),
        );
      });
    }

    return violations;
  },
};

/**
 * A closed list the API already serves must not be re-typed in the admin.
 *
 * `storeProfileController` ships `timeZones`, `locales`, `currencies` and
 * `countries` to the screen with its own comment explaining why: "a dropdown
 * offering a zone the API refuses is a form that fails on save for a reason the
 * merchant cannot see." `create-forms.ts` then hand-wrote a currency list with
 * four of the domain's five, so CAD was a value the API accepted and the admin
 * could not offer — the B11-001 shape, a form disagreeing with its own API.
 *
 * Deliberately narrow: it looks only for an options/select literal holding
 * three or more ISO currency codes or locale tags. A broader rule would need to
 * know which arrays are closed lists, and a rule that guesses gets allowlist
 * entries added to it until it means nothing.
 */
const closedListsSingleSource = {
  name: 'closed-lists-single-source',
  description: 'The admin reads served closed lists; it does not re-type them (§33.1)',
  run(sources) {
    const violations = [];
    // Currency codes and locale tags are recognisable without a vocabulary:
    // three upper-case letters quoted as a value, or a language-REGION tag.
    const CURRENCY = /'[A-Z]{3}'/g;
    const LOCALE = /'[a-z]{2}-[A-Z]{2}'/g;

    for (const source of sources) {
      if (!source.relativePath.startsWith('apps/web/')) continue;

      const lines = source.text.split('\n');
      // An options literal can span lines, so count matches inside the block a
      // `options:` or `choices:` opener starts rather than per line.
      for (let i = 0; i < lines.length; i += 1) {
        if (!/\b(options|choices)\s*:\s*\[/.test(lines[i])) continue;
        let depth = 0;
        let end = i;
        for (let j = i; j < lines.length; j += 1) {
          depth += (lines[j].match(/\[/g) ?? []).length;
          depth -= (lines[j].match(/\]/g) ?? []).length;
          end = j;
          if (depth <= 0) break;
        }
        const block = lines.slice(i, end + 1).join('\n');
        for (const [pattern, kind, served] of [
          [CURRENCY, 'currency codes', 'currencies'],
          [LOCALE, 'locale tags', 'locales'],
        ]) {
          const found = new Set(block.match(pattern) ?? []);
          if (found.size < 3) continue;
          violations.push(
            violation(
              source.relativePath,
              i + 1,
              'closed-lists-single-source',
              `options literal re-types ${found.size} ${kind} — read the served \`${served}\` list instead of keeping a second copy`,
            ),
          );
        }
        i = end;
      }
    }
    return violations;
  },
};

export const webRules = [
  clientBoundary,
  screenDestinations,
  transportIsThin,
  authorityFromSession,
  canonicalContentUrls,
  devDashboardOwnsStores,
  partnerNavDestinations,
  navigationIconsAreDrawable,
  developerNavDestinations,
  settingsGroupsResolve,
  settingsIconsAreDrawable,
  storeEntryScopesSession,
  closedListsSingleSource,
];
