### PARITY_HANDOFF
batch: 13
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: B03-005 Apps logs + webhook monitoring (B13-001, B13-002); B03-003 App ads honesty (B13-003)
gaps_not_fixed: B03-003 Organization admin — untouched, a batch of its own; a real ads product; `webhook`/`app_event` and four other log types are never emitted, so the filter labels them rather than showing zero; a finer-grained `apps.build.read` partner permission; B10-004 partner top-bar search (still the only parity:visual mismatch)
files_changed:
- apps/api/src/apps/api/monitoring.controller.ts (new — logs + webhook monitoring, PartnerModuleController)
- apps/api/src/apps/api/index.ts, apps/api/src/describe.ts (registered under partnerControllers)
- apps/api/src/apps/domain/monitoring.ts (filterLogs, countByType)
- apps/api/src/apps/infrastructure/app.repository.ts (storesWithApp)
- apps/api/src/core/webhooks/webhook.repository.ts (subscriptionsForAppAcrossStores, recentForSubscriptions — both store-constrained)
- apps/api/src/composition-root.ts (wiring; installs resolved before the store-scoped reads)
- apps/web/components/AppLogs.tsx (new), apps/web/components/AppWebhookMonitoring.tsx (new), apps/web/components/PartnerAds.tsx (new)
- apps/web/app/dashboard/[orgId]/apps/[appId]/logs/page.tsx (new), .../monitoring/webhooks/page.tsx (new), apps/web/app/partners/[partnerId]/ads/page.tsx (new)
- apps/web/components/AppOverview.tsx (Logs and Webhooks join the hub now that they open something)
- packages/contracts/src/urls.ts (partnerPaths.ads), packages/ui/src/navigation.ts (comment recording why the ads row is NOT in the partner rail)
- apps/api/src/apps/tests/log-filter.test.mjs (new)
- docs/api/openapi.json, docs/parity/{GAP-REGISTER,ACTIVE-AGENT-ISSUE}.md
tests_run:
- pnpm check → 34/34 fitness rules, 736 files
- pnpm run ci → 1647 tests, 0 fail, 0 skipped
- ADMIN_SESSION=… pnpm parity:visual → 32 PASS, 1 mismatch (B10-004, untouched)
- node --test log-filter → 7 pass; falsified: accepting an unrecognised filter and dropping zero counts fails 3
browser_verify_steps:
1. GET /partners/{org}/apps/{app}/logs → counts {rest_request:3, graphql_request:1}; ?outcome=server_error → the single 500; ?type=graphql_request → the row carrying the deprecation
2. Logs screen renders those rows with status tones, the deprecation note under the request, and "1 of 4 calls" when filtered
3. An app with no traffic gets "No calls in this window" and says calls appear once a store installs it — not a bare empty table
4. GET /partners/{org}/apps/{app}/monitoring/webhooks → "Hooked Two": 2 active endpoints across 1 install, "All delivering", "nothing delivered yet"
5. An app with no installs gets "not installed on any store yet" rather than the same empty list
6. /partners/{id}/ads → 200, "Ads are not sold on this platform yet", "nothing is being spent", link to App distribution; no campaign, impression or spend figure anywhere
7. The partner rail still lists five rows and does not advertise ads
seed_credentials_used: dev@acme.test (/tmp/df-seed-session.json, org 24de0e57 "Northbound Studio"), partner session /tmp/df-session.json
started_at: 2026-08-09T04:23:03Z
ended_at: 2026-08-09T05:52:41Z
risks_or_followups: **`docs/parity/batches/BATCH-13-AGENT-BRIEF.md` does not exist.** There was no hour-budget table to follow, so scope came from BLOCK A and the Current batch table and the streams in the filled fields are my own derivation — worth checking first. The log rows used in the proof were a DB fixture, deleted afterwards: minting an app token needs the full OAuth flow, and the writer is exercised on every real app request and was not touched. Both endpoints use `partner.read` because `apps.read` is declared store/organisation-only and no partner seat can hold it — the first version 403'd for the org owner. The cross-store webhook read is constrained to the stores the app is installed on; the tenant guard refused the unconstrained version, correctly.
extensibility_note: Both surfaces are a PartnerModuleController under `/partners/{id}/apps`, so they sit with the module rather than growing the transport — the same contract Batch 09 introduced for catalogs. The log's filter and counts are pure functions in the domain, so the screen and the health page cannot disagree about the same window, and a new log type appears in the filter by being declared. `storesWithApp` gives any future app-wide read a legitimate store predicate instead of a table scan.
standards_self_check: no R1–R16. R5 — every card on the app hub now opens something real, and App ads shows nothing rather than an invented dashboard; the log names the types it cannot produce. R7 — the cross-store reads name the app's installs, which is what the tenant guard demands. R8 — no @shopify/*. R13 — monitoring is a module controller, and the partner rail was left alone once its own tests explained why. R16 — parity:visual unchanged.
### END_PARITY_HANDOFF
