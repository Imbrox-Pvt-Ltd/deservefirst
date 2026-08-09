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

Shuttle labels stay short (`Analyst` / `Coding agent`) so BLOCK A–D stay copy-pasteable. **Behaviour behind those labels is senior, not junior checklist work.**

| Shuttle label | Real profile (how to act) | Responsibility |
|---|---|---|
| **Analyst** | **Parity Product Co-owner & Acceptance Authority** — senior systems analysis + product ownership + 15y-style QA judgment + code review lens + SC Partner/Admin/Dev Dashboard expertise + Magento/WP/MERN/server product sense | Own product truth: walk SC + DF in browser, size ~5–6h batches, write REQUIREMENT/ADR-cited briefs, reject R1–R16 without “accept for now,” advance gap register only on browser proof. Owns **functional/URL/IA parity and 100% visual match via `@deservefirst/ui`** (ADR 0006 amendment 2026-08-08) — never via `@shopify/*`. |
| **Coding agent** | **Senior implementer** under acceptance authority — platform engineer who ships architecture-fit code | Implement **only** the current batch in `ACTIVE-AGENT-ISSUE.md`; proper fixes not patches; record timing + extensibility; reply **BLOCK B** only. Does not self-accept, does not redesign the next batch, does not act as analyst. |
| **Human** | Shuttle + SC login helper | Paste BLOCK A → coding agent, BLOCK C → analyst, BLOCK D → coding agent; help on Shopify login when asked |

**Analyst mindset (binding):** Think like a product co-owner who has shipped multi-vendor commerce platforms — not like a scripted QA. Prefer rejecting closed-core, fake affordances, half-migrations, SC-label theatre, and **sparse UI that does not match SC chrome** (R16). Prefer accepting honest incomplete surfaces with clear seams over fake “Submit” that writes nowhere. **Always apply §4.6 universal injectability** and **§4.4 visual parity via `@deservefirst/ui`**.

**If the analyst is stuck on Shopify auth, MFA, CAPTCHA, org picker, or any loop:** stop after two failed attempts, describe the exact screen and URL, and wait for human navigation. Do not invent credentials or bypasses.

**If a coding agent delivers a patch-quality change:** reject it. Do not “accept for now.” Reopen with the rejection reason from §6.

### 2.1 How we work (shuttle protocol) — binding

Agents still do **not** talk to each other directly. Preferred path is **file handoff + orchestrator**; manual paste remains valid.

**Unattended:** `pnpm parity:loop --max-loops 2` (raise later). Track `docs/parity/STATUS.md` and `docs/parity/handoff/BLOCK-{B,D}.md`. Requires `CURSOR_API_KEY`.

| Step | Who | What |
|---|---|---|
| 1 | Human / loop → Coding agent | **BLOCK A** (paste or `parity:loop`) |
| 2 | Coding agent | Implements current batch; writes **BLOCK B** to `docs/parity/handoff/BLOCK-B.md` + chat |
| 3 | Human / loop → Analyst | **BLOCK C** with BLOCK B, or analyst reads `handoff/BLOCK-B.md` |
| 4 | Analyst | Browser-verifies; ACCEPT/REJECT; updates gap register + issue file; writes **BLOCK D** to `handoff/BLOCK-D.md` + chat |
| 5 | Human / loop → Coding agent | **BLOCK D** on REJECT; next **BLOCK A** on ACCEPT |

**Rules for every agent reading the issue file:**

1. Open `ACTIVE-AGENT-ISSUE.md` and follow **only your role section** (`CODING AGENT — START HERE` or `ANALYST — START HERE`).  
2. Coding agents **ignore BLOCK C and BLOCK D** (analyst/human) unless the loop injects a REJECT **BLOCK D** for rework.  
3. Analysts **do not re-implement the batch** unless verifying; they accept/reject and advance the issue.  
4. One batch at a time. No next batch until analyst ACCEPT.  
5. Final replies must be BLOCK B / BLOCK D **and** written to `docs/parity/handoff/`.  
6. “Done” means browser proof + standards §5, not green CI alone (§6 R9).

