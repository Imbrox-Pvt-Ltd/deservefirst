# Parity test protocol & acceptance standards

**Status:** draft for human review — add missing elements at the bottom.  
**Audience:** systems analyst (browser parity), coding agents (implementation), human reviewer (accept / reject).  
**Product intent:** Shopify-shaped platform operations + WordPress-grade content flexibility. Merchants never touch the database; all mutation goes through our APIs. Theme and app developers who know SC should recognise URLs, objects, webhooks, and extension points.

This file is the **working contract** for parity work. If a change conflicts with this document, stop and escalate — do not “just ship.”

---

## 0. Always-on references (read before acting)

Every session that tests or implements must treat these as law, in this order when they conflict:

| Priority | Document | Use for |
|---|---|---|
| 1 | This file | Test protocol, accept / reject bar, how we work (§2.1) |
| 2 | `docs/parity/ACTIVE-AGENT-ISSUE.md` | **Current batch only** — shuttle prompts BLOCK A–D; coding agent vs analyst sections |
| 3 | `docs/parity/GAP-REGISTER.md` + `docs/parity/URL-MAP-LIVE.md` | Gap IDs, live URL diffs |
| 4 | `REQUIREMENT/platform_architecture_core_auth.md` | Kernel, auth, tenancy, hooks, URL hosts |
| 5 | `REQUIREMENT/module_author_guide.md` | Module golden path (**stack notes in that file may be stale** — ADRs win on stack) |
| 6 | `PLAN/01-reference-url-and-screen-map.md` | Target screens & URL map (SC snapshot) |
| 7 | `PLAN/03-master-build-plan.md` | Phase order, non-goals, exit criteria |
| 8 | `docs/adr/*.md` | Binding decisions (Fastify, MySQL interim, own UI kit, commerce depth, auth hosts) |
| 9 | `packages/contracts` URL / resource / capability types | What the platform actually declares |
| 10 | Fitness suite (`pnpm check` / `pnpm ci`) | Non-negotiable merge gate |

**Stack truth (do not follow stale Nest / Polaris / GraphQL-first text in old guides):**

- API: Fastify modular monolith (`apps/api`)
- Admin: Next.js App Router (`apps/web`)
- UI: `@deservefirst/ui` only — **no `@shopify/*` packages** (ADR 0006)
- DB target: Postgres + RLS; interim MySQL + QueryGuard (ADR 0002) — no external tenants on interim
- Competitor names in shipped code / UI / public docs: **forbidden** (use SC / MP / WTO aliases)

When unsure whether something is “standard,” check the table above and the fitness rules before inventing a local exception.

---

## 1. Mission of this testing track

1. Walk **SC Partner** and **SC Store admin** (and relevant public/auth surfaces) in a real browser.
2. Walk **DeserveFirst** Partner, Store admin, auth, storefront, and platform/operator surfaces in a real browser.
3. Compare **URL structure, navigation, redirects, validation, security, and object coverage** — not marketing copy.
4. Produce honest gap notes for coding agents: what is missing, wrong, fake, or unsafe.
5. Fix gaps in **batches**. After a batch, **re-verify in the browser** before opening the next batch.
6. Prefer **better than SC** where we can without violating architecture; otherwise **match SC behaviour** for developer familiarity. Never claim parity without evidence.

**WordPress wedge (do not lose this):** content-rich blogging/CMS depth and typed hooks/filters-style extensibility, without giving merchants DB access or plugin-hell maintenance. Content flexibility must still go through APIs, manifests, and declared extension points.

---

## 2. Roles & escalation

| Role | Responsibility |
|---|---|
| Analyst (this track) | Drive browsers, record gaps, reject weak fixes, write agent-ready notes, ACCEPT/REJECT batches |
| Coding agent | Implement only the in-scope gaps in `ACTIVE-AGENT-ISSUE.md`; reply as BLOCK B only |
| Human (you) | Shuttle BLOCK A → coding agent, BLOCK C → analyst, BLOCK D → coding agent; help on Shopify login when asked |

**If the analyst is stuck on Shopify auth, MFA, CAPTCHA, org picker, or any loop:** stop after two failed attempts, describe the exact screen and URL, and wait for human navigation. Do not invent credentials or bypasses.

**If a coding agent delivers a patch-quality change:** reject it. Do not “accept for now.” Reopen with the rejection reason from §6.

### 2.1 How we work (shuttle protocol) — binding

We do **not** rely on two agents talking to each other. The human copies fixed blocks from `docs/parity/ACTIVE-AGENT-ISSUE.md`.

