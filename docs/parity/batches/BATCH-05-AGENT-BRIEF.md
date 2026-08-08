# Batch 05 — Agent brief (Partner Dashboard visual parity — correct Batch 04)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §3.6.1, **§4.4 / §4.4.1 / R16**, §4.6, §5.19 · ADR 0006 ownership + visual amd. 2026-08-08  
**Sized for:** ~**5–6 hours** continuous coding-agent work  
**Gaps:** `B01-007` (Partner chrome slice), Batch 04 visual debt on Partner surfaces shipped in B03-003 distribution slice  
**Also correct:** Batch 04 functional ACCEPT stands for routes/composition — **look/density/chrome did not match SC Partner** (~sparse DF vs dense SC). This batch fixes that.

**Out of scope:** Building Catalogs / App ads / Organization **product depth** (still B03-003 remainder), Files media (Batch 06), npm `@shopify/*` packages (R8)

## Why this pack first

Product owner: match SC styling **100%** via owned `@deservefirst/ui` (copy source into our kit allowed; no Shopify packages). Partner Dashboard after Batch 04 is functionally closer but visually far from `partners.shopify.com`. Fix Partner chrome **before** Files so feedback on the last completed batch is addressed.

## Requirements / ADR / contracts

| Cite | Why |
|---|---|
| ADR 0006 ownership rule | May copy reference UI into `@deservefirst/ui` and own it; never depend on `@shopify/polaris*` |
| Standards §4.4.1 / R16 | Side-by-side visual ACCEPT; sparse chrome = reject |
| Gap B01-007 | Visual match program |
| Batch 04 delivered routes | Keep `composePartnerNavigation` / `distribution` — do not regress R13 |

## Problem (Batch 04 correction)

| Area | SC Partner | DF after Batch 04 | Need |
|---|---|---|---|
| Shell chrome | Dense Partner rail, top bar, org switcher treatment | Generic/sparse AdminFrame feel | Match density, spacing, rail width, item styling |
| Overview | Partner home cards / metrics treatment | Thin overview | Match layout density of SC Partner home |
| Sales / Themes / Payouts / Settings | SC-equivalent page chrome | Honest but visually thin empties | Same empty-state / page header patterns as SC |
| Kit gaps | — | Components can’t express match | Vendor/copy into `@deservefirst/ui` and own |

## Required design

1. **Side-by-side with live SC Partner** (org home, Sales/leads, Themes, Payouts, Settings if available). Screenshot or note differences; implement to close them.  
2. **`@deservefirst/ui`:** extend or **copy source into** the kit (tokens, Frame/Nav patterns, Page, EmptyState, IndexTable density, icons as needed). Remove any remaining `@shopify/*` **package** imports from touched paths (R8).  
3. **PartnerShell + Partner pages** (Overview, Sales, Themes, Payouts, Settings, Apps list chrome): visual match without breaking composed nav (R13).  
4. **Do not** fake new Catalogs/App ads products — if SC shows nav items we lack, either honest “not in this install” with SC-matched chrome **or** leave off rail until product batch (prefer not adding dead R5 entries).  
5. Fitness: no `@shopify/polaris` imports; partner-nav destinations still green.  
6. Full ~5–6h window — kit work + Partner screens. Do not hand off after a token tweak.

### Stretch (same pack if time)

- Dev Dashboard Stores chrome closer to `dev.shopify.com/.../stores` (same shell family)  
- Partner org picker `/partners` visual pass  

## Non-goals

- npm `@shopify/*` dependencies  
- Files module (Batch 06)  
- Full Catalogs / Theme Store / payouts money movement  
- Colour brand differentiation (later)

## Proof required

1. Screenshots or browser: DF Partner Overview / Sales / Themes / Payouts / Settings vs SC — analyst would call same product family (R16).  
2. Nav composition still works (Sales etc. still from contributions).  
3. `rg` / fitness: no new `@shopify/polaris` package imports.  
4. `pnpm check` green.  
5. `started_at` / `ended_at` / extensibility_note (kit ownership).

## Rejection reminders

| Code | Fail |
|---|---|
| R16 | Still sparse / clearly not SC Partner look |
| R8 | Added `@shopify/polaris*` package dep |
| R13 | Hardcoded partner feature nav again |
| R5 | New nav items that 404 |
| R9 | Claimed visual done; browser disagrees |

## Done when

§4.4.1 true for Partner surfaces from Batch 04; B01-007 Partner slice advanced; composition unchanged or improved.
