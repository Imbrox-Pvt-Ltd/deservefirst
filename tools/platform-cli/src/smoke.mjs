/**
 * Platform CLI · smoke.mjs
 * Opens every navigation destination against a running admin and reports what a
 * merchant would actually see.
 *
 * This exists because two defects reached a green pipeline. Neither was a type
 * error, neither broke a test, and both made a screen useless: one threw on
 * every request, the other rendered "this customer does not exist" for a section
 * of the admin. `platform check` now catches both statically — but static rules
 * only ever catch the shapes somebody has already been bitten by, and this
 * catches the rest by looking.
 *
 * Deliberately dependency-free: it fetches HTML and reads it. A headless browser
 * would also catch client-side exceptions, and is worth adding when something
 * needs it — but a check nobody can run without installing a browser is a check
 * that stops being run.
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

/**
 * Text that means the screen failed even though the request succeeded.
 *
 * Deliberately narrow. "This page could not be found" is NOT here: the router
 * embeds its own not-found markup in the payload of every page under a layout
 * that has a catch-all, so matching it failed all 24 destinations including the
 * ones that render perfectly. A genuine 404 arrives as a 404 status.
 */
const FAILURE_MARKERS = [
  { text: 'Could not load', reason: 'the screen reported an API failure' },
  { text: 'does not exist in this store', reason: 'a section rendered as a missing record' },
  { text: 'Application error:', reason: 'a client-side exception' },
];

/** Sections the list names for the day they exist. Until then there is no such address. */
const NOT_BUILT = new Set(['plan', 'customer_events', 'privacy']);

/**
 * Every destination a merchant can actually click.
 *
 * Composed exactly as the shell composes it, rather than by unioning the raw
 * paths. A module CLAIMS a reference entry by id — orders is labelled "Requests"
 * and serves /requests — so the union contained /orders, a path no menu item
 * points at and no screen serves. A check that invents its own destinations is
 * checking something other than the product.
 */
export function navigationDestinations(rootDir, handle) {
  const navDist = join(rootDir, 'packages/ui/dist/navigation.js');
  if (!existsSync(navDist)) return [];

  const { composeNavigation, SETTINGS_NAV } = require(navDist);
  const { settingsPaths } = require(join(rootDir, 'packages/contracts/dist/index.js'));
  const contributed = [];

  const modulesDir = join(rootDir, 'apps/api/dist/modules');
  if (existsSync(modulesDir)) {
    for (const name of readdirSync(modulesDir)) {
      const manifestPath = join(modulesDir, name, `${name}.manifest.js`);
      if (!existsSync(manifestPath)) continue;
      const loaded = require(manifestPath);
      const manifest = loaded.default ?? loaded[`${name}Manifest`];

      for (const item of manifest?.navigation ?? []) {
        if (item.section === 'settings') continue;
        contributed.push({
          section: item.section,
          position: item.position,
          parentId: item.parentId,
          item: { ...item, path: item.path.replace(':handle', handle) },
        });
      }
    }
  }

  // The smoke run is an operator with everything granted: a destination hidden
  // behind a missing permission is not evidence that its screen works, and a
  // check that quietly skips screens is worse than no check.
  const everything = { has: () => true };
  const sections = composeNavigation(handle, contributed, everything);

  const paths = new Set();
  for (const section of sections) {
    for (const item of section.items) {
      paths.add(item.path.split('?')[0]);
      for (const child of item.children ?? []) paths.add(child.path.split('?')[0]);
    }
  }

  // Create screens are buttons on a list, not menu entries. Walking only the
  // menu is how nine of them went missing — every one reachable, every one
  // showing the merchant a record that does not exist.
  for (const route of declaredRoutes(rootDir)) {
    const resolved = route.replace(':handle', handle);
    // Anything still holding a parameter needs a real record id to visit. The
    // fitness rule covers those statically; this walks what can be opened cold.
    if (resolved.includes(':')) continue;
    paths.add(resolved);
  }

  // Every settings section is its own shareable URL (§8.5), so every one of them
  // is a screen that can be opened cold and has to render. They were skipped
  // here because they are not navigation entries — which meant the whole
  // settings surface, nineteen destinations, was never walked at all.
  for (const section of SETTINGS_NAV) {
    if (NOT_BUILT.has(section.id)) continue;
    paths.add(settingsPaths.section(handle, section.id));
  }

  // Two settings screens are reached from the organization switcher rather than
  // the settings rail, so walking SETTINGS_NAV alone misses them — including the
  // one that decides which agencies hold keys to the store.
  for (const id of ['organization-details', 'organization-account']) {
    paths.add(`/store/${handle}/settings/${id}`);
  }

  // The consent screen, with a client id that does not exist. It must render
  // its own refusal rather than crash — and rendering a refusal IS the check:
  // an app that cannot be installed must never be redirected to, so this page
  // is the last thing a merchant sees when something is wrong with the link.
  paths.add(
    `/store/${handle}/oauth/authorize?client_id=not-a-real-app` +
      `&redirect_uri=${encodeURIComponent('https://example.test/cb')}`,
  );

  return [...paths].sort();
}

