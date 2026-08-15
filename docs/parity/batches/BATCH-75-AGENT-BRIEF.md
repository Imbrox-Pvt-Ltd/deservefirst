# Batch 75 — Agent brief (≥20h: redirect refusal still an English sentence — B74-002)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish the **refusal** Batch 74 opened while proving Banner tones. The banner chrome is French (`Erreur :`, `Fermer`). The sentence inside is still English, with **no `reason`** on the wire: `"/not-a-path" → "also-not-a-path": a redirect may only point at a path on this store…`. Same class as **B70-001** before DiscountRuleError grew keys.  
**Depends on:** Batch 74 **ACCEPT** (kit holes closed; **B74-002** dated).  
**Do not regress:** 43 `kit.*` / `panel.*`; 22 `chrome.*`; nav `labelKey`; Banner `wordKey`; Spinner `kit.loading`; `DiscountRuleError` `reason`+`params`; cart `return_to=//evil.test/x` **303 `/cart`**; localization **303 /**; store-not-found Accept-Language-only; `/fr-ca/checkout/{token}` **Paiement**; TENOFF; `notValid` bilingual; Request `notQuoted`; five handle units + five sitemaps; B68-003; B69-004; B67-003; B72-003; B73-003; B74-001.

**Plan (human 2026-08-14):** When a pack opens a surface, the next pack finishes it. Batch 74 keyed the kit and raised an untitled Banner by refusing a redirect — and the refusal was English. Gift cards still wait on **B52-004**. Protocol replies stay English (**B69-004**). Screen titles stay **B73-003**. State literals stay **B74-001**. This pack: **the redirect refusal becomes reason+params+en/fr+UI t()**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; a sixth handle unit; policy `handle`; metaobject route (**B64-003**); machine-fill the rest of the admin French catalogue (136 absent); machine-fill **B73-003** screen titles; machine-fill **B74-001** state literals; undeclared hook keys; Blogs nav; **B52-004**; gift-card English; translating protocol `Not found` / `405` (**B69-004**); **B51-003**; **B45-001**; a third shopper catalogue; granting `discounts.manage` / `giftCards.manage` (**R11**); inventing a public PATCH for `users.locale`; translating the `partners` brand suffix (**B72-003**); translating example placeholders (`Linen apron`).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 8.0 | **B74-002:** every merchant-visible redirect-create refusal ships `reason` + `{params}` + en/fr catalogue entries + the screen `t(reason, params)`. Prove: French seat, a refused create, the banner announces **Erreur :** and the **sentence is French**, not the English path-only lecture. Wire carries `reason` (not `reason: null`). English locale unchanged. Restore locale. Do not grant roles. |
| **B · Companion** | 3.0 | Same-batch any other **new or touched** merchant-visible refusal on that route (§9.24). Do **not** boil every older English `detail` in `apps/web/app/actions`. Do **not** machine-fill B73-003 / B74-001. |
| **C · Locale / address regression** | 2.5 | Cart `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**. Store-not-found still Accept-Language only. French checkout still Paiement. Five sitemaps if you publish `fr-CA`. Request `notQuoted`. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**. Products list still **Vues** / **Sélectionner tous les produits**. Frame still Rechercher. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager `admin.menu` only; SEO; stale; banana 404; acme-us facets 3/3/4; gift if seat else **B52-004**; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | §9.24 on any new refusal. Catalogue tests `Object.hasOwn(EN/FR)` (**B71-002**). Do not “finish” **B69-004** / **B73-003** / **B74-001**. |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.5 | Isolation; **both** `return_to` readers; gift codes never clear; SSRF; `preferredLocale` still one call site. A `{param}` must not carry platform-written English (**B58-005**). |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. French refused redirect still prints the English sentence → **R32 / R5**. Granting roles → **R11**. New refusal without reason+params+en/fr+UI t() → **R32**. Translating protocol `Not found` → reopens **B69-004**. Translating `partners` → reopens **B72-003**. Machine-filling B73-003 / B74-001 → **R20**. Cart 303s off-site → **R5**.

---

## Why this pack

Batch 74 proved an untitled Banner can announce **Erreur :** and still leave the merchant reading English. That is the half-translated state these packs exist to end. The kit is done; the refusal it displayed is not.

## Proof required

1. French admin: refused redirect create → banner chrome French **and** the sentence French; wire `reason` is a key; params do not carry platform English. English locale unchanged. Restore locale.
2. 43 `kit.*` / `panel.*` + 22 `chrome.*` still both languages. Products list still Vues / Sélectionner tous les produits. Frame still Rechercher.
3. `POST /cart/add` `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**.
4. `/fr-ca/checkout/{live}` still **Paiement**; TENOFF still applies (`discount_code=TENOFF` then GET the 303); `NOSUCHCODE` still bilingual on the **422 body**.
5. Request draft accept still **422 `request.status.notQuoted`**. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**.
6. Do not regress five handle units / five sitemaps / isolation / SSRF / HookManager `admin.menu` only / B68-003 / B72-003 / B73-001 / B73-004.
7. Wall honesty vs ≥20h. Record a real `started_at` (do not copy Batch 74).

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; demo Host `demo.localhost` `:5100`. Login → `step: store-select` → `POST /auth/switch-store`. Facets **3/3/4** = **seed-store-us** (`acme-us`). Discounts live 422s = **acme-us**.
- Do **not** grant `discounts.manage` (**R11**). No public PATCH for `users.locale` — SQL write, restore `en-US`.
- Cart cookie `df_request`. POSTs need `Origin: http://demo.localhost:5100`. Checkout field is **`discount_code`**. Read the **422 body** for `notValid`.
- Restore store locales. Clean checkouts. Leave seed request `req_82dd69b37423409f8ab96afc50b47301` draft v1. TENOFF `usage_count` stays **1**. Leave **B70ANALYST** archived.
- Sitemap unique `<loc>` on bilingual demo is **36** (not 37), every one 200; restored **5 / 7 / 2 / 3 / 1**.
- A path the merchant typed may travel as a param; a platform-written English phrase may not (**B58-005**).
