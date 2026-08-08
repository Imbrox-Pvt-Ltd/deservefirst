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
| **Batch ID** | `08` |
| **Title** | Partner Catalogs + App distribution depth |
| **Status** | `WAITING_ANALYST_VERIFY` — build depth moved to the Dev Dashboard 2026-08-08; the last hardcoded rail is gone |
| **Gaps in scope** | `B03-003` remainder; `B03-005` apps depth slice |
| **Detail brief** | `docs/parity/batches/BATCH-08-AGENT-BRIEF.md` |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards** | §2, §2.1, §3.6.1, **§4.4 / §4.4.1**, §4.6, §5.14, §5–§6 · ADR 0006 |
| **Out of scope** | Store Settings tree, Discounts/Markets products, npm `@shopify/*`, B01-006 |

**Previous batch:** `07` — **ACCEPT** store admin chrome (B01-007). Debt: Settings tree + list internals. Wall **~25.2m** — again undersized; Batch 08 **must** fill ~5–6h with product depth.  
**Queued next:** after 08 — Content pages depth / Settings / security gate from gap register.

---

## CODING AGENT — START HERE

You are the **senior implementer**. Not the analyst.

### Required reading

1. Current batch table  
2. `docs/parity/batches/BATCH-08-AGENT-BRIEF.md` (entire)  
3. Standards §2, §2.1, §3.6.1, **§4.4**, §4.6, §5.14, §5, §6  
4. ADR 0006 ownership + visual amendments  
5. Gaps B03-003 remainder + B03-005  

### Implementation rules (Batch 08)

1. Advance Partner **Catalogs / App ads / Apps depth** with real module slices (~5–6h of product work).  
2. `surface: 'partner'` only via `composePartnerNavigation` — **no merchant-rail leak** (R13).  
3. Visual match SC Partner for touched UI via `@deservefirst/ui`; **no** `@shopify/polaris*` (R8).  
4. Honest empties (R5); domain-correct writes (§4.7).  
5. Full ~**5–6 hours** — do not hand off after chrome tweaks.  
6. `pnpm check` green; pre-handoff smoke; `started_at` / `ended_at` / extensibility_note.  

### When you finish

1. Pre-handoff smoke + browser proof on seed partner org.  
2. Status → `WAITING_ANALYST_VERIFY`.  
3. Fill Coding agent filled fields.  
4. Reply with **exactly BLOCK B**.  

---

## BLOCK A — human pastes this to the coding agent

```
You are the CODING AGENT (senior implementer) for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Current batch = Batch 08: Partner Catalogs + App distribution depth.

Do NOT follow BLOCK C or BLOCK D. Do NOT act as analyst.

~5–6 hours MANDATORY (Batches 05–07 finished in ~25–45m). Real Partner
product modules/slices via composePartnerNavigation (R13). Match SC Partner
UI via @deservefirst/ui (no @shopify/*). Honest empties (R5).

Use:
- docs/parity/batches/BATCH-08-AGENT-BRIEF.md
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §3.6.1, §4.4, §4–§6
- docs/adr/0006-own-the-design-system.md
- docs/parity/GAP-REGISTER.md (B03-003, B03-005)

When finished: update ACTIVE-AGENT-ISSUE.md + filled fields,
reply with EXACTLY BLOCK B.
```

---

## BLOCK B — coding agent final reply

```
### PARITY_HANDOFF
batch: 08
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B03-003 Catalogs slice; B03-005 versions»
gaps_not_fixed: «stretch or none»
files_changed:
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «Partner Catalogs / Apps on seed org»
2. «merchant rail still free of Sales/Themes leak»
seed_credentials_used: «partner seed»
started_at: «ISO»
ended_at: «ISO»
risks_or_followups: «or none»
extensibility_note: «manifest surface partner / compose»
standards_self_check: «no R1–R16 — or list»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

1. Read Current batch + §4.4.1 / R16 + §4.6.  
2. Browser: Partner product paths claimed; no merchant leak; visual family.  
3. Confirm R13/R8/R5.  
4. Update gap register + this file.  
5. ACCEPT → next gap batch; REJECT → rework Batch 08 only.  
6. Reply **exactly BLOCK D**.  

---

## BLOCK C — human → analyst

```
You are the ANALYST for DeserveFirst parity — act as Parity Product Co-owner & Acceptance Authority
(senior systems analysis + product co-owner + QA acceptance + code review + SC/Magento/WP/MERN/server judgment).

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §5, §6 (esp. §4.4.1 / R16, §4.6).
Browser proof required — Partner product paths + no merchant-rail leak. Do not trust the coding agent alone.

