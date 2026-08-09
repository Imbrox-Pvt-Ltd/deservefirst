### PARITY_VERDICT
batch: 18
verdict: ACCEPT
gaps_accepted: B18-001 set-password-on-accept (preview-safe); B18-002 Customers+Pages facets via EntityList; B18-003 empty vs filtered-empty; B18-004 home set-up guide checklist; B18-007 seed unique-row fixtures; B18-008 store-switch smoke (falsified); B03-003 invite first-run advanced
gaps_rejected: none
reject_codes: none
evidence:
- Wall `2026-08-09T12:11:52Z`–`12:42:51Z` (~31m) — under 3h; B+C+D+E shipped so ACCEPT (same undersize rule as 09/12–17). F optional skipped and named.
- **B18-001 (analyst):** invited `analyst-b18-…@acme.test`; preview×2 still `needsPassword:true`; web shows "Join Acme Group / Set password and join"; weak password **422** "must be at least 12 characters" and preview still live; accept with 12+ char → **200**; `POST /auth/login` **200**; spent link "already been used".
- **B18-002/003:** Customers all 4 (Ada/Alan/Grace/Katherine); `state:active` → Ada+Grace (2); `state:declined` → "No customers match these filters." + Clear filters. Pages 13 → 2 published.
- **B18-004:** home "Set up your store" + "of 5 done" + "Set up payments".
- **R22 / B18-007–008:** US has **Portland Rain Shell** not Jaipur; IN reverse; US session `/store/acme-in/products` → **307** `/enter/…`; after enter India chrome, Jaipur present, Portland absent. `platform smoke` → 84 destinations + **6 store-isolation checks green** (falsify claim accepted from BLOCK B).
- **R19 honesty:** B18-005 remainder filed (capture is home not products list); no looks-like ACCEPT. **R20:** B18-006 dated debt filed correctly (§4.9.1).
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch 19: remove-member or custom-roles + Orders facets + admin i18n foundation **or** home clone depth; read BATCH-19-AGENT-BRIEF.md; ~4.5–6h mandatory; do not regress store-isolation smoke)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
