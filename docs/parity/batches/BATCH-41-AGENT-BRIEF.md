# Batch 41 — Agent brief (≥20h: admin SEO → storefront + redirect target honesty)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.14 / R24**, **§3.10 / R17**, **§4.9 / R20**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with SEO honesty.  
**Depends on:** Batch 40 **ACCEPT** (B17-008 walked; header/footer restored; sitemap/meta/JSON-LD fixes; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** header/footer section groups; sitemap kinds; Products facets; gift-card apply; request R32; collection facets; allowlist zeros.

**Sizing note:** Batches 31–40 walls all ≪20h (Batch 40 longest at ~6h40m). Centerpiece is **B40-007** — merchant SEO UI edits must reach the storefront (read `*_seo` or equivalent), so §3.14 “editable where admin SEO UI claims” is true. Name skips if wall &lt;10h. Do **not** machine-fill French.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Admin SEO → storefront (B40-007)** | 8.0 | Storefront reads `*_seo` (or shared SEO lookup) for products/pages/collections/articles as designed; admin edit appears in meta/og; entity description remains fallback when SEO row empty. Browser proof. |
| **B · Redirect target validation (B40-006)** | 3.0 | Refuse or warn when creating a 301 to a non-resolving / draft target — or dated deeper design if write-time check needs §37 design. At minimum: document + preferred soft validation on write. |
| **C · Facet peers consume `/facets` (B40-008 slice)** | 4.0 | Move 2–4 peer lists off hand-typed options onto resource `/facets` (or declare why not). |
| **D · Dialect / adapter regression** | 1.0 | Re-prove dialect:check 28/28+; SEO reads through adapter. |
| **E · Pilot regression** | 2.5 | Header/footer still render; sitemap; Products facets; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; ads.decide 403; gift codes never clear; SEO reads store-scoped. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (admin SEO still ignored by storefront) → **REJECT R9**. Claiming §3.14 description editable without live proof → **R10 / R24**. Re-breaking header/footer or Products facets → **R7**. Expanding API allowlist → **R30**.

---

## Why this pack

Batch 40 fixed crawler-visible SEO and restored header/footer, and honestly named that admin SEO fields still do not reach the storefront (**B40-007**). Closing that gap is the next §3.14 honesty step.

## Proof required

1. Edit admin SEO meta description → appears on live storefront HTML (not only entity body). Empty SEO row falls back to entity description.  
2. Redirect/target validation progress or dated design.  
3. Header/footer + facets + gift-card + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with browser proof; B/C preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B17-009 migration import still standing.  
- Do not re-break B40-005 section groups or sitemap kind validation.
