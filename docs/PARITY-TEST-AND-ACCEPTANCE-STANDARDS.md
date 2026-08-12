# Parity test protocol & acceptance standards

**Status:** binding for agents — human amendments welcome at the bottom.  
**Sizing (2026-08-09):** batch packs are **≥ ~20 hours** planned work (§3.6.1). Older ~5–6h / 4.5–6h language is superseded.  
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
| 4 | `REQUIREMENT/platform_architecture_core_auth.md` | Kernel, auth, tenancy, hooks, URL hosts — **stack paragraphs may be stale** (Nest/Remix/Polaris); **ADRs + §0 stack truth win** |
| 5 | `REQUIREMENT/module_author_guide.md` | Module golden path (**stack notes may be stale** — ADRs win on stack) |
| 6 | `PLAN/01-reference-url-and-screen-map.md` | Target screens & URL map (SC snapshot — **pin date/version per §3.20**) |
| 7 | `PLAN/03-master-build-plan.md` | Phase order, non-goals, exit criteria |
| 8 | `docs/adr/*.md` | **Binding stack & product decisions** (Fastify, MySQL interim, own UI kit, commerce depth, auth hosts) — beat REQUIREMENT on conflict |
| 9 | `packages/contracts` URL / resource / capability types | What the platform actually declares |
| 10 | Fitness suite (`pnpm check` / `pnpm ci`) | Non-negotiable merge gate |

**Stack truth (binding — ADRs win; ignore Nest / Remix / Polaris / GraphQL-first text in REQUIREMENT if it conflicts):**

- API: Fastify modular monolith (`apps/api`) — ADR 0003  
- Admin: Next.js App Router (`apps/web`)  
- UI: `@deservefirst/ui` only — **no `@shopify/*` packages** (ADR 0006)  
- DB target: Postgres + RLS; interim MySQL + QueryGuard (ADR 0002) — no external tenants on interim  
- **Data access:** all persistence goes through the **platform Query Adapter** (§4.10) — domain/application never author dialect SQL; MySQL → Postgres must be a config/dialect flip, not a repo rewrite  
- Competitor names in shipped code / UI / public docs: **forbidden** (use SC / MP / WTO aliases)  

**Doc reconciliation debt:** REQUIREMENT still mentioning NestJS / Remix / Polaris-rethemed / Drizzle is **stale relative to ADRs**. Agents must not “fix” the stack toward Nest/Remix/Polaris. A human/REQUIREMENT owner should update that doc to match ADRs; until then this table + ADRs are authoritative.

---

## 1. Mission of this testing track

1. Walk **SC Partner** and **SC Store admin** (and relevant public/auth surfaces) in a real browser.
2. Walk **DeserveFirst** Partner, Store admin, auth, storefront, and platform/operator surfaces in a real browser.
3. Compare **URL structure, navigation, redirects, validation, security, and object coverage** — not marketing copy.
4. Produce honest gap notes for coding agents: what is missing, wrong, fake, or unsafe.
5. Fix gaps in **batches**. After a batch, **re-verify in the browser** before opening the next batch.
6. Prefer **better than SC** where we can without violating architecture; otherwise **match SC behaviour** for developer familiarity. Never claim parity without evidence.  
7. Run a **parallel DF-superset track** (§2.2 / §3.13) for intentional differentiators (flexible URLs, reviews/wishlists/subscriptions, stronger CMS, migration/SEO) — do **not** smother them with R19 clone rules.

**WordPress wedge (do not lose this):** content-rich blogging/CMS depth and typed hooks/filters-style extensibility, without giving merchants DB access or plugin-hell maintenance. Content flexibility must still go through APIs, manifests, and declared extension points. Hook/filter engine rules (platform vs partner tiers, list filters, no open core-status mutation) are binding in **§4.11**.

**SEO + migration wedge (do not lose this):** rankings-safe URLs (§34/§37), sitemap/canonical/structured data, and merchant import/301 preservation are product promises — acceptance tracks in §3.14–§3.15.

---

## 2. Roles & escalation

Shuttle labels stay short (`Analyst` / `Coding agent`) so BLOCK A–D stay copy-pasteable. **Behaviour behind those labels is senior, not junior checklist work.**

