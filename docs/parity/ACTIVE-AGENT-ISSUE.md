# Active agent issue — shuttle protocol

This file is read by **three audiences**. Read only the section for your role.

| If you are… | Do this |
|---|---|
| **Coding agent** | Start at [§ CODING AGENT — START HERE](#coding-agent--start-here). Ignore BLOCK C and BLOCK D. |
| **Analyst** | Start when human pastes BLOCK C. Use [§ ANALYST — START HERE](#analyst--start-here). |
| **Human** | Only copy-paste BLOCK A / C / D between chats. See [§ HUMAN — CHEAT SHEET](#human--cheat-sheet). |

```
Human → Coding agent:  BLOCK A
Coding agent → Human:  BLOCK B only
Human → Analyst:       BLOCK C (with BLOCK B inside)
Analyst → Human:       BLOCK D only
Human → Coding agent:  BLOCK D (+ BLOCK A again if issue was refreshed)
```

---

## Current batch (source of truth)

| Field | Value |
|---|---|
| **Batch ID** | `03` |
| **Title** | Dev Dashboard stores surface + partner stores request UX |
| **Status** | `READY_FOR_CODING_AGENT` (rework after REJECT) |
| **Gaps in scope** | `B03-002`, `B03-004` |
| **Detail brief** | `docs/parity/batches/BATCH-03-AGENT-BRIEF.md` |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards (rule book)** | `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` — especially §2.1 shuttle, §4–§6 |
| **Out of scope** | B03-003 full Partner nav product, B03-005 app monitoring depth, B02-003 Files media library, auth (Batch 01), content URLs (Batch 02 accepted), `@shopify/*` packages |

**Previous batch:** `02` — **ACCEPT** (2026-08-08). Gaps B02-001, B02-002, B02-005 (honesty) fixed.

---

## CODING AGENT — START HERE

You are implementing code. You are **not** the browser analyst.

### What this file is (do not get confused)

- **Current batch** table above = what you must fix.
- **Detail brief** = how to fix it properly.
- **BLOCK B** = the **only** shape of your final reply to the human.
- **BLOCK A** = what the human pasted to wake you up (same instructions as this section).
- **BLOCK C / BLOCK D** = for the analyst and human shuttle. **Do not execute BLOCK C or D. Do not verify like an analyst. Do not rewrite the next batch.**

### Required reading order

1. This **Current batch** table  
2. `docs/parity/batches/BATCH-03-AGENT-BRIEF.md`  
3. `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §4, §5, §6  
4. Matching rows in `docs/parity/GAP-REGISTER.md` for in-scope gap IDs only  
5. `docs/parity/URL-MAP-LIVE.md` for SC path evidence  
6. ADR 0001 D9 (developer surface)  

### Implementation rules (Batch 03)

1. Proper fix, not a patch. Use `developerPaths` in `packages/contracts` — real routes under `/dashboard/{orgId}/…`.  
2. Dev Dashboard **Stores** list with Dev / Client transfer / Collaborations tabs (honest placeholders OK — no fake actions).  
3. Partner shell must reach Dev Dashboard stores (nav link and/or redirect from builder-oriented partner stores).  
4. Request-access UX: do not require raw UUID as the only merchant-facing identifier; Overview must not lead with raw UUID when handle/name exists.  
5. No hardcoded hosts/org ids/brand. No `@shopify/*`.  
6. Tests/fitness must fail if Dev Dashboard stores regresses away.  
7. `pnpm check` / relevant tests green.  
8. Do not start Batch 04. Do not reopen Batch 02.  

### When you finish

1. Set **Status** in Current batch table to `WAITING_ANALYST_VERIFY`.  
2. Fill [Coding agent filled fields](#coding-agent-filled-fields) below.  
3. Reply to the human with **exactly BLOCK B** (filled). No long essay outside BLOCK B.  

---

## BLOCK A — human pastes this to the coding agent

> Human: copy everything inside the fence below into the coding-agent chat. Or run `pnpm parity:a`.

```
You are the CODING AGENT for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Also open that file's "Current batch" table — that is your scope (Batch 03).

Do NOT follow BLOCK C or BLOCK D in that file (those are for the analyst/human).
Do NOT act as the browser analyst. Do NOT start the next batch.

Implement the batch using:
- docs/parity/batches/BATCH-03-AGENT-BRIEF.md
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2.1, §4–§6
- docs/parity/GAP-REGISTER.md (in-scope gap IDs only)
- docs/parity/URL-MAP-LIVE.md

When finished: update ACTIVE-AGENT-ISSUE.md status + "Coding agent filled fields",
then reply with EXACTLY BLOCK B from that file (every field filled).
```

---

## BLOCK B — coding agent final reply (human copies this into BLOCK C)

Coding agent: replace every `«…»`. Output nothing before/after except this block.

```
### PARITY_HANDOFF
batch: 03
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B03-002, B03-004»
gaps_not_fixed: «none or list»
files_changed:
- «path»
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «exact URL and expected result»
2. «exact URL and expected result»
3. «exact URL and expected result»
seed_credentials_used: «e.g. partner seed — or N/A»
risks_or_followups: «or none»
standards_self_check: «no R1–R12 knowingly violated — or list concerns»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

You run when the human pastes **BLOCK C**. You do **not** implement features — verify + accept/reject + advance the issue file.

1. Read Current batch + standards §5–§6.  
2. Run browser steps from the embedded BLOCK B **and** [Analyst checklist](#analyst-checklist).  
3. Update `GAP-REGISTER.md` and this file.  
4. ACCEPT → prepare next batch in Current batch + refresh BLOCK A text if needed.  
5. REJECT → keep batch; put clear rework in BLOCK D.  
6. Reply to human with **exactly BLOCK D**.  

---

## BLOCK C — human pastes this to the analyst

> Human: run `pnpm parity:c`, then put the coding agent’s BLOCK B in the middle.

```
You are the ANALYST for DeserveFirst parity.

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2.1, §5, §6.
Browser proof required — do not trust the coding agent alone.

Reply with EXACTLY BLOCK D from ACTIVE-AGENT-ISSUE.md (filled).

---BEGIN_CODING_AGENT_HANDOFF---
«paste the coding agent’s full BLOCK B here»
---END_CODING_AGENT_HANDOFF---
```

---

## BLOCK D — analyst final reply (human may paste this to coding agent)

Analyst: replace every `«…»`.

```
### PARITY_VERDICT
batch: 03
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R1, R9 — or none»
evidence:
- «what you verified in browser / tests»
rework_required:
- «if REJECT: exact required fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 03|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

If REJECT or START next batch: human pastes BLOCK D to the coding agent, then pastes **BLOCK A** again from the (possibly updated) issue file.

---

## Coding agent filled fields

| Field | Value |
|---|---|
| Status | `WAITING_ANALYST_VERIFY` |
| Gaps claimed fixed | B03-002 (Stores slice), B03-004 |
| Files changed | `packages/contracts/src/urls.ts` (DEV_STORE_TABS), `apps/web/app/dashboard/[orgId]/{layout,page}.tsx` + `stores/page.tsx` (new), `apps/web/components/{DeveloperShell,DeveloperStores}.tsx` (new), `apps/web/app/partners/[partnerId]/stores/page.tsx` (now a permanent redirect), `apps/web/components/{PartnerShell,PartnerStores,PartnerOverview}.tsx`, `apps/web/app/actions/partners.ts`, `apps/web/middleware.ts`, `apps/api/src/auth/{application/partner-service,infrastructure/partner.repository,domain/messages}.ts`, `apps/api/src/main.ts`, `tools/fitness/src/web.mjs`, 2 new test files |
| Tests run | `pnpm check` exit 0 (29 checks incl. new `dev-dashboard-owns-stores`); `pnpm ci` exit 0 (1508 tests); both new suites falsified (rule fails both directions; 5 of 6 resolver tests fail without server-side resolution) |
| Browser verify steps | See BLOCK B — tabs with selection and real rows, nav destination, permanent redirect, anonymous gate, request-by-handle, no raw UUID on Overview |
| Risks | Client transfer lists transferable stores, not transfers in flight (no such state is recorded — documented rather than faked); Dev Dashboard rail is Stores only; path split, not a `dev.` host (allowed by brief) |
| Date | 2026-08-08 |



---

## Analyst checklist (Batch 03)

- [x] `developerPaths.stores(orgId)` → Stores screen (200)  
- [x] Tabs Dev / Client transfer / Collaborations present (honest if empty)  
- [x] Partner nav reaches Dev Dashboard stores  
- [x] Request-access / Overview not UUID-only for humans  
- [x] Cited tests / `pnpm check` green  
- [ ] No R1–R12  

## Analyst filled fields (Batch 03 — rejected: Partner org 404)

| Field | Value |
|---|---|
| Verdict | **REJECT** |
| Evidence | Dev Dashboard `/dashboard/{org}/stores` works with Dev/Client transfer/Collaborations tabs; Partner “Stores” → dashboard; `/partners/{id}/stores` redirects; request-by-handle `acme-us` → “Request sent”; Overview shows “Acme US — asked for limited access” (not UUID); `pnpm check` green incl. `dev-dashboard-owns-stores`. **R5:** Dev Dashboard rail “Partner organization” uses `partnerPaths.root` → `/{orgId}` which **404s** (app serves `/partners/{orgId}`). |
| Rework | Point “Partner organization” (and any other Dev↔Partner cross-links) at the live Partner URL `/partners/{orgId}` (or fix contracts + all consumers so `partnerPaths.root` matches the app). Prove click lands on Partner Overview 200, not 404. Do not ship dead rail entries. |
| Next batch prepared in this file? | **no — stay on Batch 03** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 02 — accepted)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | After rebuild/restart: composed nav menus→`/content/menus`, blog-posts→`/content/articles`. Content children expand; Menus/Blog posts `aria-current` on canonical URLs; Menus click lands on `/content/menus` with no redirect hop. 308s from `/blogs`/`/navigation` (incl. suffix). Files honesty OK. `pnpm check` green. `canonicalNavPath` guard in composeNavigation. |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 03** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 01 — closed)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | Middleware preserves full returnPath incl. query; `/login`→`/lookup`; multi-store login landed on `/store/acme-us/products`; SSO is text not buttons; auth-entry 10/10 tests |
| Rework | none |
| Next batch prepared in this file? | yes — Batch 02 |
| Date | 2026-08-08 |

---

## HUMAN — CHEAT SHEET

| Step | Command (easiest) | Or paste |
|---|---|---|
| 1. Start | `pnpm parity:a` (prints + copies BLOCK A) | **BLOCK A** → coding agent |
| 2. Verify | `pnpm parity:c` then insert agent’s BLOCK B | **BLOCK C** → analyst |
| 3. Continue | Copy analyst’s BLOCK D; then `pnpm parity:a` again if issue refreshed | **BLOCK D** → coding agent |

```bash
pnpm parity:paste help   # list options
pnpm parity:a            # BLOCK A → clipboard
pnpm parity:c            # BLOCK C → clipboard
```
