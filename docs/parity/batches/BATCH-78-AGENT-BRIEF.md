# Batch 78 — Agent brief (≥20h: a permission denial still an English sentence — B77-001)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish the **refusal** Batch 77 opened while proving ErrorState. The failure page is French (`Cartes-cadeaux`, « Impossible de charger les cartes-cadeaux. »). The line underneath is still English, with **no `reason`** on the wire: `No assigned role grants "giftCards.read".` Same class as **B74-002** before Batch 75 keyed the redirect refusals.  
**Depends on:** Batch 77 **ACCEPT** (ErrorState keyed; **B77-001** dated).  
**Do not regress:** 72 `error.*`; 55 `redirect.*`; 43 `kit.*` / `panel.*`; 22 `chrome.*`; `FINISHED_SCREENS`; nav `labelKey`; Banner `wordKey`; Spinner `kit.loading`; `DiscountRuleError` `reason`+`params`; redirect `reason`+`params`; cart `return_to=//evil.test/x` **303 `/cart`**; localization **303 /**; store-not-found Accept-Language-only; `/fr-ca/checkout/{token}` **Paiement**; TENOFF; `notValid` bilingual; Request `notQuoted`; five handle units + five sitemaps; B68-003; B69-004; B67-003; B72-003; B73-003; B74-001; B76-001; B77-002; B77-003.

**Plan (human 2026-08-14):** When a pack opens a surface, the next pack finishes it. Batch 77 keyed the shared failure page and left the permission sentence English. Gift cards still wait on **B52-004**. Protocol replies stay English (**B69-004**). Other screen titles stay **B73-003**. State literals stay **B74-001**. The plural-gender seam stays **B77-002**. This pack: **the 403 envelope becomes reason+params+en/fr+UI t()**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; a sixth handle unit; policy `handle`; metaobject route (**B64-003**); machine-fill the rest of the admin French catalogue (136 absent); machine-fill **B73-003** working-path titles; machine-fill **B74-001** state literals; inventing plural-gender machinery for **B77-002**; undeclared hook keys; Blogs nav; **B52-004**; gift-card English; translating protocol `Not found` / `405` (**B69-004**); **B51-003**; **B45-001**; a third shopper catalogue; granting `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**); inventing a public PATCH for `users.locale`; translating the `partners` brand suffix (**B72-003**); translating example placeholders (`Linen apron`, `/pages/summer-sale`).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 8.0 | **B77-001:** the permission 403 envelope ships `reason` + `{params}` + en/fr catalogue entries + the screen `t(reason, params)`. The permission **name** is the param (`giftCards.read`), not a platform-written English sentence (**B58-005**). Batch 77's `message` decision stays for genuine diagnostics (`fetch failed`); a permission denial is not that. Prove: French seat, `/store/demo/gift_cards` (the seat's own 403 — **do not grant the role**) no longer announces `No assigned role grants "giftCards.read".`; wire carries `reason` (not `reason: null`); English locale unchanged. Restore locale. |
| **B · Companion** | 3.0 | Same-batch any other **merchant-visible 403** in that envelope you touch (§9.24) — `This action needs "…"`, support-session, module-disabled, not-entitled — if they reach a screen as English. Do **not** boil every older English `detail` in `apps/web/app/actions`. Do **not** invent plural-gender machinery for **B77-002**. Do **not** machine-fill B73-003 / B74-001. |
| **C · Locale / address regression** | 2.5 | Cart `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**. Store-not-found still Accept-Language only. French checkout still Paiement. Five sitemaps if you publish `fr-CA`. Request `notQuoted`. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**. Products list still **Vues** / **Sélectionner tous les produits**. Redirects page still **Redirections d’URL** / **Cible introuvable**. Frame still Rechercher. ErrorState still « Impossible de charger {resource}. ». Redirect create still `reason: "redirect.rule.targetOffSite"`. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager `admin.menu` only; SEO; stale; banana 404; acme-us facets 3/3/4; gift if seat else **B52-004**; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | §9.24 on the 403 envelope and any new refusal. Catalogue tests `Object.hasOwn(EN/FR)` (**B71-002**). Do not “finish” **B69-004** / **B73-003** / **B74-001** / **B77-002**. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.5 | Isolation; **both** `return_to` readers; gift codes never clear; SSRF; `preferredLocale` still one call site. A `{param}` must not carry platform-written English (**B58-005**). **Do not grant roles** — the 403 used for the proof is the seat's own. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. French gift-cards failure page still prints `No assigned role grants "giftCards.read".` → **R32 / R5**. Translating only in the UI while the API still sends English with `reason: null` → **R32**. Granting `giftCards.read` / `giftCards.manage` / `discounts.manage` to produce a different page → **R11**. New refusal without reason+params+en/fr+UI t() → **R32**. Translating protocol `Not found` → reopens **B69-004**. Translating `partners` → reopens **B72-003**. Machine-filling B73-003 / B74-001 / B77-002 → **R20**. Cart 303s off-site → **R5**. Regressing ErrorState French titles or `redirect.rule.*` → **R32**.

---

## Why this pack

Batch 77 made the failure page tell the truth in French and left the permission sentence in English. A merchant who just read « Impossible de charger les cartes-cadeaux. » should not look down and see `No assigned role grants "giftCards.read".` That is the half-translated state these packs exist to end. The page is done; the envelope it displayed is not.

## Proof required

1. French admin `/store/demo/gift_cards` (real 403, **no role granted**): page title still **Cartes-cadeaux**; load sentence still « Impossible de charger les cartes-cadeaux. »; the line underneath is **French** (keyed), **zero** `No assigned role`. Wire `reason` is a key; `{permission}` is the identifier, not a sentence. English locale unchanged. Restore locale.
2. 72 `error.*` + 55 `redirect.*` + 43 `kit.*` / `panel.*` + 22 `chrome.*` still both languages. Working redirects still **Redirections d’URL** / **Cible introuvable**. Products still Vues / Sélectionner tous les produits. Frame still Rechercher.
3. `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` still **422 `redirect.rule.targetOffSite`** `{to}` (not `reason: null`).
4. `POST /cart/add` `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**.
5. `/fr-ca/checkout/{live}` still **Paiement**; TENOFF still applies (`discount_code=TENOFF` then GET the 303); `NOSUCHCODE` still bilingual on the **422 body**.
6. Request draft accept still **422 `request.status.notQuoted` `{status:"draft"}`** — the seed is **draft**, not submitted. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**.
7. Do not regress five handle units / five sitemaps / isolation / SSRF / HookManager `admin.menu` only / B68-003 / B72-003 / B73-001 / B73-004 / B74-002 / B75-001 / B76-001 / B77-003.
8. Wall honesty vs ≥20h. Record a real `started_at` (do not copy Batch 77).

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; demo Host `demo.localhost` `:5100`. Login → `step: store-select` → `POST /auth/switch-store`. Facets **3/3/4** = **seed-store-us** (`acme-us`). Discounts live 422s = **acme-us**. Gift-cards 403 proof = **demo** (this seat has no `giftCards.read`).
- Do **not** grant `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**). No public PATCH for `users.locale` — SQL write, restore `en-US`.
- Cart cookie `df_request`. POSTs need `Origin: http://demo.localhost:5100`. Checkout field is **`discount_code`**. Read the **422 body** for `notValid`.
- Restore store locales. **Delete the carts you open** — Batch 77 claimed cleaned and left three requests + one checkout at `05:43:36Z`. Leave seed request `req_82dd69b37423409f8ab96afc50b47301` draft v1. TENOFF `usage_count` stays **1**. Leave **B70ANALYST** archived.
- Sitemap unique `<loc>` on bilingual demo: five entity maps **10 / 14 / 4 / 6 / 2** (**36**) plus `sitemap_index_1.xml`'s store root (**37** total), every one 200; restored **5 / 7 / 2 / 3 / 1** plus index homepage.
- A permission identifier may travel as a param; a platform-written English phrase may not (**B58-005**). `{permission}` = `giftCards.read` is a code. Assembling `"No assigned role grants"` into the param is the defect.
- The 403 lives in `access-evaluator.ts` (`No assigned role grants "${permission}".`) and the envelope in `main.ts` (`This action needs "${permission}".`). Key the envelope, not one screen's `error.message` fallback.
- `ErrorState` `message` still passes through `t()`: a key translates; an English diagnostic passes through. After this pack the 403 should arrive as a **key**, not as English prose the component is asked to leave alone.
- `FINISHED_SCREENS` currently holds the redirects route. Do not add gift_cards — the working path is still **B52-004**.
- Seed draft accept params are `{status:"draft"}`. Do not write `{status:"submitted"}` in BLOCK B.
