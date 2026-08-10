# Batch 28 — Agent brief (≥20h: Query Adapter sweep — transactions + shrink raw-SQL debt)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.21**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (platform).  
**Depends on:** Batch 27 **ACCEPT** (owned Query Adapter foundation; gift-cards + discounts pilots; fitness shrink-only allowlist).  
**Do not regress:** pilots’ zero module SQL; `orderAssignments` / B26-002 class; tenant injection; QueryGuard; ads.decide; store-isolation; gift-card SET semantics.

**Out of scope:** Adopting Knex/Kysely/ORM; full SQL extinction in one pack; Postgres cutover; inventing §4.4.2; commerce chrome padding; claiming R20 done.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Transactional MySQL runner** | 3.5 | Wire a real transactional `QueryRunner` on the MySQL pool so `query.transaction()` commits/rolls back. Prove with a multi-statement money or claim path. Loud-refuse path remains for non-transactional runners. |
| **B · Sweep island #1 (auth or storefront)** | 5.0 | Migrate a **coherent** raw-SQL cluster (≥3 files or one large storefront data file’s hot paths) onto the adapter. Shrink `RAW_SQL_DEBT`. Prefer whichever commerce roadmap touches next; default **auth** session/store-profile statements if unclear. |
| **C · Sweep island #2 (orders/checkout OR content)** | 4.0 | Second cluster onto the adapter. Keep claim-before-order / money invariants. Both-dialect compiles for touched updates. |
| **D · ListEngine / AggregateRepository bridge** | 3.0 | Sit ListEngine and/or `SqlAggregateRepository` **on** the adapter (or thin adapter-backed path) so new list reads do not invent SQL. No behaviour regress on existing EntityList screens. |
| **E · Fitness harden** | 1.5 | Keep shrink-only debt; add/extend refusal for unbound placeholder class (B19-002) if not already covered; document migrate-on-touch for any batch that edits an allowlisted file. |
| **F · Pilot depth / regression** | 2.0 | Re-prove gift-cards deduct + discounts claim/release under adapter after transaction wiring; contention tests live. |
| **G · Exact-clone only if captures** | 1.0 | If SC captures exist → optional §4.4.2; else keep B25-005 blocked and spend on B–D. |
| **H · Security + compose** | 1.0 | Store-isolation smoke; ads.decide 403; Guard still wraps adapter executor; no second DB client. |
| **Total** | **≥21.0** | |

**Hand-off rule:** Wall **&lt; 10h** with B–D incomplete → **REJECT R9**. Expanding `RAW_SQL_DEBT` → **REJECT R30**. Skeleton progress theatre → **R10**. Do not pad with admin i18n.

**Stretch:** third sweep island; Postgres dialect integration test against a real server (still not cutover).

---

## Why this pack

Batch 27 made the adapter real and enforceable. Remaining ~15 module + storefront/auth islands still block ADR 0002. Stream G left transactions expressible but not runnable on MySQL — that is the first hole to close before more money paths migrate.

## Proof required

1. `query.transaction()` succeeds on live MySQL for a multi-step write and rolls back on throw.  
2. `RAW_SQL_DEBT` count **strictly decreases**; fitness still passes.  
3. At least two islands migrated; ListEngine bridge progress or named honest partial.  
4. Gift-cards + discounts still green; isolation + ads.decide green.  
5. Wall / hour-budget honesty.

## Done when

A + B + C + H landed, debt shrunk, hour budget largely consumed or skipped streams listed. Full extinction still later packs.

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; `/tmp/df-seed-session.json`; Portland / Jaipur; gift cards `•••• 46V5` / analyst artefacts OK.  
- Soft from Batch 26 still open outside this pack: OrderDetail `Discount · code` key; gift-card checkout apply; Settings/Themes remainder.  
**Soft outside this pack (standards 2026-08-10 — migrate-on-touch):** when a batch touches request/order transitions or Products list filters, obey **§4.7 / R31**, **§4.9.4 / R32**, **§3.10** (B28-STD-001…003). Do not expand English interpolated errors or page-local filter option lists.
