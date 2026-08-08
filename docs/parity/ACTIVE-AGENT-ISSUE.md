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
| **Analyst** | Senior systems analysis + product co-owner + QA acceptance + code-review lens + SC/Magento/WP/MERN/server product sense. Owns ACCEPT/REJECT, batch sizing, briefs. Browser proof required. Not a junior checklist runner. |
| **Coding agent** | Senior implementer. Ships architecture-fit code for the **current batch only**. Does not self-accept. Does not redesign the next batch. Does not browser-verify as analyst. |
| **Human** | Shuttle + SC login help. |

---

## Standing instructions (all roles)

Binding in `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` — especially §3.3–§3.9, §3.6.1, **§4.6–§4.8**, **§5.1–§5.18**, §6 **R1–R15**, §9.3, §9.7–§9.9:

1. **Batch size:** ~**5–6 hours** continuous coding-agent work in one coherent pack. Speed via larger packs — **not** by lowering §5–§6.
2. **Requirements:** every brief cites REQUIREMENT / ADR / contracts / gap IDs; agents re-read them before claiming done.
3. **Timing:** coding agent records `started_at` and `ended_at` (ISO) in BLOCK B + filled fields.
4. **Proof:** analyst browser-verifies; CI alone is never enough (R9). Include Enter/keyboard, empty≠failed, storefront when touched.
5. **Injectability everywhere (§4.6):** tier-A modules plug in without editing kernel/shells/closed lists; tier-B via safe slots/scopes. Closed core = **R13** on any surface.
6. **Domain + resources (§4.7 / R14–R15):** correct writes, Money, state machines; detail fields on the resource.
7. **Tenant isolation + module DoD (§5.13–§5.14)** when auth/QueryGuard or modules are in scope.
8. **Pre-handoff smoke (§9.8.1):** nav 200 + Enter on forms + check/isolation before BLOCK B.
9. **Instruction loop (§9.8.2):** after each verdict, upgrade standards/briefs if the brief caused the miss — without weakening security or the real goal.

## Current batch (source of truth)

| Field | Value |
|---|---|
| **Batch ID** | `04` |
| **Title** | Partner Dashboard distribution shell (Sales / Payouts / Themes / Settings) |
| **Status** | `WAITING_ANALYST_VERIFY` — implemented 2026-08-08; Partner nav now composes from `surface: 'partner'` manifest contributions |
| **Gaps in scope** | `B03-003` (distribution nav slice only) |
| **Detail brief** | `docs/parity/batches/BATCH-04-AGENT-BRIEF.md` — read **STOP — mid-batch correction** first |
| **Gap register** | `docs/parity/GAP-REGISTER.md` |
| **Standards (rule book)** | `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` — §2, §2.1, §3.6.1, **§4.6.1**, §5, §6 R13 |
| **Out of scope** | Catalogs / App ads / Organization admin (rest of B03-003), B03-005 app monitoring, B02-003 Files, B01-009 security gate, Dev Dashboard stores (Batch 03 accepted), `@shopify/*` packages |

**Analyst note (2026-08-08):** Closed `partnerNavigation()` hardcoding Sales/Themes/Payouts is **R13**. Store already has `composeNavigation` + manifests; Partner must get `composePartnerNavigation` + contributions. If coding agent hands off a closed list → **REJECT** even if pages 200.

**Previous batch:** `03` — **ACCEPT** (2026-08-08). Gaps B03-002 (Stores slice + Partner org cross-link), B03-004 fixed.

---

## CODING AGENT — START HERE

You are the **senior implementer**. You are **not** the analyst / product co-owner.

### What this file is (do not get confused)

- **Current batch** table above = what you must fix.
- **Detail brief** = how to fix it properly (product IA + rejection bar included).
- **BLOCK B** = the **only** shape of your final reply to the human.
- **BLOCK A** = what the human pasted to wake you up (same instructions as this section).
- **BLOCK C / BLOCK D** = for the analyst and human shuttle. **Do not execute BLOCK C or D. Do not verify like an analyst. Do not rewrite the next batch.**

