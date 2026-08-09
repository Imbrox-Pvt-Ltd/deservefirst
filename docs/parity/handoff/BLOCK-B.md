### PARITY_HANDOFF
batch: 15
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: B15-001 Pages rich-text toolbar (B02-004 editing surface); B15-002 Organization rename + users (B03-003); B15-003 Catalog items with a model that respects the tenant boundary; B15-004 retro-sanitise of bodies stored before Batch 14's sanitiser existed
gaps_not_fixed: org business entities, user invitations, custom roles and the security policy; merchant adoption of a catalog (turning lines into their own products) and offering a catalog to particular buyers; Pages revisions and scheduling; the toolbar has no table or image button; the sanitiser is still stricter than the reference and drops `style`
files_changed:
- packages/contracts/src/rich-text.ts (moved from apps/api core — one sanitiser, shared by server and editor), packages/contracts/src/index.ts, packages/contracts/tests/rich-text.test.mjs (moved)
- packages/ui/src/kit/RichTextEditor.tsx (new), packages/ui/src/index.ts
- apps/web/components/PageEditor.tsx (uses the editor)
- apps/api/src/auth/infrastructure/organization.repository.ts (rename + members)
- apps/api/src/main.ts (PATCH /auth/organization, GET /auth/organization/users)
- apps/web/components/OrganizationDetails.tsx, apps/web/app/actions/organization.ts (new), apps/web/app/organization/[orgId]/settings/organization-details/page.tsx
- apps/api/src/modules/catalogs/catalogs.manifest.ts (CatalogItem entity + resource), domain/catalog.ts (item rules), infrastructure/sql-catalog.repository.ts (item repository), application/catalog-service.ts, api/catalogs.controller.ts
- apps/api/src/composition-root.ts (item repository wiring)
- apps/web/components/CatalogDetail.tsx (real lines replace the "not part of this install" copy), apps/web/app/actions/catalogs.ts, apps/web/app/dashboard/[orgId]/catalogs/[id]/page.tsx
- tools/platform-cli/src/sanitise-bodies.mjs (new), tools/platform-cli/bin/platform.mjs (content:sanitise-bodies)
- apps/api/src/modules/catalogs/tests/catalog-items.test.mjs (new)
- docs/api/openapi.json, docs/parity/{GAP-REGISTER,ACTIVE-AGENT-ISSUE}.md
tests_run:
- pnpm check → 34/34 fitness rules, 745 files
- pnpm run ci → 1679 tests, 0 fail, 0 skipped
- ADMIN_SESSION=… pnpm parity:visual → every measured value matches the capture
- node --test catalog-items → 7 pass; falsified: dropping the price-pair rule and the decimal check fails 2. rich-text → 16 pass after the move to contracts
browser_verify_steps:
1. Page editor — selected "in Bris", clicked Bold; markup became `Handmade <strong>in Bris</strong>tol since 1998.` and the preview showed exactly that
2. Saved, hard reload: the markup persisted; `demo.localhost/pages/about` serves the same
3. A `<script>` typed straight in is still stored as nothing and reported as "removed: script"
4. Organization — rename persisted v2→v3; replaying the stale version returned 409; a blank name 422 with `pointer: name`
5. Organization users — Dev User, roles "Organization owner · Store administrator", 2 stores
6. Catalog — added "Linen apron / AP-01 / 24.50 GBP" and it renders on the detail; refusals 422 for amount-without-currency, "ten" as an amount, and a blank title
7. `platform content:sanitise-bodies --dry-run` reported a planted `<script>` and changed nothing; the real run cleaned it and bumped the version; a second run found 0
seed_credentials_used: dev@acme.test (/tmp/df-seed-session.json; org seed-org "Acme Group", partner org 24de0e57 "Northbound Studio"), stores acme-us and demo
started_at: 2026-08-09T06:14:10Z
ended_at: 2026-08-09T06:41:07Z
risks_or_followups: The catalog-item model is the decision most worth challenging: a line is the partner's OWN description rather than a reference to a merchant's product, because `products` are store-scoped and a catalog is organisation-scoped, so a picker would cross a tenant line. If the intended product is the other shape — a merchant's catalog for their own buyers — this model is wrong and better challenged now than after adoption is built on it. The sanitiser moving into `packages/contracts` means the admin bundle now ships it; that is deliberate (the preview must match the server) and it is pure, dependency-free code. `content:sanitise-bodies` runs unguarded across every store by design — it is an operator command with the database URL, not a request path — and it bumps `version`, so anything holding an optimistic version for a page while it runs will get a 409 on its next save.
extensibility_note: The sanitiser being in contracts means any surface that edits a body — the blog editor, policies, a future description field — gets the same rules and the same preview by importing one function. `RichTextEditor` takes its own wrap list, so a new formatting button is an entry there and an allow-list entry beside it, and the two are deliberately kept as a subset relationship rather than parallel ideas of what formatting exists. Catalog items are a normal organisation-scoped entity, so a future adoption flow reads them without a new model, and the item repository sits beside the catalog one under the same organisation scope.
standards_self_check: no R1–R16. R5 — every toolbar button inserts markup that survives the save, the org screen names the writes it does not have, and the catalog screen stopped claiming a model it now has. R7 — the org endpoints serve the session's own organisation; catalog items carry `organization_id` on every statement. R8 — no @shopify/*. R13 — no rail changes; catalog items mount on the module's existing PartnerModuleController. R16 — parity:visual clean.
### END_PARITY_HANDOFF
