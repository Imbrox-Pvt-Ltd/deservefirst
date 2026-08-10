# Batch 37 — Agent brief (≥20h: collection facets + gift-card admin honesty)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.8 / §3.10**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with storefront honesty.  
**Depends on:** Batch 36 **ACCEPT** (gift-card checkout apply; packages/web measured; dialect:check 27/27; debt 0/0/0).  
**Do not regress:** gift-card payment-not-discount (`totalMinor` / `amountDueMinor`); SET-order debit-before-order; API allowlist zeros; `SQL_LAYER`; `no-external-query-builder`; payableMinor; page-2; LIVE_ARTICLE; Guard-on-`begin`.

**Sizing note:** Batches 31–36 walls all ≪20h. This pack’s centerpiece is **B36-007** (collection facets return empty for values the page itself offers) — an honest-empty / filter integrity defect (§3.3 / R9/R12 class), not another thin migration. Name skips if wall &lt;10h.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover claim; inventing gift-card liability charts; silently expanding debt.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Collection facet filter (B36-007)** | 8.0 | Demo `/collections/all?filter.p.product_type=Shirts` (and vendor facets) returns the products the unfiltered page offers those values for — not 200 + "no products". Root-cause between `parseFilterCriteria` and `textIn` / SQL; tests that fail if facets lie again. |
| **B · Gift-card admin copy (B36-008)** | 2.0 | Update `packages/ui` i18n (en + any keyed locales) so Gift Cards no longer says checkout cannot spend; comment in `GiftCardsList.tsx`. Honest: checkout can spend; redemptions chart still may be absent (ADR/R5). |
| **C · Settings / Themes i18n (standing soft)** | 4.0 | Advance Settings/Themes chrome onto keys (**R20**) where still hardcoded — or dated inventory if full pack won't fit. |
| **D · Dialect / adapter regression** | 1.5 | Re-prove `dialect:check` 27/27+; any new storefront filter shapes through adapter if touched. |
| **E · Pilot + money + gift-card regression** | 2.5 | Gift SET-order; checkout apply still works; discounts; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide; B36-007 repro turns green. |
| **F · Standards migrate-on-touch** | 1.0 | If touching filters/manifest: §3.10 / B28-STD-*; statuses R31; errors R32. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation smoke; ads.decide 403; gift codes never logged clear; tenant on storefront filters. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (facets still empty) → **REJECT R9**. Leaving B36-008 false admin copy → **R10**. Re-breaking gift-card payment shape or SET-order → **R7**. Expanding API allowlist without migrate → **R30**.

---

## Why this pack

Batch 36 closed checkout spend and measured packages/web. Regression found **B36-007** (facets lie) and analyst found **B36-008** (admin still claims checkout cannot spend). Fix the storefront filter honesty first; then the merchant-facing lie.

## Proof required

1. Filtered collection returns matching products on demo.  
2. Gift Cards admin copy no longer says checkout cannot spend.  
3. Gift-card checkout apply + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with browser proof; B required (R10); C preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Repro B36-007: `curl --resolve demo.localhost:5100:127.0.0.1 'http://demo.localhost:5100/collections/all?filter.p.product_type=Shirts'`.  
- Soft: human revisit §3.6.1; B28-STD-* if touching Products filters; `DIALECT_CHECK_REQUIRED` remains human/CI.  
- Do not re-break B36 gift-card apply, typeorm fitness rule, or API allowlist zeros.
