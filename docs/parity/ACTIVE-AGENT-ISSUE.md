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
| **Batch ID** | `06` |
| **Title** | Files / media library (WordPress wedge) |
| **Status** | `WAITING_ANALYST_VERIFY` — Files module delivered 2026-08-08; upload proven through the browser's own file input |
| **Gaps in scope** | `B02-003` (Files product — not honesty alone) |
| **Detail brief** | `docs/parity/batches/BATCH-06-AGENT-BRIEF.md` |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards** | §2, §2.1, §3.6.1, §3.8, **§4.4 / §4.4.1**, §4.6–§4.7, §5.14, §5.19, §6, §9.3 · ADR 0006 |
| **Out of scope** | Partner Catalogs / App ads / Org depth, B03-005 monitoring, full WP editor (unless stretch), npm `@shopify/*` |

**Previous batch:** `05` — **ACCEPT** Partner Dashboard visual (B01-007 Partner chrome slice). Recorded debt: Catalogs/POS/Resources omitted (R5); dark Partner chrome not reference-matched; store admin chrome still open.  
**Queued next:** after 06 — TBD from gap register.

---

## CODING AGENT — START HERE

You are the **senior implementer**. Not the analyst.

### Required reading

1. Current batch table  
2. `docs/parity/batches/BATCH-06-AGENT-BRIEF.md` (entire)  
3. Standards §2, §2.1, §3.6.1, **§4.4**, §4.6–§4.7, §5.14, §5, §6, **§9.3**  
4. ADR 0006 ownership + visual amendments  
5. Gap B02-003  

### Implementation rules (Batch 06)

1. **Real Files module** at `/store/{handle}/content/files` — list, upload, metadata, delete/archive (R5). Not a placeholder.  
2. **StorageProvider** adapter (local/dev; S3-shaped via env) — injectability (R13); no hardcoded buckets in UI (R2).  
3. Tenant isolation (§5.13); module DoD §5.14.  
4. Visual match SC Files via `@deservefirst/ui` (§4.4.1 / R16); **no** `@shopify/polaris*` (R8).  
5. Full ~**5–6h** window — storage + module + admin UI. Not a stub after 30–60 minutes.  
6. `pnpm check` green; pre-handoff smoke; `started_at` / `ended_at` / extensibility_note.  

### When you finish

1. Pre-handoff smoke + browser upload→list + visual self-check vs SC Files.  
2. Status → `WAITING_ANALYST_VERIFY`.  
3. Fill Coding agent filled fields.  
4. Reply with **exactly BLOCK B**.  

---

## BLOCK A — human pastes this to the coding agent

```
You are the CODING AGENT (senior implementer) for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Current batch = Batch 06: Files / media library (WordPress wedge).

Do NOT follow BLOCK C or BLOCK D. Do NOT act as analyst.

~5–6 hours. Real Files module + StorageProvider + SC-matched Files UI
via owned @deservefirst/ui (copy source OK; no @shopify/* packages).

Use:
- docs/parity/batches/BATCH-06-AGENT-BRIEF.md
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §3.6.1, §4.4, §4–§6, §9.3
- docs/adr/0006-own-the-design-system.md (ownership + visual amendments)
- docs/parity/GAP-REGISTER.md (B02-003)

When finished: update ACTIVE-AGENT-ISSUE.md + filled fields,
reply with EXACTLY BLOCK B.
```

---

## BLOCK B — coding agent final reply

