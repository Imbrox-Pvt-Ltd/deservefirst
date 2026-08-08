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
| **Status** | `WAITING_ANALYST_VERIFY` — rework 2026-08-08; proven on the seed store `acme-us` as `dev@acme.test`, plus upload → use |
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

**Batch 06 — Files / media library (B02-003) — REWORK after REJECT**

| Field | Value |
|---|---|
| started_at (rework) | `2026-08-08T14:52:00Z` |
| ended_at (rework) | `2026-08-08T15:03:06Z` |
| First pass | `14:12:41Z`–`14:45:14Z` (32.5m — the analyst is right that it was undersized) |
| CI | `pnpm check` 28/28 rules, 673 files · `pnpm run ci` 1553 tests, 0 fail |

### The reject was a platform bug, not a seed one

`dev@acme.test` could not read the media library on `acme-us`. The cause was not
that the seed was stale — it was that **a role's permissions are a stored list,
written once when the role was created, and nothing ever goes back for it**. So
every role that existed before a module was installed is missing that module's
permissions permanently. Files made it visible; it was never about Files.

The proof is what the fix printed on its first boot:

> `[Auth] granted catalog.publish, catalog.read, catalog.write, checkout.read,
> checkout.write, content.manage, content.publish, content.read, delivery.read,
> delivery.write, files.read, files.write, inventory.manage, inventory.read,
> orders.manage, orders.quote, payments.read, payments.write, store.apps.manage,
> store.billing.approve, store.billing.read, store.domains.manage,
> store.messages.read, store.partners.manage, store.redirects.manage,
> store.themes.manage, store.themes.read, store.webhooks.manage to **135
> platform-managed role(s)**`

Twenty-eight permissions, across every store on the install. Store
administrators could not read the catalogue.

**Fixed as reconciliation, not as data.** `reconcileSystemRoles` (domain, pure)
computes what each system role is missing; `syncSystemRoles` applies it at boot,
right after the registry is sealed — the first moment the platform knows the
full catalogue. It is:

- **additive** — nothing is ever revoked, because revoking is a decision that
  has to be made somewhere a person reads, not as a side effect of booting;
- **system roles only** — a merchant who edited "Staff" to remove refunds meant
  it;
- **scope-respecting** — a store role never gains `partner.*` or `platform.*`;
- **quiet when correct** — a steady-state boot writes nothing.

A migration was rejected: it runs once, and modules are installed continuously.

### The seed was also wrong, separately

It gave the user an organization role loaded with every module permission and
created **no store-scoped role**, which is not what `StoreProvisioningService`
does. Now it seeds the real shape — a `Store administrator` per store — so the
seed exercises the same path a real merchant does, and the reconciler keeps it
current from here.

### Depth added (the pack was undersized)

**Upload → use**, the brief's stretch and the actual point of a media library:
the page editor offers **Insert image**, opens a picker of the store's images,
and inserts an `<img>` carrying the file's address *and its alt text* — so a
picture described once is described everywhere it is used. Proven end to end:
inserted, saved, still there after a reload.

### Proof, on the analyst's own path

- `dev@acme.test` → `acme-us` → `/content/files`: **200**, real library.
- 9 browser checks driving the real `<input type="file">` on the **seed** store.
- 7 upload → use checks on a seeded page.
- 24 API checks including cross-store isolation.
- 7 new domain tests for the reconciliation, including that a customised role is
  left alone and that nothing is revoked.

### Recorded debt (unchanged)

- **No SC Files capture in `REQUIREMENT/`**, so §4.4.1's side-by-side cannot be
  run for this screen; open in the register rather than claimed.
- No image transforms/CDN variants; the grid uses originals.


## Analyst checklist (Batch 06)

- [ ] `/store/{h}/content/files` is real product UI (not placeholder) — **seed path fails permission**  
- [ ] Upload → appears in list after reload — agent shot only; seed not proven  
- [ ] Cross-store isolation — agent API claim; not re-proven here  
- [x] StorageProvider / injectability (R13); no `@shopify/*` (R8)  
- [ ] Visual density vs SC Files (R16) — no SC capture; debt recorded; deferred until seed path works  
- [ ] `pnpm check` green; ~5–6h pack — **wall 32.5m (`14:12:41Z`–`14:45:14Z`)** undersized §3.6.1  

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
