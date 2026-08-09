# Batch 24 — Agent brief (Pages i18n + remaining list chrome + sentinel)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1**, **§3.10**, **§4.4 / §4.4.2**, **§4.9 / R20–R21**, §4.6, §5–§6 · ADR 0006 · **§9.11–§9.19**  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **historical** (last pack under the pre-raise bar). From Batch **25** onward the floor is **≥~20h** (§3.6.1 raised 2026-08-09).  
**Track labels:** label `track: A|B` per stream in BLOCK B.  
**Recent pattern:** Batches 18–23 ACCEPTed on ~18–32m walls. **Do not** hand off another ~20m pack — Pages i18n alone should take real wall. If wall &lt;3h list skipped streams.  
**Gaps:** **`B19-005` Pages i18n** (Organization + Products done); remaining list chrome — if Discounts/Gift cards/Inventory still have **no list screens**, either ship a minimal honest list+facet for one of them **or** facet ≥2 other existing lists and name the product gap; **`B20-005` ListScreen `'All'` sentinel**; optional blog/policy schedule; optional ads detail route; Org `'No entity'` residual.  
**Depends on:** Batch 23 ACCEPT (Org i18n; Messages/Segments facets; schedule claim via version predicate).  
**Do not regress:** `/enter`, ads.decide, schedule clear-on-publish / StaleWrite claim, Products/Org keys.

**Out of scope:** Fake ads metrics/delivery, npm `@shopify/*`, claiming R20 fully done, re-opening SKIP LOCKED theatre

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC walk** | 0.5 | Walk SC Pages editor copy + any Inventory/Discounts list chrome. |
| **B · Pages i18n (primary)** | 1.5–2.0 | Migrate **Pages** list + editor chrome fully onto keys; locale flip proof. |
| **C · List chrome / product gap** | 1.0–1.25 | Prefer: first real list+facet for Inventory **or** Discounts **or** Gift cards (honest empty OK). Else ≥2 facets on other existing lists + explicit product-gap note. |
| **D · B20-005 sentinel** | 0.75–1.0 | Fix `selectedItemsCount={'All'}` so merchant-visible copy is not a magic sentinel string. |
| **E · Security regression** | 0.5 | Store-isolation smoke green; ads.decide still merchant-forbidden. |
| **F · Optional** | remaining | Blog/policy schedule; ads detail; Org `No entity` key; catalog per-buyer. |
| **G · Compose** | 0.25 | `@deservefirst/ui` only; Money if prices touched (R21). |

**Hand-off rule:** Wall &lt; 3h with B incomplete → **REJECT R9**. Primary wedge is **Pages i18n**.

---

## Why this pack

Batch 23 closed Org i18n and proved the schedule claim already exists. Pages remains the large admin surface still on literals; commerce list screens (Inventory/Discounts/Gift cards) are still missing as products; the ListScreen sentinel is dated debt.

## Proof required

1. Pages screen(s) on keys + locale flip.  
2. List chrome progress (new list+facet **or** ≥2 facets + named product gap).  
3. B20-005 sentinel fixed with proof.  
4. Store-isolation + ads.decide green.  
5. Multi-hour wall.

## Done when

B browser-accepted, C and D shipped, E green, hour budget largely consumed.

## Concrete coder notes (from Batch 23 analyst)

- Schedule multi-node: **do not** add SKIP LOCKED without a transaction API — claim via `version` is accepted.  
- Facet counts: always re-count live DB.  
- Soft residual: `OrganizationDetails` still has `'No entity'` literal — migrate if touching Org.  
- Operator: `operator@deservefirst.test` / `a-perfectly-fine-passphrase`.
