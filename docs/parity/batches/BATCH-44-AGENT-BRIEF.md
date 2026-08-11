# Batch 44 — Agent brief (≥20h: catalog import foundation — B17-009 / B43-005) — **ACCEPT** (analyst 2026-08-12)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.14 / R24**, **§3.15 / R25**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — merchant migration/import differentiator.  
**Depends on:** Batch 43 **ACCEPT** (all four SEO writers; B41-003 stale-redirect surface; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** four-entity SEO write + per-field merge; stale-redirect report; header/footer; sitemap; Products facets; gift-card apply; request R32; allowlist zeros.

**Sizing note:** Batches 31–43 walls all ≪20h (Batch 43 at ~5h55m — thirteenth consecutive). Centerpiece is **B17-009 / B43-005** — §3.15 real catalog import, not Import-button theatre. Batch 43 measured: CSV helpers in core have **0 callers / 0 tests**; `JobRunner` is cron-only (no one-off import job). Closing means a real file→rows path with per-row refusal, merchant-visible errors, and an honest start on URL/301 preservation. Name skips if wall &lt;10h. Do **not** machine-fill French. Do **not** ship a dead Import button (**R5**).

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; full HookManager (**B-HOOK-001**) unless a thin seam appears naturally; completing every §3.15 row in one pack if dated honestly.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Catalog import foundation (B17-009 / B43-005)** | 10.0 | Accept a CSV (or equivalent) of products; map rows to create path; **refuse bad rows per-row** (missing title/price → row error, not silent skip); merchant-visible result/report; wire or replace the unused CSV kit with **callers + tests**. Prefer one-off job runner if cron-only JobRunner blocks — or dated blocker with no fake UI. Browser/API proof. |
| **B · URL / 301 preservation slice** | 4.0 | On import rename/handle change, write or plan 301s so old URLs do not 404 without a redirect — or dated inventory of what the map needs. Prefer real redirect rows over docs-only. |
| **C · CSV kit honesty** | 1.5 | Either call `bulk-operations` helpers from the import path with tests, or delete/quarantine dead exports (B40-005 class). No uncalled toolkit left claiming readiness. |
| **D · Dialect / adapter regression** | 1.0 | dialect:check 28/28+; import writes through adapter. |
| **E · Pilot regression** | 2.5 | Four SEO writers; stale-redirect paper-notebook; header/footer; sitemap; Products facets; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr for new keys). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; import store-scoped; ads.decide 403; gift codes never clear. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (no real import path, or Import button that does nothing) → **REJECT R9 / R5**. Expanding API allowlist → **R30**. Claiming §3.15 done with CSV kit still uncalled → **R10**.

---

## Why this pack

Batch 43 closed the SEO write quartet and the stale-redirect report, then measured why import cannot be a 2h stream: dead CSV kit + cron-only jobs + no admin Import. That measurement *is* the brief for Batch 44.

## Proof required

1. Import at least N products from a file with mixed good/bad rows; bad rows refused with reasons; good rows visible in admin/storefront.  
2. CSV helpers have callers + tests, or are removed.  
3. SEO + stale-redirect + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; **B-HOOK-001** HookManager is standing — do not expand into a half HookManager here.  
- Soft-delete only your probe gift cards; expect live **5 / 25000**.  
- Do not re-break SEO `writeSeo` refusal, blank-as-absent merge, or stale-redirect honesty (no wolf-crying on `/` / cart / external).
