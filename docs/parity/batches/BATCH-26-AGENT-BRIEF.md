# Batch 26 — Agent brief (≥20h: Gift cards first real + Settings/partner i18n + discount↔order + catalog per-buyer)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.10**, **§4.4 / §4.4.2**, **§4.9 / R20–R21**, §4.6, §5–§6 · ADR 0006 · **§9.7 / §9.11–§9.20**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track labels:** label `track: A|B` per stream in BLOCK B.  
**Depends on:** Batch 25 **ACCEPT** (Discounts purchase-proven; Files/Inventory/App-ads i18n; LIVE_ARTICLE; ads detail honesty; B25-005 still capture-blocked).  
**Do not regress:** `/enter`, ads.decide, Discounts place→claim/release, Inventory `locationId` filter, LIVE_ARTICLE, EntityList keys.

**Out of scope:** Fake ads impressions/spend charts, inventing §4.4.2 tables without SC captures (B25-005), npm `@shopify/*`, claiming R20 fully done, SKIP LOCKED theatre

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC depth walk** | 1.5 | Walk SC Gift cards + Settings tree + Partner Team/Payouts; pin DF vs intentional. |
| **B · Gift cards first real product** | 5.0 | **B24-004 remainder:** first persisted Gift card (or code) entity — module + list + create + detail, store-scoped. Honest empty balances OK; **no** fake redemption charts. Wire into checkout if feasible in-pack, else name the apply follow-up (R5: no fake list over no table). |
| **C · Discount ↔ order join** | 2.5 | Persist which code was used on the order (Batch 25 follow-up). Prove admin/API can answer “who used TENOFF”. Do not invent analytics charts. |
| **D · Settings i18n wedge** | 3.0 | Migrate **≥1 full Settings subtree** (prefer Organization residuals + one neighbour, or Payments/Checkout settings) onto keys + locale flip. Wire Org `'No entity'` and Pages `backAction` if still literal. |
| **E · Partner i18n remainder** | 2.5 | Migrate **Team and/or Payouts** (honesty preserved) fully onto keys + locale flip. Themes only if time. |
| **F · Catalog per-buyer** | 3.0 | Stream F leftover from Batch 25: catalog adoption **per-buyer** slice (or honest product gap with a real partial). |
| **G · Exact-clone if captures exist** | 1.5 | If human pinned SC Products/Pages captures → §4.4.2 on 1–2 screens. Else keep B25-005 blocked and spend hours on B–F. |
| **H · Security + compose** | 1.0 | Store-isolation smoke; ads.decide merchant-forbidden; `@deservefirst/ui` only; Money (R21) on any price UI. |
| **Total** | **≥20** | |

**Hand-off rule:** Wall **&lt; 10h** with B–F incomplete → **REJECT R9**. E/G may stay blocked only with the same capture honesty as Batch 25. Do not pad; do not skip Gift cards for another honesty-only pass.

**Stretch (only after A–H):** SEO §3.14 storefront pass; migration/import spike; operator i18n.

---

## Why this pack

Batch 25 closed Discounts as a real product (including the placement money bug) and swept Files/Inventory/App-ads copy. Gift cards remain the other commerce hole from B24-004; Settings/partner chrome and the discount↔order join are the next honest depth after a purchase-proven code.

## Proof required

1. Gift cards first real persisted entity browser-proven — no fake metrics.  
2. Order records which discount code (or named blocker with partial).  
3. Settings subtree + Partner Team/Payouts locale flip.  
4. Catalog per-buyer progress or named gap.  
5. Store-isolation + ads.decide green.  
6. Wall / hour-budget honesty (§3.6.1).

## Done when

Primary streams B–F browser-accepted (G optional if blocked), H green, hour budget largely consumed or skipped streams listed.

## Concrete coder notes

- Demo storefront at `demo.localhost` works for purchase proofs; seed `acme-us` may not resolve a theme.  
- Claim-before-order + release on failed write is accepted — do not flip to over-redemption.  
- Operator: `operator@deservefirst.test` / `a-perfectly-fine-passphrase`.  
- Seed: `dev@acme.test` owns Northbound; `/tmp/df-seed-session.json`; Portland / Jaipur isolation rows.
