# Parity gap register

Protocol: `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md`  
**Current work for coding agents:** [`ACTIVE-AGENT-ISSUE.md`](./ACTIVE-AGENT-ISSUE.md)  
Verdicts: `PARITY` · `PARTIAL` · `MISSING` · `BETTER` · `WRONG` · `LICENCE-RISK`

Append-only. One row per finding. Fix in batches; re-verify before the next batch.

| ID | Batch | Date | Surface | SC URL | DF URL | Verdict | Summary | Evidence | Status |
|---|---|---|---|---|---|---|---|---|---|
| B01-001 | 01 | 2026-08-08 | Auth / deep link | admin…/store/…/products (deep link after login) | `/lookup?returnPath=/store/acme-us/products` | **PARITY** | Middleware owns full path+query; no layout truncation. | Browser + `curl` 307 to full returnPath; login landed on `/store/acme-us/products`. | **fixed** |
| B01-002 | 01 | 2026-08-08 | Auth / return after login | SC resumes intended admin URL when possible | store-select carries returnPath → `/enter/{h}?returnPath=` → deep URL | **PARITY** | PasswordStep/MfaStep use `storePickerUrl`; page.tsx auto-enters matching store. | Multi-store `dev@acme.test` deep-link login → products. | **fixed** |
| B01-003 | 01 | 2026-08-08 | Auth / entry URL | accounts.shopify.com style lookup | `/lookup` canonical; `/login` → `/lookup` | **PARITY** | `SIGN_IN_PATH` + redirects. | `curl` `/login?returnPath=…` → `/lookup?returnPath=…`. | **fixed** |
| B01-004 | 01 | 2026-08-08 | Auth / SSO | SC social / shop login | Sentence only; no enabled SSO buttons | **PARITY** | Unavailable methods not rendered as controls (R5). | Lookup: text “coming soon”, only email Continue. | **fixed** |
| B01-005 | 01 | 2026-08-08 | Auth / gate | — | Unauth → lookup/login with returnPath; logout clears session | **PARITY** (partial chain) | Core email/password gate + logout works. Keep. | Browser exercised. | observed |
| B01-006 | 01 | 2026-08-08 | Host model | `accounts.` / `admin.` / `partners.` hosts | Single `localhost:5200` path split | **PARTIAL** | Spec/ADR 0005 host map not implemented locally; path-based only. Track for deploy; not a Batch-01 code patch with hardcoded hosts. | ADR 0005 vs local `.env` `DF_ADMIN_ORIGIN`. | deferred-deploy |
| B01-007 | 01 | 2026-08-08 | Trade dress | SC admin chrome | DF admin Home | **LICENCE-RISK** | Admin IA/chrome is visually very close to SC. Engineering continues on functional/URL parity; counsel must own visual twin risk (ADR 0006). Not an agent “fix pixels” task. | Screenshot Home Acme US. | counsel |
| B01-008 | 01 | 2026-08-08 | SC access | admin / partners / dev | — | **PARITY** (access) | Store admin + Partners org picker + Partner home + Dev Dashboard Stores all reachable. Earlier “captcha” was **account/org picker** (false alarm). | `partners.shopify.com/organizations` → `/5085509/`; `dev.shopify.com/dashboard/…/stores` | observed |
| B01-009 | 01 | 2026-08-08 | Auth / security gate | `accounts…/confirm_security_settings?rid=` | no equivalent gate | **MISSING** | SC shows passkeys, 2FA methods On/Off, recovery options before admin. DF has `/account/security` but no post-login review step. | Screenshot SC security review. | open |
| B02-001 | 02 | 2026-08-08 | Content / blogs URL | `/store/{h}/content/articles` | `/store/{h}/content/articles` + 308 from `/blogs` | **PARITY** (path) | Canonical routes, redirects, storePaths, `canonicalNavPath` guard; Content children open + Blog posts selected on canonical URL. | Browser 2026-08-08 ACCEPT. | **fixed** |
| B02-002 | 02 | 2026-08-08 | Content / menus URL | `/store/{h}/content/menus` | `/store/{h}/content/menus` + 308 from `/navigation` | **PARITY** (path) | Same for menus; click lands on canonical with no redirect hop. | Browser 2026-08-08 ACCEPT. | **fixed** |
| B02-003 | 02 | 2026-08-08 | Content / Files | `/store/{h}/content/files` | same path | **MISSING** | Path matches; product is placeholder (“not part of this install”). **WP media library blocker.** Needs Storage adapter + real Files module — not a nav hide. | DF Files page screenshot/text. | open |
| B02-004 | 02 | 2026-08-08 | Content / Pages | `/store/{h}/pages` | `/store/{h}/pages` | **PARITY** (path) | Path OK; depth (editor, templates, SEO) not yet compared. | Both lists open. | observed |
| B02-005 | 02 | 2026-08-08 | Nav / placeholders | Discounts, Markets, Finance, Agentic, Files | same labels in DF nav | **PARTIAL** | Files honesty slice for Batch 02: placeholder page OK (“not part of this install”), no fake upload. Broader placeholder nav (Discounts/Markets/…) still open later. | Browser Files page 2026-08-08. | **fixed** (Files honesty only) |
| B03-001 | 03 | 2026-08-08 | Partner / org picker | `partners…/organizations` | `/partners` | **PARTIAL** | Same idea (pick org / create). SC branded org picker; DF list + create form. OK for v1; host split later. | Both browsed. | observed |
| B03-002 | 03 | 2026-08-08 | Partner / IA split | Partner Dashboard **+** `dev.shopify.com` Dev Dashboard | `/dashboard/{org}/stores` + Partner shell | **PARITY** (Stores slice) | Dev Dashboard Stores + Partner→Dev + redirect; `partnerPaths.root` → `/partners/{id}`; cross-link Overview 200. Catalogs/Apps Dev rail still later. | Browser ACCEPT 2026-08-08 (rework). | **fixed** |
| B03-003 | 03 | 2026-08-08 | Partner / nav coverage | Home, Stores, Sales, App distribution, Catalogs, Themes, Payouts, Partner settings, Organization, Dev dashboard | Overview, Stores→Dev, Sales, Apps, Themes, Payouts, Team, Settings | **PARTIAL** (distribution slice) | Batch 04: Sales / Themes / Payouts contributed by the new first-party `distribution` module through `surface: 'partner'` manifest nav; partner rail composes (`composePartnerNavigation`) instead of listing; real 200 pages with honest empty states, no fake Submit / Request payout / Publish; gear → real Settings. Catalogs, App ads, Organization admin still absent. | Coding-agent runtime check 2026-08-08 (rail `aria-current` + 200s); **awaiting analyst browser proof**. | slice implemented → analyst verify; Catalogs / App ads / Org admin **open** |
| B03-004 | 03 | 2026-08-08 | Partner / stores UX | Dev Dashboard stores: tabs Dev / Client transfer / Collaborations; list + actions | `/dashboard/{org}/stores` + request-by-handle | **PARITY** (slice) | Tabs present; request by store handle works; Overview shows store name not raw UUID. | Browser ACCEPT 2026-08-08 with B03-002. | **fixed** |
| B03-005 | 03 | 2026-08-08 | Partner / apps | `/5085509/apps` + Dev Dashboard apps | `/partners/{id}/apps` | **PARTIAL** | SC listing vs build split. DF apps page exists — depth (versions, monitoring) TBD next walk. | SC App distribution page + DF Apps nav. | open |

## Live URL map

- [`URL-MAP-LIVE.md`](./URL-MAP-LIVE.md)

## Batch briefs

- [`batches/BATCH-01-auth-redirects.md`](./batches/BATCH-01-auth-redirects.md)
- [`batches/BATCH-01-AGENT-BRIEF.md`](./batches/BATCH-01-AGENT-BRIEF.md) — Batch 01 **ACCEPT**
- [`batches/BATCH-02-AGENT-BRIEF.md`](./batches/BATCH-02-AGENT-BRIEF.md) — Batch 02 **ACCEPT**
- [`batches/BATCH-03-AGENT-BRIEF.md`](./batches/BATCH-03-AGENT-BRIEF.md) — Batch 03 **ACCEPT**
- [`batches/BATCH-04-AGENT-BRIEF.md`](./batches/BATCH-04-AGENT-BRIEF.md) — Batch 04 READY: B03-003 distribution slice (Sales / Payouts / Themes / Settings)
