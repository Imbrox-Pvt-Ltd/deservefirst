# Pod charters

One page, sixteen pods. Each charter is the whole brief: territory, the job, the proof
that closes it, and what would make it a REJECT. Territory comes from `POD-REGISTRY.json`
and is enforced by `pnpm fleet:status` — a write outside it blocks the merge.

**Every charter inherits, without restating them:** proof is HTTP or browser, never green CI
alone (R9) · the implementer does not self-accept · no competitor name in shipped code, UI or
public docs (§33.3 — aliases in `packages/config/src/branding.ts`) · no module imports another
module's internals · all persistence through the Query Adapter (ADR 0007) · a `{param}` never
carries platform-written English (B58-005).

---

## Wave 1 — interfaces and the cutover. Nothing else starts.

### `contracts-fitness` · dev-02 / qa-01
**Owns** `packages/contracts` · `tools/fitness`
**Job** Publish every interface waves 2–3 build against, on day 1. Then two new rules: a hot-path
handler may not read the primary database, and a sharded table must declare its shard key.
**Proof** Both rules falsified — revert a known-good file and watch them fail with a useful message.
**REJECT if** a contract changes after day 2. Thirteen pods rebase on it.

### `db-postgres` · dev-01 / qa-01
**Owns** `apps/api/src/core/query` · `migrations`
**Job** MySQL → Postgres as a dialect flip, not a repo rewrite (ADR 0002/0007).
**Proof** `pnpm dialect:check` 28/28 on real Postgres **and** MySQL; full suite green on both.
**REJECT if** any dialect SQL reaches domain or application. B26-002 (MySQL `SET` evaluates
left-to-right, Postgres uses the old row) is the shape of bug this pod exists to end.

### `tenant-shard` · dev-03 / qa-02
**Owns** `apps/api/src/core/tenant-context` · `apps/api/src/core/platform`
**Job** Shard key and shard-directory indirection wired and resolved in tenant context. Lazy
provisioning made real: allocate a storefront, index or cache only when a store needs it.
**Proof** Directory resolves for a store that has never been provisioned; no row written until use.
**REJECT if** anything is actually sharded. Stage 3 *design*, Stage 1 *build* — that is the spec's
most repeated discipline (§1/§7/§11/§16).

### `load-observability` · dev-05 / qa-03
**Owns** `tools/smoke` · `tools/load`
**Job** The capacity table. Build the harness on day 1 or there is no evidence on day 15.
**Proof** A measured number: requests/second on the storefront hot path, cost per store per month,
and the curve extrapolated to 10M stores with its assumptions written down.
**REJECT if** the table contains an unmeasured number. This pod's only product is evidence.

### `design-system` · dev-07 / qa-04
**Owns** `packages/ui/src/components` · `packages/ui/src/theme`
**Job** Kit primitives. Close **B81-001** — `Page` cannot resolve a title in a server component,
which is why two screens still print English.
**Proof** Both server pages render French; English unchanged word for word.
**REJECT if** `Page` gains a special case rather than a mechanism. Every screen draws it.

### `navigation` · dev-16 / qa-04
**Owns** `packages/ui/src/navigation.ts` + the five navigation suites · `docs/public`
**Job** See `charters/NAVIGATION.md`. Reference order exactly; the one missing affordance; the
published reference.
**Proof** A test asserts the primary order as a literal list; `docs/public/NAVIGATION.md` matches
what the file actually declares.
**REJECT if** the rail is reordered "to improve it" without a brief. Familiarity is the product.

---

## Wave 2 — builds on wave 1

### `hotpath-identity` · dev-04 / qa-02 — `apps/api/src/auth` · `core/cache` · `core/rate-limit`
Steps 1–5 of every request become cache and crypto only: short-lived JWT verified with a public
key, refresh opaque in Redis, revocation by denylist. **Proof** a request trace showing zero
primary-DB reads on an authenticated read. **REJECT if** a token check touches the primary.

### `storefront-edge` · dev-06 / qa-03 — `apps/api/src/storefront`
Storefront served from CDN with a measured cache-hit ratio. **Proof** the ratio, per route type.
**REJECT if** tenant isolation weakens at the edge — a cached page served across stores is the
worst bug this platform can ship.

### `i18n-catalogue` · dev-08 / qa-04 — `packages/ui/src/i18n`
The 130 EN-only admin keys, plus B81-003/004/005. **Single writer: this is the highest-collision
file in the repo.** **Proof** `Object.hasOwn(EN/FR)` for every key (B71-002). **REJECT if** a
machine dump lands without review (R20), or tenant samples get translated (B67-003).

### `admin-shell` · dev-09 / qa-05 — `apps/web/app` · `apps/web/components`
Verify and close Batch 81. **Proof** the batch's own six proof steps. **REJECT if** a sweep's
count is trusted without a detector — that error has now shipped three packs running.

### `catalog` · dev-10 / qa-06 — `modules/catalog` · `catalogs` · `inventory`
Catalog depth and collection facets. **Proof** facet counts against a seeded store, re-derived
rather than copied from a prior batch. **REJECT if** handles over-match (B32-005: `_` is a
wildcard in `LIKE`).

### `commerce-checkout` · dev-11 / qa-07 — `modules/checkout` · `payments`
Phase 2 couples: checkout, payment, rates and tax light up together (ADR 0004). **Proof** a real
card spent end to end. **REJECT if** the total a shopper sees differs by one cent from the total
written (B25-006).

### `commerce-orders` · dev-12 / qa-07 — `modules/orders` · `delivery`
Every order's own numbers must add up. **Proof** subtotal + delivery + tax − discount = total, on
an order with a discount (B26-003 stored no discount at all). **REJECT if** any money column can
hold a non-currency string (B25-007 wrote `'store'` into a `char(3)`).

---

## Wave 3 — no blockers, scheduled last

### `growth` · dev-13 / qa-08 — `modules/discounts` · `gift-cards` · `ads`
The gift-card ledger (**B52-004**). **Proof** spend a card partially, twice, and check the balance
and status. **REJECT if** status is derived before the deduction.

### `content-cms` · dev-14 / qa-09 — `modules/content` · `files`
CMS depth — the content wedge. Flexibility through APIs and declared extension points, never DB
access. **Proof** scheduled posts stay private until live (B25-002 made them public).

### `app-platform` · dev-15 / qa-10 — `modules/developer` · `distribution`
The four things that make the app platform unsafe for strangers: scope approval, app suspension,
per-app rate limits, self-uninstall. **Proof** suspend a misbehaving app across every store at
once. **REJECT if** any of the four is declared and served by nothing — that is the exact shape of
B11-003 and B10-006.
