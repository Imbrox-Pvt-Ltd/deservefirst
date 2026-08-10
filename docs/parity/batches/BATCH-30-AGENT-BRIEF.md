# Batch 30 — Agent brief (≥20h: sql-storefront-data + auth identity cluster)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (platform).  
**Depends on:** Batch 29 **ACCEPT** (ListEngine on adapter; B29-002 page-2 fix; resolver/message-status/verification migrated; two debt counters; outside **18→15**).  
**Do not regress:** ListEngine keyset (`sortColumn` / page-2); Guard-on-`begin`; INSERT VALUES tenant; gift-cards/discounts pilots; checkout discount placement (ORD-0007…0009); shrink-only both counters; B28-002/003; B29-001/002.

**Out of scope:** Knex/Kysely/ORM; full SQL extinction; Postgres cutover; fake §4.4.2; admin i18n padding; expanding `RAW_SQL_DEBT` without migrations; unilaterally changing password-reset to error on re-used tokens (named soft — only with call-site handling).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · `sql-storefront-data.ts`** | 7.0 | Migrate the largest remaining storefront island onto the Query Adapter (coherent hot paths → ideally clear the file from `RAW_SQL_DEBT`). Prove storefront reads that depended on it still resolve (published theme data, product/collection storefront surfaces as exercised today). Both-dialect compiles for touched shapes. |
| **B · Auth identity cluster** | 5.0 | Migrate a coherent auth debt cluster: prefer `identity.repository` + `organization.repository` + `invitation.repository` and/or `partner.repository` (≥2–3 files). Shrink outside debt. Do not weaken invite/role assignable filters (B17-006). |
| **C · Adjacent storefront shred** | 2.5 | If A leaves residual SQL in-file, or time remains: migrate one smaller neighbour (`sql-redirects`, `sql-domains`, `theme-versions`, or `storefront-submissions`) — only if it shrinks the allowlist further without theatre. |
| **D · Debt counters honesty** | 1.0 | Re-prove `rawSqlDebtCounts()` after migrations; remove cleared paths from `RAW_SQL_DEBT`; both counters only shrink. |
| **E · Pilot + list regression** | 2.0 | Re-prove gift-cards SET-order, discounts claim/release, checkout discount path, **ListEngine Products page-2** (`[3,3,3,3,2]` class), transaction Guard-on-begin after storefront/auth moves. |
| **F · Standards migrate-on-touch** | 1.5 | If touching request/order transitions or Products filters: §4.7/R31, §4.9.4/R32, §3.10 (B28-STD-*) — else leave debt, do not expand anti-patterns. |
| **G · Exact-clone if captures** | 1.0 | Else keep B25-005 blocked. |
| **H · Security + compose** | 1.0 | Isolation smoke; ads.decide 403; QueryGuard not bypassed; no second DB client. |
| **Total** | **≥21.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A–B incomplete → **REJECT R9**. Expanding allowlist without newly-covered pre-existing files → **REJECT R30**. ListEngine page-2 regress → **R7/R10**. Skeleton “half the file still raw but claim migrated” → **R10**.

---

## Why this pack

Batch 29 moved ListEngine and cleared the front-door resolver / messages / verification. Remaining outside debt **15** is dominated by `sql-storefront-data.ts` and the auth identity/org/invitation/partner cluster. Clearing those is the next measurable ADR 0007 step before module-island sweeps.

## Proof required

1. Outside and/or modules debt counts **strictly decrease**; fitness PASS.  
2. Storefront surfaces that used `sql-storefront-data` still work (demo host / published data as previously green).  
3. Products (or equivalent) keyset page-2 still non-empty after any ListEngine-adjacent touch.  
4. Pilots + ORD discount path + ads.decide + R22 green.  
5. Wall honesty vs ≥20h.

## Done when

A + B + H landed with measurable debt shrink; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; `/tmp/df-seed-session.json`; Portland / Jaipur / `store_sf_demo`; ORD-0007…0009 OK.  
- Soft (outside pack unless migrate-on-touch): B28-STD-001…003; gift-card checkout apply; Settings/Themes i18n; `markUsed` enforce-on-reuse with call-site handling; optional permanent ListEngine differential CI.  
- Do not re-break Guard-on-`begin`, INSERT VALUES tenant, or `CompiledQuery.sortColumn` / cursor construction.
