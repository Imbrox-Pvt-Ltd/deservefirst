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
| B01-007 | 01 | 2026-08-08 | Trade dress / visual parity | SC admin + Partner + Dev chrome | DF via `@deservefirst/ui` | **PARITY** (Partner + Dev + store admin chrome) | Batch 05 Partner/Dev; **Batch 07 ACCEPT** store admin measured to SC captures (bar `#0a0a0a`, rail `#ebebeb`, pane `#fbfbfb`, 28px/14px). IA: partner leak fixed, position sort, Online Store merge, drawable icons. Debt: Settings tree + list internals. | Analyst live CDP + SC `out/screenshots/admin/…` 2026-08-08. | chrome **fixed**; Settings/list depth **open** |
| B01-008 | 01 | 2026-08-08 | SC access | admin / partners / dev | — | **PARITY** (access) | Store admin + Partners org picker + Partner home + Dev Dashboard Stores all reachable. Earlier “captcha” was **account/org picker** (false alarm). | `partners.shopify.com/organizations` → `/5085509/`; `dev.shopify.com/dashboard/…/stores` | observed |
| B01-009 | 01 | 2026-08-08 | Auth / security gate | `accounts…/confirm_security_settings?rid=` | no equivalent gate | **MISSING** | SC shows passkeys, 2FA methods On/Off, recovery options before admin. DF has `/account/security` but no post-login review step. | Screenshot SC security review. | open |
| B02-001 | 02 | 2026-08-08 | Content / blogs URL | `/store/{h}/content/articles` | `/store/{h}/content/articles` + 308 from `/blogs` | **PARITY** (path) | Canonical routes, redirects, storePaths, `canonicalNavPath` guard; Content children open + Blog posts selected on canonical URL. | Browser 2026-08-08 ACCEPT. | **fixed** |
| B02-002 | 02 | 2026-08-08 | Content / menus URL | `/store/{h}/content/menus` | `/store/{h}/content/menus` + 308 from `/navigation` | **PARITY** (path) | Same for menus; click lands on canonical with no redirect hop. | Browser 2026-08-08 ACCEPT. | **fixed** |
| B02-003 | 02 | 2026-08-08 | Content / Files | `/store/{h}/content/files` | same path | **PARITY** (product) | **Batch 06 ACCEPT:** `files` module + StorageProvider + seed-path upload→list (analyst proved `analyst-verify.png` on `acme-us`); archive/delete detail; upload→use page picker; `syncSystemRoles` grants new module perms to system roles. **Visual vs SC Files still open** → **Batch 10**. | Analyst browser 2026-08-08; agent shots `batch-06-*.png`. | product **fixed**; SC visual → **Batch 10** |
| B02-004 | 02 | 2026-08-08 | Content / Pages | `/store/{h}/pages` | `/store/{h}/pages` | **PARITY** (path) + **depth slice** | **Batch 10**: search-listing fields now persist — the `pages_seo` table the entity toolkit has provisioned since `Page` declared `seo: true` had never been written to. Editor gained a two-column layout with a Search engine listing panel (title, meta description, canonical, noindex/nofollow) whose preview and warnings come from core's own `buildSeoPreview`, saved separately from the body. Renaming a page now records the 301 the storefront has always read. List gained the URL column. Templates: honest omission — the value is stored but no theme reads it (R5). | 16 API + 9 browser checks on seed `acme-us`; screenshots in `docs/parity/shots/`. **Awaiting analyst.** | SEO + editor depth done → analyst verify; rich text, revisions, scheduling **open** |
| B02-005 | 02 | 2026-08-08 | Nav / placeholders | Discounts, Markets, Finance, Agentic, Files | same labels in DF nav | **PARITY** (honesty) | Files product real (B02-003). **Batch 07:** Discounts/Markets/Finance/Agentic still honest “not part of this install” (analyst proved Discounts). | Browser 2026-08-08. | **fixed** (honesty) |
| B03-001 | 03 | 2026-08-08 | Partner / org picker | `partners…/organizations` | `/partners` | **PARTIAL** | Same idea (pick org / create). SC branded org picker; DF list + create form. OK for v1; host split later. | Both browsed. | observed |
| B03-002 | 03 | 2026-08-08 | Partner / IA split | Partner Dashboard **+** `dev.shopify.com` Dev Dashboard | `/dashboard/{org}/stores` + Partner shell | **PARITY** (Stores slice) | Dev Dashboard Stores + Partner→Dev + redirect; `partnerPaths.root` → `/partners/{id}`; cross-link Overview 200. Catalogs/Apps Dev rail still later. | Browser ACCEPT 2026-08-08 (rework). | **fixed** |
| B03-003 | 03 | 2026-08-08 | Partner / nav coverage | Home, Stores, Sales, … | Overview…Settings + Dev Dashboard | **PARTIAL** | Batch 04–05 shell/visual ACCEPT. **Batch 08** Apps build. **Batch 09 ACCEPT:** Catalogs first-party module on Dev Dashboard — org-scoped entity/table from manifest; list/create/rename/publish/archive/restore/delete; declared state machine; handles survive rename; `PartnerModuleController` under `/partners/{id}/catalogs`. Honesty placeholder gone. **App ads + Organization admin still open** (no fake campaigns). | Analyst live 2026-08-08: Northbound `…/catalogs` create “Analyst verify Autumn 2026” → list after reload; detail handle `analyst-verify-autumn-2026`; merchant `/store/acme-us` no Catalogs/Sales/Themes leak. Wall **~18.5m** (undersize; product bar met). | Catalogs product **fixed**; App ads/Org **open** |
| B03-004 | 03 | 2026-08-08 | Partner / stores UX | Dev Dashboard stores: tabs Dev / Client transfer / Collaborations; list + actions | `/dashboard/{org}/stores` + request-by-handle | **PARITY** (slice) | Tabs present; request by store handle works; Overview shows store name not raw UUID. | Browser ACCEPT 2026-08-08 with B03-002. | **fixed** |
| B03-005 | 03 | 2026-08-08 | Partner / apps | `/5085509/apps` + Dev Dashboard apps | `/dashboard/{org}/apps` (+ versions/health/functions) | **PARITY** (build slice) | **Batch 08 ACCEPT:** apps list/register on Dev Dashboard; versions/API health/functions served; partner `/apps` 308 → dashboard; `composeDeveloperNavigation`. Logs/webhooks monitoring still unserved. | Analyst browser versions + redirect 2026-08-08. | build slice **fixed**; logs/webhooks **open** |

