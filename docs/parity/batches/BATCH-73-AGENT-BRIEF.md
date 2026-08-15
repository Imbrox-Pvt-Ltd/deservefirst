# Batch 73 — Agent brief (≥20h: kit leftover English attributes — B72-004)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§2.2**, **§3.5.2 / R22**, **§3.6.1 (≥~20h)**, **§3.15 / R25**, **§4.11 / R33**, **§4.10 / R30**, **§4.9.4 / R32 / §9.24**, §4.6, §4.9, §5–§6 · ADR 0002 · ADR 0007 · **§9.20–§9.24**  
**Sized for:** **≥ ~20 hours** continuous coding-agent work — **binding**.  
**Track:** **B** (product) — finish the **accessibility chrome** Batch 72 opened. The **frames** are French (`Rechercher`, `Principale`, `Voir en tant que`). The **kit** still prints English literals: `aria-label="Dismiss"`, `aria-label="Pagination"`, `aria-label="Views"`, and the timeline `placeholder="Leave a comment…"`. Same class as B71-005 / B72-002: attributes a screen reader hears that a screenshot of the discounts rail cannot show.  
**Depends on:** Batch 72 **ACCEPT** (frame `chrome.*`; **B72-004** dated).  
**Do not regress:** 22 `chrome.*` keys; nav `labelKey` + `t()` at the three frames; 34 `discounts.*` keys both languages; `DiscountRuleError` `reason`+`params`; cart `return_to=//evil.test/x` **303 `/cart`**; localization **303 /**; store-not-found Accept-Language-only; `/fr-ca/checkout/{token}` **Paiement**; TENOFF; `notValid` bilingual; Request `notQuoted`; five handle units + five sitemaps; B68-003; B69-004; B67-003; B72-003 (`partners` wordmark).

**Plan (human 2026-08-14):** When a pack opens a surface, the next pack finishes it. Batch 72 keyed the frame and named the remaining kit attributes. Gift cards still wait on **B52-004**. Protocol replies stay English (**B69-004**). This pack: **the kit's leftover attributes become keys**.

**Out of scope:** Knex/Kysely/ORM; Postgres cutover; a sixth handle unit; policy `handle`; metaobject route (**B64-003**); machine-fill the rest of the admin French catalogue (136 absent); undeclared hook keys; Blogs nav section; **B52-004**; gift-card English; translating protocol `Not found` / `405` (**B69-004**); **B51-003**; **B45-001**; a third shopper catalogue; granting `discounts.manage` / `giftCards.manage` (**R11**); inventing a public PATCH for `users.locale`; translating the `partners` brand suffix (**B72-003**); translating example placeholders (`Linen apron`, `AP-01`, `GBP`, `My Store`) — those are tenant-shaped samples (**B67-003**).

---

## Hour budget (binding — must total ≥20h)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · Centerpiece** | 8.0 | **B72-004:** every leftover `placeholder="…"` / `aria-label="…"` in `packages/ui/src/kit` and `packages/ui/src/templates/toolkit-panels.tsx` becomes a catalogue key, en and fr, resolved at the render edge. Prove: `users.locale='fr-CA'`, a page that actually renders those controls (Products list for Views/Pagination; a Banner if one is in the document; a timeline panel for the comment field) no longer has the English literals. English locale unchanged. Restore locale. |
| **B · Companion** | 3.0 | Sweep `packages/ui` for any remaining literal `placeholder="` / `aria-label="` / `alt="` / `title="` that is platform copy (not a tenant sample, not a brand lockup). Same keys if they share chrome; do not invent a second vocabulary. Do **not** translate `partners`. Do **not** translate `Linen apron`. |
| **C · Locale / address regression** | 2.5 | Cart `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**. Store-not-found still Accept-Language only. French checkout still Paiement. Five sitemaps if you publish `fr-CA`; otherwise name restore. Request `notQuoted`. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403**. Frame chrome still French when locale is `fr-CA` (`placeholder="Rechercher"`). |
| **D · Dialect / adapter** | 1.0 | dialect:check 28/28+; debt 0/0/0. |
| **E · Pilot regression** | 2.5 | HookManager `admin.menu` only; SEO; stale; banana 404; acme-us facets 3/3/4; gift if seat else **B52-004**; page-2; LIVE_ARTICLE; ads.decide. |
| **F · Standards migrate-on-touch** | 1.0 | §9.24 on any new refusal. Do not add English-only merchant strings. Do not machine-fill admin French beyond this pack's kit keys. Do not “finish” **B69-004**. Catalogue tests assert against `EN`/`FR` directly (**B71-002**). |
| **G · Exact-clone if captures** | 0.5 | Else B25-005 blocked. |
| **H · Security + compose** | 1.5 | Isolation; **both** `return_to` readers; gift codes never clear; SSRF; `preferredLocale` still one call site. Hook filter still must not invent closed vocab. `admin.menu` contributors still degrade to English `label` by design. |
| **Total** | **≥20.0** | |

**Hand-off rule:** Wall **&lt; 10h** with A incomplete → **REJECT R9**. French products (or discounts) page still `aria-label="Pagination"` / `"Views"` if those controls render → **R32 / R5**. Granting roles → **R11**. Undeclared hooks → **R10**. Allowlist expand → **R30**. Policy/metaobject handle → **R5**. Translating protocol `Not found` / `405` → reopens **B69-004**. Translating `partners` → reopens **B72-003**. A third shopper catalogue → **R13**. Cart 303s off-site → **R5**. Machine-filling the remaining 136 admin keys → **R20**.

---

## Why this pack

Batch 72 keyed the frame and wrote that a translation audit which reads rendered text has a blind spot the size of the accessibility layer. Proving the French discounts page showed Search gone — and a grep of `packages/ui` still finds Dismiss / Pagination / Views / Leave a comment. That is the next slice, not a new surface.

## Proof required

1. French admin (`users.locale` `fr-CA`, restored after): a page that renders the kit controls no longer has `aria-label="Pagination"` / `"Views"` / `"Dismiss"` / `placeholder="Leave a comment…"` (whichever actually appear). Frame chrome still Rechercher. English locale unchanged.
2. Nav `labelKey` still resolves; 22 `chrome.*` + 34 `discounts.*` keys still both languages.
3. `POST /cart/add` `return_to=//evil.test/x` still **303 `/cart`**. Localization still **303 /**.
4. `/fr-ca/checkout/{live}` still **Paiement**; TENOFF still applies; `NOSUCHCODE` still bilingual.
5. Request draft accept still **422 `request.status.notQuoted`**. acme-us `POST /discounts` `{code:'BAD CODE'}` still **422 `discount.rule.codeCharacters`**. Demo still **403** `discounts.manage`.
6. Do not regress five handle units / five sitemaps / isolation / SSRF / HookManager `admin.menu` only / B68-003 / B72-003.
7. Wall honesty vs ≥20h. Record a real `started_at` (do not copy Batch 72). Catalogue tests still assert `Object.hasOwn(EN/FR)`, not through `createTranslator`.

## Concrete coder notes

- Seed: `dev@acme.test` / `a-perfectly-fine-passphrase`; demo Host `demo.localhost` `:5100`. Login → `step: store-select` → `POST /auth/switch-store` `{storeId:"store_sf_demo"}`. Facets **3/3/4** = **seed-store-us** (handle `acme-us`). Discounts live 422s = **acme-us**. Gift E2E stays **B52-004**.
- Do **not** grant `discounts.manage` on demo (**R11**).
- There is **no public PATCH for `users.locale`**. Previous packs used a one-off SQL write on `users.locale` and restored `en-US`. Restore after proof. Do not ship a locale-save product in this pack.
- Cart cookie `df_request`. POSTs need `Origin: http://demo.localhost:5100`. Localization needs `form_type=localization` and `locale_code`.
- Restore store locales after bilingual proof. Clean checkouts. Leave seed requests `draft` version 1. Do not leave TENOFF `usage_count` raised.
- Leave **B70ANALYST** archived on acme-us. Do not translate `Not found` / `Method not allowed` / gift-card `message` / `partners`.
- Shopper catalogue stays `shopper-messages.ts`. Admin keys go in existing i18n files.
- Pagination / Views may be absent from a discounts SSR — prove them on a page that actually draws them (Products list), or say so and pin the source.
