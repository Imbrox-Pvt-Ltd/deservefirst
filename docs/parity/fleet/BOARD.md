# Fleet board

Derived from git against `HEAD` — do not hand-edit. Regenerate: `pnpm fleet:status --write`

**Target on file:** go live in 15 days · 10,000,000 stores · 100,000,000 concurrent · Stage 3

**16 pods:** · 9 not started · ● 7 merged

## Orchestrators

| Agent | Role | Duty |
|---|---|---|
| `orch-scheduler` | Scheduler | Assigns batches, owns the board, writes no product code |
| `orch-integrator` | Integrator | Only agent that writes main-v2. Merges in dependency order, re-runs ci + smoke + dialect:check |
| `orch-acceptance` | Acceptance | Final ACCEPT/REJECT, owns gap ids, owns release gate |

## Pods

| | Pod | W | Dev | QA | Phase | Files | Last commit | Stray |
|---|---|---:|---|---|---|---:|---|---:|
| ● | `contracts-fitness` | 1 | dev-02 | qa-01 | MERGED | 0 | `3923b0c` 5 hours ago |  |
| · | `db-postgres` | 1 | dev-01 | qa-01 | NOT_STARTED | 0 | — |  |
| ● | `design-system` | 1 | dev-07 | qa-04 | MERGED | 0 | `40f7779` 5 hours ago |  |
| ● | `load-observability` | 1 | dev-05 | qa-03 | MERGED | 0 | `0375968` 4 hours ago |  |
| ● | `navigation` | 1 | dev-16 | qa-04 | MERGED | 0 | `e390c5e` 5 hours ago |  |
| · | `tenant-shard` | 1 | dev-03 | qa-02 | NOT_STARTED | 0 | — |  |
| ● | `admin-shell` | 2 | dev-09 | qa-05 | MERGED | 0 | `9d62ed0` 4 hours ago |  |
| · | `catalog` | 2 | dev-10 | qa-06 | NOT_STARTED | 0 | — |  |
| · | `commerce-checkout` | 2 | dev-11 | qa-07 | NOT_STARTED | 0 | — |  |
| · | `commerce-orders` | 2 | dev-12 | qa-07 | NOT_STARTED | 0 | — |  |
| · | `hotpath-identity` | 2 | dev-04 | qa-02 | NOT_STARTED | 0 | — |  |
| ● | `i18n-catalogue` | 2 | dev-08 | qa-04 | MERGED | 0 | `22f46b2` 5 hours ago |  |
| · | `storefront-edge` | 2 | dev-06 | qa-03 | NOT_STARTED | 0 | — |  |
| ● | `app-platform` | 3 | dev-15 | qa-10 | MERGED | 0 | `5476435` 5 hours ago |  |
| · | `content-cms` | 3 | dev-14 | qa-09 | NOT_STARTED | 0 | — |  |
| · | `growth` | 3 | dev-13 | qa-08 | NOT_STARTED | 0 | — |  |

No collisions. Single-writer rule holding.

## Territory

| Pod | Goal | Owns (exclusive write) | Blocked by |
|---|---|---|---|
| `contracts-fitness` | Day-1 contracts; new rules: hot-path has no primary read, sharded table has a shard key | `packages/contracts` · `tools/fitness` | * |
| `db-postgres` | MySQL -> Postgres on the dialect flip (ADR 0002/0007) | `apps/api/src/core/query` · `migrations` | * |
| `design-system` | Kit primitives. Server-component title resolution (B81-001) | `packages/ui/src/components` · `packages/ui/src/theme` | — |
| `load-observability` | THE capacity table. Load harness on day 1 or there is no evidence on day 15 | `tools/smoke` · `tools/load` | — |
| `navigation` | Information architecture: reference order exactly, the Add button, and the published navigation reference | `packages/ui/src/navigation.ts` · `packages/ui/tests/navigation.test.mjs` · `packages/ui/tests/navigation-canonical.test.mjs` · `packages/ui/tests/navigation-labels.test.mjs` · `packages/ui/tests/partner-navigation.test.mjs` · `packages/ui/tests/developer-navigation.test.mjs` · `docs/public` | — |
| `tenant-shard` | Shard key + shard-directory indirection wired. NOT sharded (Stage 3 design, Stage 1 build) | `apps/api/src/core/tenant-context` · `apps/api/src/core/platform` | db-postgres |
| `admin-shell` | Admin routes. Batch 81 verified and closed | `apps/web/app` · `apps/web/components` | design-system, i18n-catalogue |
| `catalog` | Catalog depth; collection facets | `apps/api/src/modules/catalog` · `apps/api/src/modules/catalogs` · `apps/api/src/modules/inventory` | db-postgres |
| `commerce-checkout` | Phase-2 coupling: checkout + payment + rates + tax light up together | `apps/api/src/modules/checkout` · `apps/api/src/modules/payments` | db-postgres |
| `commerce-orders` | Order ledger integrity - every order's own numbers must add up (B26-003) | `apps/api/src/modules/orders` · `apps/api/src/modules/delivery` | commerce-checkout |
| `hotpath-identity` | Steps 1-5 of every request are cache/crypto only; zero primary-DB reads | `apps/api/src/auth` · `apps/api/src/core/cache` · `apps/api/src/core/rate-limit` | db-postgres |
| `i18n-catalogue` | 130 EN-only keys + B81-003/004/005. SINGLE WRITER - this file collides more than any other | `packages/ui/src/i18n` | design-system |
| `storefront-edge` | Edge/CDN caching with a measured hit ratio | `apps/api/src/storefront` | db-postgres, tenant-shard |
| `app-platform` | The four 'unsafe for strangers' items: suspension, per-app rate limits, scope approval, self-uninstall | `apps/api/src/modules/developer` · `apps/api/src/modules/distribution` | — |
| `content-cms` | CMS depth - the WordPress wedge | `apps/api/src/modules/content` · `apps/api/src/modules/files` | — |
| `growth` | Gift-card ledger (B52-004) | `apps/api/src/modules/discounts` · `apps/api/src/modules/gift-cards` · `apps/api/src/modules/ads` | commerce-orders |

