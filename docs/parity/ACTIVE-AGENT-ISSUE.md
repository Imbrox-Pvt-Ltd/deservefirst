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
| **Batch ID** | `02` |
| **Title** | Content URL canonicalisation (articles, menus) + Files honesty |
| **Status** | `READY_FOR_CODING_AGENT` (rework after REJECT) |
| **Gaps in scope** | `B02-001`, `B02-002`, `B02-005` |
| **Detail brief** | `docs/parity/batches/BATCH-02-AGENT-BRIEF.md` |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards (rule book)** | `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` — especially §2.1 shuttle, §4–§6 |
| **Out of scope** | B02-003 Files media library product, B03 Partner/Dev, auth (Batch 01 accepted), `@shopify/*` packages |

**Previous batch:** `01` — **ACCEPT** (2026-08-08). Gaps B01-001…004 fixed.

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
2. `docs/parity/batches/BATCH-02-AGENT-BRIEF.md`  
3. `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §4, §5, §6  
4. Matching rows in `docs/parity/GAP-REGISTER.md` for in-scope gap IDs only  
5. `docs/parity/URL-MAP-LIVE.md` for SC path evidence  

### Implementation rules (Batch 02)

1. Proper fix, not a patch. Canonical paths in `packages/contracts` + app routes + redirects from old paths.  
2. Blog posts admin URL = `/store/{h}/content/articles` (SC). Redirect `/blogs` → that.  
3. Menus admin URL = `/store/{h}/content/menus` (SC). Redirect `/navigation` → that.  
4. Do **not** build Files storage/CDN. Keep honest placeholder or hide nav — no fake upload (R5).  
5. No hardcoded hosts/handles/brand. No `@shopify/*`.  
6. Tests/fitness must fail if old paths return without redirect.  
7. `pnpm check` / relevant tests green.  
8. Do not start Batch 03.  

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

Also open that file's "Current batch" table — that is your scope (Batch 02).

Do NOT follow BLOCK C or BLOCK D in that file (those are for the analyst/human).
Do NOT act as the browser analyst. Do NOT start the next batch.

Implement the batch using:
- docs/parity/batches/BATCH-02-AGENT-BRIEF.md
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
batch: 02
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B02-001, B02-002, B02-005»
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
batch: 02
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R1, R9 — or none»
evidence:
- «what you verified in browser / tests»
rework_required:
- «if REJECT: exact required fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 02|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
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
| Gaps claimed fixed | B02-001, B02-002, B02-005 (honesty slice) |
| Files changed | `apps/web/lib/create-forms.ts`, `apps/web/components/BlogPostEditor.tsx`, `apps/web/components/MenuEditor.tsx`, `apps/web/app/actions/content-editing.ts`, `apps/web/app/actions/content.ts`, `apps/web/app/store/[handle]/content/articles/[id]/page.tsx`, `apps/web/app/store/[handle]/content/menus/[id]/page.tsx`, `apps/web/app/store/[handle]/content/{articles,menus}/**` header comments, `packages/ui/src/components/AdminFrame.tsx`, `tools/fitness/src/web.mjs` (literal scan) |
| Tests run | `pnpm check` exit 0 (28 fitness incl. `canonical-content-urls`); rule falsified by restoring `/blogs` in create-forms → FAIL; restored → PASS; `pnpm --filter @deservefirst/ui build` ok |
| Browser verify steps | See BLOCK B — leftover path migration + Content children open on canonical URLs |
| Risks | Storefront public `/blogs/{blog}/{post}` unchanged (out of scope); Files remains honest placeholder (B02-003 out of scope) |
| Date | 2026-08-08 |


---

## Analyst checklist (Batch 02)

- [x] `/store/acme-us/content/articles` → Blog posts list  
- [x] `/store/acme-us/blogs` → redirects to `…/content/articles`  
- [x] `/store/acme-us/content/menus` → Menus list; `/navigation` redirects  
- [ ] Content nav hrefs use canonical paths  
- [x] Files: honest placeholder or hidden — no fake upload  
- [x] Cited tests / `pnpm check` green  
- [ ] No R1–R12  

## Analyst filled fields (Batch 02 — rejected: runtime nav)

| Field | Value |
|---|---|
| Verdict | **REJECT** |
| Evidence | Lists + 308 redirects + Files honesty OK; `pnpm check` green; source leftovers mostly migrated. **R9:** runtime composed nav still has menus→`/store/:handle/navigation`, blog-posts→`/store/:handle/blogs` (AdminShell `contributed` from platform/navigation). Those overwrite core `storePaths`, so Content children expand on `/content/files` but **not** on `/content/articles` or `/content/menus`. Clicking Menus redirects to canonical via middleware — selection still broken. `.next` still bundles old create-forms `/blogs`/`/navigation` until web rebuild. |
| Rework | Rebuild+restart API so platform/navigation contributions are canonical; ensure merge cannot reintroduce moved segments; restart/rebuild web so editors/create-forms/nav are live; browser-prove Content children open with Menus/Blog posts `aria-current` on canonical URLs and hrefs are `/content/menus` / `/content/articles` (no redirect hop) |
| Next batch prepared in this file? | **no — stay on Batch 02** |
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
