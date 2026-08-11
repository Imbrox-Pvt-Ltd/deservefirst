# Batch 42 — Agent brief (≥20h: product SEO write path + facet peers) — **ACCEPT** (analyst 2026-08-11)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.14 / R24**, **§3.10 / R17**, **§4.9 / R20**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with SEO honesty + list chrome.  
**Depends on:** Batch 41 **ACCEPT** (B40-007 storefront reads `*_seo`; 2 facet peers; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** per-field SEO merge + blank-as-absent; header/footer; sitemap; Products facets; gift-card apply; request R32; allowlist zeros.

**Sizing note:** Batches 31–41 walls all ≪20h. Centerpiece is **B41-005** — ProductDetail `SeoPanel` is a dead control (R5): local state, preview, no save, while storefront already reads `products_seo`. Closing means a real write path + admin save that matches pages. Name skips if wall &lt;10h. Do **not** machine-fill French.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; building a full redirect-admin UI unless sized.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Product SEO write path (B41-005)** | 8.0 | `GET`/`PATCH` product SEO (mirror pages) or equivalent; ProductDetail saves into `products_seo`; storefront shows merchant text; empty → derived fallback. Browser proof. |
| **B · Facet peers remainder (B40-008 / B41-004)** | 5.0 | Move as many of the remaining 8 lists onto `/facets` as fits; re-measure leftover count. |
| **C · Collection/article SEO save if missing** | 2.0 | Same honesty as products if admin panels exist without writes — or dated inventory. |
| **D · Dialect / adapter regression** | 1.0 | dialect:check 28/28+; SEO writes through adapter. |
| **E · Pilot regression** | 2.5 | Page SEO still works; header/footer; sitemap; Products facets; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; ads.decide 403; gift codes never clear; SEO writes store-scoped. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (product SeoPanel still dead) → **REJECT R9**. Preview that still does not save → **R5 / R10**. Re-breaking page SEO merge → **R7**. Expanding API allowlist → **R30**.

---

## Why this pack

Batch 41 made the storefront read `*_seo` and proved pages end-to-end. Products still show a SEO panel that saves nothing (**B41-005 / R5**) while the read path is ready — classic half-built surface.

## Proof required

1. Save product SEO in admin → appears on storefront meta/og; clear → fallback.  
2. Facet peer progress measured.  
3. Page SEO + header/footer + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with browser proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B41-003 stale-redirect detection waits for a report surface; B17-009 migration.  
- Do not re-break blank-as-absent SEO merge or literal `*_seo` table names.
