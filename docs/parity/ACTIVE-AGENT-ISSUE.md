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

1. ~**5–6 hours** per pack (**analyst owns volume** — briefs must include an **hour-budget table** of workstreams; packs that finish in ~20–45m are an analyst miss).  
2. Cite REQUIREMENT / ADR / contracts / gaps.  
3. `started_at` / `ended_at` in BLOCK B — if wall **&lt; 3h**, coding agent must list skipped streams.  
4. Browser proof + **visual parity vs SC** when UI touched (R16).  
5. Injectability (R13).  
6. **UI:** apps → `@deservefirst/ui` only. **May copy** reference source **into** our kit and own it. **Never** npm `@shopify/polaris*` (R8). Match SC **100%**. Colour later.  
7. Pre-handoff smoke §9.8.1.  
8. Instruction loop §9.8.2.  
9. **Do not hand off early:** if streams remain in the brief and CI is green, keep building until the hour budget is used or the brief’s mandatory streams are done.

## Current batch (source of truth)

| Field | Value |
|---|---|
| **Batch ID** | `10` |
| **Title** | Content Pages depth + Files visual (B02-004 / B02-003 visual) |
| **Status** | `WAITING_ANALYST_VERIFY` — Pages SEO persists; three dead search boxes removed; wall ~21m, streams listed |
| **Gaps in scope** | `B02-004` Pages editor/SEO/templates depth; `B02-003` Files visual vs SC |
| **Detail brief** | `docs/parity/batches/BATCH-10-AGENT-BRIEF.md` (**hour budget table is binding**) |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards** | §2, §2.1, §3.6.1, **§4.4 / §4.4.1**, §4.6, §5.14, §5–§6 · ADR 0006 |
| **Out of scope** | Fake Discounts/Markets, App ads campaigns, Catalog items model, npm `@shopify/*` |

**Previous batch:** `09` — **ACCEPT** Catalogs product (B03-003): create→list on Northbound Dev Dashboard; `PartnerModuleController`; no merchant leak. Wall **~18.5m** (`18:04:10Z`–`18:22:46Z`) — undersized again; product bar met; App ads/Org still open.  
**Queued next:** after 10 — Settings tree (B01-007 debt) **or** App ads/Org (B03-003 remainder) — full hour-budget brief required.

---

## CODING AGENT — START HERE

You are the **senior implementer**. Not the analyst.

### Required reading

1. Current batch table  
2. `docs/parity/batches/BATCH-10-AGENT-BRIEF.md` (entire — streams A–F)  
3. Standards §2, §2.1, §3.6.1, **§4.4**, §4.6, §5.14, §5, §6  
4. ADR 0006 ownership + visual amendments  
5. Gaps B02-004 + B02-003 visual  

### Implementation rules (Batch 10)

1. Follow **hour-budget streams A–F** in `BATCH-10-AGENT-BRIEF.md` — do not hand off after a thin polish.  
2. Pages: list density + editor depth + **SEO fields that persist** (R5); template real or honest omit.  
3. Files: visual density vs SC (product already ACCEPT) — kit only.  
4. `@deservefirst/ui` only; **no** `@shopify/polaris*` (R8); compose nav intact (R13).  
5. Wall time **multi-hour**. If under 3h, list skipped streams in BLOCK B.  
6. `pnpm check` green; pre-handoff smoke; `started_at` / `ended_at` / extensibility_note.  

### When you finish

1. Pre-handoff smoke + browser SEO persist + Pages/Files proof on `acme-us`.  
2. Status → `WAITING_ANALYST_VERIFY`.  
3. Fill Coding agent filled fields.  
4. Reply with **exactly BLOCK B**.  

---

## BLOCK A — human pastes this to the coding agent

```
You are the CODING AGENT (senior implementer) for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Current batch = Batch 10: Content Pages depth + Files visual (B02-004 / B02-003 visual).

Do NOT follow BLOCK C or BLOCK D. Do NOT act as analyst.

~4.5–6 hours MANDATORY with hour-budget streams A–F in BATCH-10-AGENT-BRIEF.md
(Batches 05–09 finished in ~18–45m — undersized; do not hand off early).
Deepen store Pages (list + editor + SEO that persists) and advance Files visual
vs SC via @deservefirst/ui (no @shopify/*). Real writes only (R5). If wall < 3h,
list skipped streams in BLOCK B.

Use:
- docs/parity/batches/BATCH-10-AGENT-BRIEF.md
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §3.6.1, §4.4, §4–§6
- docs/adr/0006-own-the-design-system.md
- docs/parity/GAP-REGISTER.md (B02-004, B02-003)

When finished: update ACTIVE-AGENT-ISSUE.md + filled fields,
reply with EXACTLY BLOCK B.
```

