pod: admin-shell
status: REWORK
updated: 2026-12-22T06:40:00Z
blocked_by:
gaps_claimed_fixed:
files_changed: 1
tests_run: pnpm check -> all pass, 840 files · pnpm run ci -> 2481 tests, 0 fail, 0 skipped · packages/ui -> 94/94 · pnpm dialect:check -> 28/28 on real Postgres · platform smoke -> 85 destinations + 6 isolation checks green
proof: see below — HTTP + headless-Chrome evidence for every Batch 81 claim re-derived
not_fixed: nothing — this pod wrote no product code. Verdict only.

---

## VERDICT on Batch 81 (`docs/parity/handoff/BLOCK-B.md`) — **REJECT**

**The product work is sound and is fully proved.** All six of the brief's
"Proof required" steps re-derive, the centerpiece is real, the rule falsifies,
and nothing in the non-regression battery has moved. **The report is not.** It
carries one claim that was materially false when written (already filed as
**B82-003**) and three further figures that do not survive re-derivation. The
rework owed is documentary, not code: correct the four numbers in `BLOCK-B.md`,
`GAP-REGISTER.md` and `ACTIVE-AGENT-ISSUE.md`. No screen needs touching.

This is a REJECT and not an ACCEPT because what an analyst's ACCEPT certifies is
the *report*, and the last accepted batch shipped a false green check through
exactly this gate.

### Environment this verdict was established in

MariaDB + Redis up. Two stacks, both from this worktree at `9335c74`:

| | DB | API | admin |
|---|---|---|---|
| storefront + API proofs | `deservefirst_db` (the project's dev DB, `.env.example`'s default) | `:5100` | `:5200` |
| French admin browser proofs | `deservefirst_verify` (created by this session, used by nothing else) | `:5101` | `:5201` |

`DF_STOREFRONT_HOST=localhost` and `DF_THEME_ROOT` pointed at the repo root's
`theme/`. Headless Chrome over CDP, the way `tools/parity/visual-check.mjs`
does. Node 22.17.0 (B82-002).

### Mid-run contamination by the `app-platform` pod — established, and controlled for

A sibling pod's e2e suite defaulted to `http://127.0.0.1:5100` and wrote into
this session's stack. **The coordinator's premise was partly wrong and it matters
for which evidence is at risk: the writes landed in `deservefirst_db`, not
`deservefirst_verify`.** Established by counting, not by being told:

```
deservefirst_verify:  apps 0 · app_installations 0 · app_versions 0
                      function_deployments 0 · app_automation_tokens 0 · partners 0
deservefirst_db:      8 apps created 2026-12-22 06:10:41.320 – 06:12:44.407 UTC
                      (blastradius ×2, ciserver ×2, narrowci ×2, quoteblocker ×2)
                      6 app_installations on seed-store-us / seed-store-in, same
                      window, ALL now `uninstalled`, 0 live installs per app
                      2 function_deployments (both quoteblocker), both `disabled`
```

So **every French and English browser proof is untouched** — those ran against
`:5201` / `deservefirst_verify`, which the pod never reached.

**Evidence ordering for the `deservefirst_db` half.** This host runs UTC+5:30;
artefact mtimes and `checkouts.created_at` give the ordering. Contamination
window = **06:10:41–06:12:44 UTC**.

| evidence (all against `deservefirst_db`) | UTC | vs window |
|---|---|---|
| `pnpm run ci`, the 0-skipped full-stack run | 05:53 | before |
| redirect / discount / request / 403 refusals | 05:57–05:58 | before |
| cart open-redirect, 14 shapes | ~05:59 | before |
| localization `return_to` | ~06:01 | before |
| EN + FR checkout arc, TENOFF, NOSUCHCODE | 06:03–06:05 | before |
| facets 3/3/4 (acme-us) and 3/2/2 (demo) | 06:04–06:05 | before |
| `platform smoke` 85 + 6 | after 06:12:44 | after |
| sitemaps 37 / 19 | 06:19–06:21 | after |
| hook catalogue, B68-003 | ~06:25 | after |

Nothing of mine ran against `deservefirst_db` **inside** the window. The only
things running inside it were the three `repeat31` suite runs (06:11:21 /
06:11:37 / 06:11:53) and an English session mint (06:12:33) — all against
`deservefirst_verify`.

