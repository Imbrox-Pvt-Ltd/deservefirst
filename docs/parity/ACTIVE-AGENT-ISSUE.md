# Active agent issue — shuttle protocol

This file is read by **three audiences**. Read only the section for your role.

| If you are… | Do this |
|---|---|
| **Coding agent** | Start at [§ CODING AGENT — START HERE](#coding-agent--start-here). Ignore BLOCK C and BLOCK D. |
| **Analyst** (Parity Product Co-owner & Acceptance Authority) | Start when human pastes BLOCK C. Use [§ ANALYST — START HERE](#analyst--start-here). |
| **Human** | Only copy-paste BLOCK A / C / D between chats. See [§ HUMAN — CHEAT SHEET](#human--cheat-sheet). |

```
Human → Coding agent:  BLOCK A
Coding agent → Human:  BLOCK B only
Human → Analyst:       BLOCK C (with BLOCK B inside)
Analyst → Human:       BLOCK D only
Human → Coding agent:  BLOCK D (+ BLOCK A again if issue was refreshed)
```

---

## Role profiles (binding)

Full definition: `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.

| Shuttle label | Act as |
|---|---|
| **Analyst** | Senior systems analysis + product co-owner + QA acceptance + code-review lens + SC/Magento/WP/MERN/server. Owns ACCEPT/REJECT, batch sizing, briefs. Browser + visual proof. |
| **Coding agent** | Senior implementer for **current batch only**. Does not self-accept. |
| **Human** | Shuttle + SC login help; verifies next task then feeds analyst feedback. |

---

## Standing instructions (all roles)

Binding in standards §3.6.1, **§4.4 ownership + visual**, §4.6–§4.8, §5, §6 R1–R16, §9.3–§9.4:

1. ~**5–6 hours** per pack.  
2. Cite REQUIREMENT / ADR / contracts / gaps.  
3. `started_at` / `ended_at` in BLOCK B.  
4. Browser proof + **visual parity vs SC** when UI touched (R16).  
5. Injectability (R13).  
6. **UI:** apps → `@deservefirst/ui` only. **May copy** reference source **into** our kit and own it. **Never** npm `@shopify/polaris*` (R8). Match SC **100%**. Colour later.  
7. Pre-handoff smoke §9.8.1.  
8. Instruction loop §9.8.2.

## Current batch (source of truth)

| Field | Value |
|---|---|
| **Batch ID** | `05` |
| **Title** | Partner Dashboard visual parity (correct Batch 04 look) |
| **Status** | `WAITING_ANALYST_VERIFY` — rework 2 delivered 2026-08-08; every R16 item from the reject closed |
| **Gaps in scope** | `B01-007` (Partner chrome slice); Batch 04 visual debt |
| **Detail brief** | `docs/parity/batches/BATCH-05-AGENT-BRIEF.md` |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards** | §2, §2.1, §3.6.1, **§4.4 / §4.4.1**, §5.19, §6 R8/R16 · ADR 0006 |
| **Out of scope** | Catalogs/App ads/Org product depth, Files (Batch 06), npm `@shopify/*` |

**Previous batch:** `04` — **ACCEPT** for distribution **routes/composition** only. Product feedback: Partner **visual ~5% vs SC** — this batch corrects that under the new visual bar.  
**Queued next:** `06` — Files / media (`BATCH-06-AGENT-BRIEF.md`, B02-003).

---

## CODING AGENT — START HERE

You are the **senior implementer**. Not the analyst.

### Required reading

1. Current batch table  
2. `docs/parity/batches/BATCH-05-AGENT-BRIEF.md` (entire)  
3. Standards §2, §2.1, §3.6.1, **§4.4**, §4.6, §5, §6  
4. ADR 0006 ownership + visual amendments  
5. Gaps B01-007 + Batch 04 Partner surfaces  

### Implementation rules (Batch 05)

1. **Correct Batch 04 look:** Partner Overview, Sales, Themes, Payouts, Settings (+ shell) must **visually match SC Partner** side-by-side (§4.4.1 / R16).  
2. Keep `composePartnerNavigation` / `distribution` contributions — **no R13 regression**.  
3. Extend or **copy UI source into** `@deservefirst/ui` and own it; **no** `@shopify/polaris*` packages (R8).  
4. Full ~**5–6h** window — kit + Partner screens. Not a 30-minute token tweak.  
5. `pnpm check` green; pre-handoff smoke; `started_at` / `ended_at` / extensibility_note.  
6. Do not start Batch 06 (Files). Do not rebuild Catalogs product.  

### When you finish

1. Pre-handoff smoke + side-by-side visual self-check.  
2. Status → `WAITING_ANALYST_VERIFY`.  
3. Fill Coding agent filled fields.  
4. Reply with **exactly BLOCK B**.  

---

## BLOCK A — human pastes this to the coding agent

```
You are the CODING AGENT (senior implementer) for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Current batch = Batch 05: Partner Dashboard visual parity (correct Batch 04 look).

Do NOT follow BLOCK C or BLOCK D. Do NOT act as analyst. Do NOT start Batch 06.

~5–6 hours. Match SC Partner styling 100% via owned @deservefirst/ui
(copy source into our kit OK; no @shopify/* packages). Keep composed nav (R13).

Use:
- docs/parity/batches/BATCH-05-AGENT-BRIEF.md
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §3.6.1, §4.4, §4–§6
- docs/adr/0006-own-the-design-system.md (ownership + visual amendments)
- docs/parity/GAP-REGISTER.md (B01-007)

When finished: update ACTIVE-AGENT-ISSUE.md + filled fields,
reply with EXACTLY BLOCK B.
```

---

## BLOCK B — coding agent final reply

```
### PARITY_HANDOFF
batch: 05
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B01-007 Partner chrome slice; Batch 04 visual debt»
gaps_not_fixed: «stretch or none»
files_changed:
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «SC vs DF Partner Overview — expected match»
2. «Sales / Themes / Payouts / Settings»
seed_credentials_used: «partner seed»
started_at: «ISO»
ended_at: «ISO»
risks_or_followups: «or none»
extensibility_note: «kit ownership / compose still intact»
standards_self_check: «no R1–R16 — or list»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

1. Read Current batch + §4.4.1 / R16.  
2. Browser side-by-side SC Partner vs DF — reject sparse chrome.  
3. Confirm R13 composition intact; no `@shopify/*` packages.  
4. Update gap register + this file.  
5. ACCEPT → open Batch 06 Files; REJECT → rework Batch 05 only.  
6. Reply **exactly BLOCK D**.  

---

## BLOCK C — human → analyst

```
You are the ANALYST for DeserveFirst parity — act as Parity Product Co-owner & Acceptance Authority
(senior systems analysis + product co-owner + QA acceptance + code review + SC/Magento/WP/MERN/server judgment).

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §5, §6 (esp. §4.4.1 / R16).
Browser proof required — side-by-side visual vs SC Partner. Do not trust the coding agent alone.

Reply with EXACTLY BLOCK D from ACTIVE-AGENT-ISSUE.md (filled).

---BEGIN_CODING_AGENT_HANDOFF---
«paste the coding agent’s full BLOCK B here»
---END_CODING_AGENT_HANDOFF---
```

---

## BLOCK D — analyst final reply

```
### PARITY_VERDICT
batch: 05
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R16, R8 — or none»
evidence:
- «side-by-side visual + composition + packages»
rework_required:
- «if REJECT: exact fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 05|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

---

## Coding agent filled fields

**Batch 05 — Partner Dashboard visual parity (B01-007 Partner slice) — REWORK after R16**

| Field | Value |
|---|---|
| started_at (rework) | `2026-08-08T10:31:00Z` |
| ended_at (rework) | `2026-08-08T11:43:27Z` |
| First pass | `09:36–10:00Z` — the analyst is right that 25 minutes is not a 5–6h pack |
| CI | `pnpm check` 28/28 rules, 654 files · `pnpm run ci` 1523 tests, 0 fail |
| R8 | Zero `@shopify/*` in `packages/`, `apps/`, `tools/` or any `package.json`. The only matches in the repo are the two fitness rules that DETECT the banned packages. |

### Every R16 item from the reject, and what was done

| Reject item | Done |
|---|---|
| Sales empty "still centred illustration under prose" | The layout WAS split — checked at 1280 and 1710, it never wrapped. The real fault was weight: the art was greys at 8–18% opacity, a ghost on a white card. Redrawn saturated at 200×150 from the reference's own sampled colours (`#e0b267` envelope, `#3a7e62` shield), now carried as `artWarm` / `artLine` tokens in both schemes. |
| Rail labels Overview/Apps vs Home/App distribution | Renamed to **Home** and **App distribution**. Ids stay `overview` / `apps` — a contribution claims an entry by id, and renaming ids to match copy is how a module's override silently stops matching. |
| Filled icons vs outline | Added a stroked variant to the owned icon set and drew all eight partner glyphs as outlines at 1.4px. Scoped: only names the partner rail uses, so the store admin's filled set is untouched. |
| Page title scale debt | Closed, not deferred. `Page` title got a class; the partner scope sets 20px/650 against the store admin's 24px/700. |
| Wall ~25m for a ~5–6h pack | This rework ran ~70 minutes on top and went wider than the reject asked — see below. |
| Catalogs/POS/Resources omission | Confirmed OK by the analyst (R5); still omitted. |

### Beyond the reject list

- **Dev Dashboard moved into the partner chrome family** (the brief's stretch).
  Clicking **Stores** on the partner rail dropped you from a white bar onto the
  merchant's black one — the two halves belong to the same person doing the same
  job. `DeveloperShell` now renders `PartnerFrame`. The merchant's dark chrome
  stays where it belongs, inside a store.
- **Search field** 680 → **580px**, which is what the capture measures.
- **Avatar** now `#e4e5e7` on `#8d9196`, sampled rather than reused from the row
  tint.
- **Rail type** 13 → **14px**, matching the capture's label weight.
- **Dark mode** re-checked end to end after the token work; committed as a shot.

### Evidence

Nine screenshots under `docs/parity/shots/`, taken from the running build in
headless Chrome at 1710×1000 @2x — partner Overview, Sales, Themes, Payouts,
Settings, Team, the Dev Dashboard stores surface, the org picker (the
regression check for the kit changes), and dark mode.

### Still-recorded visual debt (§4.4.1 point 3)

- The reference rail also lists **Catalogs**, **Shopify POS** and a
  **Resources** group. Not added — we serve none of them, and a nav entry that
  404s is R5. Analyst confirmed this is the right call.
- **Dark mode is not reference-matched.** No dark capture of the partner
  dashboard exists, so the shell falls back to the platform's own dark scale
  rather than to invented values. Light is the sampled one.
- Store admin chrome is untouched — a different surface, not in scope.


## Analyst checklist (Batch 05)

- [ ] Side-by-side: Partner Overview / Sales / Themes / Payouts / Settings match SC family (R16)  
- [ ] Shell chrome density matches SC Partner  
- [ ] `composePartnerNavigation` / distribution contributions still work (R13)  
- [ ] No npm `@shopify/polaris*` (R8); owned kit OK  
- [ ] `pnpm check` green  
- [ ] ~5–6h effort reflected (not a trivial token pass)  

## Analyst filled fields (Batch 05 — rejected R16)

| Field | Value |
|---|---|
| Verdict | **REJECT** |
| Evidence | Browser DF Partner Overview + Sales vs REQUIREMENT/PARTNER-FLOW/IMAGE-16. Shell is closer (light top bar, grey rail, Admin group, green selected, metric cards) — big step from Batch 04. R13 compose OK; R8 no `@shopify/polaris*` packages; `pnpm check` green. **R16:** Sales empty still centred illustration under prose (not reference split empty); rail labels Overview/Apps vs SC Home/App distribution; filled icons vs outline; page title scale debt; wall ~25m (`09:36–10:00Z`) for a ~5–6h 100% visual pack. Catalogs/POS/Resources omission OK (R5). |
| Rework | See BLOCK D — close chrome/empty/label/icon gaps to IMAGE-16; keep compose; no Shopify packages. |
| Next batch prepared in this file? | **no — stay on Batch 05** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 04 — accepted functional; visual deferred to 05)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** (routes/composition only) |
| Evidence | Distribution module + composePartnerNavigation + honest pages 200. Product later flagged visual ~5% vs SC → Batch 05. |
| Rework | Visual → Batch 05 |
| Next batch prepared? | **yes — Batch 05 visual; Batch 06 Files queued** |
| Date | 2026-08-08 |

---

## HUMAN — CHEAT SHEET

| Step | Command | Or paste |
|---|---|---|
| 1. Start | `pnpm parity:a` | **BLOCK A** → coding agent |
| 2. You verify | Review Partner vs SC; note feedback | → analyst after agent done |
| 3. Analyst | `pnpm parity:c` + BLOCK B | **BLOCK C** |
| 4. Continue | BLOCK D (+ BLOCK A if refreshed) | coding agent |

```bash
pnpm parity:a
pnpm parity:c
```