## Live URL map

- [`URL-MAP-LIVE.md`](./URL-MAP-LIVE.md)

## Batch briefs

- [`batches/BATCH-01-auth-redirects.md`](./batches/BATCH-01-auth-redirects.md)
- [`batches/BATCH-01-AGENT-BRIEF.md`](./batches/BATCH-01-AGENT-BRIEF.md) — Batch 01 **ACCEPT**
- [`batches/BATCH-02-AGENT-BRIEF.md`](./batches/BATCH-02-AGENT-BRIEF.md) — Batch 02 **ACCEPT**
- [`batches/BATCH-03-AGENT-BRIEF.md`](./batches/BATCH-03-AGENT-BRIEF.md) — Batch 03 **ACCEPT**
- [`batches/BATCH-04-AGENT-BRIEF.md`](./batches/BATCH-04-AGENT-BRIEF.md) — Batch 04 **ACCEPT** (routes/composition; visual → Batch 05)
- [`batches/BATCH-05-AGENT-BRIEF.md`](./batches/BATCH-05-AGENT-BRIEF.md) — Batch 05 **ACCEPT** (Partner visual)
- [`batches/BATCH-06-AGENT-BRIEF.md`](./batches/BATCH-06-AGENT-BRIEF.md) — Batch 06 **ACCEPT** (Files product)
- [`batches/BATCH-07-AGENT-BRIEF.md`](./batches/BATCH-07-AGENT-BRIEF.md) — Batch 07 **ACCEPT** (store admin chrome)
- [`batches/BATCH-08-AGENT-BRIEF.md`](./batches/BATCH-08-AGENT-BRIEF.md) — Batch 08 **ACCEPT** (Apps/Dev compose)
- [`batches/BATCH-09-AGENT-BRIEF.md`](./batches/BATCH-09-AGENT-BRIEF.md) — Batch 09 **ACCEPT**: Catalogs product (B03-003)
- [`batches/BATCH-10-AGENT-BRIEF.md`](./batches/BATCH-10-AGENT-BRIEF.md) — Batch 10 **READY**: Pages depth + Files visual (B02-004 / B02-003 visual)
