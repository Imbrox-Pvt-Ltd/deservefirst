# BLOCK A · load-observability

| | |
|---|---|
| Wave | 1 |
| Implementer | dev-05 |
| Verifier | qa-03 (also verifies storefront-edge) |
| Branch | `fleet/load-observability` off `main-v2` |
| Report to | `docs/parity/fleet/handoff/load-observability.md` |
| Blocked by | nothing — may start immediately |

**Goal** THE capacity table. Load harness on day 1 or there is no evidence on day 15

**Territory — exclusive write. A write outside this list blocks the merge.**
- `tools/smoke`
- `tools/load`

---

**Job** The capacity table. Build the harness on day 1 or there is no evidence on day 15.
**Proof** A measured number: requests/second on the storefront hot path, cost per store per month,
and the curve extrapolated to 10M stores with its assumptions written down.
**REJECT if** the table contains an unmeasured number. This pod's only product is evidence.

---

## The one-sentence result

A single API process on an Apple M3 laptop serves **58,880 requests/second** when the request is a
404, **2,579/second** when it is an authenticated catalogue read, and **15.7/second** when it is a
storefront product page — because **not one storefront page in this build is ever served from the
page cache**, so every visitor pays for a fresh Liquid render of 132 theme files.

The expensive path is not the one the brief expected. A storefront product page costs **217×** an
authenticated admin list read and **5,815×** a 404. The admin API is cheap; the shopper-facing
page — the one the 100,000,000-concurrent-user target is about — is the whole cost.

---

## Provenance: what was measured, on what, when

Every figure below came from a run executed on this machine. Nothing is modelled except the clearly
labelled extrapolation in §7, which is arithmetic on one measured constant.

| | |
|---|---|
| Machine | Apple M3, 8 cores, 16 GB, macOS 26.3 (build 25D125) |
| Runtime | Node v22.17.0, darwin arm64 (**not** the pinned 22.12.0 — see gap B82-002) |
| Database | MariaDB 11.7.2, local socket, database `deservefirst_load` |
| Cache/queue | Redis 8.6.2, local |
| Build | commit `6192333` (rebased before measuring; all figures are **post-rebase**) |
| API | one process, `apps/api/dist/main.js`, 21 modules, 131 routes, `:5300` |
| Theme | `theme/broadcast` — 267 `.liquid` files, 4.5 MB |
| Seed | 2 stores, 18 products, 14 orders, 8 customers |
| Headline run | 2026-12-22T06:29:18Z, machine load average 4.0–10.9 |
| Stress runs | 2026-12-22T06:33:24Z and 06:34:59Z, load average 5.2–12.1 |

**API, database, Redis and the load generator all run on this one laptop, and six other agent
worktrees were building and testing on it at the same time.** That is why every row carries the
machine's load average at the start, at the end, and at its worst. It is the single most important
caveat on every number here and the reason §8 exists.

---

## 1 · Method

`tools/load/harness.mjs`, `tools/load/worker.mjs`, `tools/load/scenarios.mjs`. No dependencies —
`node:http`, `worker_threads` and `perf_hooks` only, so a clean `pnpm install` still works.

- **Closed loop.** Each virtual user holds one request in flight and sends the next the instant the
  last finishes. The question is "how much can it serve", not "what happens at rate X"; an
  open-loop generator against a saturated server queues on the client and reports its own backlog
  as server latency.
- **`node:http`, not `fetch`.** `fetch` is built on a connection pool this process does not own, so
  a queue inside the client would be reported as server latency. An explicit `http.Agent` with
  `keepAlive` and `maxSockets: Infinity` makes client-side queueing a decision in our file rather
  than a default somewhere else. (`fetch` also *silently drops a `Host` header*, which is its own trap — see the end of §6.)
- **Full body, not first byte.** A 133 KB page whose headers arrive in 2 ms has not been served in
  2 ms. Measuring to first byte would make every page on this platform look identical.
- **Warm-up excluded.** 2–3 s of the identical loop with recording off, so first-run file reads and
  V8's first look at the render path are not folded into the table.
- **Percentiles by nearest rank, not interpolated.** An interpolated p99 is a number no request
  experienced.
- **Generator capped at 4 threads** of the 8 cores, leaving half the machine to the thing under
  test. Still not a clean measurement; §8 says so.