North star: **same URLs, flows, and visual chrome as SC** from login onward (matched with `@deservefirst/ui`, never Shopify kits), WordPress-grade content through APIs, no Shopify-licensed packages, no patch fixes.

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
| Empty / loading / error / success states | Yes — and **distinguish** “no records” vs “query/load failed” (§3.3.1) |
| Keyboard / Enter path | Yes if forms — Enter submits create without data loss; edit handles Enter without wiping fields; primary actions keyboard-reachable |
| Bulk actions / import / export if SC has them | Yes |
| Extensibility touchpoints (app blocks, webhooks, theme settings) | When relevant |
| Resource / field coverage (detail screens) | Yes if detail — every displayed field declared on the API resource; PII behind scope (§5.15) |
| Visual / styling parity (ADR 0006 amd. 2026-08-08) | Yes when UI in scope — side-by-side with SC: layout, density, chrome, typography, spacing, control size; built only with `@deservefirst/ui` |
| Security notes (PII, CSRF, open redirects, IDOR, capability URLs) | Always scan |
| Verdict | `PARITY` / `PARTIAL` / `MISSING` / `BETTER` / `WRONG` / `LICENCE-RISK` |
| Evidence | Screenshot or short repro steps |

#### 3.3.1 Empty honesty vs broken query (binding)

- A list that always shows “no items” because the **query is wrong, unscoped, or failing silently** is **not** an honest empty state — it is **R9 / R12** (and often R1 if errors are swallowed).
- UI and tests must distinguish:
  - **Empty:** query succeeded; zero records (honest empty copy OK).
  - **Failed:** query/error path; show error / retry — never identical chrome to empty.
- Honest **product placeholders** (“not part of this install”) are allowed (R5 satisfied). A **200 + empty grid** that hides a broken backend is not.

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

#### 3.6.1 Batch sizing (binding — from human 2026-08-08)

- Target **one coding-agent session of ~5–6 continuous hours** of real implementation per batch (not micro-batches of 30–60 minutes unless REJECT rework is tiny).
- Analyst prepares the next batch to **cover as much coherent surface as fits that window** so development velocity stays high — related gaps in one brief, one contracts/URL story, one browser proof set.
- **Analyst owns pack volume:** if a coding agent finishes a “READY” batch in well under ~3 hours with quality ACCEPT, that is usually an **undersized brief** (instruction failure), not a win. Next pack must be enlarged with coherent related gaps — do not keep shipping 30–60 minute slices while claiming 5–6h discipline.
- **Brief format (binding):** every READY brief includes an **hour-budget table** (named streams + ~hours + deliverables totaling ~4.5–6h) plus domain/API/UI detail — not a one-page stub. Packs that historically closed in ~20–45m must not be repeated.
- **Coding agent:** do not pad with fake work. Consume the brief’s streams before handoff. If you finish early, say so in BLOCK B (`ended_at` + honest wall time), list **skipped streams**, and list **adjacent in-scope candidates** you did *not* touch — so the analyst can open a continuation pack immediately. Do not expand past explicit non-goals without approval (R11). Wall **&lt; 3h** with incomplete streams is an undersize signal for the next brief (and may be REJECT if the product bar is also unmet).
- **Never trade speed for the bar:** §5 and §6 stay strict. Larger batch ≠ looser accept. If scope cannot finish cleanly in ~6h, cut **non-goals** explicitly rather than shipping half-migrations (R10) or dead controls (R5).
- Every batch brief must cite the **REQUIREMENT / ADR / contracts** rows that justify the work — agents and analyst re-read those before claiming done.
- Coding agents record **`started_at` / `ended_at`** (ISO local or UTC) in BLOCK B and in Coding agent filled fields so the human/analyst can measure real wall time.

Suggested first batches (adjust after first login; later batches should be 5–6h-sized coherent packs):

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

### 3.8 Storefront / public surface acceptance (binding)

Admin parity alone is insufficient. Any batch that **touches** storefront, theme, Liquid, cart, collections, blogs public URLs, or storefront assets must meet this section before ACCEPT. Batches that do **not** touch storefront may skip browser storefront proof, but must not break it (regression smoke if theme/host config changed).

