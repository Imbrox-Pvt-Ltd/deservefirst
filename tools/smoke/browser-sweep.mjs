/**
 * tools/smoke/browser-sweep.mjs
 * Every page, in a real browser, reporting what only a browser can see.
 *
 * This exists because a green build and 1,400 passing tests hid, in one night:
 * an admin screen with no colours at all, a theme editor whose preview showed
 * the admin, a storefront whose every stylesheet pointed at a host that was not
 * listening, a filter that rendered `cartType: ,` and killed every script on
 * the page, and a settings section that rendered nothing. Not one of them was
 * visible to a test that asserts on HTML, because every one of them returned
 * 200 with a page-shaped body.
 *
 * So this checks the things a fetch cannot: does the JavaScript throw, does
 * every asset the page references actually load, and did the page render
 * anything at all.
 *
 * Playwright is NOT a dependency of this repository. It is a large install and
 * nobody should be made to download a browser to run `pnpm test`. If it is
 * absent this exits 0 with an explanation — a skipped check that says so is
 * honest; one that quietly passes is not.
 *
 * Usage:
 *   node tools/smoke/browser-sweep.mjs --admin URL --store ORIGIN [--json]
 *
 * Both URLs are required. A default of localhost:5100 / :5200 would walk
 * whichever stack happened to be listening there, which on a shared machine is
 * somebody else's lane.
 *
 * Layer: tools.
 */

const AS_JSON = process.argv.includes('--json');

/**
 * Failures that are environmental rather than defects.
 *
 * Kept as an explicit, commented list rather than a loose regex: every entry
 * here is something a reader is entitled to challenge.
 */
const EXPECTED = [
  // No font library is hosted, by decision. Every theme asks for its webfonts
  // and every one 404s; that is the configured state, not a regression.
  /\/assets\/fonts\//,
  // A favicon nobody has uploaded.
  /favicon\.ico/,
];

function argValue(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requiredUrl(flag, envName) {
  const value = argValue(flag) ?? process.env[envName];
  if (!value) {
    console.error(
      `browser-sweep: pass ${flag} or set ${envName}. This harness does not guess a port.`,
    );
    process.exit(2);
  }
  return value;
}

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.log(
    'browser-sweep: skipped — Playwright is not installed.\n' +
      '  This check needs a real browser and Playwright is deliberately not a\n' +
      '  dependency of this repository. To run it:  pnpm add -Dw playwright && npx playwright install chromium',
  );
  process.exit(0);
}

const ADMIN = requiredUrl('--admin', 'DF_ADMIN_URL');
const STORE = requiredUrl('--store', 'DF_STORE_ORIGIN');

const STOREFRONT_PATHS = [
  { path: '/', expect: 200 },
  { path: '/collections', expect: 200 },
  { path: '/cart', expect: 200 },
  { path: '/search?q=a', expect: 200 },
  // The 404 template is a page too, and it must be served with a 404 — a soft
  // 404 tells a crawler the page exists.
  { path: '/this-path-does-not-exist', expect: 404 },
];

/**
 * The admin pages reachable without a store in the URL.
 *
 * Anything under `/store/{handle}` needs a session and a store, which this does
 * not have — that is what `apps/api/tests/*.e2e.test.mjs` are for. What is here
 * is what an anonymous visitor can reach, plus the two that redirect, because a
 * redirect that stops redirecting is its own kind of broken.
 */
const ADMIN_PATHS = [
  { path: '/login', expect: 200 },
  { path: '/lookup', expect: 200 },
  { path: '/forgot-password', expect: 200 },
  // No token: the honest answer is a page saying the link is incomplete, not a
  // crash and not a silent success.
  { path: '/verify-email', expect: 200 },
  { path: '/reset-password', expect: 200 },
  { path: '/partners/signup', expect: 200 },
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const findings = [];

for (const target of [
  ...ADMIN_PATHS.map((entry) => ({ ...entry, base: ADMIN, surface: 'admin' })),
  ...STOREFRONT_PATHS.map((entry) => ({ ...entry, base: STORE, surface: 'storefront' })),
]) {
  /**
   * Deduplicated by message.
   *
   * A theme that calls a missing global in seven places reports it seven times,
   * and a report where one fault fills the screen is a report nobody reads to
   * the end. The count is kept, because "seven call sites" is different from
   * "one".
   */
  const seen = new Map();
  const note = (kind, detail) => {
    const key = `${kind}::${detail}`;
    const existing = seen.get(key);
    if (existing) existing.count += 1;
    else seen.set(key, { kind, detail, count: 1 });
  };

  const onPageError = (error) => note('javascript', error.message.slice(0, 160));
  const onRequestFailed = (request) => {
    if (EXPECTED.some((pattern) => pattern.test(request.url()))) return;
    note('request-failed', `${request.url().slice(0, 120)} — ${request.failure()?.errorText ?? ''}`);
  };
  const onResponse = (response) => {
    if (response.status() < 400) return;
    if (EXPECTED.some((pattern) => pattern.test(response.url()))) return;
    // The page's own status is judged separately, below.
    if (response.url() === target.base + target.path) return;
    note('sub-resource', `${response.status()} ${response.url().slice(0, 120)}`);
  };

  page.on('pageerror', onPageError);
  page.on('requestfailed', onRequestFailed);
  page.on('response', onResponse);

  let status = 0;
  try {
    const response = await page.goto(target.base + target.path, {
      waitUntil: 'networkidle',
      timeout: 30_000,
    });
    status = response?.status() ?? 0;
  } catch (error) {
    note('navigation', String(error).split('\n')[0].slice(0, 160));
  }

  const text = await page
    .evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim())
    .catch(() => '');

  page.off('pageerror', onPageError);
  page.off('requestfailed', onRequestFailed);
  page.off('response', onResponse);

  if (status !== target.expect) note('status', `expected ${target.expect}, got ${status}`);
  // A page-shaped body with nothing in it is the exact failure this file exists
  // to catch, so it is a finding rather than a curiosity.
  if (status === target.expect && text.length < 40) note('empty', `${text.length} characters rendered`);

  findings.push({ surface: target.surface, path: target.path, status, problems: [...seen.values()] });
}

await browser.close();

const failing = findings.filter((entry) => entry.problems.length > 0);

if (AS_JSON) {
  console.log(JSON.stringify({ findings }, null, 2));
} else {
  for (const entry of findings) {
    const mark = entry.problems.length === 0 ? 'ok  ' : 'FAIL';
    console.log(`${mark} ${String(entry.status).padEnd(3)} ${entry.surface}${entry.path}`);
    for (const problem of entry.problems) {
      const times = problem.count > 1 ? ` (×${problem.count})` : '';
      console.log(`       ${problem.kind}: ${problem.detail}${times}`);
    }
  }
  console.log(
    failing.length === 0
      ? `\nbrowser-sweep: ${findings.length} pages, nothing to report.`
      : `\nbrowser-sweep: ${failing.length} of ${findings.length} pages have something wrong.`,
  );
}

/**
 * Exits non-zero on a finding, so this can gate a pipeline once the known
 * theme-compatibility failure is decided one way or the other. It is not in
 * `pnpm ci` yet for exactly that reason: a check that is expected to fail
 * teaches everyone to ignore it.
 */
process.exit(failing.length === 0 ? 0 : 1);
