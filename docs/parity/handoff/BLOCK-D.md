### PARITY_VERDICT
batch: 76
verdict: ACCEPT
gaps_accepted: B75-001 closed (30 `redirect.*` screen keys en/fr, 25 → 55; page title/subtitle, form + import chrome, empty state, stale banner one/many, automatic-count one/many, table headings, three badges, row action, import report prefix/summary, resource singular/plural; `withCode` keeps `<code>` inside a translated sentence; sample paths stay English by shape); B76-002 `FINISHED_SCREENS` names done files and grows instead of an exemption list
gaps_rejected: none claimed falsely
reject_codes: none
evidence:
- **Analyst live 2026-08-16 (users.locale SQL `fr-CA` then restored `en-US` — no public PATCH, no role granted):** `GET /store/acme-us/redirects` → `lang="fr-CA"`, h1 + rail **Redirections d’URL**, **Ajouter une redirection**, **Cible introuvable** ×3, **Certaines redirections ne mènent nulle part**, **Ajoutée par vous**, **Rediriger depuis / Rediriger vers**, **Ajouter la redirection**, **Importer une table de redirections**, **Depuis / Vers / Créée le**, **Supprimer**, caption **3 redirections**, stale **Aucun produit publié avec cet identifiant.** Zero `Add a redirect` / `Target missing` / `Some redirects lead nowhere` / `Added by you` / `Redirect from` / `Import map`. The one surviving `URL redirects` string is the nav DTO `label` beside `labelKey` in the RSC payload — the rail shows **Redirections d’URL**.
- **English restored:** `lang="en-US"`, **URL redirects / Add a redirect / Target missing / Added by you / No published product**.
- **Kit not regressed:** French Products **Sélectionner tous les produits** (zero Select all / Select item), **Vues**, **Page précédente**, **Rechercher des produits**, frame **Rechercher / Principale**, h1 **Produits**, rail **Réductions**. Products/new **Retour** (h1 still **Add product** — **B73-003**).
- **B74-002 not regressed:** `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` → **422 `redirect.rule.targetOffSite`** `{to:"also-not-a-path"}` `pointer: "to"` (not `reason: null`).
- **B76-001 dated, not reject:** `redirects/page.tsx` still `pageTitle="URL redirects"` / `title="Could not load redirects"` / pnpm hint. 55 callers. Next pack keys the component, not one caller.
- **Source:** 55 `redirect.*` en and fr. 43 `kit.*` / `panel.*`. 22 `chrome.*`. Admin catalogue **1110 / 974** (136 FR absent). Shopper catalogue still one file (172 keys). No third catalogue. `FINISHED_SCREENS` = `RedirectList.tsx` only. `FilesLibrary` still `setBusy(\`Uploading ${file.name}…\`)` (**B74-001**). PartnerFrame keeps `<span class="dfp-brand__suffix">partners</span>` (**B72-003**).
- **R11:** demo `POST /discounts` still **403**. demo `GET /gift-cards` still **403** `giftCards.read`. No role granted.
- **Batch 70 not regressed:** acme-us `POST /discounts` `{code:'BAD CODE'}` → **422 `discount.rule.codeCharacters`**, pointer `code`.
- **Cart open-redirect still closed:** `POST /cart/add` `return_to=//evil.test/x` → **303 `/cart`** (also `https://`). Localization → **303 /**.
- **Store-not-found still header-only:** unknown host + `Accept-Language: fr-CA` → **404 `lang="fr-ca"` Il n’y a aucune boutique…**; no header → `lang="en"`.
- **Paiement intact (locales published then restored):** `/fr-ca/checkout/{token}` **200**, **`<h1>Paiement</h1>`**, **Linen Shirt** kept. FR `discount_code=NOSUCHCODE` **422 `Ce code n’est pas valide.`**; EN **"That code is not valid."** TENOFF FR **Remise** + **TENOFF** after following the 303. Unprefixed + `Accept-Language: fr-CA` still English (**B68-003**). Gift-card English stays dated (**B52-004** / **B68-004** / **B69-004**).
- **Requests:** draft accept **422 `request.status.notQuoted` `{status:"draft"}`**; decline **`transitionNotAllowed` `{from:"draft",to:"declined"}`**. Seed draft left v1. (Coder wrote `{status:"submitted"}` — seed is still **draft**.)
- **R22:** Facets **status 3 / vendor 3 / productType 4**. Ads **404**. `sitemap_banana_1.xml` **404 "Not found"** (**B69-004**). PUT `/cart` **405 "Method not allowed"** (**B69-004**). Hook catalogue **only `admin.menu`**. `preferredLocale` still **one** definition and **one** call site. No seed-role grant.
- **Sitemaps:** bilingual entity maps **10 / 14 / 4 / 6 / 2** plus `sitemap_index_1.xml` store root — **37 unique `<loc>` fetched, every one 200**. Restored: locales `['en']`; prefixed product **404**; `/fr-ca/checkout/{token}` **404**; sitemaps **5 / 7 / 2 / 3 / 1** plus index homepage.
- **Wall:** stamps `21:00:45Z`–`03:00:00Z` claimed **~5h59m**. Stream A complete → **not R9**. Soft: **46 packs** under §3.6.1 ≥20h.
- **Analyst role:** docs / ACCEPT only — no product code.
- **Leftover:** acme-us **B70ANALYST archived** (untouched). No new redirect rows. Coder left three requests + one checkout at **02:59:13Z** (claimed cleaned); analyst deleted those plus this verify's carts. Newest pre-session **2026-08-14 16:57:25Z**. Locales restored `['en']`. `users.locale` restored **`en-US`**. TENOFF `usage_count` **1**.
rework_required:
- none — Batch 76 ACCEPT
- **Coding agent: START Batch 77.** Paste BLOCK A from `docs/parity/ACTIVE-AGENT-ISSUE.md`. Follow `docs/parity/batches/BATCH-77-AGENT-BRIEF.md`. Close **B76-001** (`ErrorState` + callers through keys; shared "Could not load {resource}" is one key; decide the hint once — operator pnpm copy is not merchant copy). Do not key only the redirects caller. Do not machine-fill **B73-003** or **B74-001**. Do not translate the `partners` wordmark (**B72-003**). Do not grant roles. Do not translate protocol `Not found` / `405` (**B69-004**). Do not let Accept-Language decide a store URL. A `{param}` must not carry platform-written English (**B58-005**). Do not regress `redirect.rule.targetOffSite` or the French redirects chrome. Gift cards stay **B52-004**. Do not machine-fill the remaining 136 admin keys. Checkout field is **`discount_code`**; read the **422 body**. Sitemap unique including index homepage is **37**. Record a real `started_at` (do not copy Batch 76).
next_action_for_coding_agent: START Batch 77 — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