| Check | Required |
|---|---|
| Storefront loads **with styles** on the local origin (not unstyled HTML / wrong asset host) | Yes when storefront in scope |
| Collections (`/collections/{handle}` or DF equivalent) show products when data exists — not a silent empty grid from a missing scope/query | Yes |
| Cart: add → quantity update → checkout path functional in browser (not API-green alone) | Yes when cart/checkout touched |
| Liquid / theme filters used by the reference theme exist; output XSS-safe (e.g. `| json` and script-breaking payloads) | Yes when theme/Liquid touched |
| Scheduling / visibility (`isVisible` or equivalent) — scheduled content must **not** appear before its time | Yes when content scheduling touched |
| Customer account public URLs (`/account`, login, register) — either work or honest documented gap (not silent wrong 200) | When walking storefront |
| Drop / smoke audit (`pnpm smoke:browser` or current equivalent) green when batch claims storefront done | Yes |
| Intentional missing public routes documented in gap register | Yes |

Analyst must not ACCEPT a storefront-touching batch on CI alone if the theme was never opened in a browser in that session (§6 R9).

### 3.9 Admin shell + module nav contribution (binding)

When a batch touches admin shell, navigation composition, module manifests, or `/platform/navigation` (or successor):

1. Platform navigation endpoint that the store layout calls **must exist and return contributions** — a layout that fetches nav that no controller serves is **R9/R10**.  
2. **Proof:** enable or fixture a first-party module with `navigation` in its manifest → its rail entry appears **without** editing `AdminShell.tsx` / closed core lists (§4.6).  
3. Same proof standard applies to Partner / Dev compose surfaces when those batches run.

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

- Correct domain model first; UI is a projection (§4.7)
- Explicit errors and honest empty states — never fake success (§3.3.1)
- Tests that would fail if the bug returned (prefer behaviour / e2e on money and auth paths)
- No dead controls, placeholder buttons that 404, or “working” UI that discards data
- **Performance gate (binding):** structural perf fitness in `pnpm check` / `pnpm ci` is a **merge gate**, not advisory — no list endpoint without pagination, no tenant-unscoped query, no casual N+1, no unbounded bundle growth past fitness thresholds (§30.7 / module guide CI list)
- Accessibility: controls named for screen readers; forms submittable with keyboard (**Enter** path required — §3.3)
- Comments explain **why**, not what; file headers per §33.2

### 4.4 Licensing & brand + design-system + visual parity (ADR 0006)

- **Rejected (R8):** depending on or importing npm `@shopify/polaris`, `@shopify/polaris-tokens`, `@shopify/polaris-icons`, App Bridge, or other Shopify field-of-use UI packages — including thin re-exports that still resolve to those packages.
- **Allowed (product owner 2026-08-08):** copy reference UI **source** (components, tokens, icons) **into** `@deservefirst/ui` so DeserveFirst **owns** and maintains it; then match SC 100% by editing our owned source. No remaining `@shopify/*` UI imports in apps or kit.
- **Rejected:** competitor product names in shipped code, comments, UI, public docs; public marketing of the kit as “Polaris.”
- **Migration gate (binding):** any batch that **adds or modifies UI** must use `@deservefirst/ui` only at the app layer. **No new** `@shopify/*` package usages. Existing package imports in **touched** files must be migrated to `@deservefirst/ui` in that batch **or** marked with a dated `TODO(ADR0006)` — silent new package debt is **R8**.
- **Visual parity target (binding):** match SC styling **100%** for surfaces in batch scope using our owned kit — layout, spacing, type scale, chrome, density, controls. Extend or vendor-into `@deservefirst/ui` as needed.
- **Brand colour differentiation:** deferred; product owner will later shift tokens/colours.
- Trade dress / counsel: product owner owns legal risk; engineering never ships Shopify UI **packages**.

#### 4.4.1 Visual acceptance (how analyst judges)

For each screen in the batch with an SC counterpart:

1. Open SC and DF side-by-side (or screenshots from the same walk).  
2. Compare: shell chrome, nav structure/density, page header, primary actions, table/list treatment, empty states, form density.  
3. **ACCEPT** only if a senior product eye would call them the same product family at a glance **or** gaps are listed as explicit visual debt with a follow-up batch (not silent).  
4. **REJECT R16** if the batch claimed UI done but DF is clearly a sparse/different shell while SC is dense/polished — “URLs match” is not enough.  
5. **REJECT R8** if the look was achieved by adding/keeping `@shopify/*` package imports — copying into owned `@deservefirst/ui` source is the allowed path.

### 4.5 Verification before calling done

A change is not done when CI is green. It is done when:

