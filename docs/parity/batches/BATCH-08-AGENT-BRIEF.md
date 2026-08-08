# Batch 08 — Agent brief (Partner Catalogs + App distribution depth)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §3.6.1, **§4.4 / §4.4.1**, §4.6, §5.14, §5–§6 · ADR 0006  
**Sized for:** ~**5–6 hours** continuous coding-agent work — **mandatory**. Batches 05–07 finished in ~25–45 minutes; this pack must fill the window with real product depth, not chrome tweaks.  
**Gaps:** `B03-003` remainder (Catalogs / App ads / Organization product), `B03-005` (Partner apps depth — versions/monitoring slice as fits)  
**Depends on:** Batch 04–05 Partner routes/visual ACCEPT; Batch 07 store admin chrome ACCEPT.

**Out of scope:** Store admin Settings tree (later), npm `@shopify/*`, host split (B01-006), full Theme Store / payouts money movement

## Why this pack

Partner shell + visual + Files are ACCEPT. The Partner **product** gaps that were deferred (Catalogs, App ads, org settings depth, apps monitoring) are the next coherent ~5–6h surface. Ship honest module slices that compose into Partner nav (R13) and match SC Partner density where UI appears (R16).

## Requirements / ADR / contracts

| Cite | Why |
|---|---|
| Gap B03-003 | Catalogs / App ads / Org still PARTIAL |
| Gap B03-005 | Apps list exists; versions/monitoring depth TBD |
| §4.6 / R13 | First-party modules via `surface: 'partner'` + `composePartnerNavigation` |
| §4.4.1 / R16 | Any new Partner UI matches SC Partner family via `@deservefirst/ui` |
| §5.14 | Module DoD |
| R5 | No nav entries that 404; honest empty if product incomplete |

## Required design

1. **Walk SC Partner** Catalogs / App distribution / org settings (human helps login if needed). Screenshot or note.  
2. Deliver **coherent first-party modules or module slices** (tier A) that advance B03-003 and a measurable B03-005 slice — prefer Catalogs listing + App ads chrome **or** Apps versions/monitoring depth that SC shows, sized to fill ~5–6h.  
3. Manifest nav `surface: 'partner'` only; no merchant-rail leak (Batch 07 filter stays).  
4. Visual match via owned kit; **no** `@shopify/polaris*` (R8).  
5. Honest empties / R5; domain-correct writes (§4.7).  
6. Full window — if finished early, list adjacent Partner depth you did **not** touch in BLOCK B.  
7. `pnpm check` green; `started_at` / `ended_at` / extensibility_note.

### Stretch

- Organization settings depth  
- App ads campaign list honesty  

## Non-goals

- Rebuilding Batch 05/07 chrome  
- Store Discounts/Markets products  
- npm `@shopify/*`  

## Proof required

1. Browser: Partner Catalogs and/or Apps deep paths live on seed partner org — not 404, not placeholder-only if claimed done.  
2. Merchant admin still free of partner Sales/Themes leak.  
3. R8/R13; visual family vs SC Partner for touched screens.  
4. Wall time recorded; pack should approach hours, not minutes.

## Rejection reminders

R5 fake nav · R9 claim without seed proof · R13 closed partner nav · R8 Shopify packages · R16 sparse Partner product UI · R10 half-module

## Done when

B03-003 and/or B03-005 advanced with browser ACCEPT on the slices claimed; composition intact.