- **Preflight.** One request per scenario before any measuring. This exists because an early run
  recorded 9,109 `ECONNREFUSED` in one second as "9,107 rps, p99 0.88 ms" after the API died. Every
  one of those was a real measurement of a real event — and a table whose fastest row is the server
  being dead is exactly what this pod exists to refuse to print.

Reproduce with:

```
export DF_THEME_ROOT=<dir containing broadcast>  DF_STOREFRONT_HOST=localhost
node --env-file=.env apps/api/dist/main.js &
node tools/load/harness.mjs --all --concurrency 1,4,16,64 --duration 10000 --warmup 3000 --json
```

---

## 2 · THE CAPACITY TABLE

One API process. 10 s per cell after a 3 s warm-up. `cpu%` is the API process only and is per-core,
so 100% means one core fully committed. `load` is the machine's 1-minute average at start/end/peak.

| path | conc | req/s | p50 ms | p95 ms | p99 ms | max ms | err % | bytes/req | API cpu% | API RSS | load s/e/peak |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| storefront product | 1 | **10.7** | 93.13 | 98.66 | 101.05 | 105.22 | 0 | 133,448 | 108.4 | 279 MB | 10.86 / 8.90 / 10.86 |
| storefront product | 4 | **14.7** | 268.92 | 287.93 | 301.05 | 301.32 | 0 | 133,448 | 151.7 | 310 MB | 8.90 / 8.30 / 8.90 |
| storefront product | 16 | **15.7** | 1003.62 | 1091.99 | 1094.82 | 1097.77 | 0 | 133,447 | 167.0 | 325 MB | 8.30 / 7.20 / 8.30 |
| storefront product | 64 | **14.0** | 4500.01 | 4764.35 | 4768.84 | 4769.29 | 0 | 133,452 | 196.7 | 598 MB | 7.20 / 6.12 / 7.20 |
| storefront home | 1 | **8.4** | 117.03 | 129.55 | 136.17 | 136.17 | 0 | 176,858 | 116.2 | 624 MB | 6.12 / 6.23 / 6.51 |
| storefront home | 4 | **11.0** | 361.88 | 385.17 | 391.16 | 396.33 | 0 | 176,858 | 146.7 | 545 MB | 6.23 / 5.50 / 6.23 |
| storefront home | 16 | **10.7** | 1444.25 | 1621.21 | 1626.92 | 1627.15 | 0 | 176,858 | 162.9 | 397 MB | 5.50 / 5.37 / 5.58 |
| storefront home | 64 | **10.5** | 6027.33 | 6222.12 | 6233.19 | 6239.81 | 0 | 176,858 | 194.7 | 678 MB | 5.37 / 5.05 / 5.37 |
| admin products list | 1 | **964.1** | 0.90 | 1.56 | 2.33 | 49.48 | 0 | 4,988 | 87.0 | 576 MB | 5.05 / 4.53 / 5.05 |
| admin products list | 4 | **2579.2** | 1.39 | 2.43 | 3.12 | 7.09 | 0 | 4,988 | 126.3 | 439 MB | 4.53 / 4.26 / 4.53 |
| admin products list | 16 | **2514.5** | 6.26 | 7.51 | 10.00 | 87.30 | 0 | 4,989 | 126.0 | 271 MB | 4.26 / 4.06 / 4.26 |
| admin products list | 64 | **2490.9** | 25.18 | 28.98 | 31.68 | 37.51 | 0 | 4,989 | 130.9 | 260 MB | 4.06 / 4.44 / 4.44 |
| unauth 404 | 1 | **22768.0** | 0.04 | 0.05 | 0.07 | 21.10 | 0 | 95 | 80.5 | 260 MB | 4.44 / 5.07 / 5.07 |
| unauth 404 | 4 | **52498.5** | 0.06 | 0.11 | 0.24 | 67.39 | 0 | 95 | 106.9 | 216 MB | 5.07 / 5.68 / 5.68 |
| unauth 404 | 16 | **58438.4** | 0.23 | 0.47 | 0.57 | 7.04 | 0 | 95 | 109.2 | 138 MB | 5.68 / 6.87 / 7.23 |
| unauth 404 | 64 | **58879.8** | 1.02 | 1.46 | 2.16 | 7.81 | 0 | 95 | 107.7 | 140 MB | 6.87 / 6.59 / 6.87 |