| Shuttle label | Real profile (how to act) | Responsibility |
|---|---|---|
| **Analyst** | **Parity Product Co-owner & Acceptance Authority** — senior systems analysis + product ownership + 15y-style QA judgment + code review lens + SC Partner/Admin/Dev Dashboard expertise + Magento/WP/MERN/server product sense | Own product truth: walk SC + DF in browser, size **≥~20h** batches (§3.6.1), write REQUIREMENT/ADR-cited briefs, reject R1–R33 without “accept for now,” advance gap register only on browser proof. Owns **SC-clone track** (§4.4.2) **and** **DF-superset track** (§2.2 / §3.13), SEO/migration/security/i18n/Money/**Query Adapter (§4.10)** / **hooks (§4.11)** / vocabularies & error codes — never via `@shopify/*`. |
| **Coding agent** | **Senior implementer** under acceptance authority — platform engineer who ships architecture-fit code | Implement **only** the current batch in `ACTIVE-AGENT-ISSUE.md`; proper fixes not patches; record timing + extensibility; reply **BLOCK B** only. Does not self-accept, does not redesign the next batch, does not act as analyst. |
| **Human** | Shuttle + SC login helper | Paste BLOCK A → coding agent, BLOCK C → analyst, BLOCK D → coding agent; help on Shopify login when asked |

**Analyst mindset (binding):** Think like a product co-owner who has shipped multi-vendor commerce platforms — not like a scripted QA. Prefer rejecting closed-core, fake affordances, half-migrations, SC-label theatre, **“looks kinda like Shopify” (~30–40% family resemblance)**, and sparse UI that does not match SC chrome (**R16 / R19**). Prefer accepting honest incomplete surfaces with clear seams over fake “Submit” that writes nowhere. **Always apply §4.6 universal injectability** and **§4.4 / §4.4.2 exact clone via `@deservefirst/ui`** (never npm `@shopify/*`).

**Exact-clone bar (human 2026-08-09 — binding for SC-parity surfaces):** For every surface that **has an SC counterpart** and is in batch scope under the **SC-clone track**, DF must match SC **element-for-element as much as possible** — not “close enough.” Analyst verification is **depth inspection** (§4.4.2). Gaps must be explicit in the gap register.

**DF-superset bar (binding for differentiators):** Features SC does **not** have (or where DF intentionally diverges — flexible/nested URLs, native reviews/wishlists/subscriptions, stronger CMS, cheaper-plan packaging, migration/SEO tools) use **§2.2 / §3.13**. Applying **R19** to reject a DF-only surface for “not matching SC” is an analyst miss (**R23**).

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

### 2.2 Dual acceptance tracks (binding — do not smother differentiators)

| Track | When | Bar | Reject if |
|---|---|---|---|
| **A · SC-clone** | Surface has an SC counterpart and batch claims admin/Partner/Dev **familiarity parity** | §3.3 + §3.10–§3.11 + **§4.4.2** exact chrome/structure/UX; copy per **§4.4.3** (structure exact; verbatim risk managed) | R16 / R19 / R17 / R18 as applicable |
| **B · DF-superset** | Intentional DF feature with **no** SC screen, or documented better-than-SC divergence (REQUIREMENT §37/§39, SEO §34, migration, reviews/wishlists/subscriptions, nested URLs, CMS depth, plan packaging) | Own brief: problem, contracts, browser proof, security (§3.5), i18n/Money (§4.9), injectability (§4.6), honesty (R5), perf/a11y when public (§3.16–§3.17). **Not** judged by R19 element-for-element vs SC | Shipping half-wired differentiator (R5/R12); claiming “parity” for a DF-only feature; **wrongly applying R19** to kill the feature (**R23**) |

Batch briefs **must** label each stream `track: A` or `track: B`. Mixed batches are allowed. Analyst BLOCK D cites which track was used.

North star (both tracks):  
- **Track A:** SC-familiar operations — exact operational clone via owned `@deservefirst/ui` (never Shopify kits).  
- **Track B:** DF wins customers — flexible URLs, SEO, migration, native commerce extras, stronger CMS — with a **first-class quality bar**, not mimicry.  
- Shared: WordPress-grade content through APIs, no Shopify-licensed packages, no patch fixes, security isolation, no “looks kinda like” ACCEPT on Track A.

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
| **i18n / copy path** | Yes if UI — user-visible strings via translation keys (§4.9.1); new hardcoded literals = **R20** or gap debt; merchant refusals = **code + params** (§4.9.4 / **R32**) |
| **Money / price presentation** | Yes if money shown — `Money` + formatter + store/market currency (§4.9.2); hardcoded `$`/currency = **R21** |
| Bulk actions / import / export if SC has them | Yes |
| **List / index chrome** (filters, search, saved views, sort, columns, pagination, empty vs filtered-empty) | Yes if list — match SC counterpart per **§3.10** (incl. manifest/facet-driven filters); missing filter affordances are gaps, not “good enough search” |
| **Create IA** (one continuous create vs stub-then-force-second-hop) | Yes if create — match SC per **§3.11**; thin title-only create that dumps merchants onto detail for “the real form” is **PARTIAL** unless briefed as explicit debt |
| Extensibility touchpoints (app blocks, webhooks, theme settings) | When relevant |
| Resource / field coverage (detail screens) | Yes if detail — every displayed field declared on the API resource; PII behind scope (§5.15) |
| Visual / styling parity (ADR 0006 amd. 2026-08-08) | Yes when UI in scope — **exact clone depth** (§4.4.2): every label, control, spacing, heading, description, modal/popup, notice, success/error, filter, dropdown, input — side-by-side with SC; built only with owned `@deservefirst/ui` |
| Security notes (PII, CSRF, open redirects, IDOR, **store-switch isolation**, capability URLs) | Always scan — **§3.5** every batch; multi-store **§3.5.2** |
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

### 3.5 Security & validation pass (every batch) — binding depth

Security is **not** optional or “only when auth was touched.” Analyst runs this pass on **every** ACCEPT; coding agent runs the applicable smoke before BLOCK B. Human 2026-08-09: **store switching must not expose another store’s data**.

#### 3.5.1 Auth gates

| Check | Pass when |
|---|---|
| Unauthenticated private URL | Redirect to lookup/login with returnPath — **no** silent 200 with data |
| Logout | Session cleared; back-button / cached private URL does not keep serving PII |
| MFA / security settings (when in scope) | Cannot skip required steps with a crafted URL |
| Open redirect | `returnPath` / OAuth redirect only to allowlisted origins/paths |

#### 3.5.2 Store / tenant isolation (mandatory — including store switch)

Seed (or any multi-store seat) must be used. **Do not** ACCEPT without at least one browser proof of isolation when the batch touched admin data, lists, detail, or session/store switching.

| # | Scenario | Pass when |
|---|---|---|
| S1 | Session scoped to store A; open `/store/{B}/…` or API resource id belonging only to B | **404 / 403 / refuse** — never B’s rows, titles, customers, orders, files, or settings |
| S2 | **Switch store** A → B via UI (or `POST /auth/switch-store`) | After switch: lists/detail/API show **only B**; A’s unique products/pages/customers **absent**. URL handle, rail store name, and data agree |
| S3 | Switch B → A again | Same isolation the other way — no sticky cache of B’s data under A’s chrome |
| S4 | Deep-link to A resource id while session is B | Refuse (404/403) — not A’s body under B’s shell |
| S5 | `X-Store-Id` (or equivalent) ≠ session store | **Refuse** (e.g. 409 naming both) — never silent write/read against the wrong store (B12-003 class) |
| S6 | Direct API GET/PATCH/DELETE with other store’s id + A session | Same as S1 — no IDOR |
| S7 | Partner / Dev / org surfaces | No merchant store data leak into wrong partner org; no partner-only nav on merchant rail |
| S8 | `platform smoke:rls` (or current equivalent) | Green when batch touches auth, session, QueryGuard, permissions, or tenant-scoped queries (§5.13) |

**Fail (REJECT R7 / R22):** After switching stores, UI or API still shows the previous store’s records, counts, search hits, files, or detail payloads. Stale client cache that survives switch without revalidation is still a fail if the merchant can see foreign data.

Analyst evidence: name store handles used, one unique row id/title per store, and the URL after switch.

#### 3.5.3 Authorization & roles

| Check | Pass when |
|---|---|
| Permission deny | Role without capability cannot mutate (UI hidden **and** API 403 — UI-only hide is **R12**) |
| Staff vs owner vs collaborator | Gated screens match declared permissions |
| App scopes | App token cannot exceed granted scopes |

#### 3.5.4 Input / output safety

| Check | Pass when |
|---|---|
| XSS | Script / event-handler payloads in titles, bodies, metafields do not execute in admin or storefront; sanitiser or escape on write/read as designed |
| CSRF | Cookie session mutations require same-site / token rules the platform defines |
| Mass assignment | Cannot set `status`, `storeId`, `role`, `version` bypass fields the resource forbids |
| Validation | Empty/oversize/wrong type refused **server-side** (R6) |
| PII | Emails, phones, tokens not in URLs, client logs, or unrestricted API scopes (§5.15) |

#### 3.5.5 Apps, webhooks, capability URLs

| Check | Pass when |
|---|---|
| OAuth | Redirect URI allowlist, state/PKCE, consent scopes accurate |
| Webhooks | Signing / secrets not logged; delivery URLs not guessable without auth where required |
| Capability URLs | Unpredictable; cache headers safe; PII not over-exposed |
| **Rate limit / abuse / quotas** | Auth, Admin API, Storefront API, and sensitive writes refuse or throttle when over quota — not silent unbounded (§3.5.7) |

#### 3.5.6 Licensing

- No Shopify-licensed packages or assets in response / bundle (**R8**)

#### 3.5.7 Rate limits, abuse, API quotas (binding when APIs/auth touched)

| Check | Pass when |
|---|---|
| Login / lookup / reset | Brute-force / spray limited; honest 429 or lockout behaviour |
| Admin / Storefront API | Documented or fitness-enforced rate/quota; over-limit does not 200 with full payloads forever |
| Webhook fan-out / job enqueue | Cannot unbounded-amplify from one request |
| App tokens | Scope + quota respected |

Violations → **R29**. Missing limits on a touched auth/API surface without gap debt → REJECT.

Violations of §3.5.2 → **R22** (store-context / IDOR) and/or **R7**. Never trade isolation for speed (§9.8.3).

### 3.6 Batch workflow

```
Walk N screens → write gap batch → human/agent implement → review vs §5–§6
→ browser re-verify that batch → only then open next batch
```

Do **not** start the next major surface (e.g. Partner) while Store list/detail gaps from the current batch are still open or only “patched.”

#### 3.6.1 Batch sizing (binding — human 2026-08-08; raised 2026-08-09)

**History:** Packs were first sized ~5–6h. Batches 18–24 repeatedly ACCEPTed on **~13–32 minute** walls with B–E “complete.” That pattern is an **analyst miss on volume**, not a coding-agent win. Effective **2026-08-09** (Batch **25** onward), the binding floor is **~20 hours**.

- Target **≥ ~20 continuous hours** of real implementation per batch (one coherent brief; may span multiple agent sessions / calendar days if the human shuttle requires it — the **brief’s hour-budget total**, not the wall-clock of a single chat turn, is what must reach ~20h of planned work).
- **Not** micro-batches of 30–90 minutes unless REJECT rework is tiny and explicitly marked `REWORK` of the same batch ID.
- Analyst prepares the next batch to **fill that window** with coherent related gaps — one contracts/URL story where possible, one browser proof set, multiple streams that cannot all finish in an afternoon.
- **Analyst owns pack volume:** if a coding agent finishes a “READY” batch in well under **~10 hours** of measured wall (`started_at`→`ended_at`) with quality ACCEPT, that is usually an **undersized brief** (instruction failure). Next pack must be enlarged — do not keep shipping sub-hour slices while claiming multi-hour discipline.
- **Brief format (binding):** every READY brief includes an **hour-budget table** (named streams + ~hours + deliverables totaling **≥ ~20h**) plus domain/API/UI detail — not a one-page stub. Packs that historically closed in ~15–45m **must not** be repeated under a 20h label.
- **Coding agent:** do not pad with fake work. Consume the brief’s streams before handoff. If you finish early, say so in BLOCK B (`ended_at` + honest wall time), list **skipped streams**, and list **adjacent in-scope candidates** you did *not* touch — so the analyst can open a continuation pack immediately. Do not expand past explicit non-goals without approval (R11).
  - Wall **&lt; 10h** with incomplete primary streams → undersize signal; may be **REJECT R9** if the product bar is also unmet.
  - Wall **&lt; 10h** with all streams claimed done → ACCEPT only if proof is real; the **next** brief must still be ≥20h planned (do not shrink because the agent was fast).
- **Never trade speed for the bar:** §5 and §6 stay strict. Larger batch ≠ looser accept. If scope cannot finish cleanly inside the planned ~20h, cut **non-goals** explicitly rather than shipping half-migrations (R10) or dead controls (R5). Prefer a slightly oversized brief with clear “stretch” streams over an undersized one.
- Every batch brief must cite the **REQUIREMENT / ADR / contracts** rows that justify the work — agents and analyst re-read those before claiming done.
- Coding agents record **`started_at` / `ended_at`** (ISO local or UTC) in BLOCK B and in Coding agent filled fields so the human/analyst can measure real wall time. If work spans sessions, use first start / last end and note session breaks in BLOCK B.

Suggested first batches (historical; **new** batches from 25 onward must be **≥~20h**-sized coherent packs):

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
| **SEO output** (§3.14) — sitemap, canonical, meta/OG, JSON-LD, hreflang, 301s as in scope | Yes when storefront / content / URL map touched |
| Drop / smoke audit (`pnpm smoke:browser` or current equivalent) green when batch claims storefront done | Yes |
| Intentional missing public routes documented in gap register | Yes |

Analyst must not ACCEPT a storefront-touching batch on CI alone if the theme was never opened in a browser in that session (§6 R9).

### 3.9 Admin shell + module nav contribution (binding)

When a batch touches admin shell, navigation composition, module manifests, or `/platform/navigation` (or successor):

1. Platform navigation endpoint that the store layout calls **must exist and return contributions** — a layout that fetches nav that no controller serves is **R9/R10**.  
2. **Proof:** enable or fixture a first-party module with `navigation` in its manifest → its rail entry appears **without** editing `AdminShell.tsx` / closed core lists (§4.6).  
3. Same proof standard applies to Partner / Dev compose surfaces when those batches run.

### 3.10 List / detail screen chrome parity (binding — human 2026-08-09; filters amd. 2026-08-10)

When a batch touches a list or detail screen with an SC counterpart, **URL/route parity alone is not enough**. The merchant-visible chrome must match SC’s job for that screen:

| Chrome | Expectation |
|---|---|
| **Search** | Present and wired when SC has it; inert search box = **R5** |
| **Facet / field filters** | Status, type, vendor, tagged-with, channel, date ranges, etc. that SC exposes on that list — real tokens in the URL (§24.3) **or** explicit gap-register debt. Search-only when SC has a filter popover is **PARTIAL** / **R17** if the batch claimed list parity |
| **Filter depth (Products bar)** | For **Products** (and any list claiming SC product-index parity), match SC’s filter *job*: at minimum status, product type, vendor, and the other facets SC shows on that install (tagged-with, channel, collection, gift card, …) — or dated gap rows per missing facet. Page-local option lists (building vendors/types only from the **current page’s nodes**) are **PARTIAL** — facet values must come from a store-scoped facet/values API (or ListEngine metadata), not the current connection page |
| **Manifest-driven filters** | Filter chrome is driven from the module **resource** (`filterable` fields + enum values / facet endpoint) through the shared list kit (`ListScreen` / `EntityList` or successor) — **not** a one-off hardcoded `filterChoices` array per screen that must be edited to add a field. A new module declaring `filterable` fields must surface filters without rewriting closed Products/Orders filter tables (**§4.6** / **R13** if it cannot) |
| **Saved views / tabs** | Same primary views SC shows (All / Active / Draft / …) or documented intentional subset |
| **Sort + columns** | Sortable headers / column picker when SC has them; dead sort affordances = **R5** |
| **Bulk actions** | Only actions that work; no Export/Import that write unread query params |
| **Pagination / density** | Cursor/page controls when the dataset can exceed one page |
| **Detail sections** | Cards, side panels, tabs, timelines, SEO, media, variants — every SC section in scope is real, honest-empty, or gap-listed — not silently omitted |
| **Empty vs filtered-empty** | Distinguish “no products yet” from “no products match these filters” (§3.3.1) |

Analyst REJECT **R17** when a batch claims list/detail done but SC-matching filters or chrome are missing without recorded debt. REJECT **R13** when adding a filterable field requires editing a closed per-screen filter list. REJECT **R16** still applies for sparse shell vs dense SC.

### 3.11 Create IA — one continuous step (binding — human 2026-08-09)

SC create for catalog/content entities (products, pages, collections, blog posts, and analogous “Add …” flows) is **one merchant step**: Add → full editor (or draft-on-enter into that editor) → save/publish on that surface.

| Anti-pattern (reject or gap) | Acceptable shapes |
|---|---|
| Thin `/new` form (title + 1–2 fields) that **only** exists to POST then **force** a second hop to detail for body, media, SEO, variants, status, etc. | **Draft-on-enter:** Add creates a draft and lands on the **same** detail editor SC uses |
| | **Full create surface:** `/new` renders the detail-grade editor; first Save persists |
| | **SC-shaped modal/drawer** that collects the same fields SC collects before open (e.g. customer) — then detail |

- Minimal-field create as an intentional DF shortcut is **not** future-plan debt — it is **create IA miss** unless the batch brief and gap register say otherwise.
- Entities that **legitimately** need a short create (PO destination, transfer from/to) may keep a focused form when SC does too — judge against SC, not against “least fields.”
- Coding agents must not invent a second stub create when extending Entity Toolkit / CreateForm for SC-matching entities.
- Violations when create was in batch scope → **R18** (or explicit gap + follow-up pack).

### 3.12 Standing completeness — gaps humans often miss (binding checklist)

Analyst and briefs must keep these in the gap register when discovered. Do not wait for the human to name each one. When sizing packs, pull from this list if coherent with the batch.

| Area | What to verify / track |
|---|---|
| **Security / store switch** | §3.5.2 S1–S8 every multi-store verify — human reported switch leaks (**R22**) |
| **Exact clone depth** | §4.4.2 — not glance |
| **Create IA + list chrome** | §3.10 / §3.11 |
| **i18n + Money** | §4.9 — keys + formatters |
| **Permissions honesty** | Hidden UI vs API 403 both required |
| **Optimistic concurrency** | Stale `version` → 409 + reload offer; no silent overwrite |
| **Timezone / UTC** | Stored UTC; displayed in user/store timezone — no “local server time” lies |
| **Pagination / perf** | No unbounded lists; fitness pagination gate |
| **Empty vs error vs filtered-empty** | §3.3.1 |
| **Partner ↔ merchant boundary** | No partner-only rows on merchant rail; no store PII in wrong org |
| **Storefront XSS / Liquid** | §3.8 when storefront touched |
| **Email / notification copy** | Templates via i18n; no secrets in mail |
| **Files / signed URLs** | Authz on download; no cross-store file id |
| **Search index tenancy** | Global search never returns other store hits |
| **Bulk actions** | Partial failure messaging; no silent half-apply |
| **Audit / timeline** | Sensitive writes leave honest history where SC does |
| **Keyboard / a11y** | Enter submit; focus; named controls (§4.3) |
| **Feature flags / entitlements** | Gated features honest-empty, not half-wired |
| **ADR 0001 D5** | External-tenant security review before production strangers (§9.9) |
| **DF-superset / differentiators** | §2.2 / §3.13 — do not R19-kill Track B |
| **SEO** | §3.14 |
| **Migration / import** | §3.15 |
| **Perf / CWV** | §3.16 |
| **A11y depth** | §3.17 |
| **Privacy / GDPR** | §3.18 |
| **Responsive / browsers** | §3.19 |
| **SC snapshot pin** | §3.20 |

### 3.13 DF-superset / differentiator acceptance (Track B) — binding

Applies when the batch ships or claims: flexible/nested URLs (REQUIREMENT §37), native reviews / wishlists / subscriptions (§39), stronger CMS/content, plan/packaging differences, migration/SEO tools, or any feature **without** an SC counterpart.

| Bar | Required |
|---|---|
| Brief labels `track: B` and cites REQUIREMENT/ADR/contracts | Yes |
| Browser (or API+browser) proof of the **merchant job** | Yes — not CI alone |
| Security §3.5, injectability §4.6, domain §4.7, i18n/Money §4.9 as applicable | Yes |
| Honest empty / entitlement when not sold on this plan (R5) | Yes |
| Quality vs SC-absent: complete state machine, no fake affordances, documented URL behaviour | Yes |
| **Do not** require §4.4.2 element-for-element vs SC | Mandatory — wrongly applying R19 → **R23** |

ACCEPT Track B when the differentiator works end-to-end at the brief’s bar. REJECT **R23** if analyst/coder rejects a Track B feature solely for “not looking like SC,” or ships a half-wired differentiator disguised as parity.

### 3.14 SEO acceptance (binding when storefront/content/URL map in scope)

Core differentiator (REQUIREMENT §34 / §37). When a batch touches public HTML, themes, content publishing, domains, or URL structure:

| Check | Pass when |
|---|---|
| `sitemap.xml` (or index) | Reachable; lists canonical public URLs; excludes noindex/draft/scheduled-future as designed |
| Canonical tags | One canonical per indexable page; matches §37 rules |
| Meta title/description + OG/Twitter | Present on key templates (home, product, collection, blog, page); editable where admin SEO UI claims |
| JSON-LD / structured data | Product/Article/Organization (as designed) valid enough not to break rich results; no XSS via JSON-LD |
| `hreflang` / locale URLs | When markets/locales exist — consistent with URL map |
| **301 / redirect map** | Old paths → new per migration/URL rules; no redirect chains/loops in smoke |
| `robots.txt` | Honest; does not block required assets accidentally |

Violations when SEO was in scope → **R24**. Storefront batches that skip SEO without gap debt → REJECT.

### 3.15 Merchant migration / import acceptance (binding when migration or catalog import in scope)

Wedge: migrate from SC/Woo (etc.) without losing rankings; catalog automation is headline product.

| Check | Pass when |
|---|---|
| Import job | Catalog (and declared entities) import with progress, failure rows, and retry — not silent partial success |
| URL map preservation | Source handles/paths recorded; **301s** or canonical strategy per §37.6 applied or explicitly deferred with gap |
| Idempotency | Re-import does not duplicate uncontrollably |
| Ranking safety | No mass 404 of imported public URLs after cutover smoke |
| Admin UI | Import surface is real or honest-empty (R5) — not “if SC has Import button” only |

Per-screen Export/Import chrome (§3.10) is **not** a substitute for this track. Violations → **R25**.

### 3.16 Performance & Core Web Vitals (binding)

Structural fitness remains a merge gate (§4.3). Additionally:

| Surface | Bar |
|---|---|
| Admin list/detail (touched) | No unbounded payloads; pagination; analyst notes egregious multi-second waits vs SC on same dataset size — gap or **R26** |
| API (touched hot paths) | Respect platform P95/P99 budgets in REQUIREMENT §30 when measured in CI/bench; regressing past budget without debt → **R26** |
| Storefront (when §3.8 applies) | LCP/INP/CLS (or current CWV) smoke on key templates — document scores; catastrophic regression vs prior batch → **R26** |

Fitness green alone does **not** prove user-facing speed.

### 3.17 Accessibility depth (binding when UI touched)

Beyond Enter-to-submit and named controls (§4.3):

| Check | Pass when |
|---|---|
| Focus order / visible focus | Keyboard can reach primary actions; focus not trapped oddly in modals |
| Contrast | Text/icon vs background meets WCAG 2.2 AA for touched chrome (spot-check) |
| ARIA | Tabs, dialogs, comboboxes expose correct roles/states (kit components preferred) |
| Name / label | Icon-only buttons have accessible names |
| Reduced motion | No essential info only in motion |

Touched UI with clear a11y breaks and no debt → **R27**.

### 3.18 Privacy / GDPR-style data rights (binding when PII, customers, or “you own your data” surfaces touched)

| Check | Pass when |
|---|---|
| Export | Merchant/customer can obtain a machine-readable export of their store/customer data **or** honest “not part of this install” with gap |
| Erasure | Right-to-erasure / customer delete path redacts or deletes as designed; storefront/account access revoked; no silent keep-and-lie |
| Consent | Marketing consent fields match stored state (already domain-sensitive) |
| Logs | PII not written to unrestricted logs/URLs |

Violations when privacy was in scope → **R28**.

### 3.19 Responsive / mobile + cross-browser (binding when UI claimed done)

| Check | Pass when |
|---|---|
| Admin responsive | Primary batch screens usable at ~1280px and one mobile width (~390px) — no clipped primary actions / unusable tables without horizontal strategy |
| Storefront | Key templates readable on mobile when §3.8 applies |
| Browsors | Smoke in **Chromium** (default) + note Safari/Firefox debt if known issues; do not claim “all browsers” without matrix |

Not a full BrowserStack mandate every batch — but silent desktop-only ACCEPT on a mobile-broken primary flow → gap or reject under R16/R19 for Track A.

### 3.20 SC reference snapshot pinning (binding)

SC ships constantly. “Parity” without a pin silently drifts.

| Rule | Required |
|---|---|
| Batch brief cites **SC reference date** (and source: live walk, `PLAN/01`, recording path, or screenshot folder dated) | Yes for Track A |
| Gap register rows that claim SC behaviour note the date observed | Yes when new |
| Re-verify against a newer SC only when brief says so | Yes — do not move the goalposts mid-batch |

---

## 4. Solid engineering standards (implementation)

These apply to every line written for parity work.

### 4.1 Architecture

- Layer law: `api → application → domain` only; no domain I/O; no cross-module imports except `contracts/`
- If it is not in the module **manifest**, the platform must not load it
- Extend via **events, hooks, webhooks, UI slots, providers** — never by editing another module’s internals
- Merchants / themes / apps: **API only** — no direct DB, no ad-hoc SQL endpoints, no “temporary” admin SQL
- Tenant isolation is mandatory; never weaken QueryGuard / RLS for convenience
- **Persistence:** repositories talk to the **Query Adapter** (§4.10), not to dialect SQL strings. Application/domain never import executors or dialects.

### 4.2 Design for change (manageable later)

- Configuration and behaviour in manifests, settings schema, branding tokens, feature flags — **not** string literals scattered in UI
- One abstraction for a repeated pattern (list delete, archive, bulk, import) — not twelve one-off copies
- **One Query Adapter** for all SQL shapes (§4.10) — not forty-eight repository dialects that must be rewritten when MySQL leaves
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

### 4.4 Licensing & brand + design-system + exact visual clone (ADR 0006)

- **Rejected (R8):** depending on or importing npm `@shopify/polaris`, `@shopify/polaris-tokens`, `@shopify/polaris-icons`, App Bridge, or other Shopify field-of-use UI packages — including thin re-exports that still resolve to those packages.
- **Allowed (product owner 2026-08-08):** copy reference UI **source** (components, tokens, icons) **into** `@deservefirst/ui` so DeserveFirst **owns** and maintains it; then match SC **exactly** by editing our owned source. No remaining `@shopify/*` UI imports in apps or kit.
- **Build every element ourselves (human 2026-08-09):** if SC has a control, modal, notice, filter chip, dropdown, empty state, toast, or field pattern and ours is missing or approximate, **extend `@deservefirst/ui`** (or compose from owned primitives) until it matches — do **not** leave a thinner custom one-off in the app, and do **not** pull Shopify packages.
- **Rejected:** competitor product names in shipped code, comments, UI, public docs; public marketing of the kit as “Polaris.”
- **Migration gate (binding):** any batch that **adds or modifies UI** must use `@deservefirst/ui` only at the app layer. **No new** `@shopify/*` package usages. Existing package imports in **touched** files must be migrated to `@deservefirst/ui` in that batch **or** marked with a dated `TODO(ADR0006)` — silent new package debt is **R8**.
- **Exact clone target (Track A — human 2026-08-09):** for SC-counterpart surfaces in batch scope, match SC **structure/UX/chrome as exactly as possible** — components, buttons, actions, spacing, headings, windows, notices, filters, inputs, success/error behaviour. Copy follows **§4.4.3**. “Looks like Shopify / ~30–40%” is **failure** on Track A.  
- **Track B surfaces** are **not** scored by this bullet — §2.2 / §3.13.  
- **Brand colour differentiation:** deferred only for **future DF brand hue** shifts; chrome greys/density/type must already match SC on Track A.  
- Trade dress / counsel: product owner owns legal risk; engineering never ships Shopify UI **packages**; copy boundary §4.4.3.

#### 4.4.1 Visual acceptance (how analyst judges) — superseded in depth by §4.4.2

For each screen in the batch with an SC counterpart:

1. Open SC and DF side-by-side (or screenshots from the same walk).  
2. Run the **§4.4.2 depth checklist** — not a one-glance “family resemblance” pass.  
3. **ACCEPT** only if a senior product eye would call the scoped surface an **exact operational clone** (or remaining diffs are **explicit** gap-register debt with follow-up pack — never silent).  
4. **REJECT R19** if DF only “looks somewhat like” SC (rough chrome / partial density) while the batch claimed UI done — human bar is exact, not approximate.  
5. **REJECT R16** if chrome/density/styling clearly diverges without recorded visual debt; “URLs match” is not enough.  
6. **REJECT R17** if list/detail chrome (especially filters) was in scope and DF is search-or-tabs-only while SC has facet filters / denser chrome — without gap-register debt (§3.10).  
7. **REJECT R18** if create was in scope and DF still uses thin stub-then-detail while SC is one continuous editor (§3.11).  
8. **REJECT R8** if the look was achieved by adding/keeping `@shopify/*` package imports — copying into owned `@deservefirst/ui` source is the allowed path.  
9. **Coder feedback (analyst → BLOCK D / next brief):** name **concrete** missing/wrong elements (exact SC label vs DF label, missing button, wrong spacing, wrong toast copy, missing filter dropdown, etc.). Do not write vague “improve visuals.”

#### 4.4.2 Exact clone depth checklist (binding — human 2026-08-09)

Analyst (and coding-agent pre-handoff smoke) must verify **each applicable row** for every **touched** SC counterpart screen. Mark each: `MATCH` · `PARTIAL` · `MISSING` · `N/A`. Any `PARTIAL`/`MISSING` without a gap-register row = **REJECT R19** (or R16/R17/R18 as applicable).

| # | Element class | What “exact” means |
|---|---|---|
| 1 | **Labels & copy** | **Structure/UX labels** match SC job and placement (§4.4.3). Prefer equivalent DF-owned phrasing where counsel advises; **never** competitor trademarks. Verbatim marketing/long-form SC copy is **not** required when meaning and control labels are clear — see §4.4.3 |
| 2 | **Headings & descriptions** | Page title, subtitle, card headings, secondary descriptions — same hierarchy and approximate length/placement |
| 3 | **Components** | Same control types SC uses (Index table vs cards, tabs vs pills, segmented controls, etc.) via owned kit — not a thinner substitute that “sort of works” |
| 4 | **Buttons & actions** | Primary / secondary / tertiary / destructive present where SC has them; same order; no extra dead actions; no missing Save/Cancel/Discard/… |
| 5 | **Spacing & density** | Padding, gaps, row height, chrome margins — match SC density at the same viewport; sparse “admin lite” is fail |
| 6 | **Inputs & dropdowns** | Field types, selects, autocompletes, prefix/suffix, character counters, validation placement — match SC pattern |
| 7 | **Filters** | Facet filters, filter chips, clear-all, saved views — §3.10; search-only when SC has filters = fail |
| 8 | **Windows / modals / drawers / popovers** | Same job surfaces: confirm archive, bulk, media picker, etc. — title, body, primary/secondary, dismiss |
| 9 | **Notices / banners / toasts** | Success, warning, critical, info — tone, placement, dismiss, and **message substance** match SC for the same action |
| 10 | **Success & error states** | Inline field errors, form banners, conflict/stale version, permission denied — merchant-visible wording and recovery actions match SC as much as possible |
| 11 | **API / validation responses (merchant-visible)** | Status codes and problem shapes that drive UI must produce the same merchant experience (422 field pointers, 409 conflict reload, etc.). Wire-format Admin API may follow DF contracts when ADR/REQUIREMENT says so — but **UI-facing** copy and behaviour still clone SC |
| 12 | **Loading / empty / filtered-empty** | Distinguish empty vs error vs no-matches; skeletons/spinners where SC shows them |
| 13 | **Icons & affordances** | Leading/trailing icons, kebab menus, tooltips — owned SVG/kit equivalents; missing affordance = gap |
| 14 | **Ownership** | Every new/changed element lives in `@deservefirst/ui` (or composes from it) — **no** npm `@shopify/*` |

**Anti-patterns (automatic fail when UI claimed done):**

- “It looks more like Shopify now” / “same product family at a glance” without checklist rows  
- Matching **URL only** or **nav order only** while detail chrome/copy/controls diverge  
- Shipping a **custom thin** page that skips SC sections “for later” without gap rows  
- Analyst ACCEPT on family resemblance while human still sees ~30–40% clone

**Analyst feedback to coder (required shape):**

```
REJECT|DEBT R19 (or R16/R17/R18): <screen URL>
SC: <exact element — e.g. "More actions › Duplicate">
DF: <what we have or "missing">
Fix: <owned kit component or app wiring; never @shopify/*>
```

Batch briefs must cite §4.4.2 when UI is in scope (Track A). Coding agents list remaining §4.4.2 `PARTIAL`/`MISSING` rows in BLOCK B `gaps_not_fixed` / `risks_or_followups`.

#### 4.4.3 Copy-clone legal boundary (binding — counsel-aware)

Exact **structure, layout, density, interaction, and control inventory** is the familiarity bar (Track A). **Verbatim** cloning of SC marketing strings, long help articles, and proprietary phrasing — plus owning Polaris-derived source — concentrates **trade-dress / copyright** risk.

| Do | Don't |
|---|---|
| Match control **roles** and short action labels where merchants expect them (Save, Archive, …) | Paste long SC help/marketing paragraphs verbatim into DF |
| Use DF-owned i18n catalogues (§4.9); rewrite descriptive copy in DF voice when unsure | Ship competitor trademarks or “Polaris” branding |
| Keep counsel informed; product owner owns legal risk | Treat “same words/casing/punctuation as SC” as a mandate to infringe |

Analyst: prefer **MATCH** on structure/UX; **PARTIAL** on copy is OK when DF phrasing is clear and intentional — not an R19 fail by itself. Engineering still must not leave sparse/wrong chrome.

### 4.5 Verification before calling done

A change is not done when CI is green. It is done when:

1. Fitness / targeted tests pass for the touched area (incl. structural perf)  
2. The **browser path** that motivated the fix works end-to-end (incl. Enter on forms; storefront if touched)  
2b. **Exact visual clone (§4.4.1 / §4.4.2)** for touched UI vs SC counterpart — depth checklist, not glance; or explicit visual debt listed per element class  
3. Adjacent regressions checked (e.g. fix delete does not break archive)  
4. No new inert UI or hardcoded brand / host / tenant values  
5. **Extensibility check (§4.6)** passes for the touched core path  
6. **Domain correctness (§4.7)** holds for touched writes / money / state / vocabularies  
7. **Migration safety (§4.8)** if schema changed  
8. **i18n + Money presentation (§4.9)** for touched UI — no new hardcoded copy; prices via formatter; refusals use **code + params** (§4.9.4) when touched  
8b. **Hooks / filters (§4.11)** when the batch adds or claims extension points — platform vs partner tier correct; no open core-status mutation (**R33**) 
9. **List filters (§3.10)** when list in scope — SC job + manifest/facets  
10. Pre-handoff smoke §9.8.1 as applicable

### 4.6 Extensibility / injectability (binding — universal)

**This is not optional and not limited to Partner nav.** It applies to **every** place the platform grows: admin rails, Partner, Dev Dashboard, settings, detail slots, auth providers, payments, search, storage, email, jobs, webhooks, dashboards, commands, and any future surface.

**North star:** install or enable a module/app → capabilities appear through the **registry / manifest / provider / slot** model. The next feature must **not** require editing kernel shells, closed lists in `packages/ui`, or another module’s internals.

Future capabilities arrive as **apps, plugins, or modules** — not by forking kernel code each time.

#### 4.6.1 Trust tiers (who may inject what)

| Tier | Who | Allowed power | Injection path |
|---|---|---|---|
| **A · First-party platform modules** (our team only) | Partner/platform modules, internal plugins | **Full:** manifests, routes, permissions, events, jobs, webhooks, search, **nav on any surface**, settings into shared groups, **migrations / new tables / columns** via module schema, domain services, **platform-tier hooks/filters** (§4.11) | Declare in `MODULE_CONTRACT` / manifest → Runtime discovers → registries compose. **Zero** edits to `AdminShell` / `PartnerShell` / `DeveloperShell` / closed core arrays for each new module. |
| **B · Store apps / merchant extensions** | External or limited apps | **Bounded (WordPress-grade sections, Magento/SC-safe):** Admin/Storefront API, OAuth scopes, webhooks, Functions, **declared UI slots / app blocks**, metafields/metaobjects, theme app extensions, **partner-tier hooks only via sandboxed surfaces** (§4.11) | Slots + scopes + sandboxed tier (§31.3). **Not** arbitrary core file edits; **not** raw injection into kernel DB tables; **not** in-process mutation of core domain vocabularies. |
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

**Prefer:** manifests, providers, **HookManager filters/actions (§4.11)**, UI slots, entitlement gates, OAuth/app scopes — over editing another module’s internals. Platform-tier hooks for first-party runtime contribution; partner-tier only via sandboxed Functions/UI/webhooks/metafields.

### 4.7 Domain correctness (binding — vocab amd. human 2026-08-10)

URL/IA parity is worthless if writes lie. Work-log class failures (archive that deletes, cart that cannot add, “store does not exist,” order UI missing stored fields) are **rejectable** even when URLs match.

| Rule | Required |
|---|---|
| Business rules live in the **domain layer** (not only API Zod/UI) | Yes — with a test that fails if the rule regresses |
| Aggregate writes are **atomic** | Partial writes (e.g. membership without role) are bugs, not warnings |
| State machines are **complete** | Every valid transition declared; invalid transitions refuse with a domain error — not silent 200 |
| **Finite vocabularies (statuses / kinds)** | Lifecycle, payment, fulfilment, publish, and similar closed sets are declared **once per aggregate** in domain (const object + type, or equivalent) and **referenced** by application, metrics, contracts/manifests, and UI keys. Transitions go through domain helpers (`assertTransitionAllowed`, `canAccept`, …). Adding a value updates domain + transition table + contract/manifest + i18n in the **same** change. **Not** one app-wide global `Status` enum (orders ≠ gift cards ≠ pages). Magic string literals at call sites (`'accepted'` repeated in service/metrics) are debt when a domain const exists unused — **R31**. **Hooks/filters must not invent or delete these core codes** (§4.11.3) — that is **R33** (also **R31**). Merchant custom workflow stages are a **separate product feature**, not open `order.statuses` mutation. |
| **Money** uses the platform `Money` value object (bigint-safe) — never raw `number` for currency | Fitness/convention enforced; new `number` money is **R14** |
| Soft delete ≠ archive ≠ hard delete | Deleted recoverable per product rules; archived reaches Archived views; actions must not silently swap behaviours (**R1** if archive deletes) |
| Detail UI ↔ resource declaration | Every field shown is on the resource; missing declared fields that exist in storage are **R15**; PII fields scope-gated |

Analyst REJECT when browser shows success but data/state is wrong — cite **R9** and/or **R14/R15**. REJECT **R31** when a batch invents or scatters status/kind strings outside the aggregate vocabulary.

#### 4.7.1 Vocabulary shape (illustrative)

```ts
// domain — single source for this aggregate
export const REQUEST_STATUS = {
  draft: 'draft',
  submitted: 'submitted',
  quoted: 'quoted',
  accepted: 'accepted',
  declined: 'declined',
  expired: 'expired',
  cancelled: 'cancelled',
} as const;
export type RequestStatus = (typeof REQUEST_STATUS)[keyof typeof REQUEST_STATUS];

// application — references the const, does not re-spell the literal
await this.transitionAndSave(request, REQUEST_STATUS.accepted, …);
```

Manifest `enum` / resource `values` arrays must match the domain set (generated or asserted in tests) so OpenAPI, ListEngine filters, and domain cannot drift.

### 4.8 Migration safety (binding)

Any batch that includes a schema change:

1. **Expand → migrate → contract** (ADR 0001 / module guide) — no rename/drop in the same step as add.  
2. Expand phase is **additive-only**.  
3. Migration verified on a **populated** database (seed or realistic fixture), not only empty schema.  
4. Rolling-deploy safe: old code can run against expand schema until contract phase.  
5. Document rollback / forward-fix intent in the PR or BLOCK B `risks_or_followups`.

Violations → **R10** (unmanageable later) or **R1** if “just force it.”

### 4.9 Admin copy i18n + Money presentation (binding — human 2026-08-09)

REQUIREMENT §15 / §32 / module DoD: **i18n and Money are Core capabilities** — modules and admin UI consume them; they do not re-implement them.

#### 4.9.1 No hardcoded user-visible text (translation path)

| Rule | Required |
|---|---|
| Staff/merchant-visible **labels, headings, descriptions, button text, empty states, banners, toasts, modal copy, validation messages, notices** | Resolved through the **platform translation / message API** (catalogue keys + locale fallback) — **not** raw English (or any language) string literals scattered in components |
| Kit / templates in `@deservefirst/ui` | Same rule: primitives may take `label` props from callers, but **default chrome copy** and shared templates use keys or injected translators — not baked-in English only |
| New or **touched** UI in a batch | Must not **add** hardcoded user-visible strings. Strings in touched files should move to keys in the same batch **or** be listed as explicit i18n debt with a dated gap row |
| Intentional exceptions | Non-UI code comments; logs; developer-only `platform` tooling; test fixtures; brand tokens from branding config (still not free-text product copy) |

Analyst / coder verify:

1. Spot-check changed `.tsx` / kit files for new `"…"` / `'…'` user copy → expect `t(…)` / `translate(…)` / catalogue helper (whatever the repo’s current admin i18n entrypoint is).  
2. Changing a locale (or catalogue entry) would change the screen without editing the component.  
3. REJECT **R20** when a batch ships new hardcoded user-visible copy without key or gap debt.

#### 4.9.2 Prices & money always through Money formatters

| Rule | Required |
|---|---|
| Storage / domain / API | Platform **`Money`** value object (minor units + ISO-4217) — never `number` for currency (**R14**) |
| **Display** in admin / Partner / Dev / emails templates | Always via the platform **money formatter** (e.g. web `formatMoney` / Core presentment helper) with **store (or market) currency + active locale** — never `"$" + amount`, never hardcoded `USD`/`£` in JSX, never `toFixed(2)` as money UI |
| Currency / price **changes** | When store currency, presentment currency, or amount changes, UI must re-render correctly from Money + formatter — no stale symbol or wrong decimal from a hardcoded path |
| Arithmetic | Only on Money / domain services — never on formatted strings |

Analyst / coder verify:

1. Touched price columns, detail totals, catalog lines, order lines → formatter call present.  
2. Browser: amount shows with correct currency code/symbol for the store; editing price persists and re-displays via the same path.  
3. REJECT **R21** for hardcoded currency presentation; REJECT **R14** for domain `number` money.

#### 4.9.3 Feedback shape (analyst → coder)

```
REJECT|DEBT R20: <file> hardcoded "<string>" → move to i18n key <suggested.key>
REJECT|DEBT R21: <screen> price shown as <literal> → use formatMoney/Money + store currency
REJECT|DEBT R32: <file> English detail "<string>" → code <suggested.code> + params {…}; catalogue "… {param} …"
REJECT|DEBT R31: <file> status literal '<value>' → use <AGGREGATE>_STATUS.<member>
```

#### 4.9.4 Domain / API errors — codes + placeholders (binding — human 2026-08-10; tightened 2026-08-12)

Merchant-visible refusals (validation, invariant, conflict) must be **localisable**. Finished English baked at throw time cannot flip with `users.locale`.

**Two products, do not conflate them:**

| Product | What it is | What it is not |
|---|---|---|
| **Content translations** (e.g. product title → `fr-CA`) | Merchant-authored copy for shoppers | Admin chrome / API refusal strings |
| **Error / UI i18n (§4.9.1 / §4.9.4)** | Staff see refusals and chrome in their admin locale via catalogue keys | Storing English sentences in `products_translations` |

Shipping a content-translation feature **does not** satisfy R32. New refusals on that path still need codes + params + catalogues in the **same** batch.

| Rule | Required |
|---|---|
| **Stable message code (`reason`)** | Domain/application emits a **stable reason key** (e.g. `product.translation.localeIsDefault`, `request.status.transitionNotAllowed`), not an English sentence used as the key |
| **Structured params** | Variable parts are data: `{ locale }`, `{ field }`, `{ status }`, `{ max: 250 }` — never pre-translated fragments, never interpolated into the thrown string as the product path |
| **Catalogue templates (en + fr on touch)** | en: `'{locale} is the language this product is already written in.'`; fr: natural French with the **same** `{locale}` placeholder (word order may differ — that is why the key is not the English sentence). Repo interpolator uses `{name}` (single braces) |
| **Same-batch rule (binding)** | Any **new or touched** merchant-visible refusal in a batch **must** ship in that batch: (1) `reason` + `params` on the wire, (2) en + fr catalogue entries for that `reason`, (3) admin UI that renders `t(reason, params)` (or equivalent) — **not** `error.message` / English `detail` as the only product path. Deferring catalogues to “later” is **R32** (and usually **R20**) |
| **Enum / vocabulary params localised at the edge** | UI does `t(reason, { status: t('request.status.' + status) })` when the param is a closed vocabulary word |
| **Wire contract** | API errors expose transport `code` (e.g. `validation_failed`) **and** `reason` + `params` (English `detail` may remain for logs/dev). Merchant UI **must not** treat English `detail` as the only product path |
| **Domain stays language-free** | `domain/` and pure application rules do not import i18n catalogues; they emit reason + params |
| **Standing debt only for untouched legacy** | Pre-existing English `detail`-only throws may remain until migrate-on-touch — **list in the gap register**. **Do not expand** the pattern on new paths. Expanding is **REJECT R32**, not soft debt |

Anti-pattern (reject **R32** on new/touched paths — **no “accept for now”**):

```ts
throw Object.assign(new Error(`"${locale}" is the language this product is already written in.`), {
  status: 422,
  code: 'validation_failed',
});
// UI: return { error: error.message }  // English-only product path
```

Target shape:

```ts
throw Object.assign(new Error(/* English detail for logs only */), {
  status: 422,
  code: 'validation_failed',
  pointer: 'locale',
  reason: 'product.translation.localeIsDefault',
  params: { locale },
});
// en: 'product.translation.localeIsDefault': '{locale} is the language this product is already written in.'
// fr: 'product.translation.localeIsDefault': '{locale} est déjà la langue d’écriture de ce produit.'
// UI: t(error.reason, error.params)  // not error.message alone
```

Analyst verify (every batch that touches refusals):

1. New/touched throw sites → `reason` + `params` present on the error and on the wire.  
2. Matching keys in **both** `en` and `fr` catalogues with `{placeholders}`.  
3. Touched admin actions/screens prefer `t(reason, params)` over raw `detail`.  
4. REJECT **R32** when a batch invents new interpolated English refusals without (1)–(3), even if the feature otherwise works.

Standing debt: existing English `RequestInvariantError` / similar `detail` strings may remain until a migrate-on-touch or dedicated i18n-errors pack — list in the gap register; do not expand the pattern.
### 4.10 Data access / Query Adapter (binding — human 2026-08-10)

**Problem (verified):** today most of `apps/api` persistence is **hand-written SQL strings** in module repositories (~48 files). Shared pieces already exist (`SqlDialect`, `QueryExecutor` + QueryGuard, `Binder`, `ListEngine` / list `query-compiler`, `SqlAggregateRepository`, manifest `schema-builder`) — but they are **not** a complete query API. Dialect leaks (`CURRENT_TIMESTAMP(3)`, hardcoded backticks/`?`, MySQL `SET` left-to-right semantics, shared param arrays) have already caused live bugs (B19-002 session revoke, B26-002 gift-card SET order). When MySQL is retired for Postgres + RLS (ADR 0002), rewriting every repository is unacceptable.

**Product decision (binding — human 2026-08-10):** DeserveFirst builds an **owned Query Adapter** — a TypeScript data-access layer with the *standards* of Laravel’s query builder / Eloquent mass-assignment discipline and Magento’s resource-model separation, **without** PHP. **Do not** adopt Knex, Kysely, Prisma, Drizzle, or TypeORM as the app query path. Live boot stays `MysqlExecutor` → `guardExecutor` (ADR 0002); the owned adapter is the only API modules call; Postgres later is a driver behind the same adapter. Shape examples the API must support (names illustrative — own the types):

```ts
// Graph / entity read (Medusa-style intent)
const { data } = await query.graph({
  entity: 'company',
  fields: ['id', 'name'],
  filters: { name: 'ACME' },
});

