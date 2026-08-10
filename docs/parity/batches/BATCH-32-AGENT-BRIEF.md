# Batch 32 — Agent brief (≥20h: remaining outside shred + module-island start)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding** (Batch 31 wall ~1h50m undersized — do not repeat).  
**Track:** **B** (platform).  
**Depends on:** Batch 31 **ACCEPT** (`sql-storefront-data` + identity/invitation cleared; outside **13→8**; B31-002/004 lessons).  
**Do not regress:** storeScopedTables completeness; guarded storefront doubles; LIVE_ARTICLE; ListEngine page-2; Guard-on-`begin`; INSERT VALUES tenant; editor `publishedValue`; pilots; shrink-only both counters.

**Out of scope:** Knex/Kysely/ORM; full SQL extinction in one pack; Postgres cutover; fake §4.4.2; admin i18n padding; expanding `RAW_SQL_DEBT` without migrations.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Outside shred (≥3 files)** | 6.0 | Migrate a coherent outside cluster from remaining debt: prefer storefront neighbours (`sql-redirects`, `sql-domains`, `sql-draft-store`, `theme-versions`) and/or `system-role-sync` / `app.repository` / billing / functions. **Shrink outside** counter. Both-dialect compiles for touched shapes. |
| **B · Module island #1** | 5.0 | Migrate ≥1–2 **module** debt files (prefer catalog product/collection or orders/request — commerce-hot). **Shrink modules** counter (must move unless honest blocker named). |
| **C · Module island #2 or deepen A** | 3.5 | Second module file **or** finish remaining storefront outside files if A left residual. |
| **D · Guard / unknown-table hardening (product)** | 2.0 | Analyst soft from B31-002: either (1) implement `Query.table()` **refuse unknown** tables (loud) with tests + migrate any intentional `scope:'none'` sites, **or** (2) write a dated ADR/gap deferral with why not now — do not leave as silent tech chat only. Optional: extend guarded-recorder pattern to one other module’s doubles (B31-004 class). |
| **E · Pilot + storefront regression** | 1.5 | Gift-cards; discounts; page-2; demo collections/facets; LIVE_ARTICLE; Guard-on-begin; ads.decide; R22. |
| **F · Standards migrate-on-touch** | 1.0 | If touching request/order or Products filters: §4.7/R31, §4.9.4/R32, §3.10 — else leave. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation smoke; ads.decide 403; no second DB client. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A–B incomplete → **REJECT R9**. Expanding allowlist → **REJECT R30**. Claiming module shrink without modules counter move → **R10**. Forgetting storeScopedTables / unguarded doubles after B31 → **R7**.

---

## Why this pack

Batch 31 cleared the largest outside island and the last auth repos. Remaining outside **8** + modules **14**. Batch 31’s wall proved the work can land fast — Batch 32 must still **consume ≥20h** of coherent depth (two islands + hardening), not a 2h clear-and-done.

## Proof required

1. Outside and/or modules debt **strictly decrease**; fitness PASS.  
2. Touched storefront/module surfaces still green; no UnscopedQueryError on demo.  
3. Stream D decided (implement or dated deferral).  
4. Pilots + page-2 + R22 + ads.decide green.  
5. Wall honesty vs ≥20h — if &lt;10h, list incomplete streams.

## Done when

A + (B or C) + H landed with measurable debt shrink; D decided; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo on API Host `demo.localhost`.  
- Soft: B28-STD-*; gift-card checkout apply; Settings/Themes i18n; broader doubles audit.  
- Falsify rewritten tests (B30-004 / B31-004 discipline).  
- Do not re-break B31-002 table lists or B31-003 `publishedValue`.
