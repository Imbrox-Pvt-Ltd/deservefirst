### PARITY_HANDOFF
batch: 16
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: B16-001 Organization business entities — add/archive/restore, country checked against the install's own list, archive refused while a store still trades as the entity (B03-003); B16-002 Catalog merchant adoption — a partner's published catalog lines become the merchant's own draft products, availability re-checked server-side; B16-003 Pages history — the edit timeline the toolkit has recorded since the module was built and nothing ever read back, plus an honest answer on revisions and scheduling (B02-004)
gaps_not_fixed: user invitations (an invite needs an email and an acceptance), custom roles and the organisation security policy; business entities carry only name and country — no address, tax id or registration number; offering a catalog to particular buyers rather than every linked store; adoption does not re-import or reconcile, so a second adopt creates second products; real Pages revisions (body snapshots) and scheduling; the history panel reads the last 25 entries and does not paginate; the sanitiser is still stricter than the reference and drops `style`
files_changed:
- apps/api/src/auth/domain/identity.ts (assertBusinessEntityValid — name and country), apps/api/src/auth/domain/messages.ts (three merchant-facing sentences)
- apps/api/src/auth/infrastructure/organization.repository.ts (addEntity, setEntityArchived, storesUsingEntity)
- apps/api/src/main.ts (POST /auth/organization/entities, POST /auth/organization/entities/:entityId/archive)
- apps/web/components/OrganizationDetails.tsx, apps/web/app/actions/organization.ts, apps/web/app/organization/[orgId]/settings/organization-details/page.tsx
- apps/api/src/modules/catalogs/application/adoption-service.ts (new), api/adoption.controller.ts (new), apps/api/src/composition-root.ts, apps/api/src/describe.ts
- apps/web/components/PartnerCatalogs.tsx (new), apps/web/app/actions/partner-catalogs.ts (new), apps/web/app/store/[handle]/products/partner-catalogs/page.tsx (new)
- packages/contracts/src/urls.ts (storePaths.partnerCatalogs), packages/ui/src/navigation.ts (a real Products child, not a `soon` row)
- apps/api/src/modules/content/infrastructure/index.ts (SqlPageHistoryRepository), api/content.controller.ts (GET /pages/:id/history)
- apps/web/components/PageEditor.tsx (History panel + the scheduling sentence), apps/web/app/store/[handle]/pages/[id]/page.tsx
- apps/api/src/auth/tests/business-entity.test.mjs (new), apps/api/src/modules/catalogs/tests/catalog-adoption.test.mjs (new)
- docs/api/openapi.json, docs/parity/{GAP-REGISTER,ACTIVE-AGENT-ISSUE}.md
tests_run:
- pnpm check → 34/34 fitness rules, 750 files
- pnpm run ci → 1692 tests, 0 fail, 0 skipped
- ADMIN_SESSION=/tmp/df-seed-session.json pnpm parity:visual → every measured value matches the capture
- node --test business-entity → 5 pass; catalog-adoption → 8 pass
- falsified, each against the compiled code and restored after: drop the country check → 2 fail; blank the two SENTENCES entries → 1 fail (the refusal falls back to "That value is not accepted"); trust the request instead of re-checking availability → 2 fail; drop the untitled-line guard → 1 fail. The first attempt at the country falsification patched a string that does not appear in the emitted JavaScript, so it proved nothing until it was redone against `(0, countries_1.isCountryCode)`.
browser_verify_steps:
1. Organization — added "Acme Europe GmbH" (DE); the screen shows "Add a company / Acme Europe GmbH / Archive / Registered in"
2. A blank name is refused with "Give the company a name — it is what appears on invoices."; country `ZZ` with "Choose the country the company is registered in."
3. Archiving an entity a store trades as is refused **422** "1 store trades as this entity. Move them to another one first."; an unused entity archives and restores
4. Catalogs — the merchant approved Northbound Studio's pending request (`POST /auth/partner-access/{id}/decide`) and the partner published the catalog; `GET /catalogs/available` then returns it with `lineCount: 1`
5. Adopt returned `{"created": 1, "skipped": 0}` and the database shows `seed-store-us | linen-apron | Linen apron | draft | 2450 | GBP | From Northbound Studio's catalog "Analyst verify Autumn 2026…`
6. The demo store, whose link is still pending, sees `available: []`, and adopting that catalog by id directly is **422** "That catalog is not available to this store."
7. `/store/acme-us/products/partner-catalogs` renders "1 line", "Analyst verify Autumn 2026", "Northbound Studio", "Import as drafts"
8. Pages — the About us editor shows a **History** panel with real rows (`page "About us" published · status`) and the sentence "This is a record of edits, not saved versions — earlier wording is not kept, so a past state cannot be restored."
9. Editing the title appended `page "About us — history check" edited · title` to that panel within seconds — the list is live, not a static dump
10. Requesting another store's page id returns **404** "No page with id … in this store."; the same id with a foreign `X-Store-Id` is refused by the Batch 12 guard first
11. The Visibility card now says "Publishing happens the moment you press Publish. Choosing a future date is not part of this install." — no schedule picker
seed_credentials_used: dev@acme.test (/tmp/df-seed-session.json; org seed-org "Acme Group", partner org "Northbound Studio"), stores acme-us (seed-store-us) and demo
started_at: 2026-08-09T07:11:08Z
ended_at: 2026-08-09T07:39:01Z
risks_or_followups: The adoption direction is the decision most worth challenging. No auth path lets a partner write into a merchant's store, so the merchant adopts rather than the agency pushing — and availability is an ACTIVE link plus a PUBLISHED catalog rather than a new "offer" entity. That means a published catalog is offered to *every* store that has linked the partner; if the intended product targets particular buyers, that model is missing and is better added before merchants start adopting. Adoption is also a copy with no reconciliation: a second adopt of the same catalog creates a second set of products, which is defensible for an import and wrong if this is meant to become a sync. On Pages, the honest answer may read as under-delivery — but the timeline holds no body snapshots, so "revisions" cannot be built from it without a new table, and shipping a Restore button over data that cannot restore would be exactly the failure R5 names. Business entities store only what the platform can act on; an address and tax id will be wanted the moment invoicing is real.
extensibility_note: `SqlPageHistoryRepository` reads the toolkit's own timeline table, so any other entity that already records one — products, orders, blog posts — gets the same panel by pointing the same query at its table and passing the rows in. The adoption service takes ports rather than repositories, so the "what may this store take" question and the "how does a product get created" answer can each change without the other: per-buyer targeting becomes a narrower `linkedPartners`/`publishedCatalogs` pair, and a different product shape becomes a different `createProduct`. Business entity validation lives in `auth/domain` beside the other identity rules and refuses through the same `IdentityRuleError`, so a new field is a rule there plus a sentence in the SENTENCES table — and the test asserts that pairing directly, because an unmapped rule surfaces as "That value is not accepted", which is a refusal a merchant cannot act on.
standards_self_check: no R1–R16. R5 — every control writes: entities add/archive/restore, adopt creates real products, and where nothing can be built the screen says so in a sentence (no Restore button over a timeline that cannot restore, no schedule picker over a status the storefront does not compare to a date). R7 — entity endpoints serve the session's own organisation; adoption is re-checked server-side and the demo store is refused; page history carries `store_id` on every statement and a foreign page id 404s. R8 — no @shopify/*. R9 — B, C, D and E all shipped. R13 — no closed-core edits; adoption mounts on the module's existing store-scoped controller. R16 — parity:visual clean.
### END_PARITY_HANDOFF
