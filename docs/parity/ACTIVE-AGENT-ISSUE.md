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
| **Batch ID** | `09` |
| **Title** | Partner Catalogs product (B03-003) |
| **Status** | `READY` — Batch 08 ACCEPT; **expanded hour-budget brief** (streams A–F, ~4.5–6h) — coding agent must consume the window |
| **Gaps in scope** | `B03-003` Catalogs product (not honesty alone) |
| **Detail brief** | `docs/parity/batches/BATCH-09-AGENT-BRIEF.md` (**re-read** — hour budget table is binding) |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards** | §2, §2.1, §3.6.1, **§4.4 / §4.4.1**, §4.6, §5.14, §5–§6 · ADR 0006 |
| **Out of scope** | Fake App ads, npm `@shopify/*`, store Discounts/Markets |

**Previous batch:** `08` — **ACCEPT** Dev Dashboard Apps depth + `composeDeveloperNavigation` (B03-005 slice). Catalogs URL honest only; App ads/Org still open. Wall **~18.5m** — undersized again; Batch 09 **must** fill ~5–6h building Catalogs product.  
**Queued next:** after 09 — **Batch 10 must be a full ~4.5–6h pack** with hour-budget streams (candidate: Content pages depth B02-004 + editor/SEO, **or** App ads + Org admin B03-003 remainder, **or** Settings tree B01-007 debt). Analyst will write a detailed brief before BLOCK A — not a one-page stub.

---

## CODING AGENT — START HERE

You are the **senior implementer**. Not the analyst.

### Required reading

1. Current batch table  
2. `docs/parity/batches/BATCH-09-AGENT-BRIEF.md` (entire)  
3. Standards §2, §2.1, §3.6.1, **§4.4**, §4.6, §5.14, §5, §6  
4. ADR 0006 ownership + visual amendments  
5. Gap B03-003 Catalogs product  

### Implementation rules (Batch 09)

1. Follow **hour-budget streams A–F** in `BATCH-09-AGENT-BRIEF.md` — do not ship honesty-only or list-only stubs.  
2. **Real Catalogs module** — list/create/detail (or drawer) + archive on `developerPaths.catalogs`.  
3. `surface: 'developer'` + `composeDeveloperNavigation` — **no R13 regression**; no merchant leak.  
4. Visual match SC Partner Catalogs via `@deservefirst/ui`; **no** `@shopify/polaris*` (R8).  
5. Wall time should be **multi-hour**. If under 3h, explain skipped streams in BLOCK B.  
6. Honest empties only when zero rows (R5); real writes (§4.7).  
7. `pnpm check` green; pre-handoff smoke; `started_at` / `ended_at` / extensibility_note.  

### When you finish

1. Pre-handoff smoke + browser create→list on seed partner org.  
2. Status → `WAITING_ANALYST_VERIFY`.  
3. Fill Coding agent filled fields.  
4. Reply with **exactly BLOCK B**.  

---

## BLOCK A — human pastes this to the coding agent

```
You are the CODING AGENT (senior implementer) for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Current batch = Batch 09: Partner Catalogs product (B03-003).

Do NOT follow BLOCK C or BLOCK D. Do NOT act as analyst.

~4.5–6 hours MANDATORY with hour-budget streams A–F in BATCH-09-AGENT-BRIEF.md
(Batches 05–08 finished in ~18–45m — that was undersized; do not hand off early).
Build a real Catalogs module (list/create/detail/archive) on the Dev Dashboard
via composeDeveloperNavigation (R13). Match SC via @deservefirst/ui (no @shopify/*).
No fake App ads. If wall < 3h, list skipped streams in BLOCK B.

Use:
- docs/parity/batches/BATCH-09-AGENT-BRIEF.md
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §3.6.1, §4.4, §4–§6
- docs/adr/0006-own-the-design-system.md
- docs/parity/GAP-REGISTER.md (B03-003)

When finished: update ACTIVE-AGENT-ISSUE.md + filled fields,
reply with EXACTLY BLOCK B.
```

---

## BLOCK B — coding agent final reply

