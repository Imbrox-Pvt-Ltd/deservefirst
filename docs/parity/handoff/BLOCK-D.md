### PARITY_VERDICT
batch: 77
verdict: ACCEPT
gaps_accepted: B76-001 closed (72 `error.*` keys en/fr — one sentence `error.load` + 48 resource nouns carrying their own article; page titles reuse `nav.store.*`; hint decided as merchant temporary copy, zero `pnpm`; `message` stays runtime diagnostics by decision); B77-003 four source rules over all 55 call sites
gaps_rejected: none claimed falsely
reject_codes: none
evidence:
- **Analyst live 2026-08-16 (users.locale SQL `fr-CA` then restored `en-US` — no public PATCH, no role granted):** `GET /store/demo/gift_cards` (seat's own 403) → `lang="fr-CA"`, **Cartes-cadeaux**, **Impossible de charger les cartes-cadeaux**, zero `Could not load`, zero `pnpm`. `GET /store/acme-us/products/nope` → **Produits**, **Impossible de trouver ce produit**, **Rien n’existe**, **Retour**. Zero `Could not find`.
- **B77-001 dated, not reject:** the same French gift-cards page still prints **`No assigned role grants "giftCards.read".`** / `giftCards.read` under the French title. Wire still `code: forbidden`, no `reason`. Same class as B74-002 before Batch 75. Next pack keys the envelope, not one screen's `error.message`.
- **English restored:** **Could not load gift cards** / **Could not find this product** / Select all products / Views.
- **Batch 76 not regressed:** working French redirects still **Redirections d’URL**, **Ajouter une redirection**, **Cible introuvable** ×3, stale **Aucun produit publié**. Zero `Add a redirect` / `Target missing` / `Could not load redirects`.
- **Kit not regressed:** French Products **Sélectionner tous les produits** / **Vues** / **Rechercher des produits** / **Principale** / **Réductions**.
- **B77-002 dated, not reject:** `kit.selectAll` FR is still « Sélectionner tous les {plural} ». Products is masculine so the live page does not show *tous les redirections*. Do not invent plural machinery in Batch 78.
- **B74-002 not regressed:** `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` → **422 `redirect.rule.targetOffSite`** `{to:"also-not-a-path"}` (not `reason: null`).
- **Source:** 72 `error.*` en and fr. 55 `redirect.*`. 43 `kit.*` / `panel.*`. 22 `chrome.*`. Admin catalogue **1182 / 1046** (136 FR absent). Shopper catalogue still one file (172 keys). No third catalogue. Zero `pnpm` in catalogue values. Zero English ErrorState titles in `apps/web/app`. `FilesLibrary` still `Uploading ${file.name}…` (**B74-001**). PartnerFrame keeps `dfp-brand__suffix">partners` (**B72-003**).
- **R11:** demo `POST /discounts` still **403**. demo gift-cards still **403** `No assigned role grants "giftCards.read".`. No role granted.
- **Batch 70 not regressed:** acme-us `POST /discounts` `{code:'BAD CODE'}` → **422 `discount.rule.codeCharacters`**.
- **Cart open-redirect still closed:** `POST /cart/add` `return_to=//evil.test/x` → **303 `/cart`** (also `https://`). Localization → **303 /**.
- **Store-not-found still header-only:** unknown host + `Accept-Language: fr-CA` → **404 `lang="fr-ca"` Il n’y a aucune boutique…**; no header → `lang="en"`. Unprefixed checkout + header still English (**B68-003**).
- **Paiement intact (locales published then restored):** `/fr-ca/checkout/{token}` **200**, **`<h1>Paiement</h1>`**, **Linen** kept. FR `discount_code=NOSUCHCODE` **422 `Ce code n’est pas valide.`**; EN **"That code is not valid."** TENOFF FR **Remise** + **TENOFF** after following the 303. Gift-card English stays dated (**B52-004** / **B68-004** / **B69-004**).
- **Requests:** draft accept **422 `request.status.notQuoted` `{status:"draft"}`**; decline **`transitionNotAllowed` `{from:"draft",to:"declined"}`**. Seed draft left v1. (Coder wrote `{status:"submitted"}` — seed is still **draft**.)
- **R22:** Facets **status 3 / vendor 3 / productType 4**. Ads **404**. `sitemap_banana_1.xml` **404 "Not found"** (**B69-004**). PUT `/cart` **405 "Method not allowed"** (**B69-004**). Hook catalogue **only `admin.menu`**. `preferredLocale` still **one** definition and **one** call site. No seed-role grant.
- **Sitemaps:** bilingual entity maps **10 / 14 / 4 / 6 / 2** plus `sitemap_index_1.xml` store root — **37 unique `<loc>` fetched, every one 200**. Restored: locales `['en']`; prefixed product **404**; `/fr-ca/checkout/{token}` **404**; sitemaps **5 / 7 / 2 / 3 / 1** plus index homepage.
- **Wall:** stamps `05:06:40Z`–`05:45:00Z` claimed **~38m**. Stream A complete → **not R9**. Soft: **47 packs** under §3.6.1 ≥20h.
- **Analyst role:** docs / ACCEPT only — no product code.
- **Leftover:** acme-us **B70ANALYST archived** (untouched). Coder left three requests + one checkout at **05:43:36Z** (claimed cleaned); analyst deleted those plus this verify's carts. Newest pre-session **2026-08-14 16:57:25Z**. Locales restored `['en']`. `users.locale` restored **`en-US`**. TENOFF `usage_count` **1**.
rework_required:
- none — Batch 77 ACCEPT
- **Coding agent: START Batch 78.** Paste BLOCK A from `docs/parity/ACTIVE-AGENT-ISSUE.md`. Follow `docs/parity/batches/BATCH-78-AGENT-BRIEF.md`. Close **B77-001** (403 envelope through `reason`+`{params}`+en/fr+UI `t()`; permission name is the param, not a sentence). Do not grant `giftCards.read` / `giftCards.manage` / `discounts.manage`. Do not machine-fill **B73-003** / **B74-001** / **B77-002**. Do not translate the `partners` wordmark (**B72-003**). Do not translate protocol `Not found` / `405` (**B69-004**). Do not let Accept-Language decide a store URL. A `{param}` must not carry platform-written English (**B58-005**). Do not regress French ErrorState titles, `redirect.rule.targetOffSite`, or the French redirects chrome. Gift cards stay **B52-004**. Do not machine-fill the remaining 136 admin keys. Checkout field is **`discount_code`**; read the **422 body**. Sitemap unique including index homepage is **37**. Seed accept params are `{status:"draft"}`. Delete the carts you open. Record a real `started_at` (do not copy Batch 77).
next_action_for_coding_agent: START Batch 78 — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
