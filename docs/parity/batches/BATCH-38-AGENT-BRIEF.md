# Batch 38 — Agent brief (≥20h: Settings/Themes i18n remainder + B28-STD vocab/errors)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.7 / R31**, **§4.9 / R20 / R32**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with i18n + domain standards.  
**Depends on:** Batch 37 **ACCEPT** (B36-007/B37-001 facets; B36-008 admin copy; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** gift-card payment≠discount; collection facets; `inList` bind order; API allowlist zeros; `translation-keys-resolve`; payableMinor; page-2; LIVE_ARTICLE; Guard-on-`begin`.

**Sizing note:** Batches 31–37 walls all ≪20h. This pack’s centerpiece is **Settings/Themes i18n remainder** (Batch 37 measured ~103 Settings + ~33 Themes literals) plus **B28-STD-001/002** migrate-on-touch for Orders request vocabulary / error codes. Name skips if wall &lt;10h. Do **not** machine-fill French 161 missing keys.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover claim; fake §4.4.2; inventing gift-card liability charts; bulk machine-translated `fr`.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Settings i18n remainder** | 7.0 | Migrate measured Settings hardcoded chrome onto keys (**R20**); en + fr for keys touched; `translation-keys-resolve` green. Prefer General/Policies/Notifications clusters Batch 26 left soft. |
| **B · Themes i18n remainder** | 3.0 | Same for Themes admin (~33 literals measured Batch 37) — or dated residual inventory if full pack won't fit after A. |
| **C · B28-STD-001 RequestStatus (or adjacent aggregate)** | 4.0 | Per-aggregate status const + transitions (**R31**); replace scattered literals on touch path. |
| **D · B28-STD-002 error code + `{{params}}`** | 2.0 | Wire code+params on touched domain/API refusals (**R32**); no English-only interpolated detail as product path. |
| **E · Pilot regression** | 2.0 | Facets Shirts=3; gift-card apply; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide; dialect:check 28+. |
| **F · Standards migrate-on-touch** | 1.0 | If touching Products list filters: B28-STD-003 / §3.10. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation; ads.decide 403; gift codes never clear; no QueryGuard bypass. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (Settings still mostly hardcoded) → **REJECT R9**. Re-breaking facets/`inList` → **R7**. Expanding API allowlist → **R30**. Shipping raw translation keys → **R20** / fitness fail.

---

## Why this pack

Batch 37 closed facets at the adapter and gift-card admin honesty; Stream C left dated Settings/Themes inventory. B28-STD-001/002 have stood since Batch 28 — migrate-on-touch with a real Orders (or adjacent) vocabulary pack.

## Proof required

1. Touched Settings (and Themes if claimed) screens show keys, no raw identifiers, fr where keyed.  
2. Touched aggregate uses domain status const (R31) and code+params errors where touched (R32).  
3. Facets + gift-card apply + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with browser proof; B preferred; C or D preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Repro facets still: `?filter.p.product_type=Shirts` → 3 products.  
- Soft: human revisit §3.6.1; French catalogue completeness is **not** a goal this batch; `DIALECT_CHECK_REQUIRED` remains human/CI.  
- Do not re-break B37-001 bind order or gift-card apply.
