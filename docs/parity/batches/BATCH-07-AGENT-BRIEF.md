# Batch 07 — Agent brief (Store admin visual parity — B01-007 remainder)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §3.6.1, **§4.4 / §4.4.1 / R16**, §4.6, §5.19 · ADR 0006 ownership + visual amd. 2026-08-08  
**Sized for:** ~**5–6 hours** continuous coding-agent work — **mandatory**. Batches 05–06 finished far under this window; do **not** hand off after a token pass.  
**Gaps:** `B01-007` (store admin chrome remainder), `B02-005` (placeholder nav honesty for Discounts / Markets / Finance / Agentic if still fake-complete), optional SC Files visual if a capture appears  
**Also correct:** Batch 05 Partner visual ACCEPT stands; **merchant AdminFrame** was out of scope then and still diverges from SC admin density.

**Out of scope:** Partner Catalogs / App ads product depth (B03-003 remainder — later), B03-005 apps monitoring depth, npm `@shopify/*` packages (R8), host split (B01-006)

## Why this pack

Partner chrome is at visual PARITY (Batch 05). Files product is ACCEPT (Batch 06) with SC Files side-by-side still open (no REQUIREMENT capture). The remaining **trade-dress** hole is the **store admin shell** — Home, Products list chrome, Content rail, top bar — vs live SC admin. Fix that before more Partner product depth so every merchant screen inherits the same density bar.

## Requirements / ADR / contracts

| Cite | Why |
|---|---|
| ADR 0006 ownership + visual | Match SC **100%** via `@deservefirst/ui`; copy source into kit OK; never npm `@shopify/polaris*` |
| Standards §4.4.1 / R16 | Side-by-side ACCEPT; sparse chrome = reject |
| Gap B01-007 | Store admin slice still open |
| Gap B02-005 | Placeholder nav must stay honest (R5) while chrome is tightened |

## Problem

| Area | SC Admin | DF today | Need |
|---|---|---|---|
| Shell chrome | Dense dark rail, top bar, search, org/store switcher treatment | AdminFrame closer but not measured to SC | Match density, rail, selected states, spacing |
| Home / list surfaces | Index tables, filters, empty states | Functional; visual thin in places | Same family as SC admin lists |
| Placeholder items | SC has real products or omits | Discounts/Markets/Finance/Agentic may still read as real | Honest “not in this install” or defer (R5) — no fake CTAs |

## Required design

1. **Side-by-side with live SC admin** (store home, Products list, Content/Files chrome already owned). Screenshot differences; implement to close them in `@deservefirst/ui` / AdminFrame.  
2. Extend or **copy UI source into** the kit; **no** `@shopify/polaris*` packages (R8).  
3. Keep composeNavigation / module contributions — **no R13 regression**.  
4. Full ~**5–6h** window — kit + multiple admin surfaces. If finished early, list adjacent in-scope candidates in BLOCK B (do not invent Partner Catalogs).  
5. `pnpm check` green; prefer extending `pnpm parity:visual` (or sibling) for admin chrome measurements once you have a capture.  
6. Record `started_at` / `ended_at` / extensibility_note.

### Stretch (same pack if time)

- Capture SC Files into `REQUIREMENT/` (human help OK) and close B02-003 visual debt  
- Settings tree first screen density  

## Non-goals

- npm `@shopify/*` dependencies  
- Building Discounts/Markets/Finance products  
- Partner Catalogs / App ads  
- Colour brand differentiation (later)

## Proof required

1. Browser: DF store Home + Products (and Content) vs SC admin — same product family (R16).  
2. Placeholder nav still honest (R5).  
3. Compose/nav injectability intact (R13).  
4. No new `@shopify/polaris` package imports (R8).  
5. `pnpm check` green; wall time recorded.

## Rejection reminders

| Code | Fail |
|---|---|
| R16 | Still sparse / clearly not SC admin look |
| R8 | Added `@shopify/polaris*` package dep |
| R13 | Hardcoded admin feature nav again |
| R5 | Fake Discounts/Markets CTAs |
| R9 | Claimed visual done; browser disagrees |

## Done when

§4.4.1 true for store admin shell + primary list chrome; B01-007 store slice advanced; composition unchanged or improved.