// Fluent table builder (Laravel-style intent)
const rows = await query
  .table('users')
  .select(query.raw.count().as('user_count'), 'status')
  .where('status', '<>', 1)
  .groupBy('status')
  .get();

// Write model with mass-assignment allow-list (Eloquent-style intent)
await UserModel.create({ name, email }); // only fillable attributes accepted
```

#### 4.10.1 Non-negotiable architecture

| Rule | Binding meaning |
|---|---|
| **Single exit to the database** | Only the Query Adapter (and its dialect drivers) may call `QueryExecutor` / pools. Module `domain/` and `application/` never see SQL, placeholders, or dialect names. |
| **Dialect isolation** | Every engine difference lives behind `SqlDialect` (or successor): quoting, placeholders, case-insensitive match, timestamps, `RETURNING` vs `affectedRows`, JSON, boolean, money column pairs. **No** `` `backticks` `` / `$n` / `?` / `CURRENT_TIMESTAMP(3)` / `ILIKE` authored in module repositories. |
| **Tenant safety** | Every store-scoped statement still passes QueryGuard (MySQL interim) and remains RLS-ready for Postgres. The adapter **injects** store/org scope from ambient context — repositories do not “remember” to add `store_id` by habit alone. |
| **Bound parameters only** | User/filter values never concatenated into SQL. Binder (or adapter equivalent) enforces textual order = bind order; fitness refuses the B19-002 shape. |
| **Writes are confirmed** | Mutations use `execute` / `affectedRows` (or dialect `RETURNING`) — never “fire `query()` and assume.” Optimistic concurrency stays in the aggregate write path. |
| **Mass-assignment discipline** | Create/update paths declare **fillable** (or **guarded**) attribute allow-lists at the persistence model / resource mapping. API bodies cannot set `id`, `storeId`, `version`, role escalation fields, or money internals by smuggling keys. |
| **Schema single source** | Column types and filterable/sortable fields come from module resource manifests + shared column mapping — not a second ad-hoc schema in each repo. |
| **Transactions** | Multi-step money/auth writes run in an adapter transaction API (begin/commit/rollback or unit-of-work), not open-coded driver sessions in modules. |
| **Owned only — no second ORM/builder** | **Forbidden** as the app query path: Knex, Kysely, Prisma, Drizzle, TypeORM (or thin re-exports). The fluent/graph API is **DeserveFirst-owned** on `QueryExecutor` + QueryGuard + `SqlDialect`. Adding an external SQL builder for module use is **R30** (and **R7** if it bypasses Guard). |

#### 4.10.2 Completeness bar (not a skeleton)

A “Query Adapter” stub that only wraps `SELECT *` is **R10 / R30**. Before claiming the adapter foundation done, it must support — with **both dialects tested** — at least:

1. **Entity graph / resource read** — fields, filters, sorts, pagination (keyset or cursor), soft-delete, tenant scope  
2. **Fluent table API** — `select` / `where` / `whereIn` / `join` / `leftJoin` / `groupBy` / `orderBy` / `limit` / aggregates (`count`, `sum`)  
3. **Writes** — insert / update / delete (soft + hard where allowed) with fillable/guarded + version checks  
4. **Expressions** — dialect-neutral `now()`, comparisons, null-safe ops; raw SQL only inside the adapter with explicit review  
5. **Money columns** — amount+currency pairs via shared column mapping (never one column of `number`)  
6. **JSON / list filters** — whatever ListEngine already promises, without per-module string builders  
7. **Transactions + claim/release patterns** — e.g. discount redemption (Batch 25) must be expressible without dialect SQL in the module  
8. **Fitness gates** — CI rules refuse new raw SQL in `modules/*/infrastructure` outside an allowlisted migration window; refuse unbound placeholders; refuse unguarded executors  

Complex storefront queries (today’s large `sql-storefront-data.ts`) migrate onto the same adapter — they do **not** get a permanent exemption to “keep raw SQL forever.” Temporary dated debt rows are allowed; silent new raw SQL is not.

#### 4.10.3 Migration posture (standing multi-batch debt)

This is **not** one parity micro-batch. Treat as standing engineering debt with explicit packs:

| Phase | Outcome |
|---|---|
| **Foundation** | Own Query Adapter API + drivers + fitness rules; prove ListEngine + AggregateRepository sit on it (or are replaced by it) without behaviour regress; both-dialect tests for placeholders, timestamps, `affectedRows`/`RETURNING`, SET-order-safe updates |
| **Migrate-on-touch** | Any batch that edits a repository moves that file (or the statements it touches) onto the adapter — same rule as ADR 0006 UI migration. New modules **must** use the adapter from day one (**R30** if they ship raw dialect SQL). |
| **Sweep packs** | Dedicated ≥~20h batches retire remaining raw SQL islands (auth, orders, checkout, storefront) until grep for dialect SQL outside the adapter is empty (or only allowlisted adapter internals remain). |
| **Postgres return** | `DATABASE_URL` flip + RLS per ADR 0002 — **no** module SQL rewrite if §4.10 held. |

Analyst REJECT **R30** when a batch adds or expands raw dialect SQL in module infrastructure without adapter use or dated debt. Analyst REJECT **R7** if a “builder” bypasses QueryGuard.

#### 4.10.4 What already counts as progress (do not throw away)

Keep and extend: `SqlDialect`, guarded `QueryExecutor`, `Binder`, `ListEngine` / query-compiler, `SqlAggregateRepository`, manifest schema-builder, QueryGuard, column-mapping. The gap is **completeness + enforcement** (fluent/graph API, mass-assignment, fitness ban on new raw SQL, migrate storefront/auth/orders), not greenfield invention that discards tenant safety.

### 4.11 Hooks / filters extensibility (binding — human 2026-08-11)

**Product decision:** DeserveFirst gets Magento/WordPress-grade **feasibility** (global → entity → instance scopes; actions + filters; list/form/lifecycle contribution) without WordPress/Woo **plugin hell** and without Shopify’s dead-end of “build a whole custom page to show one custom stage.”

**North star:** modules and (bounded) apps extend the platform by registering against a **HookManager**, not by editing kernel shells. Lists (menus, fields, columns, actions, widgets, …) are **filterable data**. Core money/state vocabularies stay owned (§4.7 / **R31**).

Thin `EventBus.registerHook` / `applyFilter` / `runAction` today is a **seed only** — unused in production, no scopes, no HookContext, no tier gate. Building the real engine is standing work; batches that add extension points must obey this section (migrate-on-touch toward HookManager when hooks land).

#### 4.11.1 Engine shape (required when implemented)

| Piece | Binding meaning |
|---|---|
| **Actions vs filters** | Actions = side effects (`doAction` / `runAction`). Filters = transform and return a value (`applyFilters` / `applyFilter`). Both async; priority-ordered. |
| **HookContext** | Consistent context object (`entity`, `entityId`, `form` / `area`, `mode`, `data`, `user`, `store`, …) — not an ever-growing positional arg list. |
| **Scope inheritance** | Calling a base name with context auto-runs **global → entity → instance** (and reverse for after-* where designed). App code does not manually chain three string names at every call site. |
| **Structured targets** | Internally `{ tier, scope, entity, entityId?, area?, lifecycle? }` (plus optional surface: `admin` / `api` / `checkout` / `frontend`). Public strings (`product:123.form.before_render`, `admin.menu`) are aliases. |
| **Hook registry** | Allowed / documented hook keys (menu, form.fields, list.columns, entity.before_save, …) — not hundreds of ad-hoc opaque strings with no catalogue. |
| **Short-circuit** | Middleware-style stop / abort for actions where product rules allow (documented per hook). |
| **Call sites** | Entity toolkit save/load and admin composition (nav, forms, list chrome) fire hooks — an uncalled HookManager is **R10** / **R5** class debt (same lesson as B40-005). |

Illustrative scope chain (before_render):

```text
form.before_render
  → product.form.before_render
    → product:123.form.before_render
      → render
```

Illustrative list filter:

```ts
const menu = await hooks.applyFilters('admin.menu', baseMenu, context);
// HookManager also runs entity/instance aliases when context supplies them.
```

#### 4.11.2 Two tiers (security — non-negotiable)

| Tier | Who | Runtime | May do | Must not |
|---|---|---|---|---|
| **Platform hooks** | First-party modules only (tier A / §4.6.1) | In-process HookManager | Contribute menus, widgets, form fields/tabs/actions, list columns/filters/actions, lifecycle before/after save/load/create/update/delete; presentation filters (label, color, visibility) over **known** codes | Bypass QueryGuard / tenant context; widen PII; invent core status codes via filter without domain+transition change (**R31**/**R33**) |
| **Partner hooks** | Store apps, custom apps, Functions/WASM, UI extensions | **Sandboxed** surfaces only (Functions, UI slots, webhooks, Admin/Storefront API, metafields/metaobjects) | Additive UI, validation at declared function points, read/write **declared** custom data, suggest presentation | In-process Node registration equivalent to platform filters; mutate core payment/fulfilment/request/order enums; delete core statuses; raw kernel DB writes |

