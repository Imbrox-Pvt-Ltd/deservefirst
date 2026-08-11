# Batch 47 — Agent brief (≥20h: catalog import images + variants — B44-001 remainder)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.23**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — migration/import depth.  
**Depends on:** Batch 46 **ACCEPT** (tags + collections; B44-005 soft-delete handle; cap 5000 measured; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** tags/collections import; soft-delete handle refuse; HookManager `admin.menu` 26/20/4/2; four SEO writers; stale-redirect; header/footer; sitemap; Products facets; gift-card; request R32; allowlist zeros.

**Sizing note:** Batches 31–46 walls all ≪20h (Batch 46 at ~5h40m — sixteenth consecutive). Centerpiece is **B44-001 remainder**: **images** (remote URL → files) and/or **multi-row variants** (option matrix), with inventory if variants land. Keep `ignoredColumns` honest. Prefer real end-to-end over declaring HookManager lifecycle keys (**B45-001** stays dated until a contract exists). Name skips if wall &lt;10h. Do **not** machine-fill French. Do **not** open core status filters (**R33**).

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts; undeclared hook catalogue entries; full matching-on-re-import update semantics unless blank-cell rules are explicit.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Images and/or variants (B44-001)** | 10.0 | Land **at least one** of: (1) Image Src → download into files module + attach to product, with per-row behaviour when URL fails; (2) multi-row variant grouping (Option Name/Value + Variant Price/SKU/inventory) into one product. Prefer both if wall allows. Update ignoredColumns. Browser/API proof. |
| **B · Inventory / metafields slice or dated** | 3.0 | If variants exist, carry Variant Inventory Qty; else date. Metafields only if definition mapping is clear — else keep ignored. |
| **C · Soft-delete / tags regression** | 1.5 | Re-prove B44-005 refuse; tags+collections still work. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; writes through adapter; satellites stay store-scoped. |
| **E · Pilot regression** | 2.5 | HookManager nav; SEO; stale paper-notebook; header×8 footer×2; sitemap; acme facets 3/3/4; Shirts=3; gift-card; request R32; page-2; LIVE_ARTICLE; payableMinor; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 0.5 | i18n on touched UI (en+fr). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; import store-scoped; gift codes never clear; no R33 hook regressions. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (neither images nor variants) → **REJECT R9**. Silent drop of claimed columns → **R5**. Expanding API allowlist → **R30**. Undeclared hook keys → **R10**.

---

## Why this pack

Batch 46 closed tags/collections and soft-delete ghosts. Migration still fails the common export columns merchants actually ship: Image Src and option/variant rows. Close those next.

## Proof required

1. Image and/or variant import end-to-end with honest failures.  
2. Soft-delete re-import still refuses; tags/collections still green.  
3. HookManager + SEO + stale + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-only; B45-001 / B46-002 remain dated.  
- Gift counts: **name the store** (acme-us vs demo). Soft-delete only your probes; leave no live gift leftovers.  
- Facets **3/3/4** = acme-us.
