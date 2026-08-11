# Batch 43 — Agent brief (≥20h: collection/article SEO write + stale-redirect surface) — **ACCEPT** (analyst 2026-08-12)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.14 / R24**, **§3.10 / R17**, **§4.9 / R20**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with SEO honesty + redirect honesty.  
**Depends on:** Batch 42 **ACCEPT** (B41-005 product SEO write; B40-008 facets 10/10; B42-002 saveSeo refuses missing port; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** product/page SEO write + per-field merge; header/footer; sitemap; Products facets 3/3/4; peer `/facets`; gift-card apply; request R32; allowlist zeros.

**Sizing note:** Batches 31–42 walls all ≪20h (Batch 42 at ~5h15m — twelfth consecutive). Centerpiece is **B42-003** — collections and blog posts already have storefront `*_seo` reads but **no admin panel and no write path**. Closing means real write paths + panels that save (mirror products/pages), not dead controls. Name skips if wall &lt;10h. Do **not** machine-fill French.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; full redirect-admin CRUD unless it is the report surface itself.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Collection + article SEO write (B42-003)** | 8.0 | `GET`/`PATCH` SEO for collections and blog posts (mirror products/pages); admin panels that save into `collections_seo` / `blog_posts_seo`; storefront shows merchant text; empty → derived fallback. Browser proof both entities. Refuse missing `SeoPort` on write (B42-002 rule). |
| **B · Stale-redirect report surface (B41-003 / B40-006)** | 5.0 | Merchant-visible surface that lists redirects whose targets no longer resolve (demo `paper-notebook` case). Prefer a real list over an uncalled detector method. Do not invent write-time validation for post-rename staleness. |
| **C · B17-009 migration/import slice or dated** | 2.0 | Advance real import + URL preservation if sized; else dated inventory of what blocks §3.15 / R25. |
| **D · Dialect / adapter regression** | 1.0 | dialect:check 28/28+; SEO writes through adapter. |
| **E · Pilot regression** | 2.5 | Product + page SEO still work; header/footer; sitemap; Products facets; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr for new keys). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; ads.decide 403; gift codes never clear; SEO writes store-scoped. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (collection/article panels still absent or dead) → **REJECT R9**. Preview that still does not save → **R5 / R10**. Re-breaking product/page SEO merge → **R7**. Expanding API allowlist → **R30**. Shipping an uncalled detector for B41-003 → **R10** (B40-005 lesson).

---

## Why this pack

Batch 42 closed product SEO write and dated collection/article as absent features (not dead controls). Storefront already reads all four `*_seo` tables — the day panels exist, values appear. Completing the four-entity write path is the honest next step. B41-003 still needs a surface before detection is worth building.

## Proof required

1. Save collection SEO + article SEO in admin → storefront meta/og; clear → fallback.  
2. Stale-redirect surface shows at least the demo broken target (or dated why not).  
3. Product + page SEO + header/footer + facets + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with browser proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1 (thirteen packs ≪20h); French 161 human-only (B38-003); do not invent gift-card liability charts.  
- Do not re-break blank-as-absent SEO merge, literal `*_seo` table names, or `saveSeo` port refusal.  
- Soft-delete only your own probe gift cards; report active count (expect **5 / 25000** after prior analyst cleans).
