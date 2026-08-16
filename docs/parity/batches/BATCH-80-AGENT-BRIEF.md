# Batch 80 — Agent brief (≥20h: English held in STATE, not markup — B74-001)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish the **state-literal** family Batch 74 dated. A French Files page draws a French spinner beside `Uploading df-b74-probe.png…`, because the busy text is `setBusy(\`Uploading ${file.name}…\`)` — a template literal assembled in an event handler, where no attribute sweep and no screen-title count would ever look. **13 English state literals across `apps/web`, 3 of them template literals.** The file name inside is the merchant's own (**B67-003**); the platform-written English around it is not.  
**Depends on:** Batch 79 **ACCEPT** (gender-neutral kit sentences; **B74-001** still dated).  
**Do not regress:** 8 `access.denied.*`; 72 `error.*`; 55 `redirect.*`; 43 `kit.*` / `panel.*`; 22 `chrome.*`; `FINISHED_SCREENS`; nav `labelKey`; Banner `wordKey`; Spinner `kit.loading`; `DiscountRuleError` `reason`+`params`; redirect `reason`+`params`; access 403 `reason`+`params`; gender-neutral `kit.selectAll` / `list.empty*` / `list.selected.*`; cart `return_to=//evil.test/x` **303 `/cart`**; localization **303 /**; store-not-found Accept-Language-only; `/fr-ca/checkout/{token}` **Paiement**; TENOFF; `notValid` bilingual; Request `notQuoted`; five handle units + five sitemaps; B68-003; B69-004; B67-003; B72-003; B73-003; B76-001; B77-001; B77-003; B78-001; B78-002; B79-001.

**Plan (human 2026-08-14):** When a pack opens a surface, the next pack finishes it. Batch 74 opened the kit and dated the state literals. Gift cards still wait on **B52-004**. Protocol replies stay English (**B69-004**). Token-audience 403s stay a **decision** (**B78-001**). Other screen titles stay **B73-003**. This pack: **the English a component holds in its state becomes keys**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; a sixth handle unit; policy `handle`; metaobject route (**B64-003**); machine-fill the rest of the admin French catalogue (136 absent); machine-fill **B73-003** working-path titles (Page `title=`, Banner `title=`, placeholders); translating token-audience 403s (**B78-001**); undeclared hook keys; Blogs nav; **B52-004**; gift-card English; translating protocol `Not found` / `405` (**B69-004**); **B51-003**; **B45-001**; a third shopper catalogue; granting `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**); inventing a public PATCH for `users.locale`; translating the `partners` brand suffix (**B72-003**); translating example placeholders (`Linen apron`, `/pages/summer-sale`); adding bulk actions to redirects.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 8.0 | **B74-001:** the 13 English state literals become catalogue keys. Shared shapes share keys — do not invent 13 unique sentences for "Uploading {name}…". The **file name** (or other merchant-typed value) travels as a `{param}`; the platform-written English around it does not (**B58-005** / **B67-003**). Prove: French seat, Files (or the screen that actually renders the busy line) no longer announces **Uploading …**; English locale unchanged. Restore locale. Write the detector first and run it against the tree you inherited — Batch 79's lesson: a gap filed as "13" is a hypothesis. |
| **B · Companion** | 3.0 | Same-batch any other state-held English you find with that detector. Do **not** machine-fill **B73-003** markup titles. Do **not** “finish” **B78-001**. Same-batch any **new** merchant-visible refusal (§9.24). Grow `FINISHED_SCREENS` only when a screen's working path is done. |
| **C · Locale / address regression** | 2.5 | Cart `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**. Store-not-found still Accept-Language only. French checkout still Paiement. Five sitemaps if you publish `fr-CA`. Request `notQuoted` `{status:"draft"}`. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403** `access.denied.permissionMissing`. Products list still **Vues** / **Sélectionner l’ensemble des produits** (Batch 79 wording — do not restore « tous les »). Redirects page still **Redirections d’URL** / **Cible introuvable**. Frame still Rechercher. French gift-cards 403 still « Votre rôle n’inclut pas giftCards.read. ». Filtered empty still « Pas de {plural} correspondant ». Redirect create still `reason: "redirect.rule.targetOffSite"`. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager `admin.menu` only; SEO; stale; banana 404; acme-us facets 3/3/4; gift if seat else **B52-004**; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | §9.24 on any new refusal. Catalogue tests `Object.hasOwn(EN/FR)` (**B71-002**). Do not “finish” **B69-004** / **B73-003** / **B78-001**. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.5 | Isolation; **both** `return_to` readers; gift codes never clear; SSRF; `preferredLocale` still one call site. A `{param}` must not carry platform-written English (**B58-005**). **Do not grant roles.** |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. French Files still prints **Uploading {name}…** as platform English → the centerpiece missed. Granting roles → **R11**. Translating token 403s → reopens **B78-001**. Translating protocol `Not found` → reopens **B69-004**. Translating `partners` → reopens **B72-003**. Machine-filling B73-003 markup titles → **R20**. Cart 303s off-site → **R5**. Restoring « tous les {plural} » → reopens **B77-002**. Regressing `access.denied.permissionMissing` or `redirect.rule.*` → **R32**.

---

## Why this pack

Batch 74 keyed the kit and left English in `useState`. A merchant who just watched a French spinner should not read **Uploading …** next to it. Attribute sweeps cannot see it; that is why it survived.

## Proof required

1. French admin: a state-held busy/status line that was English is now keyed; merchant-typed names stay as params. English locale unchanged. Restore locale.
2. French Products still **Sélectionner l’ensemble des produits** / **Vues** / **Rechercher**. Filtered empty still « Pas de commandes correspondant ». Working redirects still **Redirections d’URL** / **Cible introuvable**. French gift-cards 403 still keyed; wire still `access.denied.permissionMissing` `{permission:"giftCards.read"}`.
3. `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` still **422 `redirect.rule.targetOffSite`** `{to}` (not `reason: null`).
4. `POST /cart/add` `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**.
5. `/fr-ca/checkout/{live}` still **Paiement**; TENOFF still applies (`discount_code=TENOFF` then GET the 303); `NOSUCHCODE` still bilingual on the **422 body**.
6. Request draft accept still **422 `request.status.notQuoted` `{status:"draft"}`**. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**.
7. Do not regress five handle units / five sitemaps / isolation / SSRF / HookManager `admin.menu` only / B68-003 / B72-003 / B73-001 / B73-004 / B74-002 / B75-001 / B76-001 / B77-001 / B77-002 / B77-003 / B78-001 / B78-002 / B79-001.
8. Wall honesty vs ≥20h. Record a real `started_at` (do not copy Batch 79).

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; demo Host `demo.localhost` `:5100`. Login → `step: store-select` → `POST /2026-01/auth/switch-store` **`{storeId:"store_sf_demo"}`** (handle-only **401**). Facets **3/3/4** = **seed-store-us** (`acme-us`). Discounts live 422s = **acme-us**. Gift-cards 403 proof = **demo**.
- Do **not** grant `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**). No public PATCH for `users.locale` — SQL write, restore `en-US`.
- Cart cookie `df_request`. POSTs need `Origin: http://demo.localhost:5100`. Checkout field is **`discount_code`**. Read the **422 body** for `notValid`.
- Restore store locales. **Delete the carts you open after the suite, not before.** Leave seed request `req_82dd69b37423409f8ab96afc50b47301` draft v1. TENOFF `usage_count` stays **1**. Leave **B70ANALYST** archived.
- Sitemap unique `<loc>` on bilingual demo: five entity maps **10 / 14 / 4 / 6 / 2** (**36**) plus `sitemap_index_1.xml`'s store root (**37** total), every one 200; restored **5 / 7 / 2 / 3 / 1** plus index homepage.
- A merchant-typed file name may travel as a param; a platform-written English phrase may not (**B58-005** / **B67-003**).
- `FINISHED_SCREENS` currently holds the redirects route. Do not add Files unless that screen's working path is done — state keys alone are not a finished screen if titles stay **B73-003**.
- Seed draft accept params are `{status:"draft"}`. Do not write `{status:"submitted"}` in BLOCK B.
- Do not translate the five token-audience 403s (**B78-001**).
- French Products select-all is now **« Sélectionner l’ensemble des produits »** (Batch 79). Do not restore « tous les ».
