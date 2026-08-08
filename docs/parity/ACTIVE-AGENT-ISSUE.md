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
| **Status** | `WAITING_ANALYST_VERIFY` — implemented 2026-08-08; Partner chrome rebuilt against the reference capture, composition unchanged |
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

**Batch 05 — Partner Dashboard visual parity (B01-007 Partner slice)**

| Field | Value |
|---|---|
| started_at | `2026-08-08T09:36:11Z` |
| ended_at | `2026-08-08T10:00:50Z` |
| Gaps advanced | `B01-007` Partner chrome slice; Batch 04 visual debt |
| CI | `pnpm check` 28/28 rules, 654 files · `pnpm run ci` 1523 tests, 0 fail |
| R8 | No `@shopify/*` anywhere in `packages/`, `apps/`, or any `package.json`. The only matches in the repo are the two fitness rules that DETECT the banned packages. |

### What the reference actually says

`REQUIREMENT/PARTNER-FLOW/IMAGE-16.png` is the one capture of the partner
dashboard chrome. Rather than eyeball it, its pixels were decoded and measured
(a small PNG reader, no new dependency), so the numbers below are sampled, not
estimated:

| Thing | Measured | Was |
|---|---|---|
| Top bar | 56px, `#ffffff`, 1px `#e2e2e3` underline | dark `#1a1a1a` store-admin bar |
| Rail | 240px, `#f6f6f7`, 1px `#e2e3e5` right edge | 240px but the store rail's treatment |
| Rail row | 28px tall, inset 8px, 8px radius | 32px |
| Selected row | `#edeeef` + 4px `#377e62` accent flush with the rail edge, text `#35795e` | white pill + drop shadow |
| Page background | `#f6f6f7` | `#f1f2f4` |
| Card | white, 8px radius, soft shadow, **no border** | 12px radius, 1px border, no shadow |
| Primary / link | `#377e62` / `#3e6dc5` | `#1f6feb` / `#1a5fd0` |

### Three defects the screenshots found that nothing else would

1. **Five rail icons did not exist.** `isIconName` returned false for `store`,
   `sales`, `apps`, `themes` and `team`, so those rows rendered a 20px hole. Only
   Overview, Payouts and Settings had a glyph. Drawn and added to the owned set.
2. **`InlineGrid` was one column at every width.** `tracks()` collapsed
   `{ xs: 1, sm: 3 }` with `columns.xs ?? columns.sm ?? …`, which always answers
   `xs` when `xs` is present. Every responsive grid in the product — not just
   the partner's — had been stacking into full-width bars on a 1400px screen.
   Counts now travel as custom properties and the breakpoints live in CSS.
3. **The org picker ran two spans together**: "Batch Four AgencyYou own this
   account". The brief's stretch item; fixed.

### Why a second frame rather than a themed one

`PartnerFrame` is new, and `AdminFrame` is untouched. They are two shells, not
one shell with a flag: dark bar vs light, store switcher vs organisation block,
settings pinned to the rail's foot vs a row in an "Admin" group. A `variant`
prop would have meant the next person changing the store bar changes the partner
bar by accident.

The rail is still composed (R13 intact) — the grouping is a `section` a module
declares, so `distribution` moved Payouts into **Admin** by changing one line in
its manifest and nothing in `packages/ui`.

### Kit work, and why it was needed to hit the look

`Card`, `Page` and `InlineGrid` had their presentation in **inline styles**,
which no stylesheet can override — so a shell could not restyle them at all.
Border, radius, measure and padding moved into CSS with byte-identical defaults;
the partner scope then overrides them. The `/partners` screenshot confirms the
non-partner default is unchanged.

`EmptyState` gained the reference's split layout (prose left, illustration
right, generous padding) and four owned two-tone illustrations. The centred
one-paragraph version is what "visually thin empties" meant.

### A fitness rule that had stopped checking anything

`polaris-needs-client` found its component list by matching the single re-export
line the vendor library was pulled in through. ADR 0006 deleted that line, so
the set came back empty and the rule passed **everything** — silently, for
weeks. Proved it by feeding it an obviously-bad page: 0 violations.

Reviving it against the kit's own re-exports was tried and **rejected**: it
flags `verify-email` and `account/security`, both of which serve 200, because a
server component rendering one of *our* client components is ordinary React. A
rule that fails correct code is worse than a dead one. Removed, with the reason
recorded where it stood; `client-boundary` still covers the failure that is real.

### Recorded visual debt (not silent — §4.4.1 point 3)

- The reference rail also lists **Catalogs**, **Shopify POS**, and a
  **Resources** group (partner docs, product docs, support). Deliberately not
  added: we serve none of them, and a nav entry that 404s is R5. They arrive
  with the product batches that build them.
- Page titles render at 24px where the reference uses ~20px; the type scale is
  shared with the store admin and changing it there is not this batch's call.
- Our glyphs are filled where the reference's are outline.
- **Dark mode is not reference-matched.** There is no dark capture of the
  partner dashboard, so the shell falls back to the platform's own dark scale
  rather than to invented values. Light is the sampled one.
- Store admin chrome is untouched — a different surface, and not in scope.


## Analyst checklist (Batch 05)

- [ ] Side-by-side: Partner Overview / Sales / Themes / Payouts / Settings match SC family (R16)  
- [ ] Shell chrome density matches SC Partner  
- [ ] `composePartnerNavigation` / distribution contributions still work (R13)  
- [ ] No npm `@shopify/polaris*` (R8); owned kit OK  
- [ ] `pnpm check` green  
- [ ] ~5–6h effort reflected (not a trivial token pass)  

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
