# Batch 21 — Agent brief (App ads or schedule + facets remainder + i18n continue + edit role)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1**, **§3.10**, **§4.4 / §4.4.2**, **§4.9 / R20–R21**, §4.6, §5–§6 · ADR 0006 · **§9.11–§9.19**  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Track labels:** App ads / schedule = **`track: A`** (or Track B if DF-superset — label in BLOCK B).  
**Recent pattern:** Batches 18–20 ACCEPTed on ~20–31m walls with B–E complete. This pack **must** consume more wall if B–D incomplete — do not hand off another ~20m pack claiming complete while skipping the brief’s primary product wedge.  
**Gaps:** **`B13-003` App ads first real entity** (preferred) **or** `B02-004` page schedule product/honesty; remaining list facets (Discounts / Gift cards / Inventory / etc. — ≥2); **`B19-005` i18n continue** (migrate Organization details **or** Products list fully onto keys); edit custom role UI (service exists, no screen — Batch 20 debt); optional `B20-005` sentinel; keep store-isolation smoke green.  
**Depends on:** Batch 20 ACCEPT (custom roles, Collections/Requests facets, Orders i18n, placeholder fitness rule).  
**Do not regress:** `/enter` gate, `bound-parameters-are-ordered`, session revoke, custom-role escalation guards.

**Out of scope:** Fake App ads spend/impressions (R5), npm `@shopify/*`, claiming R20 fully done, weakening role guards

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC walk** | 0.5–0.75 | Walk SC App ads **or** page schedule; note remaining list filters. |
| **B · App ads OR page schedule** | 1.25–1.5 | **Preferred:** first real App ads entity (campaign draft / placement request) with persist — **never** fake metrics (R5). **Alt:** Pages schedule real or honest product (no dead picker). |
| **C · List facets remainder (§3.10)** | 1.0–1.25 | Facets on ≥2 more lists; row counts + filtered-empty. |
| **D · i18n + edit role** | 1.0–1.25 | Migrate one more full screen onto keys (Org details **or** Products) + locale proof; **and/or** edit-custom-role screen wired to existing service. |
| **E · Security regression** | 0.25–0.5 | Store-isolation smoke green; spot-check role escalation refusals still live. |
| **F · Optional** | remaining | `B20-005` sentinel fix; blog/policy revisions; catalog per-buyer. |
| **G · Compose** | 0.25 | `@deservefirst/ui` only; Money if prices touched (R21). |

**Hand-off rule:** Wall &lt; 3h with B–D incomplete → **REJECT R9**. Stream B is the primary product wedge this batch — honesty skip only if another stream is deepened equivalently and named.

---

## Why this pack

Batch 20 closed custom roles, Collections/Requests facets, and Orders i18n. App ads has been honesty-only since Batch 13; page schedule remains open; i18n migration and list chrome still have clear next wedges; edit-role UI is unfinished product sitting behind a finished service.

## Proof required

1. App ads real entity **or** schedule real/honest.  
2. ≥2 additional list facets with row counts.  
3. Another screen on i18n keys **or** edit-role UI browser-proven.  
4. Store-isolation smoke green; role guards unregressed.  
5. Multi-hour wall.

## Done when

B + C browser-accepted and D depth shipped, E green, hour budget largely consumed.
