# Batch 01 — Auth, redirects, first-store / no-store

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md`  
**Status:** in progress  
**Opened:** 2026-08-08

## Surfaces in scope

- DF: `/lookup`, `/login`, `/signup`, `/verify-email`, `/forgot-password`, `/reset-password`, `/logout`, store-select, `/create-store`, partner entry
- SC: accounts / login / store picker / partner entry (same conceptual chain)

## Non-goals

- Products, content depth, apps, theming (later batches)
- Visual pixel match of SC chrome

## Proof required

- [x] Unauthenticated admin URL redirects into auth
- [ ] Login lands on store picker or admin correctly (**failing** — see B01-001/002)
- [x] Logout clears session
- [ ] Invalid credentials validated server-side with honest error
- [ ] SC chain observed — **BLOCKED** Cloudflare at admin.shopify.com (B01-008); human help needed
- [x] Gap register rows written for DF-side mismatches

## Agent work authorised

See `BATCH-01-AGENT-BRIEF.md` for B01-001…004 only.  
Do not start Batch 02 until those are browser-reverified.

## Done when

§5 acceptance true for this batch; no R1–R12 leftovers left “for later” inside the batch.