Developer-facing names may look similar; the **engine checks caller identity + tier**. A partner package that calls `hooks.addFilter('order.statuses', …)` in-process and mutates the domain list is **R33** (and **R7** if it weakens isolation).

#### 4.11.3 Lists as filterable data — allowed vs forbidden

**Same mechanism for:** `admin.menu`, `admin.dashboard.widgets`, `*.form.fields` / `tabs` / `actions` / `html` / `data`, `*.list.columns` / `filters` / `actions`, bulk actions, checkout presentation lists where designed.

Filters may **add**, **map** (relabel), **conditionally hide**, and (where the hook documents it) **reorder**. Context may change the list by role/store/mode.

**Forbidden as open filters (core domain codes):**

- Inventing or removing **core** payment / fulfilment / request / publish / similar aggregate status **codes** via `applyFilters('order.statuses', …)` (Woo-style) — breaks reports, apps, transitions, i18n, facets (**R33** / **R31**).
- Partner-tier handlers that rewrite money, permissions, or tenant scope.

**Allowed related product (beats SC for ops merchants):**

- **Merchant workflow stages** (or equivalent) as a **first-class store-configured** vocabulary + transitions, shown **alongside** core status — not instead of it. Apps read/write via API + UI slots. This is intentional Track B / DF-superset work when sized — not “any plugin pushes into the enum.”
- **Presentation** filters over a fixed code set (label, badge, role-based hide).
- **Additive** form fields that map to metafields / declared extension fields — not smuggling fillable domain columns.

