# Batch 29 — Agent brief (≥20h: ListEngine on adapter + storefront/auth debt shrink)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (platform).  
**Depends on:** Batch 28 **ACCEPT** (transactions + guarded sessions; auth/checkout migrated; AggregateRepository on adapter; fitness widened).  
**Do not regress:** `query.transaction()` + Guard-on-begin; INSERT VALUES tenant; gift-cards/discounts pilots; checkout `openFromRequest` tx; shrink-only debt; B28-002/003 class.

**Out of scope:** Knex/Kysely/ORM; full SQL extinction; Postgres cutover; fake §4.4.2; admin i18n padding; expanding `RAW_SQL_DEBT` entries without migrations.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · ListEngine → adapter** | 6.0 | Sit ListEngine (keyset pager, filters, facets) on the Query Adapter or thin adapter-backed path. No EntityList behaviour regress. Both-dialect tests for touched compile paths. |
| **B · Storefront island (largest)** | 5.0 | Migrate a coherent storefront cluster (prefer hot paths in `sql-storefront-data` and/or resolver/redirects) onto the adapter. **Shrink** outside-modules debt count. |
| **C · Auth remainder** | 3.0 | Migrate ≥2 remaining auth debt files (identity / org / invitation / partner / verification — pick coherent cluster). Shrink module-adjacent auth debt. |
| **D · Debt counters + fitness** | 1.5 | Report/document **two counters** in fitness or docs: `modules` vs `outside`. Keep shrink-only. Optional: rule output names both totals on failure. |
| **E · Pilot + money regression** | 2.0 | Re-prove gift-cards SET-order, discounts claim/release, checkout discount placement (ORD-style), transaction rollback after ListEngine move. |
| **F · Standards migrate-on-touch** | 1.5 | If touching request/order transitions or Products filters: obey §4.7/R31, §4.9.4/R32, §3.10 (B28-STD-*) — otherwise leave as debt, do not expand anti-patterns. |
| **G · Exact-clone if captures** | 1.0 | Else keep B25-005 blocked. |
| **H · Security + compose** | 1.0 | Isolation smoke; ads.decide 403; Guard on transactions; no second DB client. |
| **Total** | **≥21.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A–C incomplete → **REJECT R9**. Expanding allowlist without newly-covered pre-existing files → **REJECT R30**. ListEngine “rewrite under pressure to same answer” without tests → **R10**.

---

## Why this pack

Batch 28 closed transactions and migrated auth/checkout; deliberately left ListEngine. Storefront remains the largest single island. Fitness now sees 32 files — next work must **shrink** both counters.

## Proof required

1. EntityList / Products (or equivalent) list still filters/pages correctly after ListEngine move.  
2. Outside and/or modules debt counts **strictly decrease**.  
3. Pilots + ORD discount path + ads.decide + R22 green.  
4. Wall honesty vs ≥20h.

## Done when

A + (B or C) + H landed with measurable debt shrink; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; ORD-0007/0008 demo artefacts OK.  
- Soft: B28-STD-001…003; gift-card checkout apply; Settings/Themes i18n.  
- Do not re-break Guard-on-`begin` or INSERT VALUES tenant.
