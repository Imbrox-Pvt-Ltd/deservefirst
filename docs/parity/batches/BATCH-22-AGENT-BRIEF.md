# Batch 22 — Agent brief (App ads first real + facets remainder + i18n continue)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1**, **§3.10**, **§4.4 / §4.4.2**, **§4.9 / R20–R21**, §4.6, §5–§6 · ADR 0006 · **§9.11–§9.19**  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Track labels:** App ads = **`track: A`** (SC partner ads) unless shipping a DF-only differentiator (then **`track: B`** — label in BLOCK B).  
**Recent pattern:** Batches 18–21 ACCEPTed on ~20–31m walls with B–E complete. This pack’s **primary wedge is App ads** — do not skip it for another honesty pass. Consume wall; if &lt;3h with B incomplete → **REJECT R9**.  
**Gaps:** **`B13-003` App ads first real entity** (mandatory this batch — schedule already shipped in 21); remaining list facets (≥2: prefer Discounts / Gift cards / Inventory; Companies / Segments OK if those are unbuilt); **`B19-005` i18n continue** (Organization details **or** Products list fully on keys); optional multi-node schedule claim (`SKIP LOCKED` — B21-002 follow-up); optional `B20-005` sentinel; blog/policy schedule port.  
**Depends on:** Batch 21 ACCEPT (page schedule + scheduler, PO/transfer facets, edit role).  
**Do not regress:** `/enter`, placeholder fitness, role guards, page schedule publish path.

**Out of scope:** Fake App ads spend/impressions/metrics (R5), npm `@shopify/*`, claiming R20 fully done

---

## Hour budget (binding)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC App ads walk** | 0.5–0.75 | Walk SC partner App ads create/list; field checklist in BLOCK B. |
| **B · App ads first real (mandatory)** | 1.5–2.0 | Persist a real campaign draft **or** placement request end-to-end — list + create + detail. **Never** invent spend/impressions (R5). Honest empty metrics OK if labelled. |
| **C · List facets remainder (§3.10)** | 1.0–1.25 | Facets on ≥2 more lists; row counts + filtered-empty. |
| **D · i18n continue (§4.9 / R20)** | 0.75–1.0 | Migrate one full screen (Org details **or** Products) onto keys; locale flip proof. |
| **E · Security + schedule hardening** | 0.5 | Store-isolation smoke green; optional `FOR UPDATE SKIP LOCKED` claim on due pages if wall allows. |
| **F · Optional** | remaining | `B20-005` sentinel; blog/policy schedule; catalog per-buyer. |
| **G · Compose** | 0.25 | `@deservefirst/ui` only; Money if prices touched (R21). |

**Hand-off rule:** Wall &lt; 3h with stream B incomplete → **REJECT R9**. App ads honesty-only is **not** an acceptable outcome for Batch 22.

---

## Why this pack

Batch 21 closed page scheduling (and the central scheduler). App ads has been honesty-only since Batch 13 and was the deferred half of Batch 21’s either/or — it is now the primary product wedge. List chrome and i18n migration still have clear next screens.

## Proof required

1. App ads: real persisted entity, browser-proven — no fake metrics.  
2. ≥2 additional list facets with row counts.  
3. Another screen on i18n keys + locale proof.  
4. Store-isolation smoke green.  
5. Multi-hour wall.

## Done when

B browser-accepted, C shipped, D depth shipped, E green, hour budget largely consumed.

## Concrete coder notes (from Batch 21 analyst)

- Partner path `/{partnerId}/ads` already resolves; rail omits App ads until a module declares `surface: 'partner'` — that is the correct pattern (see catalogs).  
- Empty `apps/api/src/modules/ads/` stub dirs were removed after Batch 21 ACCEPT — start clean.  
- Do not weaken schedule: publishing must still clear `scheduledAt` in the same write.  
- i18n: Orders + shared list chrome are done; migrate **Products** or **Org details** as a full screen, not sprinkle keys.
