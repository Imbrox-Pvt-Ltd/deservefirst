### PARITY_VERDICT
batch: 17
verdict: REJECT
gaps_accepted: none (product streams B/C/E/F + bad-sort 422 + role-chooser filter are **verified as largely real** but cannot ACCEPT while R22 fails)
gaps_rejected: B17-005 store-switch isolation (critical); standing B17 exact-clone / i18n rows remain open; App ads still honesty-only (brief-permitted, not the reject cause)
reject_codes: R22 (also R7 store-context), R9 incomplete security proof in BLOCK B
evidence:
- Wall coder `2026-08-09T08:15:51Z`–`08:58:21Z` (~42m) — under 3h; B–E product claim otherwise real; reject is security not clock padding
- **R22 FAIL (repro 2026-08-09):** `POST /2026-01/auth/switch-store` `{storeId:seed-store-us}` then `GET http://127.0.0.1:5200/store/acme-in/products` with same `df_session` → chrome `df-store__name` = **Acme India**, caption **12 products**, rows include US-only **Linen apron**, **Untitled product**, **hjghg** (IN API list after real switch is **8** rows, no Linen/Untitled/hjghg). Sticky-cache theatre: URL handle paints India; data plane stays US.
- **Root cause (code):** `apps/web/components/AdminShell.tsx` `onSwitchStore={(next) => router.push(pathname.replace(\`/store/${handle}\`, \`/store/${next}\`))}` — URL-only, never `/enter/{handle}` / `POST …/auth/switch-store`. Org store links use `storePaths.root` → `/store/{handle}` (same miss). `app/enter/[handle]/route.ts` already documents this exact class of bug.
- **API plane OK when scoped:** after `switch-store` → `seed-store-in`, `GET …/catalog/products/{us-id}` → **404** `No Product "…" in this store.` — isolation holds on API; web shell bypasses it.
- Streams verified (do not regress on rework): invitations email→`/invitation` accept/withdraw; page Versions preview/restore; BeginCreate product/page/collection/article; Products facets + filtered-empty; bad `order=` → **422** (coder mislabeled as B17-005 — register keeps **B17-005 = store-switch**; bad-sort = **B17-010**); invite chooser Organization owner only (no Platform operator).
- App ads: honesty skip accepted per brief — not ACCEPT criteria alone.
- i18n/Money: standing R20/R21 debt; under R22 India chrome, US `$` / mixed `£` prices compound merchant confusion — fix store context first.
- BLOCK B `standards_self_check: no R1–R18` omitted mandatory §3.5.2 / R22 proof → R9.
rework_required:
- **P0 R22:** (1) `AdminShell.onSwitchStore` → `router.push(\`/enter/${next}?returnPath=${encodeURIComponent(rewrittenPath)}\`)` (or equivalent server action that calls switch-store then navigates). (2) All org/store picker links → `/enter/{handle}` not bare `/store/{handle}`. (3) Defense in depth: store layout/middleware if URL handle ≠ session-scoped store → redirect to `/enter/{handle}?returnPath=…` or refuse — never render foreign-store rows under wrong chrome. (4) Analyst re-proof S1–S8: US↔IN lists/detail/search; unique rows (Linen apron / Untitled vs IN eight-pack); top-bar switcher + org Stores links.
- Keep invitations / revisions / create IA / Products filters / bad-sort 422 / role filter — no regressions.
- BLOCK B must include explicit store-switch isolation steps + handles + row titles; do not claim “no R22” without browser proof.
- Gap IDs: do not reuse **B17-005** for unrelated defects; brief/register **B17-005 = store-switch**.
- Wall: consume remaining hour budget on R22 + depth; do not hand off another ~40m pack claiming complete.
next_action_for_coding_agent: REWORK batch 17 — paste BLOCK A / read BATCH-17-AGENT-BRIEF.md; **fix B17-005 R22 first**; then re-hand BLOCK B with §3.5.2 proof
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
