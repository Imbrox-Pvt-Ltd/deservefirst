# Batch 34 — Agent brief (≥20h: content kills `runWrite` + remaining module islands + Postgres honesty)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (platform).  
**Depends on:** Batch 33 **ACCEPT** (`app.repository` cleared; **outside → 0**; modules **9→7**; B33-002 payableMinor).  
**Do not regress:** outside stays 0; refuse-unknown; `forStore`; redirect honesty; `payableMinor` withhold; guarded doubles; LIVE_ARTICLE; ListEngine page-2; Guard-on-`begin`; INSERT VALUES tenant; pilots.

**Sizing note (analyst):** Batches 31–33 walls ~1h50m / ~1h05m / ~48m with full briefs. This pack centers on **content** (last `SqlAggregateRepository.runWrite` caller) plus multiple remaining module islands. Do not finish in under an hour with A incomplete. If the ≥20h floor keeps missing measured reality, name skipped depth in BLOCK B — do not pad.

**Out of scope:** Knex/Kysely/ORM; fake §4.4.2; admin i18n padding; expanding `RAW_SQL_DEBT`; claiming Postgres proven without a server.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Content island (kill `runWrite`)** | 7.0 | Migrate `modules/content/infrastructure/index.ts` + `sql-seo.repository.ts` onto the adapter. **Remove both from `RAW_SQL_DEBT`.** Delete `SqlAggregateRepository.runWrite` if content was the last caller (or name remaining callers loudly). Prove Pages/SEO/content admin paths still work. |
| **B · Module island cluster (≥3 files)** | 5.5 | Migrate ≥3 of: ads, catalogs, delivery, files, payments. **Modules counter must move** (target toward 0). Prefer coherent commerce cluster. |
| **C · Remaining modules or deepen** | 3.0 | Clear more of the seven, or deepen A/B with falsified property tests. |
| **D · Postgres honesty (product)** | 2.5 | Either (1) add a **real Postgres** dialect CI job / compose service that executes adapter + migrated write paths (addresses B33-001/004 class), **or** (2) dated ADR/gap deferral with why not now and which residual dialect branches remain. Do not leave as chat-only. |
| **E · Pilot + regression** | 1.5 | Gift-cards; discounts; page-2; demo facets/LIVE_ARTICLE; payableMinor/COD instructions; redirect 404; refuse-unknown; ads.decide; R22; partner apps list. |
| **F · Standards migrate-on-touch** | 1.0 | If touching request/order transitions or Products filters: §4.7/R31, §4.9.4/R32, §3.10 — else leave. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation smoke; ads.decide 403; outside still 0; no second DB client. |
| **Total** | **≥21.5** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (content still on allowlist / `runWrite` still required by content) → **REJECT R9**. Re-adding outside debt → **REJECT R30**. Claiming Postgres proven without executing against Postgres → **R10**.

---

## Why this pack

Outside debt is **done**. Seven module files remain; content is the last known `runWrite` holder. B33 proved hand-written dialect branches can be MySQL-correct and Postgres-broken — Stream D must decide CI reality vs dated deferral.

## Proof required

1. Content (+ SEO) off allowlist; modules counter decreases; outside stays **0**.  
2. `runWrite` gone or sole remaining callers named.  
3. Stream D decided (Postgres CI or dated deferral).  
4. Pilots + page-2 + LIVE_ARTICLE + B33-002 + R22 + ads.decide green.  
5. Wall honesty vs ≥20h.

## Done when

A + H landed with measurable module shrink; B preferred; D decided; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: gift-card checkout apply; Settings/Themes i18n; B28-STD-*; more `moduleRecorder` coverage.  
- Keep B33-002 withhold-when-unknown. Falsify rewritten tests.
