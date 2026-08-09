# Batch 12 — Agent brief (Store address + Settings icons + X-Store-Id trap)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Gaps:** `B11-006` Settings rail icons; Batch 11 debt **store address**; `B10-005` `X-Store-Id` silent wrong-store trap.  
**Depends on:** Batch 11 Settings tree ACCEPT.

**Out of scope:** Fake App ads campaigns, full Payments/Shipping products, npm `@shopify/*`, rich-text page editor

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC General / address walk** | 0.5–0.75 | SC General chevron sub-screens (contact / address) from recording or live SC; field checklist. |
| **B · Store address model** | 1.25–1.5 | Persistable store address (line1/city/region/postal/country as fits closed lists); General UI (inline or honest sub-route); save→reload on `acme-us`. |
| **C · Settings rail icons (B11-006)** | 1.0–1.25 | 19 distinct glyphs via `@deservefirst/ui` (copy into kit if needed — **no** `@shopify/polaris*`). No reused glyph implying false relationships. |
| **D · X-Store-Id trap (B10-005)** | 1.0–1.25 | Refuse or hard-error when `X-Store-Id` ≠ session store; tests for former silent 201; document `POST /auth/switch-store`. |
| **E · Visual / fitness** | 0.5 | Settings rail vs SC family; fitness/guard for store header mismatch if useful. |
| **F · If wall &lt; ~4.5h** | remaining | Staff invite honesty→real slice, Locations write path, or Metafields hub depth — real writes only. |

**Hand-off rule:** Wall &lt; 3h with A–D incomplete → **REJECT R9**. Do not pad; do not skip address or header trap.

---

## Why this pack

Batch 11 made Settings real (General persist, Checkout, Policies, Domains overlay). Remaining: SC-shaped **address**, **rail icons**, and the **platform trap** that silently writes to the wrong store under a mismatched `X-Store-Id`.

## Proof required

1. General: set address → save → reload persists.  
2. Settings rail: distinct icons, no R8.  
3. API: mismatched `X-Store-Id` refused (not silent session store).  
4. Multi-hour wall.

## Done when

B11-006 + store address + B10-005 browser/API-accepted; hour budget largely consumed.