Request counts behind each row: 84–192 for the storefront cells, 9,641–25,796 for admin,
227,681–588,867 for the 404. The storefront percentiles rest on ~100–200 samples each — enough for
p50 and p95, thin for p99, and that thinness is itself a consequence of the throughput being 15/s.

### Reproduction, on a quieter machine

The table was re-run after the fact at load average **3.2–3.4**, the quietest the laptop got:

| path | conc | req/s then | req/s in the headline table |
|---|---:|---:|---:|
| storefront product | 1 | 10.9 | 10.7 (load 10.9) |
| storefront product | 8 | 16.1 | 14.7 @ 4 / 15.7 @ 16 (load 8.3–8.9) |
| unauth 404 | 1 | 22,685.9 | 22,768.0 (load 4.4) |
| unauth 404 | 8 | **65,839.4** | 58,879.8 @ 64 (load 6.9) |

The storefront figures reproduce within 2–9%, which is the useful result: the storefront path is
CPU-saturated on a single thread and other tenants of the laptop barely move it. The 404 floor is
the one that improves on a quiet machine — 65,839/s rather than 58,880/s — so the headline 404
number is **conservative by about 12%**, and the whole table should be read as a floor.

### Cost per request, derived from the table

`CPU per request = API cpu% ÷ measured req/s`, taken at the saturation row of each path.

| path | per-core req/s | CPU per request | relative cost |
|---|---:|---:|---:|
| unauth 404 | 54,670 | **18.3 µs** | 1× |
| admin products list | 2,042 | **490 µs** | 27× |
| storefront product page | 9.4 | **106 ms** | **5,815×** |
| storefront home | 7.5 | **133 ms** | 7,300× |

An independent method agrees with the 106 ms: a V8 CPU profile of 65 product-page renders
(§5) measured **98.6 ms of busy CPU per render**. Two methods, 7% apart.

---

## 3 · What fell over under load: nothing — and that is the finding

Pushed to 1,024 concurrent connections, **the platform did not drop a single request.** Zero
`ECONNREFUSED`, zero `ECONNRESET`, zero timeouts, zero 5xx, across every run in this report. It
degrades by queueing, which is the correct failure mode, and the queue obeys Little's Law exactly.

| path | conc | req/s | p50 ms | p95 ms | p99 ms | err % | API cpu% | API RSS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| unauth 404 | 128 | 36,886.2 | 2.83 | 6.90 | 11.41 | 0 | 94.5 | 186 MB |
| unauth 404 | 256 | 50,860.7 | 4.01 | 10.06 | 16.60 | 0 | 99.5 | 124 MB |
| unauth 404 | 512 | 35,414.8 | 13.45 | 24.28 | 33.49 | 0 | 96.1 | 94 MB |
| unauth 404 | 1024 | 35,109.2 | 27.57 | 46.86 | 76.85 | 0 | 92.9 | 94 MB |
| admin products list | 128 | 996.0 | 60.98 | 602.85 | 734.00 | 0 | 158.9 | 261 MB |
| admin products list | 256 | 2,465.4 | 100.96 | 120.78 | 131.49 | 0 | 145.3 | 263 MB |
| admin products list | 512 | 2,574.6 | 197.68 | 208.25 | 220.20 | 0 | 143.4 | 288 MB |
| admin products list | 1024 | 2,499.6 | 395.59 | 444.05 | 529.89 | 0 | 143.1 | 356 MB |
| storefront product | 128 | 13.5 | 9,340.52 | 9,577.88 | 9,593.19 | 0 | 208.4 | **857 MB** |
| storefront product | 256 | 13.4 | 18,878.70 | 18,941.63 | 18,955.94 | 0 | 265.3 | **1,256 MB** |

Read the admin rows as the textbook they are: throughput pinned at ~2,500/s while p50 doubles with
every doubling of concurrency — 100 ms, 198 ms, 396 ms. 2,500 req/s × 0.4 s = 1,000 in flight, which
is the concurrency. There is no cliff; there is a straight line.

