# Batch 79 — Agent brief (≥20h: a plural takes the sentence's gender — B77-002)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish the **gender seam** Batch 77 opened while designing resource nouns. `kit.selectAll` is « Sélectionner tous les {plural} ». Batch 76 gave the redirects table « redirections ». Together they read **« Sélectionner tous les redirections »** — *tous* for a feminine noun. It does not render today (no bulk actions on that table) and Products is masculine, which is why nobody has seen it. `list.selected.all` has the same seam with a participle.  
**Depends on:** Batch 78 **ACCEPT** (403 envelope keyed; **B77-002** still dated).  
**Do not regress:** 8 `access.denied.*`; 72 `error.*`; 55 `redirect.*`; 43 `kit.*` / `panel.*`; 22 `chrome.*`; `FINISHED_SCREENS`; nav `labelKey`; Banner `wordKey`; Spinner `kit.loading`; `DiscountRuleError` `reason`+`params`; redirect `reason`+`params`; access 403 `reason`+`params`; cart `return_to=//evil.test/x` **303 `/cart`**; localization **303 /**; store-not-found Accept-Language-only; `/fr-ca/checkout/{token}` **Paiement**; TENOFF; `notValid` bilingual; Request `notQuoted`; five handle units + five sitemaps; B68-003; B69-004; B67-003; B72-003; B73-003; B74-001; B76-001; B77-001; B77-003; B78-001; B78-002.

**Plan (human 2026-08-14):** When a pack opens a surface, the next pack finishes it. Batch 77 opened the noun-phrase seam and dated it. Batch 78 finished the 403 under the failure page. Gift cards still wait on **B52-004**. Protocol replies stay English (**B69-004**). Token-audience 403s stay a **decision** (**B78-001**). Other screen titles stay **B73-003**. State literals stay **B74-001**. This pack: **the plural interpolated into a French sentence carries its own gender**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; a sixth handle unit; policy `handle`; metaobject route (**B64-003**); machine-fill the rest of the admin French catalogue (136 absent); machine-fill **B73-003** working-path titles; machine-fill **B74-001** state literals; translating token-audience 403s (**B78-001**); undeclared hook keys; Blogs nav; **B52-004**; gift-card English; translating protocol `Not found` / `405` (**B69-004**); **B51-003**; **B45-001**; a third shopper catalogue; granting `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**); inventing a public PATCH for `users.locale`; translating the `partners` brand suffix (**B72-003**); translating example placeholders (`Linen apron`, `/pages/summer-sale`); adding bulk actions to redirects just to manufacture a screenshot.

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 8.0 | **B77-002:** `kit.selectAll` and `list.selected.all` (and any peer that interpolates `{plural}` into a gendered French sentence) stop assuming masculine. Prefer the Batch 77 pattern: the noun phrase carries its own determiner / agreement, because `resourceName` also feeds the table caption where an article would be wrong. Do **not** add ICU plural machinery unless that is the only honest fix, and if you do, prove it rather than importing a library for one string. Prove: French Products still **Sélectionner tous les produits** (masculine must not break); a feminine resource interpolated into `kit.selectAll` is grammatical (source + unit — redirects has no bulk box today). English locale unchanged. Restore locale. |
| **B · Companion** | 3.0 | Same-batch any other kit/list string with the same seam (`list.selected.one` / `some` already split by count — do not regress **B74-003**). Do **not** machine-fill B73-003 / B74-001. Do **not** “finish” **B78-001**. Same-batch any **new** merchant-visible refusal (§9.24). |
| **C · Locale / address regression** | 2.5 | Cart `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**. Store-not-found still Accept-Language only. French checkout still Paiement. Five sitemaps if you publish `fr-CA`. Request `notQuoted` `{status:"draft"}`. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403** `access.denied.permissionMissing`. Products list still **Vues**. Redirects page still **Redirections d’URL** / **Cible introuvable**. Frame still Rechercher. French gift-cards 403 still « Votre rôle n’inclut pas giftCards.read. ». Redirect create still `reason: "redirect.rule.targetOffSite"`. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager `admin.menu` only; SEO; stale; banana 404; acme-us facets 3/3/4; gift if seat else **B52-004**; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | §9.24 on any new refusal. Catalogue tests `Object.hasOwn(EN/FR)` (**B71-002**). Do not “finish” **B69-004** / **B73-003** / **B74-001** / **B78-001**. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.5 | Isolation; **both** `return_to` readers; gift codes never clear; SSRF; `preferredLocale` still one call site. A `{param}` must not carry platform-written English (**B58-005**). **Do not grant roles.** |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. French Products breaks to *toutes les produits* or English → the centerpiece missed. Granting roles → **R11**. Translating token 403s → reopens **B78-001**. Translating protocol `Not found` → reopens **B69-004**. Translating `partners` → reopens **B72-003**. Machine-filling B73-003 / B74-001 → **R20**. Cart 303s off-site → **R5**. Regressing `access.denied.permissionMissing` or `redirect.rule.*` → **R32**. Adding bulk actions to redirects only to take a screenshot → **R5**.

---

## Why this pack

Batch 77 taught the catalogue that a French noun must carry its own article (`les redirections`, `ce produit`) and then left `kit.selectAll` assembling *tous les* + noun. That is the half-translated state these packs exist to end. The 403 under the failure page is done; the kit sentence that will one day sit on a feminine table is not.

## Proof required

1. French Products list still **Sélectionner tous les produits** / **Vues** / **Rechercher**. A feminine `{plural}` interpolated into `kit.selectAll` is grammatical (unit + source). English locale unchanged. Restore locale.
2. 8 `access.denied.*` + 72 `error.*` + 55 `redirect.*` + 43 `kit.*` / `panel.*` + 22 `chrome.*` still both languages. Working redirects still **Redirections d’URL** / **Cible introuvable**. French gift-cards 403 still keyed; wire still `access.denied.permissionMissing` `{permission:"giftCards.read"}`.
3. `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` still **422 `redirect.rule.targetOffSite`** `{to}` (not `reason: null`).
4. `POST /cart/add` `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**.
5. `/fr-ca/checkout/{live}` still **Paiement**; TENOFF still applies (`discount_code=TENOFF` then GET the 303); `NOSUCHCODE` still bilingual on the **422 body**.
6. Request draft accept still **422 `request.status.notQuoted` `{status:"draft"}`**. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**.
7. Do not regress five handle units / five sitemaps / isolation / SSRF / HookManager `admin.menu` only / B68-003 / B72-003 / B73-001 / B73-004 / B74-002 / B75-001 / B76-001 / B77-001 / B77-003 / B78-001 / B78-002.
8. Wall honesty vs ≥20h. Record a real `started_at` (do not copy Batch 78).

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; demo Host `demo.localhost` `:5100`. Login → `step: store-select` → `POST /2026-01/auth/switch-store` **`{storeId:"store_sf_demo"}`** (handle-only **401**). Facets **3/3/4** = **seed-store-us** (`acme-us`). Discounts live 422s = **acme-us**. Gift-cards 403 proof = **demo**.
- Do **not** grant `discounts.manage` / `giftCards.manage` / `giftCards.read` (**R11**). No public PATCH for `users.locale` — SQL write, restore `en-US`.
- Cart cookie `df_request`. POSTs need `Origin: http://demo.localhost:5100`. Checkout field is **`discount_code`**. Read the **422 body** for `notValid`.
- Restore store locales. **Delete the carts you open after the suite, not before** — `pnpm run ci` writes demo requests. Leave seed request `req_82dd69b37423409f8ab96afc50b47301` draft v1. TENOFF `usage_count` stays **1**. Leave **B70ANALYST** archived.
- Sitemap unique `<loc>` on bilingual demo: five entity maps **10 / 14 / 4 / 6 / 2** (**36**) plus `sitemap_index_1.xml`'s store root (**37** total), every one 200; restored **5 / 7 / 2 / 3 / 1** plus index homepage.
- A permission identifier may travel as a param; a platform-written English phrase may not (**B58-005**).
- `FINISHED_SCREENS` currently holds the redirects route. Do not add gift_cards — the working path is still **B52-004**.
- Seed draft accept params are `{status:"draft"}`. Do not write `{status:"submitted"}` in BLOCK B.
- Do not translate the five token-audience 403s (**B78-001**).
