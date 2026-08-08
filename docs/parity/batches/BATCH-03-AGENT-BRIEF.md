# Batch 03 — Agent brief (Dev Dashboard stores + partner stores UX)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §4–§6  
**Gaps:** `B03-002` (Dev Dashboard surface — Stores first), `B03-004` (stores list / request UX)  
**Out of scope:** Full Partner Sales/Payouts/Themes/Catalogs product (B03-003 remainder), deep app build/monitoring (B03-005), real `dev.` DNS host (path-based `/dashboard/{orgId}` is fine locally per ADR 0001 D9), Batch 02 content (accepted)

## Problem

SC Spring ’26 (browser-verified):

| Surface | SC | DF today |
|---|---|---|
| App/dev stores | `dev.shopify.com/dashboard/{org}/stores` with tabs Dev / Client transfer / Collaborations | Mixed under `/partners/{id}/stores` only |
| Partner home | Partner Dashboard keeps distribution/sales/themes | Same partner shell also owns “build” surfaces |
| Request store access | Merchant-recognisable identity | Request-by-UUID; Overview can show raw UUID |

Theme/app developers expect a **separate Dev Dashboard** (ADR 0001 D9). `packages/contracts` already declares `developerPaths` (`/dashboard/{orgId}/…`) but the web app does not serve that IA.

## Required design (proper fix — not a patch)

1. **Real App Router surface** under `developerPaths` (at least `root` + `stores`). Partner shell must not remain the only place stores are managed for builders.
2. **Stores list** on the Dev Dashboard: tabs matching SC (Dev / Client transfer / Collaborations). Empty tabs may be honest placeholders — **no fake actions** (R5).
3. **Partner nav** must link “Stores” (builder) to the Dev Dashboard stores URL (or a clear “Dev dashboard” entry that lands there). Do not leave two contradictory stores UIs without redirects.
4. **Request access UX (B03-004):** merchants/partners must not be required to paste a bare internal UUID as the only supported identifier. Prefer store handle / email / documented public id; Overview must not dump raw UUIDs as the primary label when a human name/handle exists.
5. Contracts remain the source of truth for paths. Fitness/tests fail if Dev Dashboard stores regresses to partner-only without a redirect.
6. No `@shopify/*`. No hardcoded org ids/hosts/brand.

## Non-goals

- Implementing Sales, Payouts, Themes marketplace, Catalogs product depth
- Full app versioning / monitoring parity (B03-005)
- Pixel-matching SC Dev Dashboard chrome
- Shipping a separate `dev.` hostname in local env (path split is enough for this batch)

## Proof required

1. Logged in as partner → open `developerPaths.stores(orgId)` → Stores screen (200, real list or honest empty).  
2. Tabs Dev / Client transfer / Collaborations present; non-built tabs honest.  
3. From Partner shell, navigation reaches Dev Dashboard stores (href check — not a dead control).  
4. Request-access flow accepts a non-UUID identifier (handle or email) **or** documents why UUID remains with a clear copy improvement and no raw UUID as the only Overview label.  
5. `pnpm check` / relevant tests green.

## Rejection reminders

- R1: only renaming Partner “Stores” without a real `/dashboard/…` route  
- R5: tabs or buttons that 404 / do nothing  
- R9: green CI while Partner still owns the only stores UI  
- R10: half-migrated — some links to Dev Dashboard, list still only on Partner, no redirect  

## Done when

§5 true for B03-002 (Stores slice) and B03-004; analyst browser-accepts.
