# Batch 25 — Agent brief (20h floor: i18n sweep + Discounts first real + schedule/content + exact-clone depth)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.10**, **§4.4 / §4.4.2**, **§4.9 / R20–R21**, §4.6, §5–§6 · ADR 0006 · **§9.7 / §9.11–§9.19**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding** (raised 2026-08-09; Batches 18–24 closed in ~13–45m — that pattern ends here).  
**Track labels:** label `track: A|B` per stream in BLOCK B.  
**Depends on:** Batch 24 ACCEPT (Pages i18n; B20-005 sentinel; Inventory location server filter; Discounts/Gift cards recorded as product-missing).  
**Do not regress:** `/enter`, ads.decide, schedule version-claim, EntityList/Page/Org/Products keys, Inventory `locationId` filter.

**Out of scope:** Fake ads spend/delivery charts, inventing Gift cards in the same batch if Discounts is the chosen product wedge, npm `@shopify/*`, claiming R20 fully done, SKIP LOCKED theatre

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC depth walk** | 1.5 | Walk SC: Customers list/detail, Files, Inventory, Discounts (or Marketing), blog/policy schedule if present; field/IA checklist in BLOCK B. Pin what DF must match vs intentional DF-only. |
| **B · i18n sweep (primary)** | 4.0 | Migrate **≥3** remaining full surfaces onto keys with locale flip proof each: prefer **Customers** (list+detail chrome), **Files**, **Inventory** list. Org `'No entity'` already keyed — do not re-open Org unless residuals found. Prose-scan each touched file empty of user literals. |
| **C · Discounts first real product** | 4.0 | **B24-004:** first persisted Discount (or Code) entity — module + list + create + detail, org/store-scoped correctly. Honest empty metrics OK; **no** fake redemption charts. If product spike proves too large, ship list+create+domain rules and name detail follow-up — do not ship a fake list over no table (R5). |
| **D · Blog + policy schedule** | 2.5 | Port page `scheduledAt` / `publishDue` pattern to **blog posts** and **policies** (or honest gap if domain forbids). Prove one auto-publish end-to-end. |
| **E · Exact-clone depth (§4.4.2)** | 3.0 | Pick **2** high-traffic Track A screens (e.g. Products list + Pages editor, or Customers + Files). Full MATCH/PARTIAL/MISSING checklist vs SC capture; fix at least the PARTIAL rows that are chrome/copy/control — not a glance. |
| **F · Catalog per-buyer or ads detail** | 2.0 | Either catalog adoption per-buyer slice **or** App ads detail URL + “accepted ≠ delivered” honesty on a dedicated detail route. Label `track: A|B`. |
| **G · Settings / partner i18n wedge** | 2.0 | Migrate one **Settings** subtree **or** one Partner surface (e.g. Team / Payouts honesty) fully onto keys + locale flip. |
| **H · Security + compose** | 1.0 | Store-isolation smoke green; ads.decide merchant-forbidden; `@deservefirst/ui` only; Money if prices touched (R21). |
| **Total** | **≥20** | |

**Hand-off rule:** Wall **&lt; 10h** with B–E incomplete → **REJECT R9**. Wall &lt;10h with everything claimed done → still list what was thin; next pack stays ≥20h. Do not pad; do not skip primary streams for another honesty-only pass.

**Stretch (only after A–H):** Gift cards first entity; SEO §3.14 storefront pass; B20-005 follow-ups if any; migration/import spike.

---

## Why this pack

Batch 24 closed Pages i18n and the ListScreen sentinel, and proved Discounts/Gift cards are **missing products**. Under the new **≥20h** floor, one batch must move several real wedges: remaining admin copy, a commerce product start, content schedule parity, and exact-clone depth — not a single 15-minute polish.

## Proof required

1. ≥3 screens locale-flipped on keys.  
2. Discounts (or chosen) first real persisted entity browser-proven — no fake metrics.  
3. Blog and/or policy schedule E2E (or named honest blocker).  
4. §4.4.2 tables for 2 screens with concrete PARTIAL fixes.  
5. Stream F + G shipped or explicitly skipped with reason.  
6. Store-isolation + ads.decide green.  
7. Wall / hour-budget honesty (§3.6.1).

## Done when

Primary streams B–E browser-accepted, C not honesty-only, H green, hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Batch 24 handoff: Inventory **does** exist at `/products/inventory` — location filter is server-side now; do not re-break it.  
- Discounts: empty DB/modules today — build the module properly (manifest, permissions, nav contribution).  
- Operator: `operator@deservefirst.test` / `a-perfectly-fine-passphrase`.  
- Seed: `dev@acme.test` / `/tmp/df-seed-session.json`; unique isolation rows Portland / Jaipur.