**Product judgment (binding):** SC locking core order statuses is mostly **good for ecosystem consistency**; the merchant pain is real for advanced ops. DF answers that pain with **merchant workflow + slots**, not with open in-process status mutation.

#### 4.11.4 Relationship to events, manifests, Functions

| Mechanism | Role |
|---|---|
| **Domain events** (`catalog.product.updated`) | Past-tense facts; fan-out webhooks / cache — not intercept/transform |
| **Manifests** | Load-time declaration (nav, settings, resources, permissions) — still primary for tier A composition |
| **Platform hooks** | Runtime transform/contribute where declaration is too static (conditional menus, form field inject, before_save) |
| **Functions / UI extensions** | Partner-tier execution — sandboxed |
| **Outbound webhooks** | HTTP delivery of events — not in-process filters |

Do not replace manifests with hooks for every nav row. Prefer: **manifest declares capability; hooks refine at runtime when needed.**

#### 4.11.5 Analyst / coding-agent checks

When a batch implements or claims hooks/filters:

1. Tier gate present and tested (platform vs partner).  
2. HookContext used; scopes expand from context.  
3. No new open mutation of core status/kind codes via filters.  
4. At least one real call site (not only unit tests of an unused manager).  
5. BLOCK B names hook keys + tier; fitness/tests cover refuse-wrong-tier where feasible.

