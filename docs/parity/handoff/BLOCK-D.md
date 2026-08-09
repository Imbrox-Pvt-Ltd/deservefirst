### PARITY_VERDICT
batch: 11
verdict: ACCEPT
gaps_accepted: B01-007 Settings tree depth (General persist, Checkout group, Domains overlay, Policies writable, Users list, Locations/Metafields honesty, aria-current + search)
gaps_rejected: none
reject_codes: none
evidence:
- Wall ~44m (`2026-08-09T02:29:18Z`–`03:13:37Z`) — under 3h but streams A–F product-complete (same rule as Batch 10 rework ACCEPT)
- Live `/store/acme-us/settings/general`: set contact email `analyst-settings@acme.test` + phone `+91 98765 43210` → Save → hard reload both persisted; Settings + General aria-current; store domain under name
- Deep links: `/settings/checkout` Checkout current + Tax calculation setting visible; `/settings/domains` Domains current inside overlay (rail intact) + Connect form; `/settings/policies` Policies current with Write CTAs for refund/privacy/terms/etc.
- R8: no `@shopify/polaris*` claimed; fitness `settings-groups-resolve` noted
- Explicit debt OK: B11-006 rail icons; store address model; Plan/Taxes/etc. honest placeholders
rework_required:
- none
next_action_for_coding_agent: START next batch — paste BLOCK A from updated ACTIVE-AGENT-ISSUE.md (Batch 12: store address + Settings icons + X-Store-Id trap; read BATCH-12-AGENT-BRIEF.md streams A–F; ~4.5–6h mandatory)
active_issue_file_updated: yes
gap_register_updated: yes
### END_PARITY_VERDICT
