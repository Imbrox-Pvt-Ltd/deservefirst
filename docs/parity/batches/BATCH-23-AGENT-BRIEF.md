# Batch 23 — Agent brief (i18n continue + facets remainder + schedule multi-node)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1**, **§3.10**, **§4.4 / §4.4.2**, **§4.9 / R20–R21**, §4.6, §5–§6 · ADR 0006 · **§9.11–§9.19**  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Track labels:** label `track: A|B` per stream in BLOCK B.  
**Recent pattern:** Batches 18–22 ACCEPTed on ~20–32m walls with B–E complete. **Do not** hand off another ~20m pack. Consume streams; if wall &lt;3h list skipped work explicitly.  
**Gaps:** **`B19-005` i18n continue** (Organization details **or** Pages fully on keys — Products done in 22); remaining list facets (≥2: prefer **Inventory / Discounts / Gift cards**; Segments OK); **`B21-002` follow-up** multi-node schedule claim (`FOR UPDATE SKIP LOCKED` on due pages); optional ads detail route / "accepted means nothing until directory" hardening; optional `B20-005` sentinel; blog/policy schedule port.  
**Depends on:** Batch 22 ACCEPT (App ads request workflow; article+company facets; Products i18n).  
**Do not regress:** `/enter`, ads decide guards, no fake ads metrics, page schedule clear-on-publish, role guards.

**Out of scope:** Fake App ads spend/impressions, inventing a merchant app directory just to “deliver” ads, npm `@shopify/*`, claiming R20 fully done

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC walk** | 0.5 | Walk remaining SC list filters + Org/Pages copy; note Inventory/Discounts if absent. |
| **B · i18n full screen (primary)** | 1.25–1.5 | Migrate **Organization details** or **Pages** fully onto keys; locale flip proof. Fix Products residual (`Could not archive` banner title) while touching i18n. |
| **C · List facets remainder (§3.10)** | 1.0–1.25 | Facets on ≥2 more lists (prefer Inventory / Discounts / Gift cards); row counts + filtered-empty. |
| **D · Schedule multi-node claim** | 1.0–1.25 | `SELECT … FOR UPDATE SKIP LOCKED` (or equivalent) so two API processes cannot double-publish the same due page; test + falsify. |
| **E · Security regression** | 0.5 | Store-isolation smoke green; spot-check `ads.decide` still merchant-forbidden. |
| **F · Optional** | remaining | Ads detail URL; blog/policy schedule; `B20-005`; catalog per-buyer. |
| **G · Compose** | 0.25 | `@deservefirst/ui` only; Money if prices touched (R21). |

**Hand-off rule:** Wall &lt; 3h with B–D incomplete → **REJECT R9**. Primary wedge is **i18n + SKIP LOCKED** — App ads is done; do not re-open it unless fixing a regression.

---

## Why this pack

Batch 22 closed the App ads honesty gap with a real request/decide workflow. Remaining chrome debt is clear: another admin screen on keys, more list facets, and the scheduler’s single-node double-publish risk named in Batch 21.

## Proof required

1. Full-screen i18n + locale flip.  
2. ≥2 additional list facets with row counts.  
3. Multi-node claim on due pages (or honest documented blocker with test proving current race).  
4. Store-isolation smoke green; ads.decide still gated.  
5. Multi-hour wall.

## Done when

B + C browser-accepted, D claimed or falsified honestly, E green, hour budget largely consumed.

## Concrete coder notes (from Batch 22 analyst)

- App ads shape (request, not purchase) is **accepted** — do not invent delivery/metrics.  
- Products i18n: move Banner `title="Could not archive"` onto `products.archive.failed` (or a dedicated title key).  
- Article facet seed counts drift; always re-count from the live store, not prior BLOCK B numbers.  
- Operator password for local seed remains `a-perfectly-fine-passphrase` / `operator@deservefirst.test`.