Analyst REJECT **R33** for tier bypass or open core-vocab mutation via hooks. REJECT **R13** if “hooks” are claimed but the next module still must edit a closed kernel list. REJECT **R10** for a HookManager with no production call sites when the batch claimed extensibility done.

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
19. **Exact visual clone (§4.4 / §4.4.2):** touched UI matches SC counterpart **element-for-element** via owned `@deservefirst/ui` — or each remaining diff is explicit gap debt; never “looks like” / family-resemblance ACCEPT; never “URLs only”  
20. **List / detail chrome (§3.10):** when list or detail was in scope, filters / search / views / sort / columns / bulk / detail sections match SC or are explicit gap debt — not silent omission  
21. **Create IA (§3.11):** when create was in scope, Add → one continuous editor (draft-on-enter or full `/new` editor); thin stub-then-forced-detail is not ACCEPT without recorded debt  
22. **Coder-facing feedback quality:** when rejecting or carrying debt, analyst names concrete SC vs DF element deltas (§4.4.2 feedback shape) so the coding agent can fix without guessing  
23. **Admin i18n (§4.9.1):** touched UI does not add hardcoded user-visible strings — translation keys / catalogue; remaining literals are explicit gap debt (**R20**)  
24. **Money presentation (§4.9.2):** touched prices display via Money formatter + store/market currency + locale; no `"$" +` / hardcoded currency UI; price/currency changes re-present correctly (**R21** / **R14**)  
25. **Security / store isolation (§3.5):** every ACCEPT includes applicable §3.5 checks; multi-store batches prove **store switch does not leak** (S1–S8) — **R7 / R22**  
26. **Track labelling (§2.2):** batch streams labelled Track A or B; Track B not wrongly failed under R19 — **R23**  
27. **SEO (§3.14)** when storefront/content/URL map in scope — **R24**  
28. **Migration/import (§3.15)** when in scope — **R25**  
29. **Perf / CWV (§3.16)** as applicable — **R26**  
30. **A11y depth (§3.17)** when UI touched — **R27**  
31. **Privacy/GDPR (§3.18)** when PII/export/erase in scope — **R28**  
32. **Rate limit / abuse (§3.5.7)** when auth/API touched — **R29**  
33. **SC snapshot pin (§3.20)** on Track A briefs  
34. **Query Adapter (§4.10):** new or substantially changed persistence uses the platform Query Adapter (or dated migrate-on-touch debt); no new dialect SQL in module repos; QueryGuard not bypassed — **R30** / **R7**  
35. **Domain vocabularies (§4.7):** touched status/kind transitions use the aggregate’s domain const + transition helpers; no new scattered status literals — **R31**  
36. **Error i18n (§4.9.4):** touched merchant-visible refusals use message **code + params** (`{placeholders}` in catalogues); no new interpolated English `detail` as the product path — **R32** / **R20**  
37. **List filters (§3.10):** when list was in scope, SC filter job + manifest/facet-driven chrome (not page-local option lists / closed per-screen arrays) — **R17** / **R13**  
38. **Hooks / filters (§4.11):** when extension points, list/form contribution, or lifecycle intercepts are in scope or claimed — platform vs partner tier held; HookContext/scopes when engine present; no open core-status mutation via filters; real call sites — **R33** / **R13** / **R10**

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
| R7 | **Weakens isolation or auth** “temporarily” — including shipping knowing store-switch or QueryGuard is broken |
| R8 | **Reintroduces Shopify UI packages** — `@shopify/polaris*`, tokens, icons, App Bridge, or thin re-exports that still depend on them. Copying source **into** owned `@deservefirst/ui` is allowed (ADR 0006 ownership rule); leaving a package dependency is not. |
| R9 | **Green CI, red product** — tests pass while the browser path still fails |
| R10 | **Unmanageable later** — magic numbers, undocumented side channels, env-specific forks, “just for demo” branches left in main |
| R11 | **Scope creep disguised as fix** — rewrites unrelated systems without batch approval |
| R12 | **Parity theatre** — matches SC labels/URLs but not behaviour, permissions, or data integrity |
| R13 | **Closed core / non-injectable surface** — hard-wires a feature so the next tier-A module or provider cannot plug in without rewriting kernel/shells/closed lists (violates **§4.6 universal**). Examples: closed `partnerNavigation` / developer rail feature arrays; hardcoded nav/settings/slots; one social login or PSP baked into core with no provider seam; “modules don’t apply to this surface.” Applies **everywhere** injectability is needed — not only Partner nav. |
| R14 | **Domain / money incorrectness** — business rule only in UI/API; silent 200 on invalid transition; non-atomic aggregate write; currency via raw `number` instead of `Money`; archive/delete/soft-delete behaviours swapped or no-op (§4.7) |
| R15 | **Resource / projection gap** — detail UI needs fields that exist in storage but are missing from the resource declaration, or PII exposed without the required scope (§4.7 / §5.15) |
| R16 | **Visual parity miss** — batch touched UI but DF chrome/density/styling clearly diverges from SC without recorded visual debt; or “fixed” look by depending on `@shopify/*` packages (then also **R8**) — violates ADR 0006 amd. 2026-08-08 / §4.4.1 |
| R17 | **List/detail chrome miss** — batch claimed list or detail parity but SC-matching filters, saved-view depth, sort/columns, bulk, or detail sections are missing without gap-register debt; or facet options are built only from the current page’s nodes; or filters are a closed per-screen array that blocks module `filterable` fields — violates **§3.10** / §5.20 / §5.37 (also **R13** when injectability fails) |
| R18 | **Create IA miss** — batch claimed create done but DF uses thin stub create + forced second hop to detail while SC is one continuous editor (or SC-shaped modal) — violates **§3.11** / §5.21 |
| R19 | **Looks-like theatre / inexact clone** — batch claimed UI done but DF is only approximate SC (“same family,” ~30–40% resemblance, missing labels/controls/modals/notices/spacing/copy) without per-element gap debt; analyst verified by glance instead of §4.4.2 depth — violates **§4.4.2** / §5.19 / human 2026-08-09 |
| R20 | **Hardcoded user-visible copy** — new or touched UI ships staff/merchant strings as raw literals instead of the platform translation/catalogue path, without dated i18n gap debt — violates **§4.9.1** / §5.23 / REQUIREMENT §15 |
| R21 | **Hardcoded / raw money presentation** — prices shown via `"$" +`, hardcoded currency symbols/codes in JSX, `toFixed` as money UI, or bypass of Money formatter so currency/price changes do not present correctly — violates **§4.9.2** / §5.24 (domain `number` money remains **R14**) |
| R22 | **Store-context / cross-store leak** — after store switch, deep-link, or mismatched store header, merchant can read or write another store’s data (lists, detail, search, files, settings); IDOR on resource ids; sticky cache showing foreign store under wrong chrome — violates **§3.5.2** / §5.25 / human 2026-08-09 (also **R7**) |
| R23 | **Differentiator track miss** — Track B feature rejected solely for not matching SC (wrong R19), or DF-superset shipped half-wired / without Track B brief bar — violates **§2.2 / §3.13** / §5.26 |
| R24 | **SEO miss** — storefront/content/URL batch claimed done but sitemap/canonical/meta/OG/JSON-LD/hreflang/301s missing or wrong without gap debt — violates **§3.14** / §5.27 |
| R25 | **Migration / import miss** — migration or catalog import in scope but no real import/URL-preservation/301 path (only per-screen Import theatre) — violates **§3.15** / §5.28 |
| R26 | **Perf / CWV miss** — user-facing latency or storefront CWV catastrophically regresses or ignores §30 budgets without debt — violates **§3.16** / §5.29 |
| R27 | **A11y depth miss** — touched UI fails focus/contrast/name/ARIA basics without debt — violates **§3.17** / §5.30 |
| R28 | **Privacy / data-rights miss** — export/erasure/consent path in scope but fake, missing, or lies about deletion — violates **§3.18** / §5.31 |
| R29 | **Rate-limit / abuse miss** — auth/API/sensitive write in scope with no throttle/quota behaviour and no gap debt — violates **§3.5.7** / §5.32 |
| R30 | **Raw dialect SQL / Query Adapter bypass** — new or touched module persistence authors MySQL/Postgres SQL strings, hardcoded placeholders/quoting/timestamps, or a second DB client that skips the platform Query Adapter / QueryGuard, without dated §4.10 migrate debt — violates **§4.10** / §5.34 / ADR 0002 (also **R7** if Guard bypassed; **R10** if unmanageable later) |
| R31 | **Domain vocabulary miss** — status/kind/lifecycle values invented or scattered as string literals outside the aggregate’s domain const + transition table; or a single app-wide “global Status” enum collapses unrelated aggregates; or manifest enum values drift from domain without a test — violates **§4.7** / §5.35 |
| R32 | **Interpolated English error path** — new or touched merchant-visible refusal builds finished English in domain/application (`\`"${locale}" is…\``) and ships it as the product UI path instead of a stable **reason + params** with catalogue `{placeholders}` **in the same batch** (en+fr + UI `t(reason, params)`); or expands English-detail-only throws while calling content translations “done” — violates **§4.9.4** / §5.36 / **§9.24** (also **R20** when UI hardcodes the same prose) |
| R33 | **Hook tier / open vocab mutation** — partner/app/WASM code registers or runs as **platform**-tier in-process hooks; or any hook/filter invents/deletes **core** aggregate status/kind codes (Woo-style `order.statuses` mutation) instead of domain+transition (§4.7) or a first-class merchant workflow feature; or a claimed HookManager has no real call site — violates **§4.11** / §5.38 (also **R31** for vocab; **R7** if isolation weakened; **R10** if unmanageable; **R13** if still closed-core) |