**The real limit on the storefront path is memory, not errors.** Resident memory rose to 1,256 MB
with 256 renders in flight — roughly **5 MB per in-flight render**, held for the ~19 s each one
spends queued. At the measured ~13.5 renders/s, a request admitted at concurrency 256 waits 19
seconds for a page; no shopper waits that long, so in production this arrives as abandonment and
then, as concurrency climbs further, as the process being killed. The honest statement is: the
breaking point was **not reached** in these runs, and the trajectory that reaches it is RSS.

---

## 4 · Finding L-1 — the page cache has a 0% hit rate, on every page, always

This is the finding. `tools/load/cache-sweep.mjs` asks each page type twice and reports the
handler's own `x-cache` verdict on the second request:

```
path                             status  second request's x-cache
/                                   200  bypass: the render refused caching
/products/oxygen-snowboard          200  bypass: the render refused caching
/products/short-sleeve-tshirt       200  bypass: the render refused caching
/collections/all                    200  bypass: the render refused caching
/collections/snowboards             200  bypass: the render refused caching
/cart                               200  bypass: the render refused caching
/search?q=snow                      200  bypass: the render refused caching
/sitemap.xml                        200  bypass: not HTML
/robots.txt                         200  bypass: not HTML
/assets/theme.css                   200  bypass: not HTML

0 of 14 paths were served from the page cache on a repeat request.
```

Every HTML page answers `bypass: the render refused caching`, which `decideCacheable` emits for
exactly one condition: `cacheKey === null`. The render sets the key to null when
`personal.touched()` — a Proxy that flips the instant anything reads visitor-specific data.

The two decisions that collide are each correct on their own, and each is defended by a comment in
the file:

- `apps/api/src/storefront/api/storefront.handler.ts` builds the `cart` drop into scope on **every**
  page, because *"The header renders `cart.item_count` everywhere, so a cart that only existed on
  `/cart` would be a badge reading zero on every other page."*
- The cache key is withheld whenever the render touched personal data, because a page holding
  somebody's cart must not be served to the next visitor.

`theme/broadcast/sections/header.liquid` reads `cart.item_count`. The header is on every page.
Therefore every page touches personal data, therefore no page is cacheable, therefore the
infrastructure built to make the 100M-concurrency path cheap stores nothing. The Proxy's own
docstring anticipates the shape of this — *"a page that never prints the cart is perfectly
shareable, and marking every page personal because the object was in scope would turn the page
cache off for the whole platform"* — and the cart badge in the header is precisely the case where
the object is in scope and read on every page.

**Not fixed, by charter:** this is `apps/api/**`, another pod's territory. Reported only.

Measured consequence: every storefront request pays 106 ms of CPU. A cache hit rate of 95% would
divide the storefront fleet in §7 by roughly twenty — but see §8: **the cost of a cache hit cannot
be measured in this build, because no page is ever cached**, so the most important input to any
extrapolation is missing.

---

## 5 · Where the 106 ms actually goes

V8 CPU profile (`node --cpu-prof`) of the API while it served 65 product pages, warmed first,
grouped by self time with idle removed. 6,412 ms of busy CPU across 65 renders.

| share of busy CPU | ms | what |
|---:|---:|---|
| **44.3%** | 2,838 | liquidjs — template parse + render |
| 12.3% | 789 | other native / `(program)` |
| **11.6%** | 743 | filesystem syscalls (`realpath`, `read`, `stat`, `open`, `close`, `fstat`) |
| 7.9% | 504 | garbage collector |
| 7.1% | 458 | platform code (`apps/api`) |
| 6.4% | 411 | async context tracking |
| 5.5% | 355 | other node internals |
| 3.9% | 253 | filesystem (node `fs` layer) |
| **1.0%** | 62 | mysql2 — the database driver |

**The database is 1% of a storefront page.** With this seed (18 products) the data layer is noise;
the cost is the template engine and the disk underneath it. Two findings follow, both reported, not
fixed:

### Finding L-2 — a fresh Liquid engine is constructed per request, with its cache off

`storefront.handler.ts` calls `createThemeEngine(...)` inside the render path, so every request gets
a brand-new `Liquid` instance. liquidjs's own `cache` option is never set, so it defaults to off.
Together these mean nothing survives a request: every template, section and snippet is re-read and
re-parsed, every time. The 44.3% is not rendering — `readTopLevelTokens`, `readToDelimiter`,
`isWord`, `peekType` and `TagToken` are all in the top 25 self-time entries, and all of them are
*parsing*.

