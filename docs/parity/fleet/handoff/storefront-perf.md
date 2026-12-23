# BLOCK · storefront-perf

| | |
|---|---|
| Branch | `fleet/storefront-perf` off `21147cf` |
| Territory | `apps/api/src/storefront/**` (exclusive write) |
| Gaps | B82-022, B82-023, B82-024 |
| Stack | `API_PORT=5700`, database `deservefirst_perf` |

---

## The one-sentence result

A storefront product page went from **9.0 to 3,048 requests/second** on one API process, because
the three gaps compound: the theme is now read from disk once instead of 132 times per request, it
is parsed once instead of on every request, and — the one that was supposed to be impossible — the
page itself is now cached for the visitors it is genuinely the same page for.

The cost of a page-cache HIT, which the register could only bound between 18.3 µs and 106 ms
because it had never once happened, is **p50 0.31 ms**.

---

## Provenance

Apple M3, 8 cores, 16 GB, node v22.17.0, `tools/load/harness.mjs`, 10 s per cell after a 2 s
warm-up, `--scenario storefront-product`. Other agents were building concurrently throughout; the
load average at each cell is in the table, because an absolute number on a shared machine means
nothing beside it.

A fresh worktree cannot serve a storefront page (**B82-021**), so this ran on a hand-built
database: `db:sync` + `seed` into `deservefirst_perf`, one `themes` row inserted by hand
(`source_ref = 'broadcast'`, `role = 'main'`, `source_kind = 'filesystem'`), `theme/broadcast`
copied in from the main checkout because `theme/` is gitignored, and
`DF_STOREFRONT_HOST=localhost` + `DF_THEME_ROOT=theme`. Every HTTP check used `node:http`, never
`fetch` (**B82-026**).

The *before* figures were taken from the same binary with `DF_THEME_ENGINE_POOL=0
DF_THEME_CACHE_MS=0 DF_PAGE_CACHE_TTL=0`, which restores the three behaviours the register
describes. Reverting the tree was not permitted in this sandbox, and an A/B inside one build is in
any case the stronger comparison: same seed, same theme, same machine, same minute.

---

## Measured

Storefront product page, `/products/oxygen-snowboard`:

| build | conc | req/s | p50 | p95 | p99 | err% | load |
|---|---|---|---|---|---|---|---|
| **before** — all three gaps open | 1 | **9.0** | 106.85 ms | 116.23 ms | 374.62 ms | 0 | 3.88 |
| | 8 | 14.3 | 548.47 ms | 726.40 ms | 754.82 ms | 0 | 4.05 |
| | 32 | 14.7 | 2162.57 ms | 2238.27 ms | 2241.91 ms | 0 | 3.82 |
| **+ B82-023 + B82-024** — render path only, page cache still never hits | 1 | **32.3** | 30.47 ms | 33.60 ms | 38.05 ms | 0 | 5.01 |
| | 8 | 38.3 | 198.24 ms | 280.97 ms | 503.12 ms | 0 | 4.55 |
| | 32 | 39.1 | 759.47 ms | 994.41 ms | 1068.01 ms | 0 | 4.43 |
| **+ B82-022** — all three fixed, defaults | 1 | **3047.7** | 0.31 ms | 0.35 ms | 0.70 ms | 0 | 10.47 |
| | 8 | 4063.4 | 1.61 ms | 3.58 ms | 3.82 ms | 0 | 8.73 |
| | 32 | 4110.3 | 7.49 ms | 8.15 ms | 15.12 ms | 0 | 7.92 |

Storefront home, all three fixed, concurrency 8: **2,748.8 req/s**, p50 2.04 ms, p95 4.40 ms, at
load 7.17.

The 9.0 req/s *before* figure corroborates `load-observability`'s independently measured 15.7
req/s for the same page: theirs was taken at higher concurrency, where this build measures 14.3 and
14.7.

### What each number is a number OF

The 3,048 figure is a **cache hit**, and the harness is 100% cookieless, so it is the ceiling
rather than a traffic mix. The two figures to carry forward are the per-request costs:

- a hit costs **p50 0.31 ms**
- a miss costs **p50 30.5 ms** — itself down from 106.9 ms

So the throughput of real traffic is a blend set by what fraction of visitors arrive without a cart
cookie. Crawlers, first-time visitors and bounce traffic are all in that fraction; a shopper
mid-order is not. The register's "roughly 20× **if** a 95% hit rate is reachable" was conditional on
a hit rate; this replaces the conditional with two measured costs and a mix anyone can apply.