**And I re-ran it all anyway.** After the pod's cleanup I re-derived every
`deservefirst_db`-dependent probe and got identical results: draft-accept **422
`request.status.notQuoted` `{status:"draft"}`**; demo **403** ×2 with the same
`params`; acme-us **422 `discount.rule.codeCharacters`**; **422
`redirect.rule.targetOffSite` `{to}`**; acme-us facets **3/3/4** and demo
**3/2/2**; 13 of 14 cart shapes → **303 `/cart`**; localization 7 shapes → **303
`/`**; the EN/FR checkout arc with **Paiement**, **Remise**, TENOFF and the
bilingual 422; sitemaps **37** bilingual and **19** restored, all 200; hook
catalogue **`admin.menu`** alone with one `core` handler; B68-003 unchanged;
`platform smoke` **"All 85 destinations render, and stores stay separate."**
**Everything in §2 below is post-cleanup evidence.**

On the coordinator's specific worry — that the injected quote-refusing function
produced the draft-accept refusal — it could not have.
`request.status.notQuoted` is a domain-state verdict raised by the request
aggregate because `status = 'draft'` (`modules/orders/domain/request.ts:437`),
not a function result; the row reads `status=draft, version=1` in the database
both before and after; and the re-run post-cleanup is byte-identical. No part of
this verdict touches `orders.quote`.

One incidental: `platform smoke` enumerated one of the stray apps
(`ae2d15b9-…`, a `quoteblocker`) as a partner app **and still reported exactly
85 destinations**, both with the rows present and after cleanup — so that count
is not sensitive to app rows. The 8 inert `draft` app rows are recorded here as
not-mine and not a defect I found.

---

## 1 · Claims that did NOT hold

**(a) "`pnpm check` → all fitness functions pass, 835 files" — half false.**
The pass half was false: `module-skeleton` was red with 4 violations
(**B82-003**). The **835 is exactly right**: the suite counts `.ts/.tsx/.mts/.cts`
only (`tools/fitness/src/context.mjs`), `git ls-tree` at `ecb9aba` gives **835**,
at HEAD **840**, and the five added files are exactly `modules/{ads,discounts}/
{events,config}/index.ts` and `packages/contracts/src/reference.ts`. The same
"835 files" appears in seven consecutive batch rows (75–81) and that is *not* a
copy-forward: the count at `025f435` (Batch 71) is also 835, because every pack
from 71 to 81 edited existing files and added none.

**(b) "58 files under `apps/web`" — matches nothing.** `ecb9aba~1..ecb9aba`
touches **74** files: **64** under `apps/web`, 6 docs, 4 `packages/ui`. Of the 64,
**54** add a `t(` call and **51** add a `title=`/`subtitle={t(`. There is no
reading of the commit that gives 58.

**(c) "`packages/ui/src/i18n/en.ts` (1190 → 1296) · `fr.ts` (1054 → 1166)" — the
starting figures are one batch stale.** The end states are exact (counted at
`ecb9aba`: **1296 / 1166**, and 1296−1166 = **130**, matching the report's own
"130 admin keys remain EN-only"). But the counts at `8c9af65` — the tree Batch 81
inherited — are **1211 / 1075**, which is also what Batch 80's accepted verdict
recorded. 1190+21 = 1211 and 1054+21 = 1075: the report quoted Batch 79's
baseline and so omitted Batch 80's own 21 `state.*` keys. The real delta is
**+85 EN / +91 FR**, not +106 / +112.

**(d) "92 hits across 57 files" — not reproducible.** I transcribed the detector
the batch shipped (`packages/ui/tests/navigation-labels.test.mjs`, "no screen
writes an English title into its own markup", both halves, exclusion list
emptied) and ran it against the inherited tree (`git archive 8c9af65 apps/web`,
210 `.tsx` files). It finds **129 hits across 69 files** — title 94, subtitle 27,
placeholder 8; 110 quoted / 19 assembled. By element: Banner 39, Page 37,
AuthShell 25, EntityList 8, TextField 8, SettingsCard 5, NotStoredYet 4,
DetailScreen 3. No subset lands on 92/57; the nearest (quoted `title=` only) is
**86 / 56**.

