# Batch 39 — Agent brief (≥20h: Products list filters B28-STD-003 + web i18n residual)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.10 / R17**, **§4.7 / R31**, **§4.9 / R20 / R32**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with SC filter-job honesty.  
**Depends on:** Batch 38 **ACCEPT** (Settings/Themes i18n; B28-STD-001/002 closed; dialect:check 28/28; debt 0/0/0).  
**Do not regress:** REQUEST_STATUS / request `reason`+`params`; Settings/Themes keys; collection facets/`inList`; gift-card apply; allowlist zeros; `translation-keys-resolve`.

**Sizing note:** Batches 31–38 walls all ≪20h (Batch 38 longest at ~5h45m). Centerpiece is **B28-STD-003** — Products (and shared EntityList) filters must match SC’s filter *job* and be driven from resource `filterable` + facet/values API, not page-local options. Name skips if wall &lt;10h. Do **not** machine-fill French 161 keys.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; fake §4.4.2; machine-translated `fr`; inventing gift-card liability charts.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · B28-STD-003 Products list filters** | 8.0 | Status / product type / vendor (and other SC facets in scope) via shared list kit + store-scoped facet/values — **not** options built only from the current page’s nodes. Tests + live Products admin proof. |
| **B · apps/web i18n residual (B38-004 slice)** | 4.0 | Migrate a coherent cluster from the ~547-literal inventory onto keys (**R20**); en+fr for keys touched; or dated sub-inventory if A consumes the pack. |
| **C · Request domain literal cleanup** | 1.5 | Soft from Batch 38: replace remaining `'draft'`/`'quoted'`/`'submitted'` comparisons in `request.ts` with `REQUEST_STATUS.*` where still literal. |
| **D · Dialect / adapter regression** | 1.0 | Re-prove `dialect:check` 28/28+; any new list/facet SQL through adapter. |
| **E · Pilot regression** | 2.5 | Facets Shirts=3; gift-card apply; request cancel R32; Settings keys; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide. |
| **F · Standards migrate-on-touch** | 1.5 | Vocab/errors on any other aggregate touched; §3.10 depth checklist. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.0 | Isolation; ads.decide 403; gift codes never clear; filter queries store-scoped. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (Products filters still page-local) → **REJECT R9**. Re-breaking B28-STD-001/002 or facets → **R7**. Expanding API allowlist → **R30**. Raw translation keys → **R20**.

---

## Why this pack

Batch 38 closed Settings/Themes clusters and the standing Request vocab/error gaps. **B28-STD-003** remains the list-chrome honesty debt that blocks SC Products parity (§3.10). Web residual (B38-004) and request literal cleanup are secondary.

## Proof required

1. Products admin filters use facet/values (or equivalent), not current-page-only option lists — browser proof.  
2. Touched web chrome keys resolve; no raw identifiers.  
3. Facets + gift-card + request R32 + pilots still green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with browser proof; B preferred; C preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`.  
- Soft: human revisit §3.6.1; French 161 human-authored only (B38-003); Theme server-component 2 strings (B38-002 residual).  
- Do not re-break `inList`, gift-card apply, or request envelope `reason`/`params`.