### Finding L-3 — the filesystem theme source has no content cache

`FilesystemThemeSource.read` does a `realpath` plus a `readFile` for every lookup, with nothing
retained between calls. Counted statically from the theme, the product page's transitive template
graph is **132 files, 566,316 bytes of Liquid source** — 7 sections and 123 snippets reached from
`layout/theme.liquid` and `templates/product.json`. That graph is walked from disk on every single
request, which is what the 15.5% of CPU in filesystem work (and the 196–265% CPU figure, i.e. work
spilling onto the libuv thread pool) is made of.

---

## 6 · Findings that are not about speed

### Finding L-4 — a fresh worktree cannot serve a single storefront page

`.gitignore` anchors `/theme/`, so `theme/broadcast` is untracked by design — a licensed commercial
theme that must not end up in this repository. But a git worktree starts without untracked files,
so **no agent worktree has a theme**, and `SqlStoreResolver.lookup` returns `null` when a store has
no `role = 'main'` theme row. Every hostname therefore answers with the branded "Store not
available" 404, and `node tools/platform-cli/bin/platform.mjs seed` creates no theme row either.

Getting a storefront to answer at all took: inserting a `themes` row by hand
(`source_kind = 'filesystem'`, `source_ref = 'broadcast'`), pointing `DF_THEME_ROOT` at the main
checkout's `theme/` directory, and setting `DF_STOREFRONT_HOST=localhost`. None of that is written
down anywhere. **This is the same root cause as the fleet's 9 mystery test skips** — all nine read
`# SKIP theme/broadcast is not present`.

### Finding L-5 — the e2e suite silently binds to another worktree's API, and then fails

`apps/api/tests/auth-journey.e2e.test.mjs` targets `process.env.API_TEST_URL ?? 'http://127.0.0.1:5100'`
and decides in `before()` whether anything is listening. In a fleet, something usually is — another
pod's worktree. Measured, same commit, same machine, **one minute apart**:

| run (UTC) | port 5100 | result |
|---|---|---|
| 06:39 | held by a process from worktree `agent-af079d3f72d7e7bf6`, confirmed by `lsof` moments earlier | **8 failures**, 9 skipped, every failure `TypeError: fetch failed` |
| 06:40 | free (`curl :5100/health` → no connection) | **0 failures**, 2,450 pass, 31 skipped |

The failure mode is worse than it looks. `before()` found the foreign API reachable and set
`reachable = true`, so the suite did *not* skip; the foreign process then went away mid-run and
every request died with `fetch failed`. Had it stayed up, the suite would have run green or red
against another pod's database state, and nothing in the output would have said which server
answered. So the suite is either skipped or unsound, and never a real check while the fleet is
running. The 31
skips decompose exactly: **22** are the e2e suites skipping themselves for want of an API, **9** are
`theme/broadcast is not present` (L-4). That fully accounts for the 9 / 15 / 31 skip swing the
coordinator observed; it is two fixture problems, not database contention.

### Finding L-6 — `platform routes` is advertised and does not exist

`tools/platform-cli/bin/platform.mjs` prints `routes — Print the composed route registry` in its
help. The string appears nowhere else in the CLI; running it prints `Unknown command "routes"` and
the help again. A command that only exists in its own help is the fake affordance this repo's
standards name, in the tool whose job is to enforce them. (Not my territory; reported.)

Also worth writing down for the next person, because it cost an hour: **`fetch` silently drops a
`Host` header** (it is a forbidden header name in the spec, and undici obeys). Any harness, smoke
check or test that uses `fetch` to reach a storefront by Host header is really asking
`127.0.0.1`, getting the "Store not available" 404, and will report a working storefront as broken.
Both `harness.mjs` and `cache-sweep.mjs` use `node:http` for this reason.

---

## 7 · Extrapolation to 1M and 10M stores — every assumption stated

**Nothing in this section was measured.** It is arithmetic on one measured constant — **9.43
storefront product renders per core-second**, from §2 — and the assumptions are listed so each can
be attacked separately.

Assumptions, all **unverified**:

1. **A1** Storefront render cost is independent of store count. *Weak.* It assumes per-tenant
   queries stay index-bound at 10M tenants, which no run here tested; the whole seed is 2 stores.