What *does* reproduce exactly, and is the finding that mattered:
- **all six quoted `placeholder=` hits are the named tenant samples** —
  `Linen apron`, `AP-01`, `GBP` (`CatalogDetail.tsx`), `/pages/summer-sale`,
  `/collections/sale` (`RedirectList.tsx`), `My Store` (`stores/CreateStore.tsx`).
  B67-003 holds; a third of the filed gap was indeed never work.
- the register's hypothesis (37 Banner / 23 Page / 9 placeholder) *was* wrong —
  real Banner **39**, Page **37**, placeholder **8**.
- "thirty belong to AuthShell / EntityList / SettingsCard / order-detail section
  headers": in the quoted-`title=` subset that is AuthShell 13 + EntityList 8 +
  SettingsCard 5 + NotStoredYet 4 = **30**, exactly. The attribution is right; the
  total it is attached to is not.

**(e) The two "not re-derived, not claimed" Stream E probes were both
reproducible, and both stated reasons are wrong.** Naming them rather than
claiming them was the right call; the diagnosis was not.

- **Facets.** `GET /2026-01/catalog/products/facets` on **`seed-store-us`
  (acme-us)** returns `status 3` / `vendor 3` / `productType 4` — **exactly
  3/3/4**, unchanged. The "two vendor facets" the report describes is the **demo**
  store (`status 3 / vendor 2 / productType 2`, vendors `Atelier`, `Other Co`).
  The brief says in its own coder notes "Facets **3/3/4** = **seed-store-us**".
  The probe was pointed at the wrong store.
- **`/fr-ca/checkout` + TENOFF.** "`GET /checkout` is 404 without a cart" is true
  and is not the recipe — the handler opens a checkout on **`POST /checkout`**
  with a `df_request` cookie (`storefront.handler.ts:2983`). Driven that way,
  with `fr-CA` published on the demo store, the whole arc runs (see §2.5).

---

## 2 · Claims re-derived and HELD

### 2.1 The suite: 2475 tests, 0 fail, **0 skipped** — true, and the 31 is explained

`pnpm run ci` on the full live stack: **2481 tests, 2481 pass, 0 fail, 0 skipped.**
`2481 − 6 = 2475`: the **only** test file changed since `ecb9aba` is
`apps/web/tests/create-menu.test.mjs` (+120 lines, **6** `test(` calls, B82-004/007).
The report's "(was 2473)" also matches Batch 80's recorded count.

**The 31 skipped are not database-gated.** Skips come from four independent
gates, each read off the source:

| gate | mechanism | tests |
|---|---|---|
| reference theme absent | `existsSync('theme/broadcast/sections')` → `{ skip: … }` in `conformance.test.mjs` + `filter-coverage.test.mjs` | **9** |
| no API answering | `fetch(BASE + '/health')` in `auth-journey.e2e.test.mjs` → `t.skip()` | **16** |
| no storefront answering | `fetch(ORIGIN + '/')` in `storefront-purchase.e2e.test.mjs` → `t.skip()` | **6** |
| no database | `createMysqlPool()` + `SELECT 1` in `mysql-integration` (16) + `identity-isolation` (9) → `t.skip('no database')` | **25** |

Measured, in this worktree:

| condition | skipped |
|---|---|
| DB + API + storefront up, `theme/broadcast` present | **0** |
| DB + API + storefront up, theme absent | 9 |
| DB + API up, storefront down, theme absent | 15 |
| **DB up, API and storefront down, theme absent** | **31** = 9 + 16 + 6 |
| nothing reachable, theme absent | 56 |

`theme/` is gitignored (a licensed commercial theme) and **is present in the main
checkout** but not in a fresh worktree. Batch 81 ran from the main checkout with
a live stack, so **0 skipped was a true reading**. 31 is also a true reading — of
a fresh worktree with no server up.

**On the coordinator's lead (shared DB / 9–15–31 swing):** I controlled for it
and it is two different things.
- **Skips are deterministic.** Three identical runs against an *isolated* DB with
  the full stack: **0 / 0 / 0** skipped, 2481 pass each. Three identical runs in
  the no-server/theme-absent condition: **31 / 31 / 31**, 2450 pass each. Every
  one of 0, 9, 15, 31, 56 is accounted for by the four gates above. The observed
  9/15/31 swing is which condition obtained, not nondeterminism.
