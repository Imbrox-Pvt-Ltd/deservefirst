# Batch 74 — Agent brief (≥20h: kit holes the attribute denylist cannot see — B73-004)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish the **kit** Batch 73 opened. The attribute denylist is green. Three shapes it cannot see still print English: `Spinner`'s default parameter `accessibilityLabel = 'Loading'`; `IndexTable`'s `label={… ?? \`Select item ${id}\`}`; Banner tone words `Note` / `Done` / `Warning` / `Error`. Same class as B73-001 — copy a screen reader hears that `aria-label="…"` grep cannot find.  
**Depends on:** Batch 73 **ACCEPT** (21 `kit.*` / `panel.*`; **B73-004** dated).  
**Do not regress:** 21 `kit.*` / `panel.*`; 22 `chrome.*`; nav `labelKey` + `t()` at the three frames; `DiscountRuleError` `reason`+`params`; cart `return_to=//evil.test/x` **303 `/cart`**; localization **303 /**; store-not-found Accept-Language-only; `/fr-ca/checkout/{token}` **Paiement**; TENOFF; `notValid` bilingual; Request `notQuoted`; five handle units + five sitemaps; B68-003; B69-004; B67-003; B72-003 (`partners` wordmark).

**Plan (human 2026-08-14):** When a pack opens a surface, the next pack finishes it. Batch 73 keyed the visible kit attributes and wrote the denylist. Gift cards still wait on **B52-004**. Protocol replies stay English (**B69-004**). Screen titles stay **B73-003** (do not machine-fill). This pack: **the kit holes the denylist cannot see become keys, and the rule learns those shapes**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; a sixth handle unit; policy `handle`; metaobject route (**B64-003**); machine-fill the rest of the admin French catalogue (136 absent); machine-fill **B73-003** screen `title=` / `placeholder=` literals; undeclared hook keys; Blogs nav section; **B52-004**; gift-card English; translating protocol `Not found` / `405` (**B69-004**); **B51-003**; **B45-001**; a third shopper catalogue; granting `discounts.manage` / `giftCards.manage` (**R11**); inventing a public PATCH for `users.locale`; translating the `partners` brand suffix (**B72-003**); translating example placeholders (`Linen apron`, `AP-01`, `GBP`, `My Store`) — those are tenant-shaped samples (**B67-003**).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 8.0 | **B73-004:** `Spinner` default `'Loading'`, `IndexTable` `` `Select item ${id}` `` fallback, and Banner `TONES[].word` (`Note` / `Done` / `Warning` / `Error`) become catalogue keys, en and fr, resolved at the render edge. Prove: a French page that draws a spinner / selectable row / untitled Banner no longer announces those English words. English locale unchanged. Restore locale. |
| **B · Companion** | 3.0 | Widen the twelfth test so a defaulted string prop and a `` label={`…`} `` / `` ?? `…` `` English fallback fail CI the way `aria-label="Dismiss"` already does. Sweep `packages/ui` for the same three shapes. Do **not** translate `partners`. Do **not** sweep `apps/web` titles (**B73-003**). |
| **C · Locale / address regression** | 2.5 | Cart `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**. Store-not-found still Accept-Language only. French checkout still Paiement. Five sitemaps if you publish `fr-CA`; otherwise name restore. Request `notQuoted`. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**. Frame chrome still French when locale is `fr-CA`. Products list still **Vues** / **Page précédente**. |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager `admin.menu` only; SEO; stale; banana 404; acme-us facets 3/3/4; gift if seat else **B52-004**; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | §9.24 on any new refusal. Do not add English-only merchant strings. Do not machine-fill admin French beyond this pack's kit keys. Do not “finish” **B69-004** or **B73-003**. Catalogue tests assert against `EN`/`FR` directly (**B71-002**). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.5 | Isolation; **both** `return_to` readers; gift codes never clear; SSRF; `preferredLocale` still one call site. Hook filter still must not invent closed vocab. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. French page that draws those controls still announces `Loading` / `Select item` / `Note:` → **R32 / R5**. Granting roles → **R11**. Undeclared hooks → **R10**. Allowlist expand → **R30**. Policy/metaobject handle → **R5**. Translating protocol `Not found` / `405` → reopens **B69-004**. Translating `partners` → reopens **B72-003**. Machine-filling **B73-003** screen titles → **R20**. A third shopper catalogue → **R13**. Cart 303s off-site → **R5**.

---

## Why this pack

Batch 73 wrote that a template literal is worse than a string literal, and that a default parameter is a place a hook cannot reach. It fixed those shapes on Tag / ListScreen / IndexFilters and left the same shapes on Spinner / IndexTable / Banner tones. The denylist they shipped greps attribute assignments; it cannot see a default in a parameter list or a `label={` fallback. That is the next slice, not a new surface.

## Proof required

1. French admin (`users.locale` `fr-CA`, restored after): a page that draws Spinner / selectable IndexTable / untitled Banner no longer announces `Loading` / `Select item …` / `Note:` (whichever actually appear). Products list still Vues / Page précédente. Frame chrome still Rechercher. English locale unchanged.
2. The twelfth test (or its successor) fails if those three shapes return. Catalogue tests still `Object.hasOwn(EN/FR)`.
3. `POST /cart/add` `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**.
4. `/fr-ca/checkout/{live}` still **Paiement**; TENOFF still applies (`discount_code=TENOFF` then GET the 303); `NOSUCHCODE` still bilingual on the **422 body**.
5. Request draft accept still **422 `request.status.notQuoted`**. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403** `discounts.manage`.
6. Do not regress five handle units / five sitemaps / isolation / SSRF / HookManager `admin.menu` only / B68-003 / B72-003 / B73-001.
7. Wall honesty vs ≥20h. Record a real `started_at` (do not copy Batch 73).

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; demo Host `demo.localhost` `:5100`. Login → `step: store-select` → `POST /auth/switch-store` `{storeId:"store_sf_demo"}`. Facets **3/3/4** = **seed-store-us** (handle `acme-us`). Discounts live 422s = **acme-us**. Gift E2E stays **B52-004**.
- Do **not** grant `discounts.manage` on demo (**R11**).
- There is **no public PATCH for `users.locale`**. Previous packs used a one-off SQL write on `users.locale` and restored `en-US`. Restore after proof. Do not ship a locale-save product in this pack.
- Cart cookie `df_request`. POSTs need `Origin: http://demo.localhost:5100`. Localization needs `form_type=localization` and `locale_code`. Checkout discount field is **`discount_code`** (not `discount`). Read the **422 body** for `notValid`; a later GET loses the notice.
- Restore store locales after bilingual proof. Clean checkouts. Leave seed requests `draft` version 1. Do not leave TENOFF `usage_count` raised.
- Leave **B70ANALYST** archived on acme-us. Do not translate `Not found` / `Method not allowed` / gift-card `message` / `partners`.
- Shopper catalogue stays `shopper-messages.ts`. Admin keys go in existing i18n files.
- Sitemap unique `<loc>` count on bilingual demo is **36** (not 37), every one 200; restored **5 / 7 / 2 / 3 / 1**.
- Spinner / untitled Banner may be absent from Products SSR — prove on a page that draws them, or pin the source and the widened test.
