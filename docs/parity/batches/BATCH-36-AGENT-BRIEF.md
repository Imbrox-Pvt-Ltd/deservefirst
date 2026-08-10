# Batch 36 — Agent brief (≥20h: gift-card checkout apply + measure packages/web SQL)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§4.10 / R30**, §4.6, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.22**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) with a measurement stream.  
**Depends on:** Batch 35 **ACCEPT** (`apps/api/src/` allowlist **0/0/0**; `dialect:check` 23/23; B34-005 closed).  
**Do not regress:** API allowlist zeros; `SQL_LAYER`; refuse-unknown; upsert; `payableMinor` withhold; page-2; LIVE_ARTICLE; Guard-on-`begin`; INSERT tenant; gift-card SET-order / pilots; `dialect:check` runnable.

**Sizing note:** Batches 31–35 walls all ≪20h. This pack’s centerpiece is **gift-card spend at checkout** (standing soft since Batch 26) — a real shopper path, not another thin migration. Name skips if wall &lt;10h.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover claim; fake §4.4.2; silently expanding debt; inventing gift-card liability charts.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Gift-card checkout apply** | 8.0 | Shopper can apply a gift card on storefront checkout; balance deducts with **B26-002 SET-order** / adapter semantics; partial spend + contention still correct; order/payment session records the redemption honestly; UI shows remaining balance via Money formatter (**R21**); merchant-visible errors use **code + `{{params}}`** (**R32**) where touched. Demo proof: apply `•••• 46V5` (or a probe card), place order, balance and status correct, restore or leave named artefact. |
| **B · Measure `packages/` + `apps/web`** | 4.0 | Extend fitness (or sibling rule) to scan for authored SQL / forbidden ORM imports in `packages/` and `apps/web` **or** produce a dated inventory gap with file counts. If SQL found: list as dated debt (coverage widen honesty), do not silently grow. If none: prove with falsification. Closes the B35 soft (“same sentence as B34-005”). |
| **C · Admin honesty / gift-cards UI** | 3.0 | Gift-cards admin reflects checkout-capable state (remove or update any “checkout cannot spend yet” copy that becomes false); i18n keys for new strings (**R20**). |
| **D · Dialect / adapter regression** | 1.5 | Re-prove `dialect:check` 23/23+; add any new gift-card write shapes if they compile through the adapter. |
| **E · Pilot + money regression** | 2.0 | Gift SET-order; discounts claim/release; page-2; LIVE_ARTICLE; payableMinor; redirect 404; R22; ads.decide; ORD path with discount still green. |
| **F · Standards migrate-on-touch** | 1.0 | If touching request/order transitions: §4.7/R31; errors §4.9.4/R32. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 0.5 | Isolation smoke; ads.decide 403; gift codes never logged in clear; tenant on redemptions. |
| **Total** | **≥20.5** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete (checkout still cannot spend a card) → **REJECT R9**. Claiming packages/web “clean” without measurement → **R10**. Re-breaking B26-002 SET-order → **R7**. Expanding API allowlist without migrate → **R30**.

---

## Why this pack

`apps/api` raw-SQL allowlist work is done for measured areas. The longest-standing product gap on gift cards is **checkout apply**. B35 correctly named packages/web as unmeasured — Stream B closes that honesty gap.

## Proof required

1. Live demo (or seed) checkout applies a gift card; balance/status correct after place.  
2. packages/web measured (inventory or rule).  
3. Pilots + page-2 + LIVE_ARTICLE + payableMinor + R22 + ads.decide green.  
4. Wall honesty vs ≥20h.

## Done when

A + H landed with shopper-visible proof; B preferred; hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Seed: `dev@acme.test` / passphrase; `/tmp/df-seed-session.json`; demo Host `demo.localhost` `:5100`; gift `•••• 46V5`.  
- Soft: Settings/Themes i18n; B28-STD-* if touching transitions; `DIALECT_CHECK_REQUIRED` remains human/CI.  
- Do not re-break B34-002 timeouts, upsert, or API allowlist zeros.
