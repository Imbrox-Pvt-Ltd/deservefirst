### PARITY_HANDOFF
batch: 12
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: B11-006 settings rail icons; B10-005 X-Store-Id silent wrong-store trap; B12-001 store address (Batch 11 debt); B12-004 Locations write path; B12-005 errors[].pointer dropped by the generic error path
gaps_not_fixed: B10-004 partner top-bar search (still the only parity:visual mismatch); SC's General chevron sub-screens — contact and address render inline here; the address sub-screen's own fields are not captured in the recording; staff invitations still read-only; Metafields hub still a signpost; CompanyDetail still uses a free-text country box
files_changed:
- apps/api/src/core/reference/countries.ts (new — one country list, shared by store and locations)
- apps/api/src/core/http/store-header.ts (new — the X-Store-Id decision, as a pure function)
- apps/api/src/core/index.ts, core/http/index.ts
- apps/api/src/main.ts (onRequest guard; pointer carried through the generic error path; the "Set the X-Store-Id header" message that could not work)
- apps/api/src/auth/domain/store-profile.ts (StoreAddress, COUNTRIES re-export, address validation and patching)
- apps/api/src/auth/auth.manifest.ts (six address columns, derived by db:sync)
- apps/api/src/auth/infrastructure/store-profile.repository.ts, auth/api/store-profile.controller.ts
- apps/api/src/modules/inventory/domain/inventory.ts (archiveLocationRefusal; country list instead of shape check)
- apps/api/src/modules/inventory/application/{ports,inventory-service}.ts (unitsAtLocation; create/update/archive; location timeline)
- apps/api/src/modules/inventory/infrastructure/index.ts, modules/inventory/api/inventory.controller.ts
- apps/api/src/composition-root.ts (locations get their own toolkit)
- packages/ui/src/components/icons.tsx (16 new glyphs), packages/ui/src/navigation.ts (SETTINGS_NAV icons + SETTINGS_ORG_NAV), packages/ui/src/templates/SettingsScreen.tsx
- apps/web/components/{StoreProfileSettings,LocationSettings}.tsx, apps/web/app/actions/{store-profile,locations}.ts, apps/web/lib/types.ts, apps/web/components/StoreSettings.tsx, apps/web/app/store/[handle]/settings/[[...section]]/page.tsx
- tools/fitness/src/web.mjs (settings-icons-drawable)
- apps/api/src/core/tests/store-header.test.mjs (new), modules/inventory/tests/locations.test.mjs (new), auth/tests/store-profile.test.mjs (address cases), modules/inventory/tests/manifest.test.mjs (assertion updated to the stronger behaviour)
- docs/api/openapi.json, docs/parity/{GAP-REGISTER,ACTIVE-AGENT-ISSUE}.md
tests_run:
- pnpm check → 34/34 fitness rules (one new), 729 files
- pnpm run ci → 1640 tests, 0 fail, 0 skipped
- ADMIN_SESSION=… pnpm parity:visual → 32 PASS, 1 mismatch (B10-004, untouched by this batch)
- node --test store-profile + store-header + locations → 31 pass; falsified: removing the address country rule, the patch semantics, the header guard and both archive refusals fails 9
- settings-icons-drawable falsified three ways: unknown glyph, missing glyph, duplicate glyph
browser_verify_steps:
1. General → Store address — typed street/city/postcode/country in the browser, Save, hard reload: persists (221 Devonshire Street, Sheffield…, S3 7SB, GB)
2. Address refusals over HTTP: street with no country 422, unknown country 422, country-only accepted; saving Store details leaves the address untouched
3. Settings rail measured in the browser: 21 rows, 21 icons, 21 distinct path shapes, none shared
4. The exact Batch 10 trap — POST with X-Store-Id naming another store — now 409s and writes 0 rows; matching header 200; no header 200; storefront and anonymous paths unaffected; after POST /auth/switch-store the same request succeeds
5. Locations — created "Bristol depot", renamed it, archived it (timeline written to locations_timeline)
6. Archiving "Main warehouse" (25 units on hand) refused 422 naming the count; turning fulfilment off on the last fulfilling location refused 422
7. pointer now returned: PATCH /auth/store-profile with a bad email → pointer: contactEmail
seed_credentials_used: dev@acme.test (seed session /tmp/df-seed-session.json), stores acme-us and demo
started_at: 2026-08-09T03:31:32Z
ended_at: 2026-08-09T04:06:02Z
risks_or_followups: Wall is under 3h with A–F complete, so the skipped work is listed above rather than the clock padded. Two schema changes went in via db:sync (six address columns) — deployments already run it. The X-Store-Id guard is deliberately narrow: it fires only when a session store exists and disagrees, so sign-in, the operator surface, app tokens and the storefront are untouched; if any integration was relying on the header being ignored it will now see a 409 that names the fix. The country list is short by design and shared from core — adding a country is one edit, but `CompanyDetail` still has its own free-text box and was left alone.
extensibility_note: The country list lives in core/reference so a store, a location and later a customer all answer from one place rather than drifting. The settings rail's glyphs travel with SETTINGS_NAV, and settings-icons-drawable refuses an unknown, missing or duplicated one — a new section cannot ship without a distinct icon. The store-header decision is a pure function in core/http, so the transport hook stays thin and the rule is testable. Location writes stay behind the inventory module's own permission and its refusals live in the domain, not the controller.
standards_self_check: no R1–R16. R5 — the address, the locations and the icons are all real writes or real drawings; what is not built (invitations, chevron sub-screens) says so. R7 — the new guard strengthens tenant safety rather than relaxing it; location queries stay store-scoped. R8 — 16 glyphs drawn into @deservefirst/ui, no @shopify/*. R13 — settings rows and their icons still come from the shared nav model. R16 — rail measured against the SC frames; the one remaining mismatch is recorded as B10-004.
### END_PARITY_HANDOFF