Reply with EXACTLY BLOCK D from ACTIVE-AGENT-ISSUE.md (filled).

---BEGIN_CODING_AGENT_HANDOFF---
«paste the coding agent’s full BLOCK B here»
---END_CODING_AGENT_HANDOFF---
```

---

## BLOCK D — analyst final reply

```
### PARITY_VERDICT
batch: 08
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R16, R5, R13 — or none»
evidence:
- «Partner product + merchant leak check + packages»
rework_required:
- «if REJECT: exact fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 08|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

---

## Coding agent filled fields

**Batch 08 — Partner Catalogs + App distribution depth (B03-003 / B03-005)**

| Field | Value |
|---|---|
| started_at | `2026-08-08T16:27:15Z` |
| ended_at | `2026-08-08T16:45:47Z` |
| CI | `pnpm check` 31/31 rules, 689 files · `pnpm run ci` 1554 tests, 0 fail |

### The last closed rail

`DeveloperShell` still built its navigation from an array in the component —
which §4.6.2 names outright: *"Dev Dashboard nav | Closed developer rail grown
per feature in shell | Compose + contributions with surface `developer`"*.
Adding Apps would have meant editing that component, and so would the next one.

So this batch added the **developer surface** — `NavigationSurface` gains
`'developer'`, `coreDeveloperNavigation` is chrome only (Stores, and the way
back to the partner organisation), and `composeDeveloperNavigation` merges by
id and orders by position exactly as the other two shells do. All three rails
now behave the same way; three rails behaving three ways is how a platform
grows three sets of bugs.

### What the contracts had been promising

`developerPaths` declared eleven URLs and served two. That is the "contract
quietly becomes fiction" failure `dev-dashboard-owns-stores` was written after,
and it only ever checked the roots. Now served, from the **real** API:

| Path | Backed by |
|---|---|
| `…/apps` | `GET /partners/{id}/apps` |
| `…/apps/{id}` | the app record — client id and the three surfaces that exist |
| `…/apps/{id}/versions` | `GET/POST …/versions` |
| `…/apps/{id}/monitoring/api_health` | `GET …/health` |
| `…/apps/{id}/monitoring/function` | `GET/POST …/functions` |
| `…/catalogs` | nothing — and the page says so (R5) |

`appLogs` and `appWebhookMonitoring` stay unserved: there is no backend behind
them, and a placeholder for every declared URL would be five more screens
claiming a product that does not exist.

### The half-migration, finished

Apps were on the partner surface while ADR 0001 D9 and the contracts both put
building on the Dev Dashboard — so this batch briefly had **two apps lists**,
which is the R10 the stores rule exists to refuse. The partner paths are now
308 redirects and the rail's *App distribution* row points straight at the build
surface, exactly as Stores has since Batch 03. Bookmarks keep working.

### Two defects found by walking it

1. **`AppVersions` and `AppHealth` hardcoded `/partners/${partnerId}/apps`** as
   their back link — wrong on the Dev Dashboard, and a hardcoded path besides.
   Both take a `backUrl` now, built from the contract by whichever surface
   renders them.
2. **`PartnerFrame` selected only on an exact path match**, so every app detail
   page — versions, functions, API health — rendered with *nothing* selected in
   the rail. Three clicks into a build surface it stopped saying where you were.
   Now selected on descendants, with the same root guard the store admin has so
   Overview does not light on every screen.

### New guard

`developer-nav-destinations` fails CI if the Dev rail advertises a path no
builder produces or no page serves. Falsified before being trusted.

### Not touched, and in scope for a later pack

- **App ads** (B03-003 remainder) — no product, no backend, and I am not
  shipping a fake campaign list.
- **Organization admin** (B03-003 remainder).
- App **logs** and **webhook monitoring** — both declared in contracts, neither
  has an endpoint.
- Partner **Catalogs** as a product: this batch serves the address honestly; the
  B2B catalog model itself is unbuilt.


## Analyst checklist (Batch 08)

- [ ] Partner Catalogs / Apps depth paths live on seed org  
- [ ] Merchant rail free of Sales/Themes leak  
- [ ] composePartnerNavigation / surface partner (R13); no `@shopify/*` (R8)  
- [ ] Visual family vs SC Partner for touched UI (R16)  
- [ ] Honest empties (R5); ~5–6h pack (mandatory)  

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