### Required reading order

1. This **Current batch** table  
2. `docs/parity/batches/BATCH-04-AGENT-BRIEF.md` (**entire** brief — product intent + nav order)  
3. `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2, §2.1, §3.6.1, §4, §5, §6 (incl. §4.6 / R13)  
4. Matching rows in `docs/parity/GAP-REGISTER.md` for in-scope gap IDs only  
5. `docs/parity/URL-MAP-LIVE.md` for SC path evidence  
6. `REQUIREMENT/platform_architecture_core_auth.md` §8.4.8 + ADR 0001 D9 + ADR 0006  
7. `packages/contracts` `partnerPaths`  

### Implementation rules (Batch 04)

1. Read brief **STOP — mid-batch correction**. Closed `partnerNavigation` feature lists are **R13 — do not hand off**.  
2. Implement **`composePartnerNavigation` + manifest/API contributions** (surface `partner`), parallel to store `composeNavigation`. `PartnerShell` takes `contributed` like `AdminShell`.  
3. Wire **Sales / Payouts / Themes / Settings / Apps** as real App Router destinations via contributions + `partnerPaths` — not by pasting rows into a closed core array.  
4. Label Sales → `…/partner_leads`. Keep DF `payouts` spelling. Themes = partner listing, not store theme editor.  
5. Honest empty OK — **no fake submit/pay/publish** (R5 / R12).  
6. Extensibility proof: next first-party module adds a Partner rail item via manifest **without** editing PartnerShell / closed lists (state how in BLOCK B).  
7. No hardcoded hosts/org ids/brand. No `@shopify/*`.  
8. Fitness: destinations 200 **and** composition not a closed feature list.  
9. Pre-handoff smoke §9.8.1. `pnpm check` green. **started_at** / **ended_at** / **extensibility_note**.  
10. Do not start Batch 05. Do not reopen Batch 03.  

### When you finish

1. Run **pre-handoff smoke** (standards §9.8.1): every new/changed rail/nav/settings control → **200**; `pnpm check` green. If smoke fails, fix first — do not hand off.  
2. Set **Status** in Current batch table to `WAITING_ANALYST_VERIFY`.  
3. Fill [Coding agent filled fields](#coding-agent-filled-fields) below — include **started_at**, **ended_at**, and an **extensibility** note.  
4. Reply to the human with **exactly BLOCK B** (filled, including times). Paste the full block in chat (empty handoff wastes a round). No long essay outside BLOCK B.  

---

## BLOCK A — human pastes this to the coding agent

> Human: copy everything inside the fence below into the coding-agent chat. Or run `pnpm parity:a`.

```
You are the CODING AGENT (senior implementer) for DeserveFirst parity.

Open and follow ONLY the section "CODING AGENT — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Also open that file's "Current batch" table — that is your scope (Batch 04).

Do NOT follow BLOCK C or BLOCK D in that file (those are for the analyst/human).
Do NOT act as the browser analyst or product co-owner. Do NOT start the next batch.

Implement the batch using:
- docs/parity/batches/BATCH-04-AGENT-BRIEF.md (read Product intent + Required design fully)
- docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §3.6.1, §4–§6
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
batch: 04
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: «e.g. B03-003 distribution slice»
gaps_not_fixed: «none or list — e.g. Catalogs / App ads / Organization admin»
files_changed:
- «path»
- «path»
tests_run:
- «command → result»
browser_verify_steps:
1. «exact URL and expected result»
2. «exact URL and expected result»
3. «exact URL and expected result»
seed_credentials_used: «e.g. partner seed — or N/A»
started_at: «ISO datetime when you began implementation»
ended_at: «ISO datetime when you finished BLOCK B»
risks_or_followups: «or none»
extensibility_note: «how a later module/app can extend this without rewriting core — or N/A with reason»
standards_self_check: «no R1–R13 knowingly violated — or list concerns»
### END_PARITY_HANDOFF
```

---

## ANALYST — START HERE

You are the **Parity Product Co-owner & Acceptance Authority** (shuttle label: Analyst).  
You do **not** implement features — you verify, accept/reject, and advance the issue file with senior product judgment.

1. Read Current batch + standards §2, §5–§6 (incl. §4.6 extensibility, R13).  
2. Run **browser** steps from the embedded BLOCK B **and** [Analyst checklist](#analyst-checklist) — do not accept on CI alone.  
3. Judge like a product co-owner: IA order, honest empties, no fake affordances, SC muscle memory vs intentional DF differences (e.g. `payouts` vs SC `payments`).  
4. Check extensibility: later module/app can plug in without rewriting the core just shipped.  
5. Update `GAP-REGISTER.md` and this file.  
6. ACCEPT → prepare **next** batch as a ~5–6h coherent pack (standards §3.6.1, §9.7); cite REQUIREMENT/ADR; refresh BLOCK A. Prefer WP Files (B02-003) or remaining Partner depth only when product priority is clear.  
7. REJECT → keep batch; put clear rework in BLOCK D. Never “accept for now.” Rework scope = reject codes only.  
8. Run instruction-quality loop (§9.8.2): if the brief caused the delay, upgrade brief/standards/checklist before the next START.  
9. Reply to human with **exactly BLOCK D**.  

---

## BLOCK C — human pastes this to the analyst

> Human: run `pnpm parity:c`, then put the coding agent’s BLOCK B in the middle.

```
You are the ANALYST for DeserveFirst parity — act as Parity Product Co-owner & Acceptance Authority
(senior systems analysis + product co-owner + QA acceptance + code review + SC/Magento/WP/MERN/server judgment).

Open and follow ONLY the section "ANALYST — START HERE" in:
docs/parity/ACTIVE-AGENT-ISSUE.md

Obey docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2, §2.1, §5, §6.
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
batch: 04
verdict: «ACCEPT|REJECT»
gaps_accepted: «list or none»
gaps_rejected: «list or none»
reject_codes: «e.g. R1, R9 — or none»
evidence:
- «what you verified in browser / tests»
rework_required:
- «if REJECT: exact required fix; if ACCEPT: none»
next_action_for_coding_agent: «IDLE|REWORK batch 04|START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md»
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
```

If REJECT or START next batch: human pastes BLOCK D to the coding agent, then pastes **BLOCK A** again from the (possibly updated) issue file.

---

## Coding agent filled fields

**Batch 04 — Partner Dashboard distribution shell (B03-003 distribution slice)**

| Field | Value |
|---|---|
| started_at | `2026-08-08T08:39:03Z` |
| ended_at | `2026-08-08T09:12:31Z` |
| Gaps claimed fixed | `B03-003` distribution slice only (Sales / Themes / Payouts / Settings) |
| Gaps left open | `B03-003` remainder: Catalogs, App ads, Organization admin |
| CI | `pnpm check` 29/29 rules, 653 files · `pnpm run ci` 1517 tests, 0 fail |

### The R13 correction, and what it changed

The first cut of this batch put the feature rows in a `partnerNavigation()`
helper in `packages/ui`. The mid-flight correction is right that this is the
same closed list one package further down, so it was refactored before handoff:

- `NavigationDeclaration` gained `surface?: 'store' | 'partner'` — the section
  id `primary` names a different rail in each shell, and leaving that to be
  inferred is how an agency's payouts end up in a merchant's menu.
- New first-party module **`distribution`** declares Sales / Themes / Payouts as
  `surface: 'partner'` navigation + routes + permissions. It is registered like
  any module; the API reports **15 modules** where it reported 14.
- `composePartnerNavigation` merges skeleton and contributions by id, orders the
  whole rail by declared `position`, and filters by grant.
- `PartnerShell` holds **no destinations**. The layout reads
  `/platform/navigation`, filters to the partner surface, and passes the entries
  and the server-issued grants down.

### One deviation from the brief, stated plainly

The brief lists **Apps** and **Team** among the entries that should arrive as
contributions. They are in the skeleton instead. Auth owns both, so auth was the
place to declare them — but `route-coherence` requires a manifest that declares
*any* route to declare a listing route for every resource it exposes, and auth's
User / Store / BusinessEntity / Partner resources are opened through the Entity
Toolkit rather than declared routes. Contributing them from auth therefore meant
either four invented `ListScreen` routes or weakening that rule; both are worse
than leaving two account entries in the skeleton. Neither is closed to
extension — the composer merges by id, and a test pins that a module claiming
`apps` takes the entry over rather than duplicating it. Happy to be overruled;
the fix would be a second first-party module owning the partner-account surface.

### Falsified, not assumed

`partner-nav-destinations` was reintroduced-bug tested three ways, each producing
the intended failure and no other:

1. dropped `surface: 'partner'` from the module manifest → *"no manifest
   contributes partner navigation"*
2. added `sales` back to the core skeleton → *"'sales' is hardcoded into the
   partner skeleton"*
3. pointed the Themes contribution at `referralHistory` → *"advertises
   /partners/__id__/referral_history … which no page serves"*

### Also fixed on the way past

`allStorePermissions()` decided who may hold a permission by testing the key for
a `partner.` / `platform.` prefix. `referrals.read` and `finance.read` are
partner permissions that are not named after the partner, so the moment a module
declared them every store owner would have been granted both. Replaced at all
three call sites with `isStoreGrantable()`, which reads the declared
`categories` — the field that was already the authority.



| Field | Value |
|---|---|
| Status | _(empty — coding agent fills)_ |
| Gaps claimed fixed | |
| Files changed | |
| Tests run | |
| Browser verify steps | |
| started_at | |
| ended_at | |
| extensibility | |
| Risks | |
| Date | |

---

## Analyst checklist (Batch 04)

- [ ] **R13:** Partner nav is **composed** (contributions / manifests), not a closed `partnerNavigation` feature list — REJECT if still hardcoded Sales/Themes/Payouts in core  
- [ ] Proof a new first-party module can add a Partner rail item without editing PartnerShell / closed lists  
- [ ] Partner nav includes Overview, Stores→Dev, Sales, Apps, Themes, Payouts (+ Team for owner)  
- [ ] Sales / Themes / Payouts / Settings → correct `partnerPaths` URLs, **200**, honest (no fake submit)  
- [ ] Themes is partner listing, not store theme editor  
- [ ] Stores still → Dev Dashboard; Partner org cross-link still `/partners/{id}`  
- [ ] Cited tests / `pnpm check` green  
- [ ] No R1–R13  

## Analyst filled fields (Batch 03 — accepted after rework)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | Rework: `partnerPaths.root` → `/partners/{id}`. Browser: Dev Dashboard “Partner organization” → `/partners/{org}` Overview 200 (not 404); Overview still “Acme US — asked for limited access”; Partner Stores → `/dashboard/{org}/stores`; tabs Dev / Client transfer (`?store_type=client_transfer`) / Collaborations select + honest empties; bare `/{orgId}` still 404; `pnpm check` green incl. `dev-dashboard-owns-stores`. |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 04** |
| Date | 2026-08-08 |

## Analyst filled fields (Batch 02 — accepted)

| Field | Value |
|---|---|
| Verdict | **ACCEPT** |
| Evidence | After rebuild/restart: composed nav menus→`/content/menus`, blog-posts→`/content/articles`. Content children expand; Menus/Blog posts `aria-current` on canonical URLs; Menus click lands on `/content/menus` with no redirect hop. 308s from `/blogs`/`/navigation` (incl. suffix). Files honesty OK. `pnpm check` green. `canonicalNavPath` guard in composeNavigation. |
| Rework | none |
| Next batch prepared in this file? | **yes — Batch 03** |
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