| Step | Who | What |
|---|---|---|
| 1 | Human → Coding agent | Paste **BLOCK A** |
| 2 | Coding agent | Implements current batch only; updates issue file; replies **BLOCK B** only |
| 3 | Human → Analyst | Paste **BLOCK C** with the agent’s **BLOCK B** in the middle |
| 4 | Analyst | Browser-verifies; ACCEPT/REJECT; updates gap register + issue file; replies **BLOCK D** only |
| 5 | Human → Coding agent | Paste **BLOCK D**; if rework or next batch, also paste **BLOCK A** again |

**Rules for every agent reading the issue file:**

1. Open `ACTIVE-AGENT-ISSUE.md` and follow **only your role section** (`CODING AGENT — START HERE` or `ANALYST — START HERE`).  
2. Coding agents **ignore BLOCK C and BLOCK D** (analyst/human).  
3. Analysts **do not re-implement the batch** unless verifying; they accept/reject and advance the issue.  
4. One batch at a time. No next batch until analyst ACCEPT.  
5. Final chat replies must be the BLOCK B / BLOCK D templates — so the human can copy-paste without editing.  
6. “Done” means browser proof + standards §5, not green CI alone (§6 R9).

North star: **same URLs and flows as SC from login onward**, WordPress-grade content through APIs, no Shopify-licensed packages, no patch fixes.

---

## 3. Testing protocol — what we will do

### 3.1 Environment checklist (before any walkthrough)

- [ ] DeserveFirst API and web running locally (or agreed hosts); seed user known
- [ ] Storefront reachable with styles/assets loading (not unstyled HTML)
- [ ] `pnpm check` / relevant fitness baseline known green or documented red
- [ ] Shopify Partner + at least one development / client store accessible (human helps login)
- [ ] Screenshot / note folder agreed (prefer `out/parity/` or session work log)

### 3.2 Surfaces in scope

**Shopify (SC) — walk thoroughly**

1. Identity / accounts (login, lookup, 2FA if present, logout)
2. Store admin shell (nav, store switcher, search, account menu)
3. Core objects: Home, Orders, Products, Customers, Content (blogs/pages/menus/files as present), Online Store / Themes, Settings tree
4. Apps: install / permissions / uninstall surfaces the merchant sees
5. Partner dashboard: orgs, apps, stores, transfers / client access as available
6. Developers surface if reachable: app creation, scopes, webhooks, Functions entry points
7. Public storefront behaviours that themes rely on (cart, account links, blog URLs) when comparing Liquid/theme parity

**DeserveFirst — same walk, same order where URLs exist**

1. Auth chain (`/lookup`, signup, login, verify, reset, 2FA, store-select, partner attach)
2. Store admin under `/store/{handle}/…`
3. Partner under `/partners/…`
4. Platform / operator under `/platform/…` (API + UI)
5. Storefront theme routes (collections, products, blogs, cart, checkout, account)
6. Dev mailbox / local-only tools only as support for auth verification — not product parity

### 3.3 Per-screen checklist (mandatory)

For each SC screen / flow, record:

| Field | Required |
|---|---|
| SC URL (path + important query params) | Yes |
| DF URL (or **MISSING**) | Yes |
| Redirect / auth gate behaviour | Yes |
| Validation rules (client + server) | Yes if forms |
| Permissions / scope behaviour | Yes if gated |
| Empty / loading / error / success states | Yes |
| Bulk actions / import / export if SC has them | Yes |
| Extensibility touchpoints (app blocks, webhooks, theme settings) | When relevant |
| Security notes (PII, CSRF, open redirects, IDOR, capability URLs) | Always scan |
| Verdict | `PARITY` / `PARTIAL` / `MISSING` / `BETTER` / `WRONG` / `LICENCE-RISK` |
| Evidence | Screenshot or short repro steps |

### 3.4 URL structure rules for notes

- Prefer **same path shape as SC** under our hosts (`admin.*`, `partners.*`, `accounts.*`, `api.*` per ADR 0005 / spec §8.4).
- Flag every mismatch: segment names, pluralisation, query keys (`savedViewId`, `query`, `order`, `selectedColumns`, etc.), modal-as-route vs query dialog, missing deep links.
- Sensitive values must never appear in query strings (fitness already enforces; still verify in browser).
- Document intentional differences only with a reason tied to an ADR or this file — not convenience.

### 3.5 Security & validation pass (every batch)

At minimum, verify and note:

