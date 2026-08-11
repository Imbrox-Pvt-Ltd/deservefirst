# Batch 45 — Agent brief (≥20h: HookManager foundation — B-HOOK-001 / §4.11) — **ACCEPT** (analyst 2026-08-12)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.6**, **§4.11 / R33**, **§4.7 / R31**, **§4.10 / R30**, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — platform extensibility engine.  
**Depends on:** Batch 44 **ACCEPT** (catalog import foundation; 301 map; CSV kit honesty; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** product import + redirect import; four SEO writers; stale-redirect report; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros.

**Sizing note:** Batches 31–44 walls all ≪20h (Batch 44 longest recently at ~7h35m — fourteenth consecutive). Centerpiece is **B-HOOK-001** — Magento/WP-grade hook **feasibility** with **platform vs partner** tiers (§4.11). Thin unused `EventBus` hooks are seed only. Pilot a **safe list** (`admin.menu` or equivalent compose seam) — **not** open `order.statuses` mutation (**R33** / **R31**). Name skips if wall &lt;10h. Do **not** machine-fill French.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; Woo-style core status filters; completing B44-001 import depth (images/variants) unless a thin slice fits after A; full merchant workflow-status product.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · HookManager foundation (B-HOOK-001)** | 9.0 | Structured targets + string aliases; HookContext; scope inheritance (global → entity → instance); actions + filters; priority; async; platform-tier gate; registry of allowed keys. Replace or wrap unused EventBus hook API. Tests for expand chain + refuse wrong tier. |
| **B · First real call site** | 4.0 | Wire **one** production list through `applyFilters` (prefer `admin.menu` / composeNavigation contribution refine, or documented equivalent). Prove a first-party module/handler can add an item **without** editing the shell’s closed array. No uncalled manager (**R10**). |
| **C · Partner tier stub / docs** | 2.0 | Partner hooks remain sandboxed (Functions/UI/webhooks/metafields) — document + test that in-process partner registration is refused (**R33**). Do not give WASM EventBus.write. |
| **D · Dialect / adapter regression** | 1.0 | dialect:check 28/28+; no new raw SQL. |
| **E · Pilot regression** | 2.5 | Import still works (mixed CSV); SEO writers; stale paper-notebook; header×8 footer×2; sitemap; acme-us facets 3/3/4; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n if UI touched. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; tier gate; gift codes never clear. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (no HookManager + no real call site) → **REJECT R9 / R10**. Opening core status vocab via filters → **R33**. Partner in-process mutation → **R33**. Expanding API allowlist → **R30**.

---

## Why this pack

Standards §4.11 / §9.23 locked the product judgment. Batch 44 closed import foundation. Next platform power is the hook engine modules will need — with security tiers, before anyone invents open status filters.

## Proof required

1. HookManager unit proof: scope chain + platform gate.  
2. One live call site mutates a list for a platform handler.  
3. Import + SEO + stale-redirect + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + B + H landed with proof; C preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B44-001/002 import depth / one-off jobs remain queued; soft-delete handle re-import `-2` named soft.  
- Facets **3/3/4** means **acme-us**; demo has a different catalogue — do not fail yourself on demo facet counts.  
- Soft-delete only your probe gift cards; expect live **5 / 25000**.