When rejecting, write: rejection code, file/path, what a proper fix must look like, and which standard (§4 / reference doc) was violated. Use the **§4.4.2 feedback shape** for UI rejects, **§4.9.3** for i18n/Money/error rejects, name **store handles + resource ids** for **R22**, cite **track: A|B** for **R23**, name the SQL file/statement for **R30**, name the aggregate + status literal for **R31**, and name the hook key + tier for **R33**.

---

## 7. Agent brief template (use for every batch)

Day-to-day work uses `docs/parity/ACTIVE-AGENT-ISSUE.md` (BLOCK A–D). When opening a **new** batch, the analyst also keeps a detail brief under `docs/parity/batches/` and points the issue file at it.

```markdown
## Batch ID
## Surfaces / URLs in scope
## Gaps (from register)
## Non-goals (explicit)
## Implementation constraints
- Follow PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md §2.1, §3.3–§3.11, §4–§6 (batch size, injectability, domain, storefront, list chrome, create IA, **exact clone §4.4.2** when UI in scope)
- Follow ADRs + module layer law + cited REQUIREMENT docs + module DoD when shipping modules
- No Shopify packages; build missing controls in `@deservefirst/ui`; no competitor names; ADR 0006 migration gate on touched UI
- Target **≥~20h** coherent pack (§3.6.1); hour-budget table must total ≥20h; record started_at / ended_at in BLOCK B
- **No closed lists/shells:** nav, settings, slots, providers — §4.6.2
## Proof required
- [ ] Browser steps (incl. Enter on forms; storefront if §3.8 applies; create one-step if §3.11; list filters if §3.10)
- [ ] **§4.4.2 depth checklist** for each touched SC screen (MATCH/PARTIAL/MISSING) — not glance-only
- [ ] **§4.9** i18n keys for new copy; Money formatter for touched prices; error **code + params** when refusals touched (§4.9.4)
- [ ] **§3.5.2** store-switch / cross-store isolation (S1–S8) when multi-store or data batch
- [ ] Tests + tenant isolation smoke if auth/QueryGuard touched
- [ ] Extensibility note — tier-A inject without kernel edit (§4.6.3)
- [ ] Domain / resource / Money / vocabulary checks if writes or detail screens touched (§4.7 / **R31**)
- [ ] List filters from manifest/facets when list in scope (§3.10)
## Done when
- Acceptance §5.1–§5.38 as applicable; none of §6 (incl. R13–R33)
- Label streams `track: A` or `track: B` (§2.2)
```

---

## 8. Analyst session script (short)

**When verifying a coding-agent handoff:** follow §2.1 and BLOCK C/D in `ACTIVE-AGENT-ISSUE.md`.

**When discovering new gaps (SC vs DF walk):**

1. Confirm this file still matches product intent (human amendments below).  
2. Open DF; smoke Home + one create/save with Enter.  
3. Ask human for SC login if needed; stop if stuck in a loop.  
4. Walk current batch screens with §3.3 checklist (incl. §3.10 filters/chrome and §3.11 create when in scope).  
5. Write gap register rows + one agent batch brief sized for **≥~20h** (§3.6.1), citing REQUIREMENT/ADR.  
6. Put the next work into `ACTIVE-AGENT-ISSUE.md` (do not expand scope mid-batch).  
7. After coding agent BLOCK B: **browser** re-verify (not CI alone); check §4.6 injectability, §4.7 domain (incl. vocabularies **R31**), §3.3 Enter/empty honesty, §3.8 if storefront touched, §3.10/§3.11 if list/create in scope, **§4.4.2 depth checklist** (reject R19 on looks-like theatre), **§4.9 i18n + Money + error codes** (R20/R21/R32), **§3.5.2 store-switch isolation** (R22), **§4.11 hooks** when claimed (**R33**); ACCEPT/REJECT via BLOCK D only then advance. Give coder **concrete SC vs DF / i18n / money / security feedback**.  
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
- R17 list/detail chrome miss (filters etc.) — §3.10 + §6  
- R18 create IA miss (stub-then-detail) — §3.11 + §6  
- R19 looks-like theatre / inexact clone — §4.4.2 + §6  
- R20 hardcoded user-visible copy (no i18n path) — §4.9.1 + §6  
- R21 hardcoded / raw money presentation — §4.9.2 + §6  
- R31 domain vocabulary miss — §4.7 + §6  
- R32 interpolated English error path — §4.9.4 + §6  
- R30 Query Adapter / raw dialect SQL — §4.10 + §6  
- R33 hook tier / open vocab mutation — §4.11 + §6  
- R22 store-context / cross-store leak (incl. after switch) — §3.5.2 + §6  
- R23 differentiator track miss — §2.2 / §3.13 + §6  
- R24 SEO miss — §3.14 + §6  
- R25 migration/import miss — §3.15 + §6  
- R26 perf/CWV miss — §3.16 + §6  
- R27 a11y depth miss — §3.17 + §6  
- R28 privacy/data-rights miss — §3.18 + §6  
- R29 rate-limit/abuse miss — §3.5.7 + §6  

### 9.7 Velocity + quality (human 2026-08-08; raised 2026-08-09) — binding

- Prefer **larger coherent batches** (**≥ ~20 hours** planned continuous coding-agent work — §3.6.1) for speed and fewer shuttle loops; still **strict** on goal, REQUIREMENT/ADR/contracts, §5–§6.
- Sub-hour ACCEPTs with “all streams done” are an **undersize signal** for the analyst’s next brief, not a velocity win.
- Analyst and coding agent must **always** re-read cited requirements for the batch.
- Coding agent BLOCK B must include **`started_at`** and **`ended_at`** (and session breaks if the pack spans turns).
- Verification is **browser + code**, never green CI alone; include **universal injectability (§4.6)** on every touched surface — not a Partner-nav-only rule.

### 9.8 Process efficiency without lowering the bar (binding)

Speed comes from **fewer REJECT loops** and **clearer briefs**, never from skipping browser proof, security, or honesty (R5/R7/R9/R12/R13).

**What already works**

| Practice | Keep |
|---|---|
| Human shuttle (BLOCK A–D) | Clear ownership; no agent-to-agent confusion |
| Issue file = source of truth | Coding agent cannot invent next batch |
| Browser ACCEPT (analyst) | Catches R5/R9 the coding agent misses |
| Larger coherent packs (**≥~20h** planned) | Less context-loss than micro-batches; fewer ACCEPT loops on tiny wedges |
| Rejection codes R1–R33 | Shared language; no “accept for now” (includes **R30** Query Adapter, **R31** vocabularies, **R32** error i18n, **R33** hooks) |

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
6. If UI touched: run a quick **§4.4.2** pass on the primary screen — note PARTIAL/MISSING in BLOCK B (do not claim exact clone without it).  
7. If UI touched: spot-check **§4.9** — no new hardcoded user copy; prices use Money formatter.  
8. **Security:** run applicable **§3.5.2** store-switch / IDOR checks (seed multi-store) — never hand off knowing foreign-store data is visible.  
9. Run `pnpm check` (or the batch’s cited fitness) green; run tenant-isolation smoke when §5.13 applies.  
10. Fill BLOCK B `browser_verify_steps` with the **exact URLs they personally opened**, not aspirational URLs.  
11. If any smoke step fails → **do not hand off**; fix or narrow `gaps_not_fixed` honestly.

