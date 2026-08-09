# Batch 20 — Agent brief (Custom roles + list facets remainder + i18n migration wedge)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1**, **§3.10**, **§4.4 / §4.4.2**, **§4.9 / R20–R21**, §4.6, §5–§6 · ADR 0006 · **§9.11–§9.19**  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Track labels:** primarily **`track: A`**.  
**Recent pattern:** Batch 19 ACCEPTed (~20m) with B–E complete + critical MySQL session-revoke fix. This pack **must** consume more wall — do not hand off another ~20m pack if B–D incomplete.  
**Gaps:** `B03-003` **custom roles** (first real slice or deepened honesty); remaining list facets (Collections / Discount / Gift cards / etc. — pick ≥2 high-traffic); **`B19-005` i18n migration wedge** (migrate a whole high-traffic surface onto keys — e.g. Orders list + Organization details fully); optional App ads (`B13-003`) / page schedule (`B02-004`); **audit** other repositories for MySQL shared-parameter-array bugs (B19-002 pattern).  
**Depends on:** Batch 19 ACCEPT (remove-member, Orders facets, i18n foundation, session revoke fix).  
**Do not regress:** `/enter` gate, store-isolation smoke (Portland / Jaipur), session revocation on MySQL.

**Out of scope:** Fake App ads spend, npm `@shopify/*`, claiming R20 “done” while most admin copy is still literals, weakening store-entry gate

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC walk** | 0.5–0.75 | Walk SC custom roles / permissions; note list filter peers still missing. |
| **B · Custom roles** | 1.25–1.5 | First real custom role create/assign **or** honest product that cannot orphan org management — no theatre (R5). |
| **C · List facets remainder (§3.10)** | 1.0–1.25 | Facets on ≥2 more lists (prefer Collections + one other high-traffic) via shared EntityList shape; row counts + filtered-empty. |
| **D · i18n migration wedge (§4.9 / R20)** | 1.0–1.25 | Migrate **one full screen** (Orders **or** Organization details) so user-visible chrome is keys-only; expand `fr` catalogue for those keys; prove locale flip. |
| **E · MySQL placeholder audit + smoke** | 0.5–0.75 | Grep/audit sibling repositories for shared param arrays across statements; fix any found with dialect tests; re-run store-isolation smoke. |
| **F · Optional** | remaining | App ads first real **or** Pages schedule. |
| **G · Compose** | 0.25 | `@deservefirst/ui` only; Money if prices touched (R21). |

**Hand-off rule:** Wall &lt; 3h with B–D incomplete → **REJECT R9**. Stream E mandatory.

---

## Why this pack

Batch 19 closed remove-member, Orders facets, i18n **foundation**, and a latent MySQL session-revoke hole. Remaining: custom roles; facet chrome beyond the four lists; actually migrating admin copy; confirm the placeholder bug is not systemic.

## Proof required

1. Custom roles real or honest.  
2. ≥2 additional list facets with row counts.  
3. One screen fully on i18n keys + locale proof.  
4. Placeholder audit result (fixes or “none found” with evidence).  
5. Store-isolation smoke green.  

## Done when

B + C + D browser-accepted, E complete, hour budget largely consumed.
