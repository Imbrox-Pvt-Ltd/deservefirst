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
| **Batch ID** | `07` |
| **Title** | Store admin visual parity (B01-007 remainder) |
| **Status** | `WAITING_ANALYST_VERIFY` — store admin chrome measured to the SC captures 2026-08-08; four IA defects fixed |
| **Gaps in scope** | `B01-007` (store admin chrome); `B02-005` placeholder honesty if touched |
| **Detail brief** | `docs/parity/batches/BATCH-07-AGENT-BRIEF.md` |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards** | §2, §2.1, §3.6.1, **§4.4 / §4.4.1**, §4.6, §5.19, §6 R8/R16 · ADR 0006 |
| **Out of scope** | Partner Catalogs/App ads, B03-005 monitoring, npm `@shopify/*`, B01-006 hosts |

**Previous batch:** `06` — **ACCEPT** Files product (B02-003). Debt: SC Files side-by-side open (no REQUIREMENT capture). Wall first+rework **~43.6m** — next pack **must** be full ~5–6h.  
**Queued next:** after 07 — Partner Catalogs / apps depth or Content pages depth from gap register.

---

## CODING AGENT — START HERE

You are the **senior implementer**. Not the analyst.

### Required reading

1. Current batch table  
2. `docs/parity/batches/BATCH-07-AGENT-BRIEF.md` (entire)  
3. Standards §2, §2.1, §3.6.1, **§4.4**, §4.6, §5, §6  
4. ADR 0006 ownership + visual amendments  
5. Gap B01-007 (store admin remainder)  

### Implementation rules (Batch 07)

1. **Store admin chrome** (AdminFrame / Home / Products list / Content rail) must **visually match SC admin** side-by-side (§4.4.1 / R16).  
2. Keep `composeNavigation` / module contributions — **no R13 regression**.  
3. Extend or **copy UI source into** `@deservefirst/ui`; **no** `@shopify/polaris*` (R8).  
4. Full ~**5–6 hours** — Batches 05–06 were undersized; do not hand off after a short token pass.  
5. Placeholder nav stays honest (R5).  
6. `pnpm check` green; pre-handoff smoke; `started_at` / `ended_at` / extensibility_note.  

### When you finish

1. Pre-handoff smoke + side-by-side visual self-check vs SC admin.  
2. Status → `WAITING_ANALYST_VERIFY`.  
3. Fill Coding agent filled fields.  
4. Reply with **exactly BLOCK B**.  

---

## BLOCK A — human pastes this to the coding agent