Skipping this is an automatic analyst REJECT under **R9** (green CI / claim, red product).

#### 9.8.2 Analyst — instruction quality loop (mandatory)

After every ACCEPT or REJECT, the analyst briefly asks: *Did my brief cause this delay?*

| Outcome | Analyst upgrades |
|---|---|
| REJECT for something the brief never named | Tighten next brief / checklist (path spelling, nav order, “must click X”) |
| REJECT for something the brief forbade but agent ignored | Keep brief; strengthen BLOCK A “read brief Product intent”; do not weaken bar |
| ACCEPT but wall-clock >> 20h with thrash | Cut non-goals earlier next time; keep §5–§6 |
| ACCEPT with wall-clock &lt; ~10h on a “20h” brief | Analyst miss — enlarge next pack; do not shrink the floor |
| Security / tenancy concern appears | Escalate; never trade R7 for speed |

Analyst may amend §9 / briefs / `ACTIVE-AGENT-ISSUE.md` when the loop shows instruction failure — that is expected self-upgrade, not scope creep.

#### 9.8.3 Security & goal — non-negotiable under speed pressure

Never accelerate by:

- Weakening auth, tenant isolation, or validation (R6/R7)  
- Shipping fake affordances to look complete (R5/R12)  
- Claiming parity without browser proof (R9)  
- Closed-core shortcuts that block later modules (R13)  
- Reintroducing Shopify UI **packages** (R8) — owned copies inside `@deservefirst/ui` are the allowed path  
- Accepting **looks-like / ~30–40% resemblance** as done (R19) — exact clone or explicit per-element debt only  
- Shipping new hardcoded user copy or `"$" +` money UI (R20/R21)
- Shipping new interpolated English domain/API errors as the merchant path (R32)
- Scattering new status literals outside domain consts (R31)
- Opening core status enums to partner/in-process filters (R33)  
- Skipping store-switch / cross-store proof when multi-store data is involved (R22)  

**Done sooner** = better briefs + pre-handoff smoke + coherent batches. **Not** a lower accept bar.

### 9.9 ADR 0001 D5 — security review before external tenants (binding)

ADR 0001 **D5** (own auth behind `AuthProvider`) carries an open obligation: **independent security review before the first external tenant onboards**.

- No batch may treat “ready for merchants we don’t operate” as done without that review named and scheduled/completed.  
- Work that **narrows the gap to external tenants** (multi-tenant hardening, public signup, real money, production hosts) must call out D5 in BLOCK B `risks_or_followups` and the gap register.  
- Interim MySQL (ADR 0002): **no external tenants** on interim DB — still law.  
- This is a **milestone gate**, not a per-microbatch checkbox — but analysts must not “accept for production external use” in parity notes until D5 is satisfied.

### 9.10 Create IA + list chrome (human 2026-08-09) — binding

Product owner: two-step thin create (products, pages, etc.) is **not** an approved future plan — match SC **one continuous create** (§3.11). All list/detail screens must match SC filters and other chrome (§3.10). Acceptance §5.20–§5.21; reject **R17** / **R18**.

### 9.11 Exact SC clone depth (human 2026-08-09) — binding

Product owner feedback: DF currently feels ~**30–40%** like SC — **not enough**. Requirement:

- **Every** label, component, button, action, spacing, heading, description, window/modal, popup, notice, success, error, API/validation merchant response, filter, dropdown, and input field — **exactly the same as SC as much as possible**.
- Analyst must verify in **more depth** than “it looks like Shopify” (§4.4.2). Family resemblance ACCEPT is forbidden (**R19**).
- Clone is built with **owned** `@deservefirst/ui` elements — **never** npm Shopify UI packages (R8). Missing SC controls → create/extend our kit.
- Analyst → coder feedback must list **concrete** SC vs DF element deltas (see §4.4.2 feedback shape).

Applies to Batch 17 verify onward and every later batch. Does not pause the in-flight coder mid-stream; analyst applies the bar on BLOCK C/D and sizes next packs to close exact-clone gaps.

### 9.12 i18n + Money presentation (human 2026-08-09) — binding

Product owner: user-visible text must not be hardcoded everywhere — use the **translation / catalogue path** so locales work. Prices must go through **Money + formatters** so currency/price changes present correctly.

- §4.9.1 / **R20** — no new hardcoded staff/merchant copy in touched UI
- §4.9.2 / **R21** (and **R14** for domain) — no `"$" +` / raw currency UI; formatter + store currency
- §4.9.4 / **R32** — merchant refusals use code + `{params}`, not interpolated English detail
- §4.7 / **R31** — per-aggregate status consts; no scattered literals / no global Status enum
- §3.10 / **R17** — SC filter job + manifest/facet-driven list filters
- Analyst verifies on every UI/money batch; list remaining literal/price debt in gap register  
- Legacy hardcoded strings across the app are standing debt — migrate on touch; do not expand the debt  

### 9.13 Security testing + store-switch isolation (human 2026-08-09) — binding

Product owner: **switching stores currently allows access to the other store’s data** — unacceptable. Analyst and coding agent must **security-test** every batch (§3.5), with mandatory multi-store switch proof (§3.5.2 S1–S8).

- REJECT **R22** / **R7** on any cross-store read/write after switch, deep-link, or header mismatch  
- Evidence must name store handles + a unique row per store  
- `platform smoke:rls` remains required when §5.13 applies — browser switch proof is **additional**, not a substitute alone when UI cache can lie  
- Also track the standing completeness table **§3.12** (permissions, concurrency, timezone, files authz, search tenancy, a11y, entitlements, D5, …) so gaps are filed before the human has to notice them  

### 9.14 Dual track + differentiators (human / review 2026-08-09) — binding

Do not let Track A mimicry smother DF value: flexible URLs, reviews/wishlists/subscriptions, stronger CMS, SEO, migration. Use **§2.2 / §3.13**. Wrong R19 on Track B → **R23**.

### 9.15 SEO + migration acceptance (human / review 2026-08-09) — binding

SEO (§3.14 / **R24**) and merchant migration/import + URL/301 preservation (§3.15 / **R25**) are first-class acceptance — not optional footnotes under “if SC has Import.”

### 9.16 Stack / REQUIREMENT reconciliation (human / review 2026-08-09) — binding

ADRs + §0 stack truth (Fastify, Next.js App Router, `@deservefirst/ui`, interim MySQL) **win** over REQUIREMENT text that still says NestJS / Remix / Polaris / Drizzle. Agents must not implement Nest/Remix/Polaris. REQUIREMENT owner should update that doc; gap **B17-006**.

### 9.17 Perf, a11y, privacy, abuse, email, responsive (human / review 2026-08-09) — binding

- Perf/CWV §3.16 / **R26**  
- A11y depth §3.17 / **R27**  
- Privacy/GDPR export-erase §3.18 / **R28**  
- Rate-limit/abuse §3.5.7 / **R29**  
- Transactional email: deliverability path (provider configured or honest stub) when mail batches run — gap if “sent” lies  
- Responsive + Chromium smoke §3.19  

### 9.18 Legal copy boundary + SC snapshot pin (human / review 2026-08-09) — binding

- Copy-clone risk managed by **§4.4.3** (structure exact; verbatim long-form SC copy not mandatory)  
- Track A briefs pin SC reference date (**§3.20**)  

### 9.19 Protocol formal acceptance (§10)

§10 remains blank until the human signs. Until then this file is still the **working contract** for agents (as before). Prefer filling §10 soon so “draft” status does not weaken the bar.

### 9.20 Batch sizing floor → ≥~20h (human 2026-08-09) — binding

Human asked to raise pack sizing from ~4.5–6h / ~5–6h to a **minimum ~20 hours** if that yields better depth. Binding detail is **§3.6.1** (raised 2026-08-09). Applies from **Batch 25** onward. Batches 18–24 undersized on ~13–45m walls are documented as analyst volume misses, not velocity wins. Undersize signal after the raise: wall **&lt; ~10h**. First brief under the new floor: `docs/parity/batches/BATCH-25-AGENT-BRIEF.md`.

### 9.21 Query Adapter — no scattered SQL (human 2026-08-10) — binding

Human: SQL currently lives in many files; later MySQL → Postgres (and ongoing security) make that unmanageable. **All database queries must route through a single adapter layer** with Laravel/Magento-grade standards (fluent/graph query API, fillable/guarded mass-assignment, dialect isolation) — TypeScript, not PHP. Binding detail is **§4.10**; rejection **R30**. Standing debt **B26-DB-001**.  
**Decision locked 2026-08-10:** **owned Query Adapter only** — not Knex/Kysely/Prisma/Drizzle/TypeORM. Extend `MysqlExecutor` + QueryGuard + `SqlDialect` / Binder / ListEngine / AggregateRepository; do not discard tenant safety for a skeleton wrapper. Prefer a dedicated ≥~20h foundation pack after the current commerce pack unless human reorders.

### 9.22 Domain vocabularies, error i18n, manifest filters (human 2026-08-10) — binding

Human: statuses must not be magic strings scattered across application — use a **per-aggregate** domain const + type (not one global Status enum). Merchant-visible errors must use **message codes + `{param}` catalogues**, not `` `a ${status} request…` `` English baked at throw time. Admin list filters must match SC’s filter job (Products as the depth bar) and be **driven from module resource `filterable` fields** / facet APIs through the shared list kit — not page-local option lists or closed per-screen arrays. Binding: **§4.7 / R31**, **§4.9.4 / R32**, **§3.10 / R17** (and **R13** when injectability fails). Standing debt rows: **B28-STD-001** … **B28-STD-003**.

### 9.23 Hooks / filters — platform vs partner (human 2026-08-11) — binding

Human: need Magento/WP-grade **feasibility** (scoped actions/filters, lists as filterable data, form/lifecycle contribution) for modules later — with security negotiated as **two tiers**. Product judgment: SC locking core statuses is mostly good for merchants/ecosystem; DF beats SC for ops stores via **first-class merchant workflow stages + UI slots**, not Woo-style open `order.statuses` mutation by apps.

Binding detail is **§4.11**; rejection **R33**. Trust tiers align with **§4.6.1**. Core vocabularies remain **§4.7 / R31**. Prefer HookManager + HookContext + scope inheritance + registry; platform = in-process; partner = Functions / UI extensions / webhooks / metafields. Pilot safe lists first (`admin.menu`, additive form fields/actions); do not start by opening core status enums to filters. Thin EventBus hooks today are seed-only until call sites exist.

### 9.24 Error i18n same-batch (human 2026-08-12) — binding

Human: content translations (product fields → store locales) must not be confused with **admin/API refusal i18n**. New merchant-visible refusals on a feature batch — including translation write refusals — must ship **`reason` + `params` + en/fr catalogue `{placeholders}` + UI `t(reason, params)` in the same batch**. Expanding interpolated English `Error(\`…${x}…\`)` as the product path is **REJECT R32**, not soft debt. Binding detail: **§4.9.4** (tightened 2026-08-12). Analyst updates standards / ACCEPT / REJECT only — does not implement product code to “fix” R32 mid-verify.

---

## 10. Approval

| | Name / date |
|---|---|
| Protocol accepted by human | *(blank — please sign; §9.19)* |
| First batch authorised | |

Until §10 is filled, this document is the proposed contract — still safe to amend in §9. Agents treat §§0–9 as binding anyway.