2. **A2** API processes scale out linearly. *Weak.* The page cache is `MemoryPageCache`, in-process,
   so two processes share nothing; the database is one node.
3. **A3** The cost measured for one product page represents the storefront mix. *Partly tested* —
   home measured 1.26× the product page, so a real mix sits between 9.4 and 7.5 renders/core-second.
4. **A4** An M3 performance core is representative of a server core. *Unknown, probably generous.*
5. **A5** No CDN, no edge cache, no shared page cache. This is the measured configuration; any of
   them changes the answer by more than everything else in this list.
6. **A6** "Views per store per second at peak" is a free parameter. Nobody has given this project a
   traffic model, so two values are shown rather than one invented.

| stores | views/store/s (**assumed**) | renders/s (**inferred**) | M3-class cores (**inferred**) | 8-core machines (**inferred**) |
|---:|---:|---:|---:|---:|
| 1,000 | 0.01 | 10 | 1 | 1 |
| 1,000,000 | 0.001 | 1,000 | 106 | 14 |
| 1,000,000 | 0.01 | 10,000 | 1,060 | 133 |
| 10,000,000 | 0.001 | 10,000 | 1,060 | 133 |
| 10,000,000 | 0.01 | 100,000 | 10,600 | **1,325** |

And the headline target, under the stated think-time assumption:

| target | assumption | renders/s (**inferred**) | cores (**inferred**) | 8-core machines (**inferred**) |
|---|---|---:|---:|---:|
| 100,000,000 concurrent users | one page view per user per 30 s | 3,333,333 | 353,333 | **44,167** |

That last row is the point of the exercise. 44,000 machines to serve the stated target *at the
currently measured cost per page* is not a plan, and the number exists to say so. Fixing L-1 alone
is worth roughly a factor of twenty of it, if a 95% hit rate is achievable — but **the cost of a
cache hit is unmeasurable in this build** (§8), so even that factor is a guess. The only
non-speculative conclusion available today is:

> The gap between the stated target and the measured cost per page is about four orders of
> magnitude, and the first order of magnitude is lying unclaimed in a page cache that stores
> nothing.

The admin side is not the problem. At 490 µs per authenticated catalogue read, one core serves
~2,040 reads/s; a merchant admin is a rounding error beside a shopper.

**Cost per store per month is not reported.** It requires a traffic model and a cloud price list,
neither of which this pod was given, and inventing either would put an unmeasured number in the
table the charter forbids.

---

## 8 · What this measurement cannot tell you

The limits are part of the result.

1. **One machine, shared four ways.** API, MariaDB, Redis and the load generator contend for the
   same 8 cores. The server could not have more than ~4 cores at any moment, and the generator's own
   CPU is inside every latency figure.
2. **A busy laptop.** Six other agent worktrees were building and testing throughout. The headline
   table was taken in a deliberate quiet window (load 4.0–10.9) by a script that waited for one; an
   earlier identical campaign at load 32–67 measured the product page at **1.1–3.4 req/s**, a factor
   of 5–14 slower. Both runs are kept. **Treat every number here as a floor, not a capacity.**
3. **No CDN, no edge, no reverse proxy, no TLS.** Plain HTTP to `127.0.0.1`. A real deployment puts
   a cache in front of the thing measured here, and that cache is the entire argument for the
   target being reachable.
4. **One API process, no replicas, no load balancer.** Horizontal scaling (A2) is untested. Nothing
   here says two processes serve twice as much, and the in-process page cache says they would not
   share work.
5. **MariaDB, not Postgres.** ADR-0002's interim database. The dialect adapter has a Postgres path
   (`platform dialect:check`); its performance is **entirely unmeasured**.
6. **Two stores, 18 products, 14 orders.** Every query ran against a seed that fits in a cache line.
   Nothing here tests query plans, index selectivity, lock contention or tenant skew at 10M stores.
   §7 A1 is the load-bearing assumption and it is the one with no evidence behind it.
7. **Cold caches throughout, because there is no warm state to have.** The page cache stores nothing
   (L-1) and the Liquid engine is rebuilt per request (L-2). This is not a cold-start artefact; it
   is the steady state. It also means **the cost of a cache hit was never observed** — it is bounded
   below by the 18.3 µs 404 floor and above by the 106 ms render, and that three-orders-of-magnitude
   range is the honest answer.
