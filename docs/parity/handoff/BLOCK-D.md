### PARITY_VERDICT
batch: 16
verdict: ACCEPT
gaps_accepted: B16-001 Org business entities; B16-002 Catalog merchant adoption; B16-003 Pages history + schedule honesty; B03-003 entities+adoption advanced (invites/roles still open); B02-004 history honesty (body-snapshot revisions still open)
gaps_rejected: none
reject_codes: none
evidence:
- Wall ~28m (`2026-08-09T07:11:08Z`–`07:39:01Z`) — under 3h; B–D complete so ACCEPT (same undersize rule as Batches 09/12–15)
- Org: **Acme Europe GmbH · DE** + Add a company; archive in-use Acme Inc. **422** “1 store trades as this entity…”
- Catalog: `/store/acme-us/products/partner-catalogs` — Partner catalogs current; Autumn “1 line” + Import as drafts; product **linen-apron** draft; `GET /catalogs/available` lists Northbound
- Pages: History panel with title-edit + publish rows; “not saved versions…cannot be restored”; Visibility “Choosing a future date is not part of this install” — no schedule picker
- Merchant rail clean; R5/R7/R8/R13
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch 17: Org invites/roles + Pages revisions product + App ads first real; read BATCH-17-AGENT-BRIEF.md streams A–F; ~4.5–6h mandatory; brief is on disk)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