- Unauthenticated access redirects correctly; no silent 200 on private pages
- Cross-store access denied (store A session cannot read store B)
- Partner vs merchant vs operator gates
- App OAuth: redirect URI allowlist, state/PKCE, scope consent accuracy
- Forms: empty submit, oversize, wrong types, double submit, Enter-to-save
- Webhooks / capability URLs: guessability, cache headers, PII exposure vs restricted scopes
- No Shopify-licensed packages or assets in the response / bundle

### 3.6 Batch workflow

```
Walk N screens → write gap batch → human/agent implement → review vs §5–§6
→ browser re-verify that batch → only then open next batch
```

Do **not** start the next major surface (e.g. Partner) while Store list/detail gaps from the current batch are still open or only “patched.”

Suggested first batches (adjust after first login):

1. Auth + redirects + first-store / no-store
2. Admin shell + Home + URL list-state conventions
3. Products / Collections (list, create, detail, archive)
4. Content: pages, blogs, menus, metaobjects (WordPress wedge)
5. Customers / Companies / Segments
6. Orders / Requests / Checkout path
7. Themes / Online Store
8. Settings tree
9. Apps + OAuth + webhooks
10. Partner dashboard
11. Licensing sweep (dependencies, theme globals, copy, icons)

### 3.7 Deliverables from the analyst

1. **Gap register** (append-only), preferably `docs/parity/GAP-REGISTER.md` once this protocol is approved
2. **Batch briefs** for agents: scope, files likely touched, acceptance tests, explicit non-goals
3. **Reject log** when agent work fails §6 (so the same mistake is not resubmitted)
4. Updates to this file when you add missing standards

---

## 4. Solid engineering standards (implementation)

These apply to every line written for parity work.

### 4.1 Architecture

- Layer law: `api → application → domain` only; no domain I/O; no cross-module imports except `contracts/`
- If it is not in the module **manifest**, the platform must not load it
- Extend via **events, hooks, webhooks, UI slots, providers** — never by editing another module’s internals
- Merchants / themes / apps: **API only** — no direct DB, no ad-hoc SQL endpoints, no “temporary” admin SQL
- Tenant isolation is mandatory; never weaken QueryGuard / RLS for convenience

### 4.2 Design for change (manageable later)

- Configuration and behaviour in manifests, settings schema, branding tokens, feature flags — **not** string literals scattered in UI
- One abstraction for a repeated pattern (list delete, archive, bulk, import) — not twelve one-off copies
- Versioned events and dated API versions for anything apps depend on
- Migrations: expand → migrate → contract; no silent destructive schema edits
- Naming and URLs stable enough that theme/app ports do not thrash

### 4.3 Code quality bar (20+ years)

- Correct domain model first; UI is a projection
- Explicit errors and honest empty states — never fake success
- Tests that would fail if the bug returned (prefer behaviour / e2e on money and auth paths)
- No dead controls, placeholder buttons that 404, or “working” UI that discards data
- Performance-conscious: no unbounded lists, no N+1 introduced casually, cache invalidation declared when caching
- Accessibility: controls named for screen readers; forms submittable with keyboard
- Comments explain **why**, not what; file headers per §33.2

### 4.4 Licensing & brand

- **Rejected:** `@shopify/polaris`, `@shopify/polaris-tokens`, `@shopify/polaris-icons`, App Bridge, or any Shopify field-of-use licensed package
- **Rejected:** copying Polaris source while “rewriting”
- **Rejected:** competitor product names in shipped code, comments, UI, public docs
- Theme compatibility may need a **decided** global / alias strategy that does not violate licence or fitness — escalate; do not sneak the name in
- Trade-dress (pixel-identical admin) remains a counsel question — functional IA/URL parity is the engineering target

### 4.5 Verification before calling done

A change is not done when CI is green. It is done when:

1. Fitness / targeted tests pass for the touched area  
2. The **browser path** that motivated the fix works end-to-end  
3. Adjacent regressions checked (e.g. fix delete does not break archive)  
4. No new inert UI or hardcoded brand / host / tenant values  

---

## 5. Acceptance rules

A deliverable is **ACCEPTED** only if all of the following hold:

1. **Solves the stated gap** from the batch brief, not a neighbouring symptom  
2. **Fits the architecture** (layers, manifests, contracts, entitlements, tenant rules)  
3. **Is manageurable later** — config/manifest/API driven; a second entity can reuse the same mechanism without copy-paste  
4. **No Shopify-licensed dependency** introduced or reintroduced  
5. **URL / redirect behaviour** matches the agreed SC-aligned map, or a documented intentional difference with ADR/this-file reference  
6. **Validation** exists on the server (client-only validation is insufficient)  
7. **Security** unchanged or improved: no open redirect, no cross-tenant leak, no widened PII without scope review  
8. **Proof:** browser repro or automated test that exercises the real path  
9. **`pnpm check` / relevant CI** green for the change set  
10. **Honesty:** README / gap register updated if behaviour is still partial — no false “parity” claims  