8. **One theme.** `theme/broadcast` is a 267-file commercial theme and its 132-file product graph
   drives the cost. A lighter theme would be faster, a heavier one slower; there is no measurement
   of the spread.
9. **Read paths only.** No checkout, no cart mutation, no write path, no webhook delivery, no
   background jobs. `POST` was not measured at all.
10. **Storefront percentiles rest on ~100–200 samples per cell.** p50 and p95 are sound; p99 and max
    on those rows should be read as indicative.
11. **No memory ceiling was found.** RSS reached 1,256 MB at concurrency 256 and the run ended
    before anything broke. Where it breaks is unknown.
12. **The product page's 132-file template graph is a static count** from the theme source, not an
    observed syscall count. The *cost* of walking it is measured (§5); its *size* is counted.

---

## 9 · Gap rows this pod is asking for

`docs/parity/GAP-REGISTER.md` is not this pod's territory, so these are stated here for whoever owns
it. All are **reported, not fixed**.

| id | area | what | evidence |
|---|---|---|---|
| L-1 | storefront / page cache | No HTML page is ever cached: the header's `cart.item_count` makes `personal.touched()` true on every render, so `cacheKey` is always null | `cache-sweep.mjs`: 0/14 paths cached; 7 × `bypass: the render refused caching` |
| L-2 | storefront / engine | A new `Liquid` instance per request with `cache` unset — every template re-parsed per request | CPU profile: 44.3% of busy CPU in liquidjs, top frames are tokenisers |
| L-3 | storefront / theme source | `FilesystemThemeSource` caches nothing; `realpath`+`readFile` per lookup over a 132-file graph | CPU profile: 15.5% of busy CPU in filesystem work |
| L-4 | tooling / fixtures | A fresh worktree has no `theme/`, so no storefront answers and 9 tests skip; `seed` writes no theme row | Every host → "Store not available"; 9 × `# SKIP theme/broadcast is not present` |
| L-5 | tests / isolation | `auth-journey.e2e.test.mjs` binds to `127.0.0.1:5100` and runs against whatever is there — in a fleet, another worktree | 8 failures with a foreign API up; 0 failures, 22 skips with the port free |
| L-6 | tooling / platform-cli | `platform routes` is in the help and is not implemented | `Unknown command "routes"`; the string appears once in the whole CLI |

---

## 10 · Verification

| | |
|---|---|
| `pnpm check` | **All fitness functions pass (840 files scanned)** |
| `pnpm test` | **2,481 tests · 2,450 pass · 0 fail · 31 skipped** (22 e2e-no-API, 9 theme fixture) |
| Dependencies added | **none** — `node:http`, `worker_threads`, `perf_hooks` only |
| Files written | `tools/load/{harness,worker,scenarios,cache-sweep}.mjs`, this document |
| Files outside territory | none |
| Database | `deservefirst_load`, left in place |
| Ports | 5300 only; 5100/5200 untouched |
| API | stopped |

---

pod: load-observability
status: DONE
updated: 2026-12-22T07:20:00Z
blocked_by:
gaps_claimed_fixed:
files_changed: 5
tests_run: pnpm check (840 files, all pass); pnpm test (2481 tests, 2450 pass, 0 fail, 31 skipped)
proof: Capacity table in §2 from runs at 2026-12-22T06:29:18Z / 06:33:24Z / 06:34:59Z on Apple M3 8-core, commit 6192333. One API process serves 58,880 req/s (404), 2,579 req/s (authenticated catalogue read), 15.7 req/s (storefront product page). Derived cost per request 18.3 us / 490 us / 106 ms; CPU profile independently measured 98.6 ms per product render. Zero errors at 1,024 concurrent connections. cache-sweep reports 0 of 14 storefront paths served from the page cache.
not_fixed: L-1 page cache 0% hit rate (apps/api); L-2 Liquid engine rebuilt per request with cache off (apps/api); L-3 theme source has no content cache (apps/api); L-4 no theme fixture in a fresh worktree (tooling/seed); L-5 e2e suite binds to another worktree's API on :5100 (apps/api/tests); L-6 `platform routes` advertised but unimplemented (tools/platform-cli). All outside this pod's territory — reported, not fixed.
