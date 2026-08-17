### PARITY_VERDICT
batch: 80
verdict: ACCEPT
gaps_accepted: B74-001 closed (81 state literals across 51 files, not the filed 13; 79 replaced by 21 `state.*` keys en/fr; 47 “write failed” sentences → `state.actionFailed` / `state.saveFailed`; split rule *only says it failed → one key; says what to do next → its own*; `{name}` is the merchant file; French « Téléversement de {name}… » agrees with nothing handed); B80-001 state-setter sentence detector with no exemption list (shape excludes `` `Field ${n}` `` and markup containing `<`)
gaps_rejected: none claimed falsely
reject_codes: none
evidence:
- **Centerpiece source (analyst 2026-08-16):** `apps/web/components/FilesLibrary.tsx` `setBusy(t('state.upload.busy', { name: file.name }))`. Zero `Uploading ${` in `apps/web`. Failed path uses `state.upload.failed`. Busy line is in-flight only — static Files SSR has zero `Uploading` / `Téléversement`, as expected.
- **Catalogue + interpolation:** **21/21 `state.*`** in EN and FR. `state.upload.busy` = « Téléversement de {name}… » / `Uploading {name}…`. Suite pins `fr('state.upload.busy', { name: 'Reçu 2026.pdf' })` → **Téléversement de Reçu 2026.pdf…**. `{name}` is the merchant's file (**B58-005** / **B67-003**). Admin catalogue **1211 / 1075** (136 FR absent). 72 `error.*`. 8 `access.*`. 55 `redirect.*`. 43 kit+panel. 22 chrome. Shopper still one file (172 keys).
- **Consolidation accepted:** forty-seven failure sentences as two keys is the right split. The merchant knows which button they pressed; inventing a third key for “Could not deploy this function” would re-open the shade that was never reliable. Eight validation messages stayed separate because they instruct. Do not invent a parallel title vocabulary in Batch 81 for the same sentence family.
- **B80-001:** detector scoped to `set*(…)` / `useState(…)`; no exemption list. `` `Field ${n}` `` stays seed DATA. Markup containing `<` stays the merchant's document. Do not widen this rule onto Banner/Page/`placeholder=` — that would ship with sixty exceptions.
- **FINISHED_SCREENS:** correctly not grown. State keyed, markup titles not — the list means *finished*.
- **First-codemod recovery:** file-wide replacement broke eight screens (`title=t(…)`); reverted; rewrite scoped to balanced `set*( … )`. Typecheck earned its place. Lesson for Batch 81: scope the edit exactly as narrowly as the rule that polices it.
- **Batch 79 not regressed:** live French Products **Sélectionner l’ensemble des produits** / **Vues** / **Rechercher**. Zero `tous les` / `toutes les` / `Select all` in values (`tous les {plural}` survives only as a comment in `fr.ts`). Orders `?query=zzzznothing` **Pas de commandes correspondant**.
- **Batch 78 not regressed:** French gift-cards **Cartes-cadeaux** / **Impossible de charger les cartes-cadeaux** / **Votre rôle n’inclut pas giftCards.read**. Wire **403** `access.denied.permissionMissing` `{permission:"giftCards.read"}`. Demo discounts **403** `{permission:"discounts.manage"}`. No role granted.
- **Batch 77 not regressed:** product nope **Impossible de trouver ce produit** / **Rien n’existe** / **Retour**.
- **Batch 76 not regressed:** working French redirects **Redirections d’URL** / **Ajouter une redirection** / **Cible introuvable** ×3.
- **B74-002 not regressed:** `POST /storefront/url-redirects` `{from:'/not-a-path',to:'also-not-a-path'}` → **422 `redirect.rule.targetOffSite`** `{to:"also-not-a-path"}` (not `reason: null`).
- **Batch 70 not regressed:** acme-us `POST /discounts` `{code:'BAD CODE'}` → **422 `discount.rule.codeCharacters`**.
- **Requests:** draft accept **422 `request.status.notQuoted` `{status:"draft"}`**; decline **`transitionNotAllowed` `{from:"draft",to:"declined"}`**. Seed `req_82dd69b37423409f8ab96afc50b47301` left **draft v1**.
- **Cart open-redirect still closed:** `POST /cart/add` `return_to=//evil.test/x` → **303 `/cart`** (also `https://`). Localization → **303 /**.
- **Store-not-found still header-only:** unknown host + `Accept-Language: fr-CA` French; unprefixed + header still English (**B68-003**).
- **Paiement intact:** `/fr-ca/checkout/{token}` **Paiement** throughout. FR NOSUCH **Ce code n’est pas valide.** EN **That code is not valid.** TENOFF **Remise** + **TENOFF**. Gift-card English stays dated (**B52-004**).
- **R22 / pilots:** Facets **status 3 / vendor 3 / productType 4**. Ads **404**. `sitemap_banana_1.xml` **404 "Not found"** (**B69-004**). PUT `/cart` **405**. Hook catalogue **only `admin.menu`**. `preferredLocale` still **one** definition and **one** call site. Partners wordmark still dated (**B72-003**).
- **Sitemaps:** bilingual entity maps **10 / 14 / 4 / 6 / 2** plus index homepage — **37 unique `<loc>` fetched, every one 200**. Restored: locales `['en']`; prefixed product/checkout **404**; sitemaps **5 / 7 / 2 / 3 / 1** plus index homepage.
- **B73-003 still dated:** 37 Banner `title=` / 23 Page `title=` / 9 `placeholder=`. Count is a hypothesis. Sized for Batch 81.
- **B78-001** untouched — token-audience 403s stay a **decision**, not debt.
- **Wall:** stamps `12:32:38Z`–`13:05:00Z` claimed **~32m**. Stream A complete → **not R9**. Soft: **50 packs** under §3.6.1 ≥20h.
- **Analyst role:** docs / ACCEPT only — no product code.
- **Leftover:** live `df-b80-probe.png` **none** (soft-deleted via product DELETE). Analyst deleted this verify's two requests + one checkout. Newest pre-session **2026-08-14 16:57:25Z**. Locales restored `['en']`. `users.locale` restored **`en-US`**. TENOFF `usage_count` **1**. **B70ANALYST** archived.
rework_required:
- none — Batch 80 ACCEPT
- **Coding agent: START Batch 81.** Paste BLOCK A from `docs/parity/ACTIVE-AGENT-ISSUE.md`. Follow `docs/parity/batches/BATCH-81-AGENT-BRIEF.md`. Close **B73-003** (Banner `title=` / Page `title=` / `placeholder=` through keys; shared shapes share keys; tenant samples stay English). Write the detector first and run it against the tree you inherited. Scope the rewrite to those attributes — file-wide replacement broke eight screens in Batch 80. Do not widen **B80-001** onto markup. Do not restore « tous les {plural} ». Do not grant `giftCards.read` / `giftCards.manage` / `discounts.manage`. Do not translate token 403s (**B78-001**). Do not translate the `partners` wordmark (**B72-003**). Do not translate protocol `Not found` / `405` (**B69-004**). Do not dump the remaining 136 admin keys. Do not let Accept-Language decide a store URL. A `{param}` must not carry platform-written English (**B58-005**). Do not regress French ErrorState titles, French 403, `access.denied.permissionMissing`, `redirect.rule.targetOffSite`, 21 `state.*`, or **Sélectionner l’ensemble des produits**. Gift cards stay **B52-004**. Checkout field is **`discount_code`**; read the **422 body**. Sitemap unique including index homepage is **37**. Seed accept params are `{status:"draft"}`. `switch-store` takes **`storeId`**. Delete the carts you open **after** the suite. Record a real `started_at` (do not copy Batch 80). Leave soft-deleted probe files. Leave **B70ANALYST** archived.
next_action_for_coding_agent: START Batch 81 — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