### `tools/load/cache-sweep.mjs`, the register's own instrument

Was `0 of 14`. Now **7 of 14**:

```
/                                200  hit
/products/oxygen-snowboard       200  hit
/products/short-sleeve-tshirt    200  hit
/collections/all                 200  hit
/collections/snowboards          200  hit
/cart                            200  hit
/search?q=snow                   200  hit
/pages/about                     404  bypass: status 404
/blogs/news                      404  bypass: status 404
/policies/refund-policy          404  bypass: status 404
/sitemap.xml                     200  bypass: not HTML
/robots.txt                      200  bypass: not HTML
/assets/theme.css                200  bypass: not HTML
/404-does-not-exist              404  bypass: status 404
```

The remaining seven are not failures: four are 404s because this seed has no pages, blogs or
policies, and three are not HTML. **Of the seven cacheable HTML pages this database can serve,
seven are cached.**

---

## B82-022 — how the deadlock was broken, and what was NOT done

Both decisions in the register were correct and neither was changed. What was wrong was the
question. `personal.touched()` asked *did this render read the cart*, which is true on every page
of every theme that prints a cart count — so the answer was never useful. The question that
separates a leak from a shareable page is *was the cart it read anybody's*.

A visitor with no draft-request cookie has an empty cart **by construction**: `draftRequest(null)`
returns `{ items: [] }` without reading a row. The badge renders zero, and that zero is the correct
value for every visitor who arrives without a cookie. So:

- `PersonalData.watch(value, shared?)` gains a flag, defaulting to `false` — the cautious reading
  for a caller that has not thought about it. The cart is watched with `shared: token === null`.
- `touchedOwn()` is what withholds the cache key; `touched()` still governs `cache-control`.
- `decideCacheable` gains a `hasCart` clause, checked *before* the generic "the render refused
  caching" so the header names the real reason.
- `serveCached` skips the **lookup** for any request carrying a cart cookie.

Both gates are on the COOKIE, not on the cart being empty, and that distinction is the load-bearing
one. A shopper whose basket happens to be empty renders identical bytes today, so serving them the
stored page looks safe — but the key would not change when they added something, and their next
page would tell them their basket was empty.

**The placeholder-and-fill-client-side approach was investigated and deliberately not implemented.**
It is the right long-term answer and it is a larger piece of work than it looks: you cannot
placeholder arbitrary Liquid output. `{{ cart.item_count }}` in an attribute is tractable, but a
theme that renders a whole cart drawer in its header — Broadcast does — would get a
placeholder-shaped hole, and getting that wrong ships a page with somebody's line items replaced by
a marker. It needs a documented theme contract, an injected script, an endpoint, and a rule for
every personal field a theme might print. Doing it badly is worse than not doing it, and the
cookie-gated cache gets most of the available win with a property that can be proved in a
paragraph. Recommended as a follow-up, after a decision about what the platform promises themes.

`cache-control` stays `private, no-store` for any page that read the cart at all, which is
deliberately stricter than what we ourselves store: our cache can see the cookie, a CDN keyed on the
URL cannot. Making it `public` needs a `Vary` a shared cache will honour — separate work, separate
risk.

### Isolation proof

Against the running storefront, the reference theme, and two hand-built baskets of 2 and 5:

```
visitor with no cart (1st)    200  cart.item_count=0   x-cache: miss
visitor with no cart (2nd)    200  cart.item_count=0   x-cache: hit
shopper A (basket of 2)       200  cart.item_count=2   x-cache: bypass: the visitor is carrying a cart
shopper B (basket of 5)       200  cart.item_count=5   x-cache: bypass: the visitor is carrying a cart
shopper A again               200  cart.item_count=2   x-cache: bypass: the visitor is carrying a cart
visitor with no cart (3rd)    200  cart.item_count=0   x-cache: hit
shopper B again               200  cart.item_count=5   x-cache: bypass: the visitor is carrying a cart
```

Seven unit cases in `tests/page-cache-cart.test.mjs` assert the same properties and read the stored
entry directly to confirm the cache holds only `data-cart-count="0"`. Each was falsified: removing
the lookup gate fails three of them, removing the store gate fails five.

---

## B82-023 — why nobody had simply set `cache`

