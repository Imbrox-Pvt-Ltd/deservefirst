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
| **Batch ID** | `01` |
| **Title** | Auth, redirects, returnPath, canonical lookup |
| **Status** | `WAITING_ANALYST_VERIFY` |
| **Gaps in scope** | `B01-001`, `B01-002`, `B01-003`, `B01-004` |
| **Detail brief** | `docs/parity/batches/BATCH-01-AGENT-BRIEF.md` |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards (rule book)** | `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` — especially §2.1 shuttle, §4–§6 |
| **Out of scope** | B02 Content URLs, B03 Partner/Dev, Files module, visual SC clone, `@shopify/*` packages |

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
2. `docs/parity/batches/BATCH-01-AGENT-BRIEF.md`  
3. `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §4, §5, §6  
4. Matching rows in `docs/parity/GAP-REGISTER.md` for in-scope gap IDs only  

### Implementation rules (Batch 01)

1. Proper fix, not a patch. Manageable later. No hardcoded hosts, store handles, tenant ids, brand strings, or competitor names.  
2. Auth gate preserves **FULL** `returnPath` (middleware or equivalent). Layouts must **NOT** truncate to `/store/{handle}`.  
3. Canonical identity entry is `/lookup`. `/login` redirects to `/lookup` preserving query (`rid`, `returnPath`, `intent`).  
4. `store-select` must **NOT** drop `returnPath` (`PasswordStep`, `MfaStep`, signup success).  
5. No fake enabled SSO buttons — hide or one honest disabled state until providers exist.  
6. Tests must fail if `returnPath` is truncated or discarded.  
7. `pnpm check` / relevant tests green.  
8. Do not start the next batch. Do not claim full SC parity.  

### When you finish

1. Set **Status** in Current batch table to `WAITING_ANALYST_VERIFY`.  
2. Fill [Coding agent filled fields](#coding-agent-filled-fields) below.  
3. Reply to the human with **exactly BLOCK B** (filled). No long essay outside BLOCK B.  

---

## BLOCK A — human pastes this to the coding agent

> Human: copy everything inside the fence below into the coding-agent chat.

```
You are the CODING AGENT for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Also open that file's "Current batch" table — that is your scope.

Do NOT follow BLOCK C or BLOCK D in that file (those are for the analyst/human).
Do NOT act as the browser analyst. Do NOT start the next batch.

Implement the batch using:
- docs/parity/batches/BATCH-01-AGENT-BRIEF.md
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2.1, §4–§6
- docs/parity/GAP-REGISTER.md (in-scope gap IDs only)

When finished: update ACTIVE-AGENT-ISSUE.md status + "Coding agent filled fields",
then reply with EXACTLY BLOCK B from that file (every field filled).
```

---

## BLOCK B — coding agent final reply (human copies this into BLOCK C)

Coding agent: replace every `«…»`. Output nothing before/after except this block.

```
### PARITY_HANDOFF
batch: 01
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B01-001, B01-002, B01-003, B01-004»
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
seed_credentials_used: «e.g. dev@acme.test — or N/A»
risks_or_followups: «or none»
standards_self_check: «no R1–R12 knowingly violated — or list concerns»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

You run when the human pastes **BLOCK C**. You do **not** implement features unless rework is tiny and already rejected once for process reasons — your job is verify + accept/reject + advance the issue file.

1. Read Current batch + standards §5–§6.  
2. Run browser steps from the embedded BLOCK B **and** [Analyst checklist](#analyst-checklist).  
3. Update `GAP-REGISTER.md` and this file.  
4. ACCEPT → prepare next batch in Current batch + refresh BLOCK A text if needed.  
5. REJECT → keep batch; put clear rework in BLOCK D.  
6. Reply to human with **exactly BLOCK D**.  

---

## BLOCK C — human pastes this to the analyst

> Human: copy the fence below; replace the middle with the coding agent’s full BLOCK B.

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
batch: 01
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R1, R9 — or none»
evidence:
- «what you verified in browser / tests»
rework_required:
- «if REJECT: exact required fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 01|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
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
| Gaps claimed fixed | B01-001, B01-002, B01-003, B01-004 |
| Files changed | `apps/web/middleware.ts` (new), `apps/web/lib/auth-entry.ts` (new), `apps/web/tests/auth-entry.test.mjs` (new), `apps/web/app/store/[handle]/layout.tsx`, `apps/web/app/page.tsx`, `apps/web/app/enter/[handle]/route.ts`, `apps/web/app/platform/layout.tsx`, `apps/web/app/partners/layout.tsx`, `apps/web/app/partners/signup/page.tsx`, `apps/web/app/partners/signup/create-organization/page.tsx`, `apps/web/app/create-store/page.tsx`, `apps/web/app/account/security/page.tsx`, `apps/web/app/store/[handle]/settings/[[...section]]/page.tsx`, `apps/web/app/store/[handle]/oauth/authorize/page.tsx`, `apps/web/components/auth/PasswordStep.tsx`, `apps/web/components/auth/MfaStep.tsx`, `apps/web/components/SignInAlternatives.tsx` |
| Tests run | `pnpm check` exit 0 (27 fitness checks); `pnpm ci` exit 0 (1491 tests); `node --experimental-strip-types --test apps/web/tests/auth-entry.test.mjs` 10/10, falsified by reintroducing both bugs (3 fail each) |
| Browser verify steps | See BLOCK B — deep link, deep link + query, store home, logout re-gate, no SSO controls |
| Risks | `/partners/signup` still gated by the partners layout (Batch 03); middleware checks cookie presence only, by design |
| Date | 2026-08-08 |

---

## Analyst checklist

- [ ] Logged out → `/store/acme-us/products` → after login land on **`/store/acme-us/products`**
- [ ] Logged out → `/store/acme-us` → correct store intent preserved
- [ ] `/login?returnPath=/store/acme-us` → `/lookup?returnPath=…`
- [ ] Logout → protected URL redirects with **full** returnPath
- [ ] No fake enabled SSO buttons on lookup
- [ ] Cited tests / `pnpm check` green
- [ ] No R1–R12 patch/hardcode/fake-affordance

## Analyst filled fields

| Field | Value |
|---|---|
| Verdict | |
| Evidence | |
| Rework | |
| Next batch prepared in this file? | |
| Date | |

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