Content / blogging work is accepted only if it also preserves the WordPress wedge: rich content operations through platform APIs and declared hooks — not by exposing DB or filesystem escapes to merchants.

---

## 6. Rejection rules (automatic)

Reject immediately — do not merge, do not “follow up later” inside the same PR — if any of these appear:

| Code | Rejection |
|---|---|
| R1 | **Patch / bandaid** — silences an error, catches-all, or UI hide without fixing the cause |
| R2 | **Hardcoded** host, store id, tenant id, brand string, competitor name, secret, or one-off URL that belongs in config/manifest/contracts |
| R3 | **Copy-paste entity special-case** where Entity Toolkit / resource declaration / shared action should own it |
| R4 | **Layer or module boundary break** (ui → domain, module A imports module B internals) |
| R5 | **Fake affordance** — button, nav item, or bulk action that does nothing, half-works, or 404s |
| R6 | **Client-only validation** or trust of query/body without server checks |
| R7 | **Weakens isolation or auth** “temporarily” |
| R8 | **Reintroduces Shopify-licensed packages** or Polaris source patterns under a new name without owning the design |
| R9 | **Green CI, red product** — tests pass while the browser path still fails |
| R10 | **Unmanageable later** — magic numbers, undocumented side channels, env-specific forks, “just for demo” branches left in main |
| R11 | **Scope creep disguised as fix** — rewrites unrelated systems without batch approval |
| R12 | **Parity theatre** — matches SC labels/URLs but not behaviour, permissions, or data integrity |

When rejecting, write: rejection code, file/path, what a proper fix must look like, and which standard (§4 / reference doc) was violated.

---

## 7. Agent brief template (use for every batch)

Day-to-day work uses `docs/parity/ACTIVE-AGENT-ISSUE.md` (BLOCK A–D). When opening a **new** batch, the analyst also keeps a detail brief under `docs/parity/batches/` and points the issue file at it.

```markdown
## Batch ID
## Surfaces / URLs in scope
## Gaps (from register)
## Non-goals (explicit)
## Implementation constraints
- Follow PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2.1, §4–§6
- Follow ADRs + module layer law
- No Shopify packages; no competitor names in shipped code
## Proof required
- [ ] Browser steps …
- [ ] Tests …
## Done when
- Acceptance §5 all true; none of §6
```

---

## 8. Analyst session script (short)

**When verifying a coding-agent handoff:** follow §2.1 and BLOCK C/D in `ACTIVE-AGENT-ISSUE.md`.

**When discovering new gaps (SC vs DF walk):**

1. Confirm this file still matches product intent (human amendments below).  
2. Open DF; smoke Home + one create/save with Enter.  
3. Ask human for SC login if needed; stop if stuck in a loop.  
4. Walk current batch screens with §3.3 checklist.  
5. Write gap register rows + one agent batch brief.  
6. Put the next work into `ACTIVE-AGENT-ISSUE.md` (do not expand scope mid-batch).  
7. After coding agent BLOCK B: browser re-verify; ACCEPT/REJECT via BLOCK D only then advance.  

---

## 9. Human amendments (add missing elements here)

> Edit this section freely. Analyst and agents must treat additions as binding on the next session.

### 9.1 Extra surfaces you want in scope

- <!-- e.g. Checkout Extensibility, Hydrogen, POS, Shop App, Markets, Shopify Flow -->

### 9.2 Must-match URL list (if tighter than PLAN/01)

- <!-- paste absolute paths -->

### 9.3 WordPress capabilities that are non-negotiable for v1

- <!-- e.g. custom post types analog, taxonomies, revisions, roles for editors, hook names map -->

### 9.4 Legal / licensing constraints beyond ADR 0006

- <!-- counsel notes, brand, trade dress -->

### 9.5 Environments & accounts

- <!-- SC partner email owner, which store handle, DF seed overrides -->

### 9.6 Other rejection rules you want added

- <!-- -->

---

## 10. Approval

| | Name / date |
|---|---|
| Protocol accepted by human | |
| First batch authorised | |

Until §10 is filled, this document is the proposed contract — still safe to amend in §9.)
