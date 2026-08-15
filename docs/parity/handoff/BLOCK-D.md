### PARITY_VERDICT
batch: 74
verdict: ACCEPT
gaps_accepted: B73-004 closed (22 `kit.*` / `panel.*` keys en/fr, 21 → 43; Spinner default moved into the body → `t('kit.loading')`; IndexTable `t('kit.selectAll', { plural })` / `t('kit.selectRow.item', { id })`; Banner `TONES[].word` → `wordKey`; same four shapes swept across `packages/ui`); B74-003 `1 sélectionnés` → `list.selected.one` / `list.selected.some`; B74-004 the twelfth test now sees defaulted props / `??`/`||` fallbacks / expression literals / data-table copy and reads code not comments
gaps_rejected: none claimed falsely
reject_codes: none
evidence:
- **Analyst live 2026-08-16 (users.locale SQL `fr-CA` then restored `en-US` — no public PATCH, no role granted):** `GET /store/acme-us/products` → `lang="fr-CA"`, **`Sélectionner tous les produits`**, zero `Select all products` / `Select item`, **`aria-label="Vues"`**, **Page précédente / Page suivante**, **`placeholder="Rechercher des produits"`**, frame **Rechercher / Principale**, h1 **Produits**.
- **Product detail:** `/store/acme-us/products/4be65fce-…` → **Retour**, `placeholder="Laisser un commentaire…"`, **Chronologie**, **Publier**.
- **Products/new:** **Retour** (h1 still **Add product** — **B73-003**, dated). Markets: **ne fait pas partie** (h1 still **Markets** — **B73-003**). Discounts: h1 **Réductions**, zero `>Discounts<`.
- **English restored:** Select all products, Views, Search, Back, Markets is not part, Discounts rail.
- **Source (Spinner / untitled Banner not drawn on Products SSR):** Spinner `aria-label={accessibilityLabel ?? t('kit.loading')}` — no default param. Banner `wordKey` (`kit.banner.info/success/warning/critical`) + `{t(skin.wordKey)}:`. FR catalogue `kit.loading` = **Chargement…**, `kit.banner.critical` = **Erreur**, `kit.back` = **Retour**, `kit.selectAll` = **Sélectionner tous les {plural}**. IndexTable `t(selectedCount === 1 ? 'list.selected.one' : 'list.selected.some')`. 43 `kit.*` / `panel.*` in en and fr. 22 `chrome.*`. Admin catalogue **1055 / 919** (136 FR absent). Shopper catalogue still one file (172 keys). No third catalogue. No `content: 'Back'` left in `apps/web`. PartnerFrame keeps `<span class="dfp-brand__suffix">partners</span>` (**B72-003**).
- **B74-002 independently confirmed, dated not reject:** `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` → **422** English detail (`a redirect may only point at a path on this store`), **`reason: null`**. Pre-existing route; R32 applies to new refusals. Sized for Batch 75.
- **B74-001 dated, not reject:** `FilesLibrary.tsx` still `setBusy(\`Uploading ${file.name}…\`)`. 13 English state literals in `apps/web`. Do not machine-fill.
- **R11:** demo `POST /discounts` still **403**. demo `GET /gift-cards` still **403** `giftCards.read`. No role granted.
- **Batch 70 not regressed:** acme-us `POST /discounts` `{code:'BAD CODE'}` → **422 `discount.rule.codeCharacters`**, pointer `code`.
- **Cart open-redirect still closed:** `POST /cart/add` `return_to=//evil.test/x` → **303 `/cart`** (also `https://`). Localization → **303 /**.
- **Store-not-found still header-only:** unknown host + `Accept-Language: fr-CA` → **404 `lang="fr-ca"` Il n’y a aucune boutique à cette adresse**; no header → `lang="en"`.
- **Paiement intact (locales published then restored):** `/fr-ca/checkout/{token}` **200**, `lang="fr-ca"`, **`<h1>Paiement</h1>`**, **Linen Shirt** kept. FR `discount_code=NOSUCHCODE` **422 "Ce code n’est pas valide."**; EN **"That code is not valid."** TENOFF FR **Remise** + **TENOFF** after following the 303. Unprefixed + `Accept-Language: fr-CA` still **`lang="en"` Checkout** (**B68-003**). Gift-card English stays dated (**B52-004** / **B68-004** / **B69-004**).
- **Requests:** draft accept **422 `request.status.notQuoted` `{status:"draft"}`**; decline **`transitionNotAllowed` `{from:"draft",to:"declined"}`**. Seed draft left v1.
- **R22:** Facets **status 3 / vendor 3 / productType 4**. Ads **404**. `sitemap_banana_1.xml` **404 "Not found"** (**B69-004**). PUT `/cart` **405 "Method not allowed"** (**B69-004**). Hook catalogue **only `admin.menu`**. `preferredLocale` still **one** call site. SSRF seven-check comment intact. No seed-role grant.
- **Sitemaps:** bilingual **10 / 14 / 4 / 6 / 2** — **36 unique `<loc>` fetched, every one 200** (coder said 37; count is 36). Restored: locales `['en']`; prefixed product **404**; `/fr-ca/checkout/{token}` **404**; sitemaps **5 / 7 / 2 / 3 / 1**.
- **Wall:** stamps `14:04:42Z`–`20:10:00Z` claimed **~6h05m**. Stream A complete → **not R9**. Soft: **44 packs** under §3.6.1 ≥20h.
- **Analyst role:** docs / ACCEPT only — no product code.
- **Leftover:** acme-us **B70ANALYST archived** (untouched). Analyst carts `req_044630954c9b469783a80748dcb84d63` / `req_1d0fe65bd2b54783a8b81b8c154f21a5` / `chk_2207d8c0f4184789a292f811e632063e` deleted. Newest pre-session **2026-08-14 16:57:25Z**. Locales restored `['en']`. `users.locale` restored **`en-US`**. TENOFF `usage_count` **1**.
rework_required:
- none — Batch 74 ACCEPT
- **Coding agent: START Batch 75.** Paste BLOCK A from `docs/parity/ACTIVE-AGENT-ISSUE.md`. Follow `docs/parity/batches/BATCH-75-AGENT-BRIEF.md`. Close **B74-002** (redirect refusal through reason+params+en/fr+UI t(); French banner chrome already says **Erreur :** — the sentence must follow). Do not machine-fill **B73-003** or **B74-001**. Do not translate the `partners` wordmark (**B72-003**). Do not grant roles. Do not translate protocol `Not found` / `405` (**B69-004**). Do not let Accept-Language decide a store URL. A `{param}` must not carry platform-written English (**B58-005**). Gift cards stay **B52-004**. Do not machine-fill the remaining 136 admin keys. Do not translate example placeholders (`Linen apron`). Checkout field is **`discount_code`**; read the **422 body**. Sitemap unique count is **36**. Record a real `started_at` (do not copy Batch 74).
next_action_for_coding_agent: START Batch 75 — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
