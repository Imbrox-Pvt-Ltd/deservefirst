# Batch 55 — Agent brief (≥20h: page/article translation panels **or** section-endpoint locale **or** blog title)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish merchant-reachable translation surfaces.  
**Depends on:** Batch 54 **ACCEPT** (collections/pages/articles storefront overlay + shared translation core; page/article admin panels still API-only; blog title untranslated; 3 section endpoints still `locale:'en'`).  
**Do not regress:** path locale model; `within`/`rootPath` URL join; translation `reason`/`params` transport; open-redirect; product+collection panels; Timeline; Metafields; import; SSRF; HookManager; pilots; allowlist zeros.

**Sizing note:** Batches 31–54 walls ≪20h (Batch 54 ~1h10m). Prefer **one** of: **(1) B54-005** page + article admin Translations panels (API already live); **(2)** blog title write path only if a merchant blogs screen exists or is landed same batch; **(3)** section-endpoint locale wiring (recommend/variant/suggest). Do **not** invent HookManager keys. Do **not** half-translate handles. **§9.24** on any new/touched refusal. Prefer migrate `StoreProfileInvalid` if touched.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; handle translation; undeclared hooks; machine-fill French UI; weakening SSRF / open-redirect / tenancy-table literals.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece (pick one)** | 10.0 | Page+article Translations panels **or** blog title merchant path **or** section locale end-to-end. |
| **B · Companion or dated** | 3.0 | Shared `TranslationsEditorPanel` reuse; date what stays unreachable. |
| **C · Locale / panel / import / SSRF regression** | 2.0 | Re-prove FR collection/page/article storefront + path model + open-redirect + product/collection panels + Timeline + Metafields + import + SSRF. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0; table names literal for tenancy guard. |
| **E · Pilot regression** | 2.5 | HookManager; SEO; stale; header/footer; sitemap; acme-us facets 3/3/4; Shirts; gift if seat; request R32; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | **§9.24**; transport still forwards `reason`/`params` on generic errors. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; localization `return_to`; gift codes never clear; SSRF intact. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. New English-only refusals → **R32**. Undeclared hooks → **R10**. Open core statuses → **R33**. Allowlist expand / invisible table params → **R30**.

---

## Why this pack

Batch 54 made collections/pages/articles shopper-visible in the chosen language and shared the translation core. Merchants still cannot edit page/article translations in admin without calling the API (**B54-005**); blog titles and AJAX sections remain English.

## Proof required

1. Chosen centerpiece end-to-end.  
2. Storefront FR collection **Lin** + cards + nested `/fr-ca/…` links still green.  
3. Pilots + HookManager catalogue honesty.  
4. Wall honesty vs ≥20h; R32 same-batch if any new refusal.

## Concrete coder notes

- Seed: `dev@acme.test`; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Facets **3/3/4** = **acme-us**.  
- Gift E2E may stay seat-blocked (**B52-004**).  
- Do not pass satellite table names as parameters the tenancy guard cannot see (**B54-004**).