- **Failures are not.** The hazard is real but it is a *failure* hazard, not a
  skip one — see **N1** below. `mysql-integration` skips on `SELECT 1` alone; the
  state of `store-alpha`/`store-beta` cannot make it skip, only fail.

My own numbers: the three repeat runs and the three no-server runs used
`deservefirst_verify`, which this session created and which holds zero
app-platform rows — so they are clean of the mid-run contamination even though
three of them overlapped its window. The one full-stack run that produced 0
skipped used `deservefirst_db` at **05:53 UTC, 17 minutes before the first stray
app row**, and reported 0 fail. I did not see a red suite at any point.

### 2.2 Proof 1 + 2 + 3 + 4 — the centerpiece, in a real browser

French seat (`users.locale='fr-CA'` by SQL in the isolated DB, **restored to
`en-US`**), headless Chrome over CDP, `<html lang="fr-ca">`:

- **`/store/acme-us/orders/seed-seed-store-us-order-1001`** (the empty branch) —
  `h2` = **Produits · Paiement · Client · Adresse de livraison · Notes et
  étiquettes**, over French bodies « Aucun article n'est enregistré sur cette
  commande. » and « Aucune adresse ne figure sur cette commande. Elle est saisie
  au paiement. ». `h1` stays **ORD-1001**.
