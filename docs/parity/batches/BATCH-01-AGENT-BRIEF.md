# Batch 01 — Agent brief (auth returnPath + entry)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §4–§6  
**Gaps:** B01-001, B01-002, B01-003, B01-004  
**Out of scope:** B01-006 host split, B01-007 counsel, SC walk until human unblocks B01-008

## Problem

Deep links into the admin lie today:

1. Logged-out visit to `/store/{handle}/products` becomes `returnPath=/store/{handle}` — **path truncated** in `apps/web/app/store/[handle]/layout.tsx`.
2. After password login, `store-select` **always** navigates to `/`, discarding `returnPath` (`PasswordStep.tsx`; same pattern likely in `MfaStep.tsx` / signup).

The layout file header claims the opposite of what the code does. That is not acceptable.

## Required design (proper fix — not a patch)

### A. Auth gate owns the full request URL

- Do **not** invent returnPath inside a layout that cannot see child segments.
- Prefer **Next middleware** (or a single shared gate helper used from middleware) that:
  - Detects unauthenticated access to protected prefixes (`/store/*`, `/partners/*`, `/platform/*`, `/create-store`, `/account/*`, …)
  - Redirects to the **canonical identity entry** with `returnPath` = full path + safe query string
  - Rejects open redirects (`returnPath` must be relative, same-origin path only — already partially done)
- Layouts may still verify session + membership, but must **not** rebuild a truncated returnPath.

### B. Canonical identity entry

- Pick **one** public entry (recommend `/lookup` per current product flow / ADR direction).
- `/login` (and any legacy) → **308/301 or Next redirect** to `/lookup` preserving query (`rid`, `returnPath`, `intent`).
- Update all server redirects to the canonical entry (partners, platform, create-store, oauth, etc.).

### C. Store-select respects returnPath

- `/` (store picker) reads `returnPath`.
- If `returnPath` matches `/store/{handle}…` and the session includes that handle → **continue into that full returnPath** (or into `/enter/{handle}` then client navigate — but end state must be the deep URL).
- If multiple stores and returnPath missing/ambiguous → show picker; after click, if returnPath was for another store, ignore or clear honestly.
- `PasswordStep` / `MfaStep` / signup success: when step is `store-select`, navigate to `/?returnPath=…` (encoded) or directly to returnPath when membership already known — **never** bare `/` while discarding the param.

### D. SSO buttons (B01-004)

- Until providers exist: **do not** render enabled OAuth buttons that no-op.
- Options (pick one, document in UI copy): hide the group, or show a single disabled “More sign-in options — coming soon” non-control.
- Reject: clickable buttons that only show toast/banner.

## Non-goals

- Implementing real Google/Apple OAuth in this batch
- Splitting accounts/admin/partners hostnames
- Changing SC visual styling
- Touching products/content modules

## Proof required (analyst will re-verify)

1. Logged out → open `/store/acme-us/products` → after email/password login (multi-store account) land on **`/store/acme-us/products`**, not picker-only and not store home only.  
2. Logged out → open `/store/acme-us` → after login land on store home or picker→store without losing intent.  
3. `/login?returnPath=/store/acme-us` redirects to `/lookup?returnPath=…` (canonical).  
4. Logout → session dead → protected URL redirects again with **full** returnPath.  
5. Lookup page has no fake enabled SSO buttons.  
6. `pnpm check` / relevant tests green; add a focused test for returnPath preservation (middleware or auth-flow unit/e2e).

## Rejection reminders

- R1: “just append `/products` in the layout” without middleware/full URL  
- R2: hardcoded handle or host  
- R5: leaving SSO buttons clickable  
- R9: tests green but browser still lands on `/`  
- R10: one-off fix only in Products layout copy-pasted later  

## Done when

§5 of the standards file is true for B01-001…004; gap register statuses → `fixed` after browser proof.
