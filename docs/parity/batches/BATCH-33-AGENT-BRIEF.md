# Batch 33 — Agent brief (≥20h: `app.repository` + finish outside + module deepen)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (platform).  
**Depends on:** Batch 32 **ACCEPT** (refuse-unknown + `forStore`; outside **8→3**, modules **14→9**).  
**Do not regress:** `table()` refuse undeclared; `forStore`; redirect remove honesty; guarded doubles; LIVE_ARTICLE; ListEngine page-2; Guard-on-`begin`; INSERT VALUES tenant; pilots; shrink-only both counters.

**Sizing note (analyst):** Batches 31–32 cleared full briefs in ~1h50m / ~1h05m. This pack is intentionally centered on **`app.repository.ts` (~747 lines / ~128 constructs)** — do not treat it as a back-half squeeze. If wall &lt;10h with A incomplete → **R9**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; admin i18n padding; expanding `RAW_SQL_DEBT` without migrations.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · `app.repository.ts`** | 8.0 | Migrate the apps island onto the Query Adapter. **Remove from `RAW_SQL_DEBT`.** Prove partner/app listing surfaces still work. Prefer killing shared `SqlAggregateRepository.runWrite` dialect branch if this was its last caller (or name remaining callers). Both-dialect compiles for touched shapes. |
| **B · Finish outside (billing + functions)** | 3.5 | Migrate `billing/infrastructure` and `functions/deployment.repository` (or honest partial with outside counter still shrinking). Target: **outside → 0** if A+B both clear. |
| **C · Module deepen (≥2 files)** | 4.0 | Migrate ≥2 remaining module debt files (prefer `sql-order.repository`, inventory, content, catalogs, files, ads, delivery, payments). **Modules counter must move.** |
| **D · Doubles / guard depth** | 1.5 | Extend `moduleRecorder` (or storefront guarded-recorder) to ≥1 additional module double. Re-prove refuse-unknown + `forStore` after app migration. |
| **E · Pilot + regression** | 1.5 | Gift-cards; discounts; page-2; demo facets/LIVE_ARTICLE; redirect 404; Guard-on-begin; ads.decide; R22; app/partner smoke for Stream A. |
| **F · Standards migrate-on-touch** | 1.0 | If touching request/order transitions or Products filters: §4.7/R31, §4.9.4/R32, §3.10 — else leave. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation smoke; ads.decide 403; no second DB client; no silent unscoped tables. |
| **Total** | **≥20.5** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (`app.repository` still on allowlist) → **REJECT R9**. Expanding allowlist → **REJECT R30**. Claiming outside 0 while any of the three remain → **R10**.

---

## Why this pack

Batch 32 left three outside files; `app.repository` is larger than anything cleared in Batches 30–32 combined and keeps `runWrite` alive. Finish outside debt and keep modules moving.

## Proof required

1. `app.repository.ts` **off** allowlist; outside and/or modules strictly decrease.  
2. Refuse-unknown + `forStore` still green after the migration.  
3. Pilots + page-2 + demo storefront + R22 + ads.decide green.  
4. Wall honesty vs ≥20h.

## Done when

A cleared + H landed with measurable debt shrink; B strongly preferred (outside→0); C preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` on `:5100`.  
- Soft: B28-STD-*; gift-card checkout apply; Settings/Themes i18n; broader doubles.  
- Falsify rewritten tests. Do not re-break B32-001…006.
