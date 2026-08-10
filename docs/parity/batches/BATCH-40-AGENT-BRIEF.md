# Batch 40 — Agent brief (≥20h: storefront SEO checklist + web i18n residual)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.14 / R24**, **§3.10 / R17**, **§4.9 / R20**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with storefront SEO honesty.  
**Depends on:** Batch 39 **ACCEPT** (B28-STD-003 facets; Order PAYMENT/FULFILMENT consts; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** Products `/facets` filter-independent; `facetable`; gift-card apply; request R32; collection facets/`inList`; allowlist zeros; `translation-keys-resolve`.

**Sizing note:** Batches 31–39 walls all ≪20h. Centerpiece is **B17-008 storefront SEO acceptance** (§3.14 / R24): sitemap, canonical, meta/OG, JSON-LD, hreflang, 301s — measure what exists, close gaps with browser proof, or dated inventory per missing item. Name skips if wall &lt;10h. Do **not** machine-fill French (B38-003).

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; full SC import theatre without URL map (B17-009 may be dated only).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Storefront SEO checklist (B17-008)** | 8.0 | Walk §3.14 / R24 on demo: sitemap, canonical, title/meta/OG, JSON-LD, hreflang if multi-locale, rename 301s. Fix gaps with live HTML proof; dated rows for anything still missing. |
| **B · apps/web i18n residual (B38-004)** | 4.0 | Migrate another coherent cluster (~504 upper bound); en+fr for keys touched; re-measure. |
| **C · Theme server-component residual (B38-002)** | 1.5 | Move or thread the 2 remaining Theme strings honestly — or reaffirm dated reason. |
| **D · Facet peers / EntityList consumers** | 2.0 | Declare `facetable` + consume `/facets` on 1–2 peer lists still page-local if any; or dated inventory. |
| **E · Pilot regression** | 2.5 | Products facets stable after filter; Shirts=3; gift-card apply; request R32; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | Vocab/errors on touch; no raw keys. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; ads.decide 403; gift codes never clear; SEO endpoints tenant-safe. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (no SEO measurement / no dated inventory) → **REJECT R9**. Claiming full SEO parity without browser proof → **R10 / R24**. Re-breaking Products facets → **R7**. Expanding API allowlist → **R30**.

---

## Why this pack

List-filter honesty (B28-STD-003) and Request/Order vocabularies are closed. Standing storefront SEO bar (B17-008) has been queued since Batch 17 and is the next product-visible differentiator for merchants and crawlers.

## Proof required

1. SEO checklist walked on demo with HTML/evidence per item (or dated gap rows).  
2. Web i18n slice or dated residual count.  
3. Products facets + gift-card + request R32 + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with browser proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only (B38-003); B17-009 migration import may stay dated.  
- Do not re-break `GenericReader.facets` / `facetable` / gift-card apply.