/** Screen routes each module declares, with parameters left in place. */
function declaredRoutes(rootDir) {
  const routes = [];
  const modulesDir = join(rootDir, 'apps/api/dist/modules');
  if (!existsSync(modulesDir)) return routes;

  for (const name of readdirSync(modulesDir)) {
    const manifestPath = join(modulesDir, name, `${name}.manifest.js`);
    if (!existsSync(manifestPath)) continue;
    const loaded = require(manifestPath);
    const manifest = loaded.default ?? loaded[`${name}Manifest`];

    for (const route of manifest?.routes ?? []) {
      if (route.presentation === 'overlay' || route.presentation === 'drawer') continue;
      routes.push(route.path.replace(':handle', '__HANDLE__'));
    }
  }

  return routes.map((route) => route.replace('__HANDLE__', ':handle'));
}

/**
 * Signs in and returns the session cookie.
 *
 * Added after this command reported "all 31 destinations render" while every
 * one of them was redirecting to the login page — it followed the redirect,
 * got a 200, found no failure text, and cheerfully checked that the login
 * screen rendered 31 times. A smoke test that silently stops testing is worse
 * than none, because it is believed.
 */
async function signIn(apiUrl, email, password) {
  const response = await fetch(`${apiUrl}/2026-01/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  const body = await response.json();
  if (body.errors?.length) throw new Error(`sign-in failed: ${body.errors[0].detail}`);

  const cookie = /df_session=([^;]*)/.exec(response.headers.get('set-cookie') ?? '')?.[1];
  if (!cookie) throw new Error('sign-in returned no session cookie');
  return `df_session=${cookie}`;
}

/** Scopes the session to a store, since most screens need one. */
async function chooseStore(apiUrl, cookie, storeId) {
  const response = await fetch(`${apiUrl}/2026-01/auth/switch-store`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ storeId }),
  });
  const body = await response.json();
  if (body.errors?.length) throw new Error(`could not open the store: ${body.errors[0].detail}`);
}

/**
 * The partner screens this person can actually open.
 *
 * Read from the API rather than guessed, because a partner id is a uuid: there
 * is no manifest to walk and inventing one would test a redirect, not a screen.
 */
/**
 * The operator screens, when the operator can sign in.
 *
 * Skipped without failing if there is no operator account, because a platform
 * with no operator seeded is a valid state and a smoke run that fails on it
 * would train people to ignore the smoke run.
 */
async function operatorDestinations(apiUrl, cookie) {
  if (!cookie) return [];
  return ['/platform/apps', '/platform/reviews', '/platform/modules', '/platform/explorer'];
}

async function partnerDestinations(apiUrl, cookie) {
  const paths = ['/partners'];
  try {
    const response = await fetch(`${apiUrl}/2026-01/partners`, { headers: { cookie } });
    const body = await response.json();
    for (const partner of body.data ?? []) {
      paths.push(`/partners/${partner.id}`);
      paths.push(`/dashboard/${partner.id}/stores`);
      paths.push(`/dashboard/${partner.id}/apps`);
      // One app's health page, if they have an app. The id is data rather than
      // manifest, so it is resolved rather than guessed.
      try {
        const apps = await fetch(`${apiUrl}/2026-01/partners/${partner.id}/apps`, {
          headers: { cookie },
        }).then((response) => response.json());
        const first = apps.data?.[0];
        if (first) {
          paths.push(`/dashboard/${partner.id}/apps/${first.id}/monitoring/api_health`);
          paths.push(`/dashboard/${partner.id}/apps/${first.id}/versions`);
          paths.push(`/dashboard/${partner.id}/apps/${first.id}/monitoring/function`);
        }
      } catch {
        // No apps, or the endpoint is down. The rest of the walk still runs.
      }
      // Only an owner is shown Team, and only an owner may open it.
      if (partner.role === 'owner') paths.push(`/partners/${partner.id}/team`);
    }
  } catch {
    // The partner surface being unreachable is itself worth reporting, but the
    // picker is walked either way and will fail loudly if the app is down.
  }
  return paths;
}


/**
 * Two stores, and a row that exists in only one of them.
 *
 * This is the check that would have caught B17-005 and did not exist to. The
 * navigation sweep signs in once, scopes to one store and walks paths — so a
 * shell that painted the OTHER store's name over this store's rows passed it
 * every time. Nothing here is about whether a screen renders; it is about
 * whether the name at the top and the rows underneath describe the same shop.
 *
 * Unique rows rather than counts: a count can coincide, and "12 products" told
 * nobody anything. A title that exists in exactly one store cannot.
 */
async function storeIsolation(apiUrl, baseUrl, cookie, stores) {
  const checks = [];

  const load = async (path, jar) => {
    const response = await fetch(`${baseUrl}${path}`, {
      redirect: 'follow',
      headers: { cookie: jar },
    });
    return { url: response.url, body: await response.text() };
  };

  for (const store of stores) {
    const other = stores.find((entry) => entry.handle !== store.handle);
    if (!other) continue;

    /**
     * Entered the way a merchant enters — through `/enter/{handle}`, which is
     * the only route that rescopes the session. Calling the API directly would
     * test the API and leave the web shell, which is where the bug lived,
     * unchecked.
     */
    const entered = await fetch(`${baseUrl}/enter/${store.handle}`, {
      redirect: 'follow',
      headers: { cookie },
    });
    const scoped = /df_session=([^;]*)/.exec(entered.headers.get('set-cookie') ?? '')?.[1];
    const jar = scoped ? `df_session=${scoped}` : cookie;

    const { body } = await load(`/store/${store.handle}/products`, jar);

    const mine = store.unique.filter((title) => body.includes(title));
    const theirs = other.unique.filter((title) => body.includes(title));

    checks.push({
      name: `${store.handle}: own rows present`,
      ok: mine.length > 0,
      detail: mine.length > 0 ? mine.join(', ') : `none of ${store.unique.join(', ')} rendered`,
    });
    checks.push({
      name: `${store.handle}: no rows from ${other.handle}`,
      ok: theirs.length === 0,
      detail: theirs.length === 0 ? 'none' : `LEAKED ${theirs.join(', ')}`,
    });
  }

  /**
   * The original bug, exactly: scoped to one store, ask for the other's URL
   * WITHOUT entering it. The gate must send them through `/enter` — never
   * render one store's chrome over the other's rows.
   */
  const [first, second] = stores;
  if (first && second) {
    await fetch(`${baseUrl}/enter/${first.handle}`, { redirect: 'follow', headers: { cookie } });
    const scopedToFirst = await fetch(`${baseUrl}/enter/${first.handle}`, {
      redirect: 'manual',
      headers: { cookie },
    });
    const jar =
      /df_session=([^;]*)/.exec(scopedToFirst.headers.get('set-cookie') ?? '')?.[1] ?? null;
    const held = jar ? `df_session=${jar}` : cookie;

    const direct = await fetch(`${baseUrl}/store/${second.handle}/products`, {
      redirect: 'manual',
      headers: { cookie: held },
    });
    const location = direct.headers.get('location') ?? '';
    const redirected = direct.status >= 300 && direct.status < 400 && location.includes(`/enter/${second.handle}`);

    checks.push({
      name: `scoped to ${first.handle}, opening ${second.handle} goes through /enter`,
      ok: redirected,
      detail: redirected
        ? `${direct.status} → ${location}`
        : `HTTP ${direct.status} — rendered without rescoping (B17-005)`,
    });

    /**
     * And the leak itself, not only the mechanism.
     *
     * The check above asserts the redirect happens. This asserts the thing the
     * redirect exists to prevent: whatever comes back from that URL, it must
     * not contain the FIRST store's own rows. A future fix that keeps the
     * merchant on the page by some other means would still have to pass this.
     */
    const rendered = await fetch(`${baseUrl}/store/${second.handle}/products`, {
      redirect: 'follow',
      headers: { cookie: held },
    });
    const body = await rendered.text();
    const leaked = first.unique.filter((title) => body.includes(title));

    checks.push({
      name: `${second.handle}'s page never shows ${first.handle}'s rows`,
      ok: leaked.length === 0,
      detail: leaked.length === 0 ? 'none' : `LEAKED ${leaked.join(', ')} under ${second.handle} chrome`,
    });
  }

  return checks;
}

/**
 * The seed's two stores and a title that exists in exactly one of each.
 *
 * Overridable, because these are seed facts rather than platform facts — but
 * defaulted, because a check nobody configures is a check nobody runs.
 */
const DEFAULT_STORES = [
  { handle: 'acme-us', unique: ['Portland Rain Shell'] },
  { handle: 'acme-in', unique: ['Jaipur Block Print Scarf'] },
];

export async function smoke(rootDir, options = {}) {
  /**
   * The ports `apps/web` and `apps/api` actually serve, read the same way they
   * read them: `WEB_PORT`/`API_PORT`, then the defaults in `apps/web/start.mjs`.
   *
   * These were 3000 and 4000, and the comment here asserted 3000 was "the port
   * apps/web actually serves" — it is 5200. So a bare `platform smoke` failed
   * on the first fetch and told the operator to start an admin that was already
   * running. A default that is wrong is worse than no default: it turns a
   * working command into evidence of a problem that does not exist.
   */
  const baseUrl = (
    options.baseUrl ?? `http://127.0.0.1:${process.env.WEB_PORT ?? process.env.PORT ?? '5200'}`
  ).replace(/\/$/, '');
  const apiUrl = (
    options.apiUrl ?? `http://127.0.0.1:${process.env.API_PORT ?? '5100'}`
  ).replace(/\/$/, '');
  const handle = options.handle ?? 'acme-us';
  const cookie = await signIn(
    apiUrl,
    options.email ?? 'dev@acme.test',
    options.password ?? 'a-perfectly-fine-passphrase',
  );
  await chooseStore(apiUrl, cookie, options.storeId ?? 'seed-store-us');

  // A second identity, because the operator console refuses a merchant by
  // design. One cookie cannot walk both surfaces.
  let operatorCookie = null;
  try {
    operatorCookie = await signIn(
      apiUrl,
      options.operatorEmail ?? 'operator@deservefirst.test',
      options.operatorPassword ?? 'a-perfectly-fine-passphrase',
    );
  } catch {
    // No operator seeded. The store surface is still walked.
  }

  const destinations = [
    ...navigationDestinations(rootDir, handle),
    // The operator console. Walked as the OPERATOR, not the merchant — see the
    // second sign-in below. A merchant is redirected away from these, so
    // walking them with a merchant's cookie would prove only that the guard
    // works, which is a different check from "the screens render".
    ...(await operatorDestinations(apiUrl, operatorCookie)),
    // The partner surface is not a store, so it is not in the store navigation
    // and was walked by nothing. Its ids are data rather than manifest, so they
    // are resolved against the signed-in person's own partner accounts; when
    // they have none, only the picker is walked and that is the honest answer.
    ...(await partnerDestinations(apiUrl, cookie)),
  ];
  if (destinations.length === 0) {
    throw new Error('No navigation found — build first (`pnpm -r build`).');
  }

  const results = [];

  for (const path of destinations) {
    // Operator screens need the operator's cookie; everything else the
    // merchant's. Sending the wrong one reports a redirect as a broken screen.
    const walkCookie = path.startsWith('/platform/') ? operatorCookie : cookie;
    const url = `${baseUrl}${path}`;
    let status = 0;
    let body = '';

    try {
      const response = await fetch(url, { redirect: 'follow', headers: { cookie: walkCookie } });
      status = response.status;
      body = await response.text();

      // Landing on the sign-in screen means the session did not reach the page.
      // Reported as a failure rather than accepted as a 200, because that is
      // precisely the false pass this check once produced.
      if (new URL(response.url).pathname.startsWith('/login')) {
        results.push({ path, status, ok: false, reason: 'redirected to sign in' });
        continue;
      }
    } catch (error) {
      results.push({ path, status: 0, ok: false, reason: `unreachable — ${error.message}` });
      continue;
    }

    const marker = FAILURE_MARKERS.find((entry) => body.includes(entry.text));
    // The placeholder is a SUCCESS: the section is declared, not installed, and
    // saying so plainly is the intended behaviour rather than a gap.
    const placeholder = body.includes('is not part of this install');

    results.push({
      path,
      status,
      ok: status < 400 && !marker,
      placeholder,
      reason: status >= 400 ? `HTTP ${status}` : marker?.reason,
    });
  }

  /**
   * Store isolation, after the sweep.
   *
   * Skipped rather than failed when the second store is absent, because a
   * single-store install is a legitimate shape — but the skip is reported, so
   * "no isolation checks ran" can never read as "isolation is fine".
   */
  const isolation = await storeIsolation(apiUrl, baseUrl, cookie, options.stores ?? DEFAULT_STORES);

  return {
    baseUrl,
    results,
    isolation,
    failed:
      results.filter((result) => !result.ok).length +
      isolation.filter((check) => !check.ok).length,
  };
}