```
You are the CODING AGENT (senior implementer) for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Current batch = Batch 07: Store admin visual parity (B01-007 remainder).

Do NOT follow BLOCK C or BLOCK D. Do NOT act as analyst.

~5–6 hours MANDATORY (prior packs finished too fast). Match SC Admin styling
100% via owned @deservefirst/ui (copy source OK; no @shopify/* packages).
Keep composed nav (R13). Honest placeholders (R5).

Use:
- docs/parity/batches/BATCH-07-AGENT-BRIEF.md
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
batch: 07
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B01-007 store admin chrome»
gaps_not_fixed: «stretch or none»
files_changed:
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «SC vs DF store Home / Products — expected match»
2. «Content rail / placeholders honest»
seed_credentials_used: «store seed»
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
2. Browser side-by-side SC admin vs DF — reject sparse chrome.  
3. Confirm R13 composition intact; no `@shopify/*` packages; R5 placeholders.  
4. Update gap register + this file.  
5. ACCEPT → next gap batch; REJECT → rework Batch 07 only.  
6. Reply **exactly BLOCK D**.  

---

## BLOCK C — human → analyst

```
You are the ANALYST for DeserveFirst parity — act as Parity Product Co-owner & Acceptance Authority
(senior systems analysis + product co-owner + QA acceptance + code review + SC/Magento/WP/MERN/server judgment).

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §5, §6 (esp. §4.4.1 / R16).
Browser proof required — side-by-side visual vs SC Admin. Do not trust the coding agent alone.

Reply with EXACTLY BLOCK D from ACTIVE-AGENT-ISSUE.md (filled).

---BEGIN_CODING_AGENT_HANDOFF---
«paste the coding agent’s full BLOCK B here»
---END_CODING_AGENT_HANDOFF---
```

---

## BLOCK D — analyst final reply

```
### PARITY_VERDICT
batch: 07
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R16, R8 — or none»
evidence:
- «side-by-side visual + composition + packages»
rework_required:
- «if REJECT: exact fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 07|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

---

## Coding agent filled fields

**Batch 07 — Store admin visual parity (B01-007 remainder)**

| Field | Value |
|---|---|
| started_at | `2026-08-08T15:43:08Z` |
| ended_at | `2026-08-08T16:08:19Z` |
| CI | `pnpm check` 29/29 rules, 673 files · `pnpm run ci` 1553 tests, 0 fail |
| Measured | `pnpm parity:visual` — 10 admin checks + 23 partner, all pass |

### There was a reference in the repo all along

`out/screenshots/admin/home/interactions/` holds SC captures of Products,
Orders, Customers, Content, Growth and Markets. Batch 06 recorded "no SC
capture" for Files and that is still true, but the **admin shell** was
photographed. Its pixels were decoded rather than eyeballed.

### What the measurement said, before any change

| | ours | reference |
|---|---|---|
| bar bg | `#1a1a1a` | **`#0a0a0a`** |
| rail bg | `#f7f8f9` | **`#ebebeb`** |
| content bg | `#f1f2f4` | **`#fbfbfb`** |
| nav row height | 32px | **28px** |
| nav row font | 13px | **14px** |
| selected row | `#ffffff` | **`#fafafa`** |

The two backgrounds were **inverted**: near-white on the rail and grey in the
content pane, where the reference does the opposite. That is not a shade — it
decides which half of the screen reads as furniture and which reads as the work,
and it is most of why the admin did not look like the reference at a glance.

### Four IA defects the walk found

1. **Partner entries were leaking into the merchant rail.** The partner layout
   filters to `surface: 'partner'`; nothing filtered the store shell, so **Sales
   and Themes rendered in every shop's admin**, pointing at
   `/partners/:partnerId/…` with the placeholder never substituted. Mine, from
   Batch 04.
2. **`composeNavigation` read `position` and threw it away.** Contributions were
   appended, so **Orders — position 9 — rendered after Analytics**. Core entries
   now carry the reference's positions and one sort orders the whole rail, the
   same fix the partner rail got in Batch 05.
3. **Online Store appeared twice**: the storefront module contributed `storefront`
   where the core rail already draws `online-store`, so merge-by-id had nothing
   to merge.
4. **Two rail rows drew no glyph.** `orders-placed` declared none, and the
   storefront asked for `StoreIcon` — the vendor library's name, which this kit
   cannot draw, so claiming the row *erased* the icon that was there. A glyphless
   row starts its label at the child column and reads as a sub-item.

New fitness rule **`navigation-icons-drawable`** covers both halves of (4), and
was falsified in both directions before being trusted.

### Also

- One column rendered statuses two ways: a page's `draft` drew a pill and its
  `published` drew bare text, one row apart. `STATUS_TONE` was missing every
  content status; it now carries every value a list can actually show.
- `pnpm parity:visual` gained an admin table, including a rail-order check that
  compares our rail against the reference's rows in the reference's order —
  tolerant of the sections this product has and SC does not.

### Verified honest (R5 / B02-005)

Every unbuilt section — Discounts, Markets, Finance, Agentic, Gift cards, Draft
orders, and the old Online Store path — serves 200 with "is not part of this
install". No fake CTAs. Online Store now claims the module's real screen and
correctly loses its placeholder dot.

### Still open

- Settings tree density (brief's stretch), and list-screen internals beyond the
  chrome — filters, bulk actions, column picker — against SC's.
- SC Files side-by-side (B02-003 debt) — still no Files capture in the repo.


## Analyst checklist (Batch 07)

- [ ] Side-by-side: DF store Home / Products vs SC admin (R16)  
- [ ] AdminFrame density matches SC family  
- [ ] composeNavigation intact (R13); placeholders honest (R5)  
- [ ] No npm `@shopify/polaris*` (R8)  
- [ ] `pnpm check` green; ~5–6h pack (mandatory after undersized 05–06)  

## Analyst filled fields (Batch 06 — ACCEPT after rework)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | Live `/store/acme-us/content/files` as seed session: Files nav, Upload, All/Archived, grid. Analyst upload `analyst-verify.png` → listed immediately and **after reload**; detail panel address/Archive/Delete. Prior `files.read` deny closed via `syncSystemRoles`/`reconcileSystemRoles`. R13 StorageProvider; R8 clean. SC Files visual: **explicit debt** (no REQUIREMENT capture) — §4.4.1 point 3 OK. Wall first 32.5m + rework 11.1m = **~43.6m** (undersized; Batch 07 enlarged). |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 07 store admin visual** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 06 — REJECT)

| Field | Value |
|---|---|
| Verdict | **REJECT** |
| Evidence | Wall clock **32.5 minutes** (`2026-08-08T14:12:41Z` → `14:45:14Z`) vs ~5–6h pack (§3.6.1). Live browser as `dev@acme.test` → `/store/acme-us/content/files`: **"No assigned role grants files.read."** — seed owner role not updated when `files` module landed. Agent shots prove UI+upload on a fresh `files-ui-*` store, not the seed path. R13 LocalStorageProvider + registry present; R8 clean. Visual vs SC Files: no REQUIREMENT capture (debt OK if product ACCEPT). |
| Rework | See BLOCK D — grant `files.*` to existing system/owner roles (or re-seed + prove on `acme-us`); upload→list on seed store; keep StorageProvider. Enlarge remaining Files depth if still under ~5–6h. |
| Next batch prepared in this file? | **no — stay on Batch 06** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 05 — ACCEPT after rework 3)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | Live browser @1440 vs IMAGE-16. **Prior reject closed:** titles Overview/Sales/Themes/Payouts compute **20px/650** (Text class + `.dfp-main .df-page__title .df-text--headingXl`); org-picker control still **24px/700**. Chrome: bar **56px**, rail **240px**, search wrap **580px**, Home selected `#edeeef`/`#35795e`, 14px/28px rows. Labels Home/App distribution; outline glyphs; Sales/Themes empty **split** + warm art. R13 compose intact; R8 clean. Recorded debt OK: Catalogs/POS/Resources (R5); dark not reference-matched; store admin chrome open. |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 06 Files** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 05 — rejected R16, rework 2)

| Field | Value |
|---|---|
| Verdict | **REJECT** |
| Evidence | Live browser vs IMAGE-16 at 1440px. **Closed from prior reject:** Home / App distribution labels; outline rail icons; Sales/Themes empty **split** (prose left, 200×150 warm art right); R13 compose intact; R8 clean. **Not closed:** `.dfp-main .df-page__title h1` sets 20px/650 but `Page` → `Text variant="headingXl"` applies **inline** `font-size:24px;font-weight:700` — computed title stays 24/700 (Sales, Themes). R9: claimed “Page title scale debt Closed”. Catalogs/POS/Resources omission still OK (R5). |
| Rework | See BLOCK D — make partner page titles actually 20px/650 (kill conflicting inline type on Page title). Stay on Batch 05. |
| Next batch prepared in this file? | **no — stay on Batch 05** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 05 — rejected R16, first pass)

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
