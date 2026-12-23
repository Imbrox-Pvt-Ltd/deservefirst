/**
 * tools/load/scenarios.mjs
 * The four request shapes whose cost this platform's target depends on.
 *
 * The stated target is 10,000,000 stores and 100,000,000 concurrent users. That
 * number is meaningless as a single figure, because the four things a request
 * can be here do not cost the same: a storefront product page renders a whole
 * commercial theme through a Liquid engine, an admin list is a scoped SQL read
 * serialised to JSON, and a 404 touches neither. Averaging them would produce a
 * capacity number that describes no real traffic mix at all.
 *
 * So each is declared separately, measured separately, and reported separately.
 * Where a scenario cannot run — no theme installed, no session — it says so and
 * is reported as not measured rather than quietly dropped from the table.
 *
 * Layer: tools.
 */

/**
 * Hostname that resolves to a store.
 *
 * `<handle>.<DF_STOREFRONT_HOST>` is what `SqlStoreResolver` matches, and
 * browsers resolve every `*.localhost` label to loopback with nothing in
 * `/etc/hosts` — so this is the development shape of a real storefront host,
 * not a special case the transport knows about.
 */
const STORE_HOST = process.env.DF_LOAD_STORE_HOST ?? 'acme-us.localhost';

/** A published, active product on that store. */
const PRODUCT_PATH = process.env.DF_LOAD_PRODUCT_PATH ?? '/products/oxygen-snowboard';

/**
 * The admin session cookie, as a bare `name=value`.
 *
 * Supplied rather than minted here: logging in is a password hash per call and
 * would dominate a measurement of the read path it is only the prerequisite for.
 */
const SESSION = process.env.DF_LOAD_SESSION ?? '';

/**
 * Every scenario, keyed by the name used on the command line and in the table.
 *
 * `host` is sent as the `Host` header rather than used for DNS — the harness
 * always connects to the same socket, so a scenario cannot accidentally measure
 * name resolution.
 */
export const SCENARIOS = {
  'storefront-product': {
    label: 'Storefront product page',
    why: 'The 100M-concurrency path. A full Liquid render of a real theme.',
    method: 'GET',
    path: PRODUCT_PATH,
    host: STORE_HOST,
    headers: {},
    expect: 200,
  },

  'storefront-home': {
    label: 'Storefront home',
    why: 'The largest page the theme renders; every section, every drop.',
    method: 'GET',
    path: '/',
    host: STORE_HOST,
    headers: {},
    expect: 200,
  },

  'admin-products': {
    label: 'Admin API — products list',
    why: 'Authenticated, tenant-scoped SQL read serialised to JSON.',
    method: 'GET',
    path: '/2026-01/catalog/products',
    host: null,
    headers: SESSION ? { cookie: SESSION } : {},
    expect: 200,
    /** Without a session this measures the 401 path, which is a different thing. */
    requires: SESSION ? null : 'DF_LOAD_SESSION is not set — a signed-in read cannot be measured.',
  },

  'unauth-404': {
    label: 'Unauthenticated 404',
    why: 'The floor. Routing and nothing else — the cost of merely being asked.',
    method: 'GET',
    path: '/2026-01/__no-such-route',
    host: null,
    headers: {},
    expect: 404,
  },
};

export const SCENARIO_NAMES = Object.keys(SCENARIOS);