- **`…/order-1002`** (the other branch — one line and an address, added to the
  isolated DB for this proof) — the same five French headings, and the address
  still reads **Ada Lovelace / 12 Analytical Way / London** (**B67-003**: the
  merchant's data through a translated frame).
- **`/store/acme-us`** — **« Bienvenue chez Acme US »**. The `{name}` carries this
  store's own name; the report's "Acme US Trading Co" is `deservefirst_db`'s name
  for the same store, same key, same shape (**B58-005**).
- **English seat, same three screens, word for word** — **Products · Payment ·
  Customer · Shipping address · Notes and tags**, **Welcome to Acme US**,
  **ORD-1001**, **Select all products**, **All / Active / Drafts / Archived**.

### 2.3 Proof 5 — the French regression battery

- Products: `h1` **Produits**; views **Tous / Actifs / Brouillons / Archivés**;
  select-all **« Sélectionner l'ensemble des produits »**; **zero** « tous les » /
  « toutes les » as a value in `fr.ts` (the template survives only in a comment,
  as Batch 80 recorded); facet labels **Vues / Statut / Type de produit /
  Fournisseur**; placeholders **Rechercher** / **Rechercher des produits**.
- Filtered empty, `/store/acme-us/orders?query=zzzznothing` → **« Pas de commandes
  correspondant à ces filtres. »**
- Redirects: `h1` **« Redirections d'URL »**, whole page French, tenant-sample
  placeholders left as paths (`/pages/summer-sale`, `/collections/sale`).
- A store this seat holds no membership in (`/store/owner-nevue6/products`) →
  **« Choisir une boutique »**. No raw `Forbidden` / `Access denied` anywhere.

### 2.4 Proof 6 / brief Proof 4 — the storefront, re-proved

`POST /cart/add` with `return_to=` off-site, `Origin: http://demo.localhost:5100`,
**14 shapes** → **303 `/cart`** on **13**: `//evil.test/x`, `https://evil.test/x`,
`http://evil.test/x`, `%2F%2Fevil.test%2Fx`, `\\evil.test\x`, `/\evil.test/x`,
`http://demo.localhost@evil.test/x`, `%00//evil.test/x`, `///evil.test/x`,
`javascript:alert(1)`, `data:text/html,…`, `//evil.test`, `HtTpS://evil.test/x`.
The fourteenth, `/%09/evil.test`, 303s to `/%09/evil.test` — a path on this store,
not off-site, so not an open redirect.

`POST /localization` (`form_type=localization&locale_code=en`) with 7 off-site
shapes → **303 `/`** every time; with `return_to=/collections/all` → **303
`/collections/all`**. `safeReturnPath` is **one** definition with exactly **two**
call sites (`storefront.handler.ts:1071` localization, `:2758` cart), and
`preferredLocale` **one** definition and **one** call site (`:543`).

`PUT /cart` **405 "Method not allowed"** — still English under
`accept-language: fr-CA` (**B69-004** holds). `/ads` **404**.
`banana.localhost` **404**. `sitemap_banana_1.xml` **404 "Not found"**.

**B68-003:** unknown host, no header → `lang="en"`, *"There's no store at this
address"*; with `Accept-Language: fr-CA` → `lang="fr-ca"`, *« Il n'y a aucune
boutique à cette adresse »*. A **real** store with the same header → **200, no
redirect, no `/fr-ca` prefix**. The header decides that page and nothing else.

### 2.5 Proof 5 (brief) — French checkout, TENOFF, bilingual refusal

With `fr-CA` published on the demo store through the product's own
`PATCH /auth/store-profile` (**no SQL**), then restored to `['en']`:

| | English arc | French arc |
|---|---|---|
| `POST /checkout` | 303 → `/checkout/5584…` | 303 → `/fr-ca/checkout/2a7f…` |
| page `h1` / section | `Checkout` … `Payment` | **`Paiement`** … **`Paiement`** |
| sections | Your order / Contact / Delivery address / Discount code | Votre commande / Coordonnées / Adresse de livraison / Code de remise |
| `discount_code=NOSUCHCODE` | **422**, body says *"That code is not valid."* | **422**, body says **« Ce code n'est pas valide. »** |
| `discount_code=TENOFF` | 303, page then carries `TENOFF` + `Discount` | 303, page then carries `TENOFF` + **`Remise`** |

TENOFF `usage_count` is still **1** — no order was placed.

### 2.6 Five sitemaps

Bilingual demo: `sitemap_product_1.xml` **10**, `collection` **14**, `page` **4**,
`article` **6**, `blog` **2** = **36**, plus `sitemap_index_1.xml`'s store root =
**37 unique `<loc>`, every one fetched 200**. Restored to `['en']`:
**5 / 7 / 2 / 3 / 1** plus the index homepage = **19**, every one 200, and
`/fr-ca/products/linen-shirt` and `/fr-ca/checkout` back to **404**. Exactly the
recorded figures, in both states.

### 2.7 The other refusals

| probe | result |
|---|---|
| `POST /storefront/url-redirects {from:'/not-a-path',to:'also-not-a-path'}` | **422** `redirect.rule.targetOffSite` `params:{to:"also-not-a-path"}` — not `reason: null` |
| acme-us `POST /discounts {code:'BAD CODE'}` | **422** `discount.rule.codeCharacters` |
| demo `POST /orders/requests/req_82dd…/accept` | **422** `request.status.notQuoted` `params:{status:"draft"}` |
| demo `GET /gift-cards/gift-cards` | **403** `access.denied.permissionMissing` `params:{permission:"giftCards.read"}` |
| demo `POST /discounts` | **403** `access.denied.permissionMissing` `params:{permission:"discounts.manage"}` |

Seed request `req_82dd69b37423409f8ab96afc50b47301` left **draft v1**.

### 2.8 The rule (B81-002), falsified independently

The shipped rule is two halves as described: a quoted-attribute reader and an
assembled-template reader, `placeholder` skipped wholesale (**B81-004** written
into the comment), and `TITLED_FILES_EXCLUDED` holding exactly the two
**B81-001** server pages — a finished-files list, not an exemption list. I
falsified it: a throwaway component with `title="Could not save this thing"` and
``subtitle={`Welcome to ${'x'} shop`}`` → **both** reported by name, test red.
Probe deleted, 30/30 green again, `git status` clean.

**B81-001 still open, as dated** — `content/blogs/page.tsx` `<Page title="Blogs">`
and `account/security/page.tsx` `<Page title="Security" subtitle="How you sign in
to your account.">`. **B81-004 still open, as dated** —
``placeholder={`Search ${noun}s by name or handle`}`` in both theme-editor
pickers. **B81-006 closed** — all five keys (`organization.users.removed.title`,
`organization.invitations.sent.title`, `page.sanitised.title`,
`products.archive.failed.title`, `page.seo.error`) present in **both** catalogues.
`navigation-labels.test.mjs` **28 → 30 tests**; `packages/ui` suite **94/94**.

### 2.9 The rest

- `pnpm dialect:check` → **"All 28 statements parse and run on Postgres."**
- `platform smoke` → **"All 85 destinations render, and stores stay separate."**
  (85 destinations + the 6 B17-005 isolation checks), green first run.
- `RAW_SQL_DEBT` / "no SQL written" — the batch diff contains **zero** `apps/api`
  files, zero `.sql`, zero migrations; `raw-sql-debt-is-current` passes.
- "no role granted" — every `permission` string added by the commit is in
  markdown; no code line grants anything.
- HookManager: `GET /platform/hooks` returns **exactly one** key, `admin.menu`.
- Wall: `started_at 00:43:23Z` → `ended_at 01:16:06Z` = **32m43s**; the commit is
  stamped `01:19:32Z`, 3½ minutes later, and the stamps are *not* Batch 80's
  (`12:32:38Z–13:05:00Z`). Honest, and a 97% shortfall against a §3.6.1 floor the
  brief calls **binding** — the 51st consecutive pack under it. Stream A is
  complete so the brief's own hand-off rule does not make this R9, but a floor
  missed fifty-one times running is not a floor, and that is the human's call,
  not an analyst's.

---

## 3 · Could NOT verify

- **The French-rendered gift-cards 403** (« Votre rôle n'inclut pas
  giftCards.read. ») in a browser. Verified at HTTP only. The locale flip needs a
  SQL write, which was available only in my isolated DB, and that DB has no store
  where this seat lacks the permission. Granting or revoking one would breach R11.
- **« Cible introuvable »** on the redirects page. Neither seed holds a redirect
  rule, so the per-row warning cannot render; only the page chrome was proved.
- **B81-005's "40 JSX-text headings across 22 files"** and B81-004's "twelve
  sentences" — not re-derived. That the gap is real *is* confirmed: on the French
  seat the store home still reads `Set up your store`, `Add your first product`,
  `Awaiting a quote`, `Active products`, `Drafts`, `View`, and order detail still
  reads `← Orders`, `Email customer`, `Paid`, `Fulfilled`, `Subtotal`, `Delivery`,
  `Tax`, `Total`. Correctly dated, not closed.
- **2475 at `ecb9aba`** — derived (2481 now, minus the 6 tests in the only test
  file changed since), not re-run at that commit.
- **The "17 `subtitle=` literals" and "81 attributes"** — my line-based count of
  the commit gives 75 `title={t(` + 15 `subtitle={t(` = 90 across 51 files, which
  is a lower bound (it cannot see multi-line JSX). Broadly corroborated, not
  confirmed to the unit.

---

## 4 · Defects found while verifying (none are Batch 81's)

**N1 — the test suites do not honour a pod's own stack, and write into whatever
is on the default port.** Two distinct shapes of the same defect, and the fleet
hit both in one afternoon:
- `apps/api/tests/mysql-integration.test.mjs` defaults to
  `mysql://root:root@127.0.0.1:3306/deservefirst_db` and uses fixed `store-alpha`
  / `store-beta` rows which it `DELETE`s in **both** `before` and `after`;
  `identity-isolation.e2e.test.mjs` is built the same way. Two concurrent runs
  delete each other's fixtures — the navigation pod's 14 failures. It cannot
  affect the **skip** count, which gates on `SELECT 1` alone.
- The HTTP-level suites default to a **port**, not a database:
  `auth-journey.e2e` to `API_TEST_URL ?? http://127.0.0.1:5100`,
  `storefront-purchase.e2e` to `DF_STORE_ORIGIN ?? http://demo.localhost:5100`,
  and the app-platform suite likewise. A pod given its own database still points
  at whichever stack answers on 5100 and performs **real writes** through it —
  registering apps, installing them, deploying functions. That is how eight app
  rows, six installations on `seed-store-us`/`seed-store-in` and a
  quote-refusing function deployment arrived in this session's `deservefirst_db`
  (see the contamination note). Giving each pod a database and a port is not
  enough while the suites read neither by default. These defaults want to become
  required env vars that fail loudly when unset.

**N2 — `GET /2026-01/auth/users` and `/auth/users/:id` answer 500.**
`[error] Error: Unknown column 'store_id' in 'WHERE'`. The manifest-generated
`User` CRUD store-scopes a table that has no `store_id`. Both routes are declared
in `GET /platform/routes` and neither works.

**N3 — the French Products list prints raw English statuses.** The Status column
renders `active` / `draft` / `archived` while the filter chips immediately beside
it read `Actif` / `Brouillon` / `Archivé`. A platform closed list, not merchant
data, so B67-003 does not cover it. Not claimed by Batch 81; not filed anywhere I
could find.

**N4 — the root `pnpm typecheck` script exits 1.** `tools/fitness` has no
`tsconfig.json`, so `pnpm -r exec tsc --noEmit` prints `tsc --help` and fails.
Pre-existing at `ecb9aba` (identical `package.json`). `platform ci`'s typecheck
step iterates only projects that have a tsconfig and is green, so BLOCK-B's
"`tsc --noEmit` across the workspace — clean" is true of what CI runs and false of
the script with that name.

**N5 — a clean seed produces no storefront at all.** `platform seed` writes no
`themes` and no `store_domains` rows, so after `db:sync` + `seed` every storefront
host 404s and the entire storefront half of the parity battery is unreproducible.
The demo store (`store_sf_demo`, handle `demo`, theme `thm_967eaa1b863842d5` →
`v_e0f0ce5c9ef72ee8`) exists only in `deservefirst_db`, accumulated by hand across
earlier batches. `DF_STOREFRONT_HOST=localhost` is also required for
`demo.localhost` to resolve at all (default is `stores.deservefirst.example`) and
`.env.example` does not mention it. Every storefront proof in every batch report
silently depends on one hand-built database and two undocumented env vars.

---

## 5 · What this session changed, and restored

| | change | restored |
|---|---|---|
| `deservefirst_db` demo store | `locales` `['en']` → `['en','fr-CA']`, via `PATCH /auth/store-profile` (no SQL) | **yes**, back to `['en']`; sitemaps re-measured at 5/7/2/3/1 and `/fr-ca/*` back to 404 |
| `deservefirst_db` `users.locale` | **never touched** | still `en-US` |
| `deservefirst_db` TENOFF | no order placed | `usage_count` still **1** |
| `deservefirst_verify` (this session's own DB) | `users.locale` → `fr-CA`; one `order_lines` row + a shipping address on ORD-1002 | locale **restored to `en-US`** |
| worktree | `theme` symlink; one falsification component | both deleted, `git status` clean, `pnpm check` 840 green |

**Cleanup not completed, and it needs somebody with write access to the dev DB:**
**56 `checkouts` rows on `store_sf_demo` in `deservefirst_db`**, created between
`2026-12-22 05:53:50Z` and the post-cleanup re-runs (38 from the one full-stack
suite run that exercises `storefront-purchase.e2e`, the rest from the cart and
checkout probes, run twice — once before the contamination window and once after,
because re-deriving was worth more than a tidy row count). **0 orders placed.**
Raw SQL writes to the shared dev database were refused in this session, and the
platform exposes no admin route that deletes a checkout — which is itself worth
noting, since "delete the carts you open after the suite" is a standing
instruction in every batch brief with no supported way to do it.

Not mine, left in place: the **8 inert `draft`/`published` app rows** and their
`uninstalled` installations and `disabled` function deployments in
`deservefirst_db`, from the `app-platform` pod (see the contamination note above).

---

## 6 · Rework owed

Nothing in `apps/web`, `packages/ui` or the catalogues. Four figures to correct
where they were published:

1. `BLOCK-B.md` + `ACTIVE-AGENT-ISSUE.md` row 81 — `pnpm check` was **red**
   (4 `module-skeleton` violations, **B82-003**), 835 files.
2. `BLOCK-B.md` `files_changed` — **64** `apps/web` files touched (54 gaining a
   `t(`, 51 gaining a keyed title), not 58.
3. `BLOCK-B.md` `files_changed` — catalogues **1211 → 1296** and **1075 → 1166**,
   a delta of **+85 / +91**.
4. `BLOCK-B.md` + `GAP-REGISTER.md` B73-003 — the detector's count on the
   inherited tree is **129 across 69 files** (Banner 39 / Page 37 / AuthShell 25 /
   EntityList 8 / TextField 8 / SettingsCard 5 / NotStoredYet 4 / DetailScreen 3),
   not 92 across 57. The six tenant-sample placeholders and the "thirty not
   Banner or Page" attribution both stand.

And lines to add to `GAP-REGISTER.md` from §4: **N2** (users CRUD 500) and
**N3** (English statuses on a French list) are undiscovered product defects;
**N1** is the one to file first and assign, because it has already corrupted two
pods' evidence in a single afternoon; **N4** and **N5** are infrastructure the
fleet will hit again.