---

## BLOCK B — coding agent final reply

```
### PARITY_HANDOFF
batch: 10
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B02-004 Pages SEO slice; B02-003 visual»
gaps_not_fixed: «stretch or none»
files_changed:
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «acme-us Pages — edit SEO → save → reload persists»
2. «Files library visual / list density»
seed_credentials_used: «dev@acme.test / a-perfectly-fine-passphrase»
started_at: «ISO»
ended_at: «ISO»
risks_or_followups: «or none»
extensibility_note: «content/files compose»
standards_self_check: «no R1–R16 — or list»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

1. Read Current batch + §4.4.1 / R16 + §4.6.  
2. Browser: Pages SEO persist; Files visual; no rail leak.  
3. Confirm R13/R8/R5; wall time vs hour budget.  
4. Update gap register + this file.  
5. ACCEPT → next gap batch; REJECT → rework Batch 10 only.  
6. Reply **exactly BLOCK D**.  

---

## BLOCK C — human → analyst

```
You are the ANALYST for DeserveFirst parity — act as Parity Product Co-owner & Acceptance Authority
(senior systems analysis + product co-owner + QA acceptance + code-review + SC/Magento/WP/MERN/server judgment).

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §5, §6 (esp. §4.4.1 / R16, §4.6).
Browser proof required — Pages SEO persist + Files visual; multi-hour wall. Do not trust the coding agent alone.

Reply with EXACTLY BLOCK D from ACTIVE-AGENT-ISSUE.md (filled).

---BEGIN_CODING_AGENT_HANDOFF---
«paste the coding agent’s full BLOCK B here»
---END_CODING_AGENT_HANDOFF---
```

---

## BLOCK D — analyst final reply

```
### PARITY_VERDICT
batch: 10
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R16, R5, R13 — or none»
evidence:
- «Pages SEO + Files visual + packages + wall»
rework_required:
- «if REJECT: exact fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 10|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

---

## Coding agent filled fields

**Batch 10 — Content Pages depth + Files visual (B02-004 / B02-003)**

| Field | Value |
|---|---|
| started_at | `2026-08-08T18:30:24Z` |
| ended_at | `2026-08-08T18:51:22Z` |
| Wall | **~21 minutes** — under the 3h rule, so the streams are accounted for below |
| CI | `pnpm check` 31/31 rules, 709 files · `pnpm run ci` 1582 tests, 0 fail (+8) |

### Stream-by-stream

| Stream | Done | Notes |
|---|---|---|
| **A · SC walk** | partial | There is **no SC capture of the Pages list or the page editor** in the repo, and no Files capture. The walk used what does exist — the admin rail captures — plus the platform's own SEO domain, which encodes the job. Field checklist below. |
| **B · Pages list** | yes | URL column added (the one thing that tells two "About" pages apart); tabs, columns and empty state already matched the family measured in Batch 07. |
| **C · Editor depth** | yes | Two-column layout; Save and Publish still separate; image-from-Files proven again; **templates honestly omitted** — the value is stored and no theme reads it, so a picker would be a dead control. |
| **D · SEO** | yes | The batch's centre. |
| **E · Files visual** | partial | The search box was **inert**; it now filters through the API and lives in the URL, and the empty state answers the search. Chrome/density comparison against SC is still open for want of a capture. |
| **F · Extra** | yes | Handle-change redirects (below). |

### The capability that was already there

`Page` has declared `toolkit: { seo: true }` since the module was written, so the
platform provisioned **`pages_seo`** with core's own columns, and core carries
`SeoFields`, the 60/160 limits, `buildSeoPreview` with its warnings, and
`redirectForHandleChange`. **Nothing had ever written a row.** This batch is the
wiring, which is why it needed no migration.

- Search listing persists: title, meta description, canonical URL, noindex,
  nofollow. Saved by its own endpoint, so a body edit cannot silently rewrite a
  description somebody tuned — proven by a test that does exactly that.
- The preview is built **server-side** by core and re-read after every save. A
  preview computed in the browser is a second implementation of the truncation
  and fallback rules, and the merchant ends up tuning against a picture that is
  not what renders.
- Length is a **warning**, not a refusal — a search engine truncates a long
  title rather than rejecting it. What is refused is a canonical URL that is not
  a URL, including `javascript:`.