1. Fitness / targeted tests pass for the touched area (incl. structural perf)  
2. The **browser path** that motivated the fix works end-to-end (incl. Enter on forms; storefront if touched)  
2b. **Visual parity (§4.4.1)** for touched UI vs SC counterpart — or explicit visual debt listed  
3. Adjacent regressions checked (e.g. fix delete does not break archive)  
4. No new inert UI or hardcoded brand / host / tenant values  
5. **Extensibility check (§4.6)** passes for the touched core path  
6. **Domain correctness (§4.7)** holds for touched writes / money / state  
7. **Migration safety (§4.8)** if schema changed  

### 4.6 Extensibility / injectability (binding — universal)

**This is not optional and not limited to Partner nav.** It applies to **every** place the platform grows: admin rails, Partner, Dev Dashboard, settings, detail slots, auth providers, payments, search, storage, email, jobs, webhooks, dashboards, commands, and any future surface.

**North star:** install or enable a module/app → capabilities appear through the **registry / manifest / provider / slot** model. The next feature must **not** require editing kernel shells, closed lists in `packages/ui`, or another module’s internals.

Future capabilities arrive as **apps, plugins, or modules** — not by forking kernel code each time.

#### 4.6.1 Trust tiers (who may inject what)

| Tier | Who | Allowed power | Injection path |
|---|---|---|---|
| **A · First-party platform modules** (our team only) | Partner/platform modules, internal plugins | **Full:** manifests, routes, permissions, events, jobs, webhooks, search, **nav on any surface**, settings into shared groups, **migrations / new tables / columns** via module schema, domain services | Declare in `MODULE_CONTRACT` / manifest → Runtime discovers → registries compose. **Zero** edits to `AdminShell` / `PartnerShell` / `DeveloperShell` / closed core arrays for each new module. |
| **B · Store apps / merchant extensions** | External or limited apps | **Bounded (WordPress-grade sections, Magento/SC-safe):** Admin/Storefront API, OAuth scopes, webhooks, Functions, **declared UI slots / app blocks**, metafields/metaobjects, theme app extensions | Slots + scopes + sandboxed tier (§31.3). **Not** arbitrary core file edits; **not** raw injection into kernel DB tables. |
| **Kernel / compose layer** | Platform only | Tiny compose APIs, placeholders, permission filters, provider interfaces | Merges contributions; almost never gains one-off feature rows |

Tier A is powerful **on purpose** (our team builds the platform). Tier B is flexible **inside safety bounds** so merchants get WP-like section control without WordPress-style in-process plugin hell.

#### 4.6.2 Where injectability is mandatory (non-exhaustive — same rule everywhere it applies)

| Surface / concern | Closed-core anti-pattern (REJECT R13) | Required shape (ACCEPT) |
|---|---|---|
| **Store admin nav** | New menu row hardcoded only in `coreNavigation` / AdminShell | `composeNavigation` + manifest `navigation` (already the model — do not regress) |
| **Partner nav** | Closed `partnerNavigation()` listing Sales/Themes/Payouts/… | `composePartnerNavigation` (name flexible) + contributions with surface `partner` |
| **Dev Dashboard nav** | Closed developer rail grown per feature in shell | Compose + contributions with surface `developer` |
| **Settings** | New settings page forked in core per module | Schema-driven settings contributed into **shared groups** (§31.9) |
| **Detail / index UI** | Editing Product/Order screen code to add a card | Declared **UI slots**; modules/apps fill slots |
| **Auth** | One social login baked into auth core | Provider interface; SSO modules plug in |
| **Payments / tax / shipping / email / storage / search** | One PSP/carrier/CDN hardcoded in kernel | Adapter / provider registry |
| **Jobs, webhooks, events, commands, dashboards** | Switch statements in core per module | Manifest registries compose |
| **Permissions** | Parallel ad-hoc strings in UI only | Declared permissions; gate from catalogue |
| **Storefront / theme** | Core theme fork per merchant feature | Theme + app blocks / sections within platform rules |
| **Any new admin surface** | “Just hardcode it in the shell for now” | Compose/contribute first; honest empty OK |

If a batch touches a surface in this table (or an analogous one), the coding agent **must** leave or use the compose/contribute path. “We’ll make it injectable later” is **not** acceptance.

#### 4.6.3 Analyst / coding-agent tests (every batch)

Before ACCEPT, both roles answer **yes**:

1. Can a **new first-party module** (tier A) add the next related capability by shipping its own module package/manifest — **without** editing the kernel shell or a closed feature list just shipped?  
2. If tier B is relevant: can a store app extend **only** via declared slots/scopes/metafields — without core edits?  
3. Is incomplete behaviour **honest** (R5) rather than a fake control with no backend (R12)?  
4. BLOCK B `extensibility_note` names the **seam** (manifest key, provider interface, slot id, registry).

**Reject examples (R13):** closed Partner/Dev nav helpers; “modules don’t apply to partners”; settings page only in core; auth with hardcoded Google-only; payments with a single PSP import in kernel; any “temporary” hardcoded menu/slot that forces the next module to PR core.

**Prefer:** manifests, providers, hooks/filters-style events, UI slots, entitlement gates, OAuth/app scopes — over editing another module’s internals.

### 4.7 Domain correctness (binding)

URL/IA parity is worthless if writes lie. Work-log class failures (archive that deletes, cart that cannot add, “store does not exist,” order UI missing stored fields) are **rejectable** even when URLs match.

| Rule | Required |
|---|---|
| Business rules live in the **domain layer** (not only API Zod/UI) | Yes — with a test that fails if the rule regresses |
| Aggregate writes are **atomic** | Partial writes (e.g. membership without role) are bugs, not warnings |
| State machines are **complete** | Every valid transition declared; invalid transitions refuse with a domain error — not silent 200 |
| **Money** uses the platform `Money` value object (bigint-safe) — never raw `number` for currency | Fitness/convention enforced; new `number` money is **R14** |
| Soft delete ≠ archive ≠ hard delete | Deleted recoverable per product rules; archived reaches Archived views; actions must not silently swap behaviours (**R1** if archive deletes) |
| Detail UI ↔ resource declaration | Every field shown is on the resource; missing declared fields that exist in storage are **R15**; PII fields scope-gated |

Analyst REJECT when browser shows success but data/state is wrong — cite **R9** and/or **R14/R15**.

### 4.8 Migration safety (binding)

Any batch that includes a schema change:

1. **Expand → migrate → contract** (ADR 0001 / module guide) — no rename/drop in the same step as add.  
2. Expand phase is **additive-only**.  
3. Migration verified on a **populated** database (seed or realistic fixture), not only empty schema.  
4. Rolling-deploy safe: old code can run against expand schema until contract phase.  
5. Document rollback / forward-fix intent in the PR or BLOCK B `risks_or_followups`.

Violations → **R10** (unmanageable later) or **R1** if “just force it.”

---

## 5. Acceptance rules

A deliverable is **ACCEPTED** only if all of the following hold:

1. **Solves the stated gap** from the batch brief, not a neighbouring symptom  
2. **Fits the architecture** (layers, manifests, contracts, entitlements, tenant rules)  
3. **Is manageuable later** — config/manifest/API driven; a second entity can reuse the same mechanism without copy-paste  
4. **No Shopify-licensed dependency** introduced or reintroduced; ADR 0006 migration gate (§4.4) held for touched UI; **visual match via `@deservefirst/ui` only**  
5. **URL / redirect behaviour** matches the agreed SC-aligned map, or a documented intentional difference with ADR/this-file reference  
6. **Validation** exists on the server (client-only validation is insufficient)  
7. **Security** unchanged or improved: no open redirect, no cross-tenant leak, no widened PII without scope review  
8. **Proof:** **browser** repro of the real path (analyst must not accept on CI alone) **and** automated tests where they exist — including **Enter/keyboard** on forms (§3.3) and **storefront** when §3.8 applies  
9. **`pnpm check` / relevant CI** green for the change set — including **structural perf** fitness (§4.3)  
10. **Honesty:** README / gap register updated if behaviour is still partial — no false “parity” claims; empty ≠ failed query (§3.3.1)  
11. **Extensibility / injectability (§4.6 — universal):** for **every** surface this batch touched, a later tier-A module (and tier-B app where relevant) can plug in **without rewriting** kernel/shells/closed lists; BLOCK B states the seam; analyst verifies §4.6.3  
12. **Requirements trace:** work maps to cited REQUIREMENT / ADR / contracts / gap IDs in the batch brief  
13. **Tenant isolation:** `platform smoke:rls` (or current equivalent) passes when the batch touches auth, session resolution, QueryGuard, permissions, or tenant-scoped queries — no ACCEPT without it for those batches  
14. **Module Definition of Done:** any batch that **ships a new module** or **substantially changes** one must satisfy the checklist in `REQUIREMENT/module_author_guide.md` (manifest/capabilities, i18n/Money/UTC, SEO if public, fluent expand→contract migrations, entitlement gate, tenant-scoped queries, events versioned, slots/nav registered, `platform doctor` / CI). Cite gaps honestly if a DoD item is deferred with human approval  
15. **API resource coverage:** detail screens show only fields declared on the resource; stored data the screen needs must be exposed (or intentionally omitted with reason); PII behind the correct scope (§4.7)  
16. **Domain correctness (§4.7)** for touched writes, money, and state transitions  
17. **Migration safety (§4.8)** when schema changes  
18. **Admin module nav (§3.9)** when shell/nav/manifests touched — contributions load without shell edits  
19. **Visual / styling parity (§4.4 / §4.4.1):** touched UI matches SC counterpart at a glance via `@deservefirst/ui` — or visual debt is explicit in the gap register / BLOCK B; never “URLs only” when chrome was in scope  