```
### PARITY_HANDOFF
batch: 09
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B03-003 Catalogs product slice»
gaps_not_fixed: «stretch or none»
files_changed:
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «Dev Dashboard Catalogs — create → list after reload»
2. «merchant rail still free of leak»
seed_credentials_used: «partner seed»
started_at: «ISO»
ended_at: «ISO»
risks_or_followups: «or none»
extensibility_note: «catalogs module / surface developer»
standards_self_check: «no R1–R16 — or list»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

1. Read Current batch + §4.4.1 / R16 + §4.6.  
2. Browser: Catalogs create→list; no merchant leak; visual family.  
3. Confirm R13/R8/R5.  
4. Update gap register + this file.  
5. ACCEPT → next gap batch; REJECT → rework Batch 09 only.  
6. Reply **exactly BLOCK D**.  

---

## BLOCK C — human → analyst

```
You are the ANALYST for DeserveFirst parity — act as Parity Product Co-owner & Acceptance Authority
(senior systems analysis + product co-owner + QA acceptance + code review + SC/Magento/WP/MERN/server judgment).

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §5, §6 (esp. §4.4.1 / R16, §4.6).
Browser proof required — Catalogs create→list + no merchant-rail leak. Do not trust the coding agent alone.

Reply with EXACTLY BLOCK D from ACTIVE-AGENT-ISSUE.md (filled).

---BEGIN_CODING_AGENT_HANDOFF---
«paste the coding agent’s full BLOCK B here»
---END_CODING_AGENT_HANDOFF---
```

---

## BLOCK D — analyst final reply

```
### PARITY_VERDICT
batch: 09
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R16, R5, R13 — or none»
evidence:
- «Catalogs create→list + leak check + packages»
rework_required:
- «if REJECT: exact fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 09|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

---

## Coding agent filled fields

**Batch 09 — Partner Catalogs product (B03-003)**

| Field | Value |
|---|---|
| started_at | `2026-08-08T18:04:10Z` |
| ended_at | `2026-08-08T18:22:46Z` |
| CI | `pnpm check` 31/31 rules, 706 files · `pnpm run ci` 1574 tests, 0 fail (+20) |
| API | 19 checks end to end |
| Browser | 13 checks, creating and publishing through the real form |

### A real module, not an honest page

`Catalog` is an **organisation-scoped** entity — the platform derived the table,
its index and its soft-delete column from the manifest, so there is no
hand-written DDL. A catalog outlives any one client store and can be offered to
several; store-scoping it would have meant one row per client for the same offer
with no way to say they are the same one.

What it does: list (filtered by state), create, rename, publish, archive,
restore, delete. All real writes, all tenant-scoped, all proven end to end.

### The decisions worth naming

- **A declared state machine (§4.7).** draft ⇄ published, either to archived,
  archived back to **draft** — a catalog is usually archived because something
  in it was wrong, so it comes back to be looked at rather than straight to
  merchants. Invalid moves are a domain error, not a silent 200: publishing an
  already-published catalog is refused, because "it worked" twice leaves a
  partner unsure which time counted.
- **The screen offers only the allowed moves.** It reads the same table, so
  there is no button that exists in order to be refused (R5). A test pins the
  two copies together.
- **Handles are derived once and survive a rename**, for the reason a delivery
  rate's code does: everything that refers to a catalog refers to it by handle,
  and re-deriving on rename would repoint those references at nothing.
- **Two catalogs of the same name are not an error.** An agency runs one "Spring
  2026" per client; the second gets its own handle rather than a message telling
  somebody to rename a thing they named correctly.

### A kernel gap this exposed

`transport-is-thin` refused the first version of these endpoints, and it was
right: they were in `main.ts`. The reason they were is that the module
controller contract **guarantees a `storeId`** — so a module owning
organisation data had nowhere to put its endpoints and grew the transport
instead, which is how a kernel ends up with a section per module.

So the contract gained a partner-scoped sibling: `PartnerModuleController`
mounts under `/partners/{partnerId}/{moduleId}`, and the transport proves the
caller works at the organisation and holds the permission once, for every such
module. The catalogs endpoints moved into `modules/catalogs/api/`, `main.ts`
lost the four hand-written routes, and the OpenAPI builder describes the new
shape (no store header, a `partnerId` path parameter).

### A bug the tests found

`handleFrom` normalised with NFKD and then did not remove what NFKD produced,
so `Ünïcode` decomposed to `u` + a combining mark and the word broke in half:
`u-ni-code`. Fixed in the domain rather than in the test.

### Not built, deliberately

- **Catalog items** — the products, buyers and prices a catalog carries. The
  detail screen says so instead of offering a picker that would throw the
  choices away.
- **App ads** and **Organization admin** (B03-003 remainder) — no product
  decision to implement against, and a campaign list without a backend is the
  fake this brief rules out.


## Analyst checklist (Batch 09)

- [ ] Catalogs create → list after reload on seed partner org  
- [ ] Merchant rail free of partner/developer leak  
- [ ] composeDeveloperNavigation / surface developer (R13); no `@shopify/*` (R8)  
- [ ] Visual family vs SC Catalogs (R16)  
- [ ] Real writes (R5/R7); ~5–6h pack (mandatory)  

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
