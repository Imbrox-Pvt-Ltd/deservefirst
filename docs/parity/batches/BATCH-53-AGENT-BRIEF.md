# Batch 53 — Agent brief (≥20h: storefront locale **or** demo defaultLocale honesty)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — storefront i18n model **or** settings honesty.  
**Depends on:** Batch 52 **ACCEPT** (product Translations admin feature; B52-005 storefront still hardcoded `locale:'en'`; B52-003 demo `default_locale=en` blocks profile save).  
**Do not regress:** Translations panel + store locales; Timeline; Metafields; metafield import; Image Src SSRF; variants; soft-delete; B47-001; HookManager `admin.menu`; SEO; pilots; allowlist zeros.

**Sizing note:** Batches 31–52 walls ≪20h (Batch 52 ~1h40m). Centerpiece is **one** of: **(1) B52-005** storefront locale-selection model so `resolveTranslation` can run for shoppers (path/domain/switcher — not a reader bolted onto literal `'en'`); **(2) B52-003** make demo General settings saveable (seed `en` → admitted tag or `en-US` — product decision with blast radius on theme locales). Prefer **(1)** if wall allows a real model. Do **not** invent HookManager keys (**B45-001**). Do **not** machine-fill French UI keys as the centerpiece. **Any new merchant-visible refusal must ship reason+params+en/fr catalogues+UI `t(reason,params)` in this batch (§4.9.4 / §9.24) or REJECT R32.**

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; undeclared hook keys; half `/fr-ca/` without a selection model; sweeping B51-003 orphan timeline without hard-delete decision; weakening SSRF.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | B52-005 storefront locale model end-to-end **or** B52-003 demo defaultLocale honesty with proof Settings save works. |
| **B · Companion or dated** | 3.0 | If locale model: `resolveTranslation` on product title path. If seed: theme `enabled_locales` still honest. |
| **C · Translations / panel / import / SSRF regression** | 2.0 | Re-prove admin Translations + Timeline + Metafields + import + SSRF + soft-delete + B47-001. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; adapter writes. |
| **E · Pilot regression** | 2.5 | HookManager; SEO; stale; header/footer; sitemap; acme-us facets 3/3/4; Shirts; gift if seat allows; request R32; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | en+fr keys; **R32 same-batch** on any new refusal. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; gift codes never clear; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. New English-only refusals → **R32**. Undeclared hooks → **R10**. Open core statuses → **R33**. Allowlist expand → **R30**.

---

## Why this pack

Batch 52 made translations real for merchants. Shoppers still cannot select a locale (**B52-005**), and demo Settings cannot save (**B52-003**). Close one honesty gap end-to-end.

## Proof required

1. Chosen centerpiece end-to-end.  
2. Admin Translations + prior panels/import/SSRF still green.  
3. Pilots + HookManager catalogue honesty.  
4. Wall honesty vs ≥20h; R32 same-batch if any new refusal.

## Concrete coder notes

- Seed: `dev@acme.test`; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Facets **3/3/4** = **acme-us**.  
- Gift E2E may be seat-blocked on demo (**B52-004**) — date if still true.  
- Obey **§4.9.4 / §9.24** strictly on refusals.
