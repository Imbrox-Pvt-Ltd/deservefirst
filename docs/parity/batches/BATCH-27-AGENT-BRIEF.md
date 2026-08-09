# Batch 27 — Agent brief (≥20h: owned Query Adapter foundation — B26-DB-001 / §4.10)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.10**, **§4.10 / R30**, **§4.9**, §4.6, §5–§6 · ADR 0002 · **§9.20–§9.21**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track labels:** label `track: A|B` per stream in BLOCK B (this pack is mostly platform Track B).  
**Depends on:** Batch 26 **ACCEPT** (Gift cards + discount↔order + Settings/partner i18n; human locked **owned** Query Adapter).  
**Do not regress:** Gift cards deduct SET-order, discount claim-before-order, store-isolation, ads.decide, `/enter`, LIVE_ARTICLE, EntityList keys.

**Out of scope:** Adopting Knex/Kysely/Prisma/Drizzle/TypeORM as the app path; rewriting every module in one pack; Postgres cutover (later, after adapter holds); inventing §4.4.2 without SC captures; claiming R20 fully done; SKIP LOCKED theatre; fake metrics.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Inventory + contract** | 2.0 | Map today’s exit path (`MysqlExecutor` → `guardExecutor` → repos). List the ~48 raw-SQL files. Pin public adapter surface (names owned by DF) vs §4.10 examples. Document what ListEngine / AggregateRepository / Binder keep vs absorb. |
| **B · Fluent table API** | 5.0 | Owned fluent builder: `select` / `where` / `whereIn` / `join` / `leftJoin` / `groupBy` / `orderBy` / `limit` / aggregates. Dialect-neutral placeholders + quoting via `SqlDialect`. Bound params only. Both-dialect unit tests. |
| **C · Writes + fillable/guarded** | 3.5 | `insert` / `update` / `delete` with fillable/guarded mass-assignment; version / optimistic concurrency path; `affectedRows` (or dialect `RETURNING`). Prove a money-safe or claim-style update without module SQL strings. |
| **D · Graph / resource read** | 3.0 | Entity/resource read: fields, filters, sorts, pagination (keyset or cursor), soft-delete, **tenant scope injected** from ambient context (not “remember store_id”). Align with manifests / column-mapping. |
| **E · Fitness + migrate-on-touch rule** | 2.0 | CI/fitness: refuse **new** raw dialect SQL in `modules/*/infrastructure` (allowlist adapter internals + dated debt). Refuse unbound placeholder shapes (B19-002 class). Document migrate-on-touch for later batches. |
| **F · Pilot migration (2–3 repos)** | 3.0 | Move **gift-cards** deduct/refund (and ≥1 neighbour touched recently — e.g. discounts redemption or a small auth/store-profile statement) onto the adapter. Keep B26-002 SET-order semantics. No behaviour regress; store-isolation still green. |
| **G · Transactions + claim/release** | 1.5 | Adapter transaction / unit-of-work API. Express discount claim/release or gift-card deduct pattern without open-coded driver sessions in the module. |
| **H · Security + compose** | 1.0 | QueryGuard still on every store-scoped statement; ads.decide still merchant-forbidden; store-isolation smoke; no second DB client. |
| **Total** | **≥21.0** | |

**Hand-off rule:** Wall **&lt; 10h** with B–F incomplete → **REJECT R9**. A skeleton that only wraps `SELECT *` → **REJECT R10 / R30**. Shipping Knex/Kysely/ORM as the path → **REJECT R30**. Do not pad with commerce chrome; this pack is the foundation.

**Stretch (only after A–H):** start a third pilot repo; Postgres dialect smoke for the new API only (not full cutover).

---

## Why this pack

Batch 26 proved dialect SQL in modules is a product risk (B26-002 destroyed gift-card balances on MySQL). Human locked an **owned** Query Adapter (2026-08-10). Without foundation + fitness, every commerce batch adds more MySQL-shaped islands that block ADR 0002 Postgres return.

## Proof required

1. Public adapter API exists and modules can call it without importing dialect SQL helpers for the pilot paths.  
2. Both-dialect tests for placeholders, quoting, timestamps, writes/`affectedRows`, and SET-order-safe updates.  
3. Fitness refuses a new raw-SQL statement in a module infra file (falsify then restore).  
4. Gift-cards (and one neighbour) pilot green; store-isolation + ads.decide unchanged.  
5. Wall / hour-budget honesty (§3.6.1).

## Done when

Streams B–F landed (foundation usable + fitness + pilots), H green, hour budget largely consumed or skipped streams listed. Remaining ~45 files stay dated migrate-on-touch / future sweep packs — do **not** claim full SQL extinction in Batch 27.

## Concrete coder notes

- Live path today: `DATABASE_URL` → `createMysqlPool` → `MysqlExecutor` → `guardExecutor` → repos (`composition-root.ts`). **Do not** bypass Guard.  
- Keep `SqlDialect`, `Binder`, ListEngine, AggregateRepository — extend, don’t discard tenant safety.  
- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; `/tmp/df-seed-session.json`; Portland / Jaipur; gift card `•••• 46V5` artefact OK.  
- Gift-cards `deduct` still contains `CURRENT_TIMESTAMP(3)` — that is exactly the kind of leak this pack removes on the pilot.