Setting liquidjs's `cache` option on a per-request engine saves only the repeat parses inside one
request. Sharing a cache *between* engines is the win, and it would have been a cross-request data
leak, which is presumably why it was left alone without the reason being written down.

liquidjs resolves a filter at PARSE time and binds it into the template:
`new Filter(token, liquid.filters[name], liquid)`. Our filters closed over the engine's
`RenderContext`. So a compiled template shared between two requests carries the first request's
currency, locale, translations and **CSP nonce**, and renders the second request's page through
them. Sharing compiled templates and closing over the context are mutually exclusive.

The context is the half that moves. It now travels in the render's own globals under a
module-private `Symbol` — a Symbol because Liquid resolves variables through string paths and
cannot address or shadow one, and because `Context.spawn` carries globals across the scope
isolation `{% render %}` imposes, so a snippet five levels down sees the same state as the layout.
The engine is split into a `ThemeEngineCore` that is pooled and holds **no** request state, and a
per-request facade that holds the context and passes it on every call. A pooled object that
physically cannot hold a request's context is the safety property; the tests assert reuse
(`themeEngineStats().built === 1`) and isolation in the same case, so neither can pass alone.

`DF_THEME_ENGINE_POOL=0` restores the previous behaviour exactly — engine per request, liquidjs
cache unset. It is a diagnostic for ruling the pool out of an incident without a deploy, and it is
how the *before* column above was measured.

---

## How a theme change propagates — asked before anything was cached

1. **A published theme** goes to `.versions/<theme>/v_<hash>/`, content-addressed, never rewritten.
   Publishing writes a NEW directory and moves `themes.source_ref`, and `themePublished` bumps the
   page-cache epoch. Nothing here can go stale, so `FilesystemThemeVersionStore.sourceFor` now
   passes `immutable: true` and nothing is ever revalidated.
2. **A development directory** (`theme/<ref>`) is edited in place. **Nothing announces it.** It
   worked only because nothing cached. Caching had to put the propagation back deliberately: the
   file cache re-`stat`s what it holds once per `DF_THEME_CACHE_MS` against `mtime`+`size`+`inode`,
   and anything that moved advances a per-root **generation** that `ThemeSource.reuseKey()` reports.
   The engine pool keys on that, so one sweep retires the cached bytes and the compiled template
   together.
3. **The editor's unsaved preview** wraps a source in `withDrafts`, which has no `reuseKey`, so it
   is never pooled — and `serveCached` already bypasses the page cache in `designMode`.

That left one regression of my own making: the page cache would have hidden a saved file for up to
its TTL, because only a *publish* moves the epoch. So the handler now composes the epoch with the
theme's `reuseKey`, and a save retires that store's pages exactly as a publish does. Verified
end-to-end against the running server — edit `layout/theme.liquid`, and the next request after the
window answers `miss` with the new markup.

**The staleness this design admits, stated rather than discovered:** up to one window
(`DF_THEME_CACHE_MS`, default 1000 ms) on a development directory; zero on a published version. The
case `mtime`+`size`+`inode` cannot see is a same-size edit landing in the same millisecond as the
one before it.

---

## New environment variables

| | |
|---|---|
| `DF_THEME_CACHE_MS` | How long a mutable theme root's files are trusted without a `stat`. Default `1000`. `0` revalidates every lookup. |
| `DF_THEME_ENGINE_POOL` | How many configured engines the process keeps. Default `32`. **`0` turns reuse off**, restoring the pre-B82-023 engine. |

---

## Gates

`pnpm check` — **All fitness functions pass (831 files scanned)**.
`pnpm test` — **2520 tests, 0 fail, 22 skipped** (2504 at base, plus 16 new; 9 fewer skips because
`theme/broadcast` is present).

Every new test was falsified by breaking the implementation it covers and confirming it fails.

---

## Found, not fixed

- **B82-027** — `EngineOptions.timeoutMs` is documented as the ceiling that stops a pathological
  theme loop holding a worker thread. Nothing reads it. liquidjs's `renderLimit` is at its default.
- **B82-028** — `product_variants` is empty after a clean seed, so `POST /cart/add` cannot be driven
  from a seeded database at all. Proving B82-022's isolation required inserting `requests` and
  `request_lines` rows by hand.

Both IDs were free on this base; if another pod claimed them concurrently they need renumbering, not
re-finding.
