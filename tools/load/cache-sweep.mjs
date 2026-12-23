/**
 * tools/load/cache-sweep.mjs
 * Which storefront pages are actually served from the page cache.
 *
 * The page cache is the single largest lever on this platform's stated target:
 * a cached page costs a dictionary lookup and an uncached one costs a full
 * Liquid render of the whole theme — measured at 98.6 ms of CPU per product
 * page. So "is the cache working" is not a detail of the capacity table, it is
 * most of it.
 *
 * The handler already answers the question honestly: it puts the reason in
 * `x-cache`, specifically so that "why is this page not cached" is not a
 * question that costs somebody an afternoon. This asks every page type and
 * tallies the reasons, which is the difference between knowing the cache is off
 * for one URL and knowing it is off for all of them.
 *
 * Each path is requested TWICE. A cache that works cannot report `miss` twice
 * for the same URL, so the second answer is the one that matters.
 *
 * Usage:
 *   node tools/load/cache-sweep.mjs --url http://127.0.0.1:5718 [--host acme-us.localhost]
 *
 * `--url` (or `DF_LOAD_URL`) is required. A default port would measure whichever
 * API happened to be listening there.
 *
 * Layer: tools.
 */

import http from 'node:http';

function flag(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function requiredUrl() {
  const value = flag('url', process.env.DF_LOAD_URL);
  if (!value) {
    console.error('cache-sweep: pass --url or set DF_LOAD_URL. This harness does not guess a port.');
    process.exit(2);
  }
  return value;
}

const TARGET = new URL(requiredUrl());
const HOST = flag('host', process.env.DF_LOAD_STORE_HOST ?? 'acme-us.localhost');

/**
 * One path per page type the storefront can serve.
 *
 * A 404 among these is information too — it means this seed has no record of
 * that kind, not that the page type is broken — so the sweep reports the status
 * beside the cache verdict rather than filtering.
 */
const PATHS = [
  '/',
  '/products/oxygen-snowboard',
  '/products/short-sleeve-tshirt',
  '/collections/all',
  '/collections/snowboards',
  '/cart',
  '/search?q=snow',
  '/pages/about',
  '/blogs/news',
  '/policies/refund-policy',
  '/sitemap.xml',
  '/robots.txt',
  '/assets/theme.css',
  '/404-does-not-exist',
];

function ask(path) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: TARGET.hostname,
        port: Number(TARGET.port || 80),
        path,
        method: 'GET',
        // `node:http`, because `fetch` silently drops a `host` header and every
        // request would land on the no-such-store page instead of the store.
        headers: { host: HOST },
      },
      (response) => {
        response.resume();
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            cache: response.headers['x-cache'] ?? '(no x-cache header)',
            cacheControl: response.headers['cache-control'] ?? '',
          }),
        );
      },
    );
    request.on('error', reject);
    request.end();
  });
}

const reasons = new Map();
let hits = 0;

console.log(`${TARGET.origin} · Host: ${HOST}\n`);
console.log(`${'path'.padEnd(32)}${'status'.padStart(7)}  second request's x-cache`);

for (const path of PATHS) {
  await ask(path);
  const second = await ask(path);
  if (second.cache === 'hit') hits += 1;
  reasons.set(second.cache, (reasons.get(second.cache) ?? 0) + 1);
  console.log(`${path.padEnd(32)}${String(second.status).padStart(7)}  ${second.cache}`);
}

console.log('\n— verdicts —');
for (const [reason, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`${String(count).padStart(3)} × ${reason}`);
}

console.log(
  `\n${hits} of ${PATHS.length} paths were served from the page cache on a repeat request.`,
);

/**
 * Non-zero exit when nothing at all is cached.
 *
 * Not a test — this needs a running storefront and is not wired into `check` —
 * but a sweep whose result is only ever printed is one nobody notices has
 * changed. Zero hits across every page type is a capacity fact worth an exit
 * code.
 */
if (hits === 0) {
  console.log('Not one page type is cached. Every request renders the theme from source.');
  process.exit(1);
}
