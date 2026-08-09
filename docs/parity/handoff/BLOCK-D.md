### PARITY_VERDICT
batch: 21
verdict: ACCEPT
gaps_accepted: B21-001 page scheduling end-to-end; B21-002 central JobRunner; B21-003 PO + Transfer facets; B21-004 edit custom role (same ceiling as create); B02-004 schedule closed
gaps_rejected: none
reject_codes: none
evidence:
- Wall `2026-08-09T14:12:37Z`–`14:36:42Z` (~24m) — under 3h; B+C+D+E shipped (App ads deferred by either/or). ACCEPT on product bar; next brief must force App ads + larger wall (same pattern as Batches 18–20).
- **B21-001/002 (analyst re-proof):** created draft "Analyst schedule probe", `POST …/schedule` → `scheduledAt=2026-08-09T14:52:02.000Z`; at **14:52:16Z** → `published`, `scheduledAt=null`, `publishedAt=14:52:16.343Z`. Autumn launch already `published` @ `14:25:09Z` (coder claim). Draft SSR shows **Schedule publication**; published Autumn does not (correct).
- **B21-003:** POs **8** → `status:received` **5**, `status:draft` **2**, `status:cancelled` **0** (filtered-empty). Transfers **5** → `received` **3**, `in-transit` **1**. SSR lists show Add filter + Status.
- **B21-004:** Roles SSR shows **Content lead** + Edit; honesty card now only security policy (not "custom roles missing"). HTTP: edit built-in → **422** "That is a built-in role…"; `platform.manage` on Content lead → **422** "That includes something this organization cannot grant."
- **R22:** US lists **Portland Rain Shell**, not Jaipur; IN lists **Jaipur Block Print Scarf**, not Portland; `/store/acme-in/products` while US-scoped → **307** `/enter/acme-in?returnPath=…`.
- **R5/R8:** real schedule (not dead picker); App ads left honesty-only and named; `@deservefirst/ui` only. Stream D = edit-role (brief and/or); Org/Products i18n still debt.
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch 22: **App ads first real entity mandatory** + ≥2 more list facets + i18n continue on Org details or Products; read BATCH-22-AGENT-BRIEF.md; ~4.5–6h mandatory — do not defer App ads again)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