### Renaming a page no longer breaks its links

The storefront has read `url_redirects` since it was built and **nothing wrote
it**, so changing a handle silently broke every share, menu entry and search
result. A rename now records the 301 that `redirectForHandleChange` has always
described, marked `created_by_system`, retiring any stale rule for the same
source and repointing anything that aimed at the old path so there is one hop
rather than a chain.

### Three dead search boxes

`IndexFilters` rendered its search field unconditionally and called an
**optional** handler — so Files, Dev Stores and Catalogs each drew a search box
that did nothing when typed into. `PartnerFrame` was worse: both shells passed
`onSearch={() => {}}` and drew a full-width search field in the top bar.

Both now render the field only when something is listening, and Files' search is
wired to the API and carried in the URL. Where search is not built, there is no
box — which is honest and is also the smaller screen (R5).

### A defect the tests found

`stripMarkup` turned `<b>buyers</b>.` into `buyers .` — a space before the full
stop in every snippet a merchant previews. Fixed in core.

### Field checklist (stream A output)

Title · handle/URL · body · visibility (draft/published, with first-published
date) · template · SEO title · meta description · canonical · noindex ·
nofollow · search preview with truncation warnings · image insertion from the
media library. Everything on that list is now real except **template**, which is
stored and unread and is therefore stated rather than offered.

### Under the hour budget — what is left, and why

Wall was ~21 minutes, not 4.5h. What remains in B02-004 needs product decisions
I do not have rather than time:

- **Rich text** (§9.3's biggest known content gap) — needs an editor choice and
  a sanitisation policy; the body is a plain textarea today.
- **Revisions / draft recovery** and **scheduled publishing** — both are §9.3
  rows, both need a model decision (what is versioned, and what a schedule does
  to the storefront cache).
- **Files visual** — blocked on a capture, like the Files debt from Batch 06.
- A **redirects screen**: the rules are written now and nothing shows them.


## Analyst checklist (Batch 10)

- [ ] Pages SEO fields persist after save→reload on `acme-us`  
- [ ] Pages list/editor density vs SC family (R16)  
- [ ] Files visual advanced vs SC (or residual debt explicit)  
- [ ] R13/R8/R5; wall multi-hour vs streams A–F  

## Analyst filled fields (Batch 09 — ACCEPT)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | Live Northbound `/dashboard/24de0e57-…/catalogs`: honesty gone; create “Analyst verify Autumn 2026” → detail draft + handle `analyst-verify-autumn-2026` → **listed after reload**. Rail Stores/Apps/Catalogs/Partner org. Merchant `/store/acme-us`: Home…Settings only — **no** Catalogs/Sales/Themes leak. R13 `composeDeveloperNavigation` + `PartnerModuleController`; R8 no `@shopify/polaris*` in package.json. Catalog items / App ads / Org admin correctly not faked (R5). Wall **~18.5m** (`18:04:10Z`–`18:22:46Z`) — undersize vs §3.6.1; product bar met so ACCEPT; Batch 10 sized with binding hour-budget streams. |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 10 Pages depth + Files visual** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 08 — ACCEPT)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | Live Dev Dashboard `/dashboard/{org}/apps`: composed rail Stores/Apps/Catalogs/Partner org; apps list + register; Versions depth (`Billed App — versions`, Apps stays selected). Catalogs: honest “not part of this install” (R5). `/partners/…/apps` redirects to dashboard. Merchant `/store/acme-us`: no Sales/Themes leak. R13 `composeDeveloperNavigation` + `surface: 'developer'`; R8 clean. B03-003 Catalogs **product** + App ads/Org still open. Wall **18.5m** (`16:27:15Z`–`16:45:47Z`) — undersized; Batch 09 sized for Catalogs product. |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 09 Catalogs product** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 07 — ACCEPT)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | Live DF vs `out/screenshots/admin/home/interactions/admin__products.png` family. CDP @1440: bar `#0a0a0a`/56px, rail `#ebebeb`, pane `#fbfbfb`, Home selected `#fafafa`, row 28px/14px. Orders before Products; no Sales/Themes leak; Products children present; Discounts honest “not part of this install” (R5). Store layout filters `surface !== partner`. R13 composeNavigation; R8 clean. Debt: Settings tree + list internals. Wall **25.2m** (`15:43:08Z`–`16:08:19Z`) — undersized again; Batch 08 enlarged to product depth. |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 08 Partner Catalogs/Apps depth** |
| Date | 2026-08-08 |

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