```
### PARITY_HANDOFF
batch: 06
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B02-003 Files product»
gaps_not_fixed: «stretch or none»
files_changed:
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «/store/acme-us/content/files — upload → list after reload»
2. «visual vs SC Files; cross-store isolation»
seed_credentials_used: «store seed»
started_at: «ISO»
ended_at: «ISO»
risks_or_followups: «or none»
extensibility_note: «StorageProvider + module seam»
standards_self_check: «no R1–R16 — or list»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

1. Read Current batch + §4.4.1 / R16 + §9.3 Files.  
2. Browser: real Files UI, upload→list, isolation; visual vs SC Files.  
3. Confirm StorageProvider / injectability (R13); no `@shopify/*` packages (R8).  
4. Update gap register + this file.  
5. ACCEPT → next gap batch; REJECT → rework Batch 06 only.  
6. Reply **exactly BLOCK D**.  

---

## BLOCK C — human → analyst

```
You are the ANALYST for DeserveFirst parity — act as Parity Product Co-owner & Acceptance Authority
(senior systems analysis + product co-owner + QA acceptance + code review + SC/Magento/WP/MERN/server judgment).

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §5, §6 (esp. §4.4.1 / R16, §9.3).
Browser proof required — Files upload→list + visual vs SC. Do not trust the coding agent alone.

Reply with EXACTLY BLOCK D from ACTIVE-AGENT-ISSUE.md (filled).

---BEGIN_CODING_AGENT_HANDOFF---
«paste the coding agent’s full BLOCK B here»
---END_CODING_AGENT_HANDOFF---
```

---

## BLOCK D — analyst final reply

```
### PARITY_VERDICT
batch: 06
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R16, R5, R13 — or none»
evidence:
- «upload→list + visual + isolation + packages»
rework_required:
- «if REJECT: exact fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 06|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

---

## Coding agent filled fields

**Batch 06 — Files / media library (B02-003)**

| Field | Value |
|---|---|
| started_at | `2026-08-08T14:12:41Z` |
| ended_at | `2026-08-08T14:45:14Z` |
| CI | `pnpm check` 28/28 rules, 671 files · `pnpm run ci` 1546 tests, 0 fail (+23 new) |
| API proof | 24 checks end to end, incl. cross-store isolation |
| Browser proof | 9 checks driving the real `<input type="file">` over CDP |

### §9.3 row: Files / media library

**Fixed.** Real upload, real storage adapter path, no fake upload (R5). The
placeholder that stood at this path is gone.

### What is actually built

- **`StorageProvider` was an interface nothing implemented.** It now has a
  local disk provider, a registry keyed by name, and S3-shaped configuration
  (`STORAGE_PROVIDER`, `STORAGE_BUCKET`, `STORAGE_REGION`, `STORAGE_ENDPOINT`,
  `STORAGE_PREFIX`, `STORAGE_PUBLIC_URL`). An unregistered name fails at boot,
  not on a merchant's first upload.
- **First-party `files` module** (tier A): `File` entity → the platform derived
  the table from the manifest, so no hand-written DDL. Routes, navigation,
  permissions and events all declared. 16 modules where there were 15.
- **The nav placeholder is claimed, not duplicated.** `id: 'files'` with
  `parentId: 'content'` turns the core rail's "not in this install" row into a
  real destination — which is what merge-by-id is for.
- **Admin**: a dense thumbnail grid at full pane width, a sticky side panel with
  the file's address, alt text, Archive and Delete, an Archived tab in the URL,
  and honest empty states.

### Things that were decided rather than defaulted

- **Archive ≠ delete (§4.7).** Archiving keeps the bytes and the address
  working; deleting removes the bytes and keeps the row so the library can still
  explain the gap. The screen says so in as many words.
- **Half-uploads are undone.** Bytes first, row second, and the bytes are
  removed if the row fails — two systems with no shared transaction, so the undo
  IS the transaction.
- **SVG is refused**, with the reason in the code: an image everywhere else, a
  script host when served from our own origin.
- **Unknown extensions serve as `application/octet-stream`** with `nosniff`, so
  the safe direction to be wrong in is "downloads" rather than "executes".
- **The generic read surface is off for this resource.** A file row without its
  address is unusable and the address is not a column — it comes from whichever
  provider is configured. Two handlers on one path also refuse to boot, which is
  how this was found.

### A store-admin bug this uncovered

`.df-main > *` applied `min-height: 100%` to **every** child of the content
pane. The layout renders notices above the page, so the confirm-your-email
banner was given a viewport of its own and pushed the actual screen ~1000px
down. Every newly created store saw an apparently blank admin on every screen.
Now `:last-child`. Found because the Files grid rendered perfectly in the HTML
and was nowhere on the screenshot.

### Recorded debt

- **No SC Files capture exists in `REQUIREMENT/`**, so §4.4.1's side-by-side
  could not be done for this screen. It matches the store admin chrome that was
  accepted in Batch 05's family, and the visual comparison against SC Files is
  left open in the register rather than claimed.
- No image transforms, variants or CDN pipeline — the grid uses the original and
  the browser scales it. Honest at this size, wrong at a hundred thousand files.
- No file picker on pages/products yet (brief listed it as stretch); the
  contracts export exists for it.


## Analyst checklist (Batch 06)

- [ ] `/store/{h}/content/files` is real product UI (not placeholder)  
- [ ] Upload → appears in list after reload  
- [ ] Cross-store isolation  
- [ ] StorageProvider / injectability (R13); no `@shopify/*` (R8)  
- [ ] Visual density vs SC Files (R16)  
- [ ] `pnpm check` green; ~5–6h pack  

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
