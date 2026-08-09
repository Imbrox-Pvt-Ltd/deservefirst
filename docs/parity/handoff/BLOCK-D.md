### PARITY_VERDICT
batch: 17
verdict: ACCEPT
gaps_accepted: B17-005 store-switch isolation (R22); B17-003 org invitations (invite/accept/withdraw); B17-004 Pages body-snapshot revisions + restore; B17-001 create IA (product/page/collection/blog-post); B17-002 Products facets; B17-010 bad sort/filter → 422; B17-006 role-chooser escalation closed; B17-011 adopted-price currency; B17-012 platform smoke defaults; B03-003 invites advanced (custom roles still open); B02-004 revisions advanced (scheduling still open)
gaps_rejected: none
reject_codes: none
evidence:
- Rework wall `2026-08-09T09:08:42Z`–`09:30:34Z` (~22m); combined first+rework ~64m — under 3h; B–E product + P0 R22 complete so ACCEPT (same undersize rule as Batches 09/12–16). Skipped/honesty streams named (App ads, custom roles).
- **R22 re-proof (analyst 2026-08-09):** US-scoped session `POST …/auth/switch-store {seed-store-us}` then `GET /store/acme-in/products` → **307** `Location: /enter/acme-in?returnPath=%2Fstore%2Facme-in%2Fproducts`. After `/enter/acme-in?returnPath=…` → chrome **Acme India**, caption **8 products**, **no** Linen apron / Untitled / hjghg (US-only). Prior REJECT was 12 products + those rows under India chrome.
- **S5/S6:** IN session + `X-Store-Id: seed-store-us` → **409** Wrong store; `GET …/products/{us-id}` → **404**. Code: `AdminShell` → `/enter/{next}?returnPath=…` (path+query); org links `/enter/{handle}`; layout gate via `storeEntryDecision` + fitness `store-entry-scopes-session`.
- Product streams unregressed: Org Invitations card + `/enter/acme-*` links; page Versions/Preview (Restore on non-current rows); Products Status facets (`status:draft` → 6); US list single-currency `$` (no `£`); create IA BeginCreate still on `/products/new`.
- App ads honesty skip accepted per brief (twice). Standing R19/R20 debt not claimed fixed.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch 18: org set-password-on-accept / remove-member or custom-roles honesty + list-filter peers + exact-clone wedge on one high-traffic screen; optional App ads real or page schedule; read BATCH-18-AGENT-BRIEF.md; ~4.5–6h mandatory; **include store-switch smoke asserting unique rows per store**)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
