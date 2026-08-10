# Batch 31 — Agent brief (≥20h: clear sql-storefront-data facet engine + auth identity/invitation)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (platform).  
**Depends on:** Batch 30 **ACCEPT** (adapter EXISTS/COALESCE/LOWER/LIKE + compileInto; partner/org cleared; article cluster partial; outside **15→13**).  
**Do not regress:** ListEngine page-2; Guard-on-`begin`; INSERT VALUES tenant; gift-cards/discounts pilots; checkout discount path; article `LIVE_ARTICLE` Condition; EXISTS subquery binder order; shrink-only both counters; B28-002/003; B29-001/002; B30-001/004.

**Out of scope:** Knex/Kysely/ORM; full SQL extinction; Postgres cutover; fake §4.4.2; admin i18n padding; expanding `RAW_SQL_DEBT` without migrations.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Clear `sql-storefront-data.ts`** | 8.0 | Migrate the collection **facet/criteria engine** (`predicateFor`, `criteriaWhere`, `membershipWhere`, `facetCounts`, `tagCounts`, `priceRange`, `orderBy`, …) onto the Query Adapter using Batch 30’s `exists`/`coalesce`/`lower`/`like`/`compileInto`. **Remove the file from `RAW_SQL_DEBT`.** Prove collection storefront filters/facets still resolve. Both-dialect compiles for touched shapes. Do not re-break article visibility. |
| **B · Auth identity + invitation** | 4.5 | Migrate `identity.repository.ts` and `invitation.repository.ts` (the two auth files still standing). Shrink outside debt. Do not weaken assignable-role filters (B17-006). |
| **C · Adjacent storefront shred (optional)** | 2.0 | Only if A cleared early: one smaller neighbour (`sql-redirects`, `sql-domains`, `theme-versions`, or `storefront-submissions`) — shrink-only, no theatre. |
| **D · Debt counters** | 1.0 | Re-prove `rawSqlDebtCounts()`; remove cleared paths; both counters only shrink. |
| **E · Pilot + list + collection regression** | 2.0 | Gift-cards SET-order; discounts claim/release; checkout discount path; ListEngine page-2; article LIVE_ARTICLE list/count agreement; collection facet smoke; Guard-on-begin. |
| **F · Standards migrate-on-touch** | 1.5 | If touching request/order transitions or Products filters: §4.7/R31, §4.9.4/R32, §3.10 — else leave debt. |
| **G · Exact-clone if captures** | 1.0 | Else keep B25-005 blocked. |
| **H · Security + compose** | 1.0 | Isolation smoke; ads.decide 403; QueryGuard not bypassed; no second DB client. |
| **Total** | **≥21.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (file still on allowlist) → **REJECT R9**. Claiming the file cleared while facet engine still authors SQL → **REJECT R10**. Expanding allowlist → **REJECT R30**. Page-2 or article visibility regress → **R7**.

---

## Why this pack

Batch 30 removed the adapter blocker and cleared partner/org, but left the storefront collection engine and identity/invitation. Outside debt is **13**; clearing `sql-storefront-data` is the single largest remaining outside island.

## Proof required

1. `sql-storefront-data.ts` **off** `RAW_SQL_DEBT`; outside count strictly decreases.  
2. Collection facets/filters still work on a live storefront or API path that used the engine.  
3. Articles still obey LIVE_ARTICLE (list/count agree; future-dated 404).  
4. Identity + invitation migrated (or named honest skip with ≥1 auth file + A cleared — prefer both).  
5. Pilots + page-2 + ads.decide + R22 green.  
6. Wall honesty vs ≥20h.

## Done when

A cleared + H landed with measurable debt shrink; B strongly preferred in-pack; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; Portland / Jaipur / `store_sf_demo`; ORD-0007…0010 OK.  
- Soft: B28-STD-*; gift-card checkout apply; Settings/Themes i18n; `markUsed` enforce-on-reuse with callers.  
- Falsify any rewritten coverage/property tests (B30-004 lesson).  
- Do not re-break Guard-on-`begin`, INSERT VALUES tenant, `sortColumn` cursors, or EXISTS outer-binder order.
