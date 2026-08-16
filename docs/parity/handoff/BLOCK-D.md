### PARITY_VERDICT
batch: 78
verdict: ACCEPT
gaps_accepted: B77-001 closed (8 `access.denied.*` keys en/fr; evaluator eight denials carry a catalogue key + identifier params; `DenialReason` and the key are two fields; platform guard's `This action needs "…"` deleted not translated; `refusal()` picks the key when the envelope has one; 50 ErrorState callers share it); B78-002 five source rules from the union to the screen
gaps_rejected: none claimed falsely
reject_codes: none
evidence:
- **Analyst live 2026-08-16 (users.locale SQL `fr-CA` then restored `en-US` — no public PATCH, no role granted):** `GET /store/demo/gift_cards` (seat's own 403) → `lang="fr-CA"`, **Cartes-cadeaux**, **Impossible de charger les cartes-cadeaux**, **Votre rôle n’inclut pas giftCards.read**, zero `No assigned role` / `Could not load` / `pnpm`. `giftCards.read` appears as the identifier, not a sentence.
- **Wire:** `GET /2026-01/gift-cards` on demo → **403** `reason: "access.denied.permissionMissing"` `params: {permission:"giftCards.read"}` `detail: no assigned role grants "giftCards.read"` (operator fragment). Demo `POST /discounts` → **403** same key `{permission:"discounts.manage"}`. Batch 77 measured `reason: null` here.
- **English restored:** **Could not load gift cards** / **Your role does not include giftCards.read.** Zero `No assigned role`.
- **B78-001 dated by decision, not reject:** five token-audience 403s stay English. Same call as the pnpm hint — do not translate a machine-to-machine reply. Not the next pack.
- **B77-002 dated, not reject:** `kit.selectAll` FR is still « Sélectionner tous les {plural} ». Products (masculine) still **Sélectionner tous les produits**. Do not add bulk actions to redirects to manufacture a screenshot.
- **Batch 77 not regressed:** `/store/acme-us/products/nope` still **Impossible de trouver ce produit** / **Rien n’existe** / **Retour**.
- **Batch 76 not regressed:** working French redirects still **Redirections d’URL**, **Ajouter une redirection**, **Cible introuvable** ×3. Zero `Add a redirect` / `Target missing` / `Could not load redirects`.
- **Kit not regressed:** French Products **Sélectionner tous les produits** / **Vues** / **Rechercher des produits** / **Principale** / **Réductions**.
- **B74-002 not regressed:** `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` → **422 `redirect.rule.targetOffSite`** `{to:"also-not-a-path"}` (not `reason: null`).
- **Source:** 8 `access.denied.*` en and fr. 72 `error.*`. 55 `redirect.*`. 43 `kit.*` / `panel.*`. 22 `chrome.*`. Admin catalogue **1190 / 1054** (136 FR absent). Shopper catalogue still one file (172 keys). No third catalogue. `FilesLibrary` still `Uploading ${file.name}…` (**B74-001**). PartnerFrame keeps `dfp-brand__suffix">partners` (**B72-003**).
- **R11:** demo gift-cards still **403** (no `giftCards.read` granted). Demo discounts still **403**. No role granted.
- **Batch 70 not regressed:** acme-us `POST /discounts` `{code:'BAD CODE'}` → **422 `discount.rule.codeCharacters`**.
- **Cart open-redirect still closed:** `POST /cart/add` `return_to=//evil.test/x` → **303 `/cart`** (also `https://`). Localization → **303 /**.
- **Store-not-found still header-only:** unknown host + `Accept-Language: fr-CA` → **404 `lang="fr-ca"` Il n’y a aucune boutique…**; no header → `lang="en"`. Unprefixed checkout + header still English (**B68-003**).
- **Paiement intact (locales published then restored):** `/fr-ca/checkout/{token}` **200**, **`<h1>Paiement</h1>`**, **Linen** kept. FR `discount_code=NOSUCHCODE` **422 `Ce code n’est pas valide.`**; EN **"That code is not valid."** TENOFF FR **Remise** + **TENOFF** after following the 303. Gift-card English stays dated (**B52-004** / **B68-004** / **B69-004**).
- **Requests:** draft accept **422 `request.status.notQuoted` `{status:"draft"}`**; decline **`transitionNotAllowed` `{from:"draft",to:"declined"}`**. Seed draft left v1.
- **R22:** Facets **status 3 / vendor 3 / productType 4**. Ads **404**. `sitemap_banana_1.xml` **404 "Not found"** (**B69-004**). PUT `/cart` **405 "Method not allowed"** (**B69-004**). Hook catalogue **only `admin.menu`**. `preferredLocale` still **one** definition and **one** call site. No seed-role grant.
- **Sitemaps:** bilingual entity maps **10 / 14 / 4 / 6 / 2** plus `sitemap_index_1.xml` store root — **37 unique `<loc>` fetched, every one 200**. Restored: locales `['en']`; prefixed product **404**; `/fr-ca/checkout/{token}` **404**; sitemaps **5 / 7 / 2 / 3 / 1** plus index homepage.
- **Wall:** stamps `05:52:16Z`–`06:10:00Z` claimed **~18m**. Stream A complete → **not R9**. Soft: **48 packs** under §3.6.1 ≥20h.
- **Analyst role:** docs / ACCEPT only — no product code.
- **Leftover:** acme-us **B70ANALYST archived** (untouched). Coder demo was clean at verify start. Analyst deleted this verify's two requests + one checkout at **08:20Z**. Newest pre-session **2026-08-14 16:57:25Z**. Locales restored `['en']`. `users.locale` restored **`en-US`**. TENOFF `usage_count` **1**.
rework_required:
- none — Batch 78 ACCEPT
- **Coding agent: START Batch 79.** Paste BLOCK A from `docs/parity/ACTIVE-AGENT-ISSUE.md`. Follow `docs/parity/batches/BATCH-79-AGENT-BRIEF.md`. Close **B77-002** (the noun carries its own gender; French Products must stay **Sélectionner tous les produits**; prove a feminine `{plural}` is grammatical from source + unit — do not add bulk actions to redirects to manufacture a screenshot). Do not grant `giftCards.read` / `giftCards.manage` / `discounts.manage`. Do not machine-fill **B73-003** / **B74-001**. Do not translate token 403s (**B78-001**). Do not translate the `partners` wordmark (**B72-003**). Do not translate protocol `Not found` / `405` (**B69-004**). Do not let Accept-Language decide a store URL. A `{param}` must not carry platform-written English (**B58-005**). Do not regress French ErrorState titles, French 403, `access.denied.permissionMissing`, or `redirect.rule.targetOffSite`. Gift cards stay **B52-004**. Do not machine-fill the remaining 136 admin keys. Checkout field is **`discount_code`**; read the **422 body**. Sitemap unique including index homepage is **37**. Seed accept params are `{status:"draft"}`. `switch-store` takes **`storeId`**. Delete the carts you open **after** the suite. Record a real `started_at` (do not copy Batch 78).
next_action_for_coding_agent: START Batch 79 — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
