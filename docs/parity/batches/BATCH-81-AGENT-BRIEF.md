# Batch 81 — Agent brief (≥20h: working-path markup titles — B73-003)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish the **markup-title** family Batch 73 dated and Batch 80 left standing. After Batch 80, state-held English is keyed (`21 state.*`). The same screens still announce English in **Banner `title=` / Page `title=` / `placeholder=`** — the attributes a state-setter sweep cannot see. Count on file: **37 Banner `title=` / 23 Page `title=` / 9 `placeholder=`**. That count is a hypothesis.  
**Depends on:** Batch 80 **ACCEPT** (21 `state.*`; **B80-001** detector; **B73-003** still dated).  
**Do not regress:** 21 `state.*`; 8 `access.denied.*`; 72 `error.*`; 55 `redirect.*`; 43 `kit.*` / `panel.*`; 22 `chrome.*`; `FINISHED_SCREENS`; nav `labelKey`; Banner `wordKey`; Spinner `kit.loading`; `DiscountRuleError` `reason`+`params`; redirect `reason`+`params`; access 403 `reason`+`params`; gender-neutral `kit.selectAll` / `list.empty*` / `list.selected.*`; cart `return_to=//evil.test/x` **303 `/cart`**; localization **303 /**; store-not-found Accept-Language-only; `/fr-ca/checkout/{token}` **Paiement**; TENOFF; `notValid` bilingual; Request `notQuoted`; five handle units + five sitemaps; B68-003; B69-004; B67-003; B72-003; B74-001; B76-001; B77-001; B77-002; B77-003; B78-001; B78-002; B79-001; B80-001.

**Plan (human 2026-08-14):** When a pack opens a surface, the next pack finishes it. Batch 80 opened state and left markup titles. Gift cards still wait on **B52-004**. Protocol replies stay English (**B69-004**). Token-audience 403s stay a **decision** (**B78-001**). `partners` stays dated (**B72-003**). This pack: **the English a screen writes in Banner `title=` / Page `title=` / `placeholder=` becomes keys**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; a sixth handle unit; policy `handle`; metaobject route (**B64-003**); machine-fill the rest of the admin French catalogue (136 absent) as a dump; translating token-audience 403s (**B78-001**); undeclared hook keys; Blogs nav; **B52-004**; gift-card English; translating protocol `Not found` / `405` (**B69-004**); **B51-003**; **B45-001**; a third shopper catalogue; granting `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**); inventing a public PATCH for `users.locale`; translating the `partners` brand suffix (**B72-003**); translating tenant-shaped samples (`Linen apron`, `AP-01`, `GBP`, `My Store`, `/pages/summer-sale`) (**B67-003**); restoring « tous les {plural} »; adding bulk actions to redirects; “finishing” **B78-001**.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 8.0 | **B73-003:** Banner `title=` / Page `title=` / `placeholder=` English becomes catalogue keys. Shared shapes share keys — do not invent a unique sentence per screen for the same status. Tenant-shaped samples stay English (**B67-003**). Merchant-typed values travel as `{params}`; platform-written English does not (**B58-005**). New French agrees with nothing it is handed (**B77-002**). Prove: a French working-path screen that still announced English in a title or placeholder no longer does; English locale unchanged. Restore locale. **Write the detector first** and run it against the tree you inherited — Batch 79/80 lesson: a gap filed as 37/23/9 is a hypothesis. |
| **B · Companion** | 3.0 | Same-batch any other title/placeholder English that detector finds in those three attributes. Do **not** machine-fill the remaining 136 admin keys as a dump. Do **not** “finish” **B78-001**. Same-batch any **new** merchant-visible refusal (§9.24). Grow `FINISHED_SCREENS` only when a screen's working path is actually done (state **and** titles). Preserve the 21 `state.*` keys and **B80-001** (do not widen that rule onto markup). |
| **C · Locale / address regression** | 2.5 | Cart `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**. Store-not-found still Accept-Language only. French checkout still Paiement. Five sitemaps if you publish `fr-CA`. Request `notQuoted` `{status:"draft"}`. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403** `access.denied.permissionMissing`. Products list still **Vues** / **Sélectionner l’ensemble des produits** (do not restore « tous les »). Redirects page still **Redirections d’URL** / **Cible introuvable**. Frame still Rechercher. French gift-cards 403 still « Votre rôle n’inclut pas giftCards.read. ». Filtered empty still « Pas de {plural} correspondant ». Files busy still `t('state.upload.busy', { name })` — French « Téléversement de {name}… ». Redirect create still `reason: "redirect.rule.targetOffSite"`. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager `admin.menu` only; SEO; stale; banana 404; acme-us facets 3/3/4; gift if seat else **B52-004**; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | §9.24 on any new refusal. Catalogue tests `Object.hasOwn(EN/FR)` (**B71-002**). Do not “finish” **B69-004** / **B78-001** / **B72-003**. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.5 | Isolation; **both** `return_to` readers; gift codes never clear; SSRF; `preferredLocale` still one call site. A `{param}` must not carry platform-written English (**B58-005**). **Do not grant roles.** |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. French working-path titles still print platform English in Banner/Page/`placeholder=` → the centerpiece missed. Granting roles → **R11**. Translating token 403s → reopens **B78-001**. Translating protocol `Not found` → reopens **B69-004**. Translating `partners` → reopens **B72-003**. Machine-filling the remaining 136 admin keys as a dump → **R20**. Cart 303s off-site → **R5**. Restoring « tous les {plural} » → reopens **B77-002**. Widening **B80-001** onto markup titles → ships with sixty exceptions. Regressing `access.denied.permissionMissing` or `redirect.rule.*` or `state.upload.busy` → **R32** / **R20**. Scope the rewrite to the attributes the rule polices (Batch 80's first codemod replaced literals file-wide and broke eight screens).

---

## Why this pack

Batch 80 keyed state and left English in markup titles. A merchant who just watched a French spinner and a French busy line should not then read an English Banner title or Page h1 on the same screen. Attribute sweeps can see this; that is why it is the next finish, not a dump of 136 keys.

## Proof required

1. French admin: a working-path Banner `title=` / Page `title=` / `placeholder=` that was English is now keyed; tenant samples stay English. English locale unchanged. Restore locale.
2. French Products still **Sélectionner l’ensemble des produits** / **Vues** / **Rechercher**. Filtered empty still « Pas de commandes correspondant ». Working redirects still **Redirections d’URL** / **Cible introuvable**. French gift-cards 403 still keyed; wire still `access.denied.permissionMissing` `{permission:"giftCards.read"}`. Files still `t('state.upload.busy', { name })`.
3. `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` still **422 `redirect.rule.targetOffSite`** `{to}` (not `reason: null`).
4. `POST /cart/add` `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**.
5. `/fr-ca/checkout/{live}` still **Paiement**; TENOFF still applies (`discount_code=TENOFF` then GET the 303); `NOSUCHCODE` still bilingual on the **422 body**.
6. Request draft accept still **422 `request.status.notQuoted` `{status:"draft"}`**. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**.
7. Do not regress five handle units / five sitemaps / isolation / SSRF / HookManager `admin.menu` only / B68-003 / B72-003 / B73-001 / B73-004 / B74-001 / B74-002 / B75-001 / B76-001 / B77-001 / B77-002 / B77-003 / B78-001 / B78-002 / B79-001 / B80-001.
8. Wall honesty vs ≥20h. Record a real `started_at` (do not copy Batch 80).

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; demo Host `demo.localhost` `:5100`. Login → `step: store-select` → `POST /2026-01/auth/switch-store` **`{storeId:"store_sf_demo"}`** (handle-only **401**). Facets **3/3/4** = **seed-store-us** (`acme-us`). Discounts live 422s = **acme-us**. Gift-cards 403 proof = **demo**.
- Do **not** grant `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**). No public PATCH for `users.locale` — SQL write, restore `en-US`.
- Cart cookie `df_request`. POSTs need `Origin: http://demo.localhost:5100`. Checkout field is **`discount_code`**. Read the **422 body** for `notValid`.
- Restore store locales. **Delete the carts you open after the suite, not before.** Leave seed request `req_82dd69b37423409f8ab96afc50b47301` draft v1. TENOFF `usage_count` stays **1**. Leave **B70ANALYST** archived. Leave soft-deleted `df-b80-probe.png` / `df-b74-probe.png` (do not hard-delete behind the product).
- Sitemap unique `<loc>` on bilingual demo: five entity maps **10 / 14 / 4 / 6 / 2** (**36**) plus `sitemap_index_1.xml`'s store root (**37** total), every one 200; restored **5 / 7 / 2 / 3 / 1** plus index homepage.
- Tenant words stay English (`Linen apron`, `AP-01`, `GBP`, `My Store`). A `{param}` must not carry platform-written English (**B58-005**).
- `FINISHED_SCREENS` currently holds the redirects route. Do not add a screen unless its working path is done — titles without the rest is not *finished*.
- Seed draft accept params are `{status:"draft"}`. Do not write `{status:"submitted"}` in BLOCK B.
- Do not translate the five token-audience 403s (**B78-001**).
- French Products select-all stays **« Sélectionner l’ensemble des produits »**. Do not restore « tous les ».
- Preserve 21 `state.*`. Do not widen **B80-001** onto markup. Scope the rewrite to Banner `title=` / Page `title=` / `placeholder=` — file-wide replacement broke eight screens in Batch 80.
- Shared shapes share keys. *Only says it failed → one key; says what to do next → its own.* Batch 80 already keyed the state half of that family (`state.actionFailed` / `state.saveFailed`); do not invent a parallel title vocabulary for the same sentence.
