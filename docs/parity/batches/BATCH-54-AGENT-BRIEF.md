# Batch 54 — Agent brief (≥20h: storefront translate non-product entities **or** section-endpoint locale)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish shopper-visible translations.  
**Depends on:** Batch 53 **ACCEPT** (path-prefix locale model + demo settings unlock; products overlay; B53-005 collections/pages/articles still English; 3 section endpoints still `locale: 'en'`).  
**Do not regress:** path prefix + one-address rules; `canonical_url` / hreflang; localization open-redirect guard; Translations panel; Timeline; Metafields; import; Image Src SSRF; HookManager `admin.menu`; pilots; allowlist zeros.

**Sizing note:** Batches 31–53 walls ≪20h (Batch 53 ~4h55m). Prefer **B53-005**: overlay collections / pages / articles with the same decorator + one-query-per-page batching (French cards under English collection title is the honesty gap). Alternate: wire recommendation / variant / suggest section endpoints through resolved locale (3 remaining `locale: 'en'`). Do **not** invent HookManager keys. Do **not** translate product `handle` without a full §37.6 URL decision. **Any new merchant-visible refusal → reason+params+en/fr `{placeholders}`+UI `t(reason,params)` same batch (§9.24) or REJECT R32.** On next touch of `StoreProfileInvalid`, migrate English detail throws to R32.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; handle translation half-measure; undeclared hooks; machine-fill French UI; weakening SSRF / open-redirect guard.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | B53-005 translate collections+pages+articles end-to-end **or** section-endpoint locale wiring with proof. |
| **B · Companion or dated** | 3.0 | If entities: collection title FR + product cards FR. If sections: recommend/variant/suggest use request locale. |
| **C · Locale / panel / import / SSRF regression** | 2.0 | Re-prove path prefix, canonical/hreflang, switcher, open-redirect, admin Translations + Timeline + Metafields + import + SSRF. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager; SEO; stale; header/footer; sitemap; acme-us facets 3/3/4; Shirts; gift if seat; request R32; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | **§9.24** on any new/touched refusal (prefer migrate StoreProfileInvalid if touched). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; localization `return_to`; gift codes never clear; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. New English-only refusals → **R32**. Undeclared hooks → **R10**. Open core statuses → **R33**. Allowlist expand → **R30**.

---

## Why this pack

Batch 53 made shoppers able to ask for a language and see product titles in it. Collection/page/article titles and three AJAX section endpoints still ignore that choice (**B53-005** / residual `locale:'en'`).

## Proof required

1. Chosen centerpiece end-to-end (FR collection title + cards, or section HTML in request locale).  
2. Path prefix + canonical/hreflang + open-redirect + admin panels still green.  
3. Pilots + HookManager catalogue honesty.  
4. Wall honesty vs ≥20h; R32 same-batch if any new refusal.

## Concrete coder notes

- Seed: `dev@acme.test`; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Facets **3/3/4** = **acme-us**.  
- Gift E2E may stay seat-blocked on demo (**B52-004**).  
- Do not half-translate handles.