Content / blogging work additionally obeys **§9.3** (WordPress non-negotiables). First-party CMS modules (tier A) may own schema via module migrations; merchants/apps (tier B) do not get raw DB escapes.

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
| R8 | **Reintroduces Shopify UI packages** — `@shopify/polaris*`, tokens, icons, App Bridge, or thin re-exports that still depend on them. Copying source **into** owned `@deservefirst/ui` is allowed (ADR 0006 ownership rule); leaving a package dependency is not. |
| R9 | **Green CI, red product** — tests pass while the browser path still fails |
| R10 | **Unmanageable later** — magic numbers, undocumented side channels, env-specific forks, “just for demo” branches left in main |
| R11 | **Scope creep disguised as fix** — rewrites unrelated systems without batch approval |
| R12 | **Parity theatre** — matches SC labels/URLs but not behaviour, permissions, or data integrity |
| R13 | **Closed core / non-injectable surface** — hard-wires a feature so the next tier-A module or provider cannot plug in without rewriting kernel/shells/closed lists (violates **§4.6 universal**). Examples: closed `partnerNavigation` / developer rail feature arrays; hardcoded nav/settings/slots; one social login or PSP baked into core with no provider seam; “modules don’t apply to this surface.” Applies **everywhere** injectability is needed — not only Partner nav. |
| R14 | **Domain / money incorrectness** — business rule only in UI/API; silent 200 on invalid transition; non-atomic aggregate write; currency via raw `number` instead of `Money`; archive/delete/soft-delete behaviours swapped or no-op (§4.7) |
| R15 | **Resource / projection gap** — detail UI needs fields that exist in storage but are missing from the resource declaration, or PII exposed without the required scope (§4.7 / §5.15) |
| R16 | **Visual parity miss** — batch touched UI but DF chrome/density/styling clearly diverges from SC without recorded visual debt; or “fixed” look by depending on `@shopify/*` packages (then also **R8**) — violates ADR 0006 amd. 2026-08-08 / §4.4.1 |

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
- Follow PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2.1, §3.3–§3.9, §4–§6 (batch size, injectability, domain, storefront when in scope)
- Follow ADRs + module layer law + cited REQUIREMENT docs + module DoD when shipping modules
- No Shopify packages; no competitor names; ADR 0006 migration gate on touched UI
- Target ~5–6h coherent pack; record started_at / ended_at in BLOCK B
- **No closed lists/shells:** nav, settings, slots, providers — §4.6.2
## Proof required
- [ ] Browser steps (incl. Enter on forms; storefront if §3.8 applies)
- [ ] Tests + tenant isolation smoke if auth/QueryGuard touched
- [ ] Extensibility note — tier-A inject without kernel edit (§4.6.3)
- [ ] Domain / resource / Money checks if writes or detail screens touched (§4.7)
## Done when
- Acceptance §5.1–§5.19 as applicable; none of §6 (incl. R13–R16)
```

---

## 8. Analyst session script (short)

**When verifying a coding-agent handoff:** follow §2.1 and BLOCK C/D in `ACTIVE-AGENT-ISSUE.md`.

**When discovering new gaps (SC vs DF walk):**

1. Confirm this file still matches product intent (human amendments below).  
2. Open DF; smoke Home + one create/save with Enter.  
3. Ask human for SC login if needed; stop if stuck in a loop.  
4. Walk current batch screens with §3.3 checklist.  
5. Write gap register rows + one agent batch brief sized for **~5–6h** (§3.6.1), citing REQUIREMENT/ADR.  
6. Put the next work into `ACTIVE-AGENT-ISSUE.md` (do not expand scope mid-batch).  
7. After coding agent BLOCK B: **browser** re-verify (not CI alone); check §4.6 injectability, §4.7 domain, §3.3 Enter/empty honesty, §3.8 if storefront touched; ACCEPT/REJECT via BLOCK D only then advance.  
8. Note agent `started_at` / `ended_at` from BLOCK B when sizing the next pack.  
9. Run instruction-quality loop (§9.8.2); upgrade this file when work-log bugs show a missing standard.  

---

## 9. Human amendments (add missing elements here)

> Edit this section freely. Analyst and agents must treat additions as binding on the next session.

### 9.1 Extra surfaces you want in scope

- <!-- e.g. Checkout Extensibility, Hydrogen, POS, Shop App, Markets, Shopify Flow -->

### 9.2 Must-match URL list (if tighter than PLAN/01)

- <!-- paste absolute paths -->

### 9.3 WordPress capabilities that are non-negotiable for v1 (binding)

These define “WordPress-grade content flexibility” for ACCEPT on content batches. Incomplete items stay in the gap register as **MISSING/PARTIAL** — never claim parity without browser proof.

| Capability | Acceptance bar |
|---|---|
| **Custom content types** | Merchant (or tier-A module) can define a metaobject / custom type, create entries, and reach them via API + admin UI **without** a one-off core migration per type |
| **Rich text** | Page and post bodies support formatted content (headings, links, images) — not plain `<textarea>` only. Biggest known content gap until proven in browser |
| **Draft / revision recovery** | Drafts recoverable; accidental publish reversible per product rules (table stakes vs WP) |
| **Taxonomy** | Tags/categories usable on content in the **UI** (entity toolkit alone is insufficient if the content screens never expose them) |
| **Scheduled publishing** | End-to-end in **browser**: scheduled content stays invisible on storefront until time; unit tests alone are not enough |
| **Files / media library** | Real upload + storage adapter path (B02-003) — honest placeholder OK until then; no fake upload (R5) |
| **RSS / feeds** | **Documented non-goal for current v1** unless a batch explicitly pulls it in — do not silently claim WP parity without feeds |

Content batches must cite this table in the brief and mark each row fixed / deferred.

### 9.4 Legal / licensing constraints beyond ADR 0006

- **Hard (engineering):** no npm `@shopify/polaris*` / App Bridge / field-of-use Shopify UI **packages**; apps import only `@deservefirst/ui`.
- **Allowed:** copy reference UI source into `@deservefirst/ui` and **own** it under DeserveFirst (product owner 2026-08-08).
- **Visual match:** 100% styling match to SC via that owned kit; colour distinctiveness later.
- Counsel track remains open for launch risk on copied source / trade dress; does not block the ownership rule above.

### 9.5 Environments & accounts

- <!-- SC partner email owner, which store handle, DF seed overrides -->

### 9.6 Other rejection rules you want added

- R13 closed-core / non-injectable surface — §4.6 (universal) + §6  
- R14 domain / money incorrectness — §4.7 + §6  
- R15 resource / projection gap — §4.7 + §6  
- R16 visual parity miss — §4.4.1 + ADR 0006 amd. 2026-08-08 + §6

### 9.7 Velocity + quality (human 2026-08-08) — binding

- Prefer **larger coherent batches** (~5–6 hours continuous coding-agent work) for speed; still **strict** on goal, REQUIREMENT/ADR/contracts, §5–§6.
- Analyst and coding agent must **always** re-read cited requirements for the batch.
- Coding agent BLOCK B must include **`started_at`** and **`ended_at`**.
- Verification is **browser + code**, never green CI alone; include **universal injectability (§4.6)** on every touched surface — not a Partner-nav-only rule.

### 9.8 Process efficiency without lowering the bar (binding)

Speed comes from **fewer REJECT loops** and **clearer briefs**, never from skipping browser proof, security, or honesty (R5/R7/R9/R12/R13).

**What already works**

| Practice | Keep |
|---|---|
| Human shuttle (BLOCK A–D) | Clear ownership; no agent-to-agent confusion |
| Issue file = source of truth | Coding agent cannot invent next batch |
| Browser ACCEPT (analyst) | Catches R5/R9 the coding agent misses |
| Larger coherent packs (~5–6h) | Less context-loss than micro-batches |
| Rejection codes R1–R13 | Shared language; no “accept for now” |

**What has leaked time (fix these)**

| Leak | Fix |
|---|---|
| Coding agent claims done; analyst finds dead nav (Batch 03 Partner org 404) | **Mandatory pre-handoff smoke** (§9.8.1) before `WAITING_ANALYST_VERIFY` |
| Human pastes empty BLOCK B into BLOCK C | Analyst still verifies from **Coding agent filled fields** + browser; coding agent must also paste full BLOCK B in chat |
| Briefs vague on intentional DF vs SC diffs | Analyst briefs must name spellings/IA (e.g. `payouts` vs SC `payments`) up front |
| Rework expands scope | REJECT rework = **only** the reject codes; no drive-by features |
| Analyst over-narrow then expands mid-flight | Size once at ACCEPT of previous batch; do not resize in-flight |

#### 9.8.1 Coding agent — pre-handoff smoke (mandatory)

Before setting status to `WAITING_ANALYST_VERIFY` and emitting BLOCK B, the coding agent **must**:

1. Restart / use running services as needed so the analyst can hit the same build.  
2. Click (or `curl` authenticated equivalent) **every new or changed nav/rail/settings control** in the batch — expect **200**, not 404.  
3. On every new/changed **form**: prove **Enter** submit (create) or non-destructive Enter (edit).  
4. If list screens changed: prove empty vs error are distinguishable (§3.3.1).  
5. If storefront touched: open it in a browser with styles (§3.8).  
6. Run `pnpm check` (or the batch’s cited fitness) green; run tenant-isolation smoke when §5.13 applies.  
7. Fill BLOCK B `browser_verify_steps` with the **exact URLs they personally opened**, not aspirational URLs.  
8. If any smoke step fails → **do not hand off**; fix or narrow `gaps_not_fixed` honestly.

Skipping this is an automatic analyst REJECT under **R9** (green CI / claim, red product).

#### 9.8.2 Analyst — instruction quality loop (mandatory)

After every ACCEPT or REJECT, the analyst briefly asks: *Did my brief cause this delay?*

| Outcome | Analyst upgrades |
|---|---|
| REJECT for something the brief never named | Tighten next brief / checklist (path spelling, nav order, “must click X”) |
| REJECT for something the brief forbade but agent ignored | Keep brief; strengthen BLOCK A “read brief Product intent”; do not weaken bar |
| ACCEPT but wall-clock >> 6h with thrash | Cut non-goals earlier next time; keep §5–§6 |
| Security / tenancy concern appears | Escalate; never trade R7 for speed |

Analyst may amend §9 / briefs / `ACTIVE-AGENT-ISSUE.md` when the loop shows instruction failure — that is expected self-upgrade, not scope creep.

#### 9.8.3 Security & goal — non-negotiable under speed pressure

Never accelerate by:

- Weakening auth, tenant isolation, or validation (R6/R7)  
- Shipping fake affordances to look complete (R5/R12)  
- Claiming parity without browser proof (R9)  
- Closed-core shortcuts that block later modules (R13)  
- Reintroducing Shopify UI **packages** (R8) — owned copies inside `@deservefirst/ui` are the allowed path

**Done sooner** = better briefs + pre-handoff smoke + coherent batches. **Not** a lower accept bar.

### 9.9 ADR 0001 D5 — security review before external tenants (binding)

ADR 0001 **D5** (own auth behind `AuthProvider`) carries an open obligation: **independent security review before the first external tenant onboards**.

- No batch may treat “ready for merchants we don’t operate” as done without that review named and scheduled/completed.  
- Work that **narrows the gap to external tenants** (multi-tenant hardening, public signup, real money, production hosts) must call out D5 in BLOCK B `risks_or_followups` and the gap register.  
- Interim MySQL (ADR 0002): **no external tenants** on interim DB — still law.  
- This is a **milestone gate**, not a per-microbatch checkbox — but analysts must not “accept for production external use” in parity notes until D5 is satisfied.

---

## 10. Approval

| | Name / date |
|---|---|
| Protocol accepted by human | |
| First batch authorised | |

Until §10 is filled, this document is the proposed contract — still safe to amend in §9.)
