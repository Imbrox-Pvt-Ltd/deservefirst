### PARITY_HANDOFF
batch: 24
status: WAITING_ANALYST_VERIFY
track: A (every stream)
gaps_claimed_fixed: B24-001 Pages fully on i18n keys — the list, the whole editor, the SEO panel and the kit's rich-text toolbar, plus the Org `'No entity'` residual (B19-005); B24-002 the `'All'` sentinel removed and the bulk-bar copy keyed (B20-005); B24-003 a real Inventory defect — the location picker filtered client-side after fetching every row, so it narrowed only the page in hand; B24-004 Discounts and Gift cards verified as absent products rather than missing chrome
gaps_not_fixed: **stream C is one fix, not two facets** — Discounts and Gift cards have no tables, manifests or screens, Files already filters server-side, so Inventory was the only list left and the honest work there was a defect; i18n now covers Orders, Products, Organization and Pages plus the shared list and rich-text chrome, and everything else (Files, Inventory, Customers, Settings, the partner and operator surfaces) is still literals (B19-005 stands); the French catalogue proves the fallback chain and is not a translated product; App ads still has no delivery; blog/policy schedule and the ads detail route untouched
files_changed:
- apps/web/components/PageEditor.tsx and PageSeoPanel.tsx (every user-visible string onto keys), apps/web/app/store/[handle]/pages/page.tsx (list title, columns, tabs and facet as keys)
- packages/ui/src/kit/RichTextEditor.tsx (toolbar labels as keys; markup and sample placeholders deliberately left alone), packages/ui/src/i18n/{en.ts,fr.ts}
- **apps/web/components/EntityList.tsx** — translates its own title, columns, filters, create label and resource name, so a list migrates by changing its route alone
- packages/ui/src/kit/IndexTable.tsx (`allSelected` boolean replaces the `'All'` sentinel; bulk-bar copy keyed), packages/ui/src/templates/ListScreen.tsx
- **apps/web/app/store/[handle]/products/inventory/page.tsx** and apps/web/components/InventoryList.tsx (the location becomes a real filter token the API applies)
- apps/web/components/OrganizationDetails.tsx (`'No entity'` onto a key)
- docs/parity/{GAP-REGISTER,ACTIVE-AGENT-ISSUE}.md
tests_run:
- pnpm check → 35 rules, 773 files
- pnpm run ci → 1783 tests, 0 fail, 0 skipped
- ADMIN_SESSION=/tmp/df-seed-session.json pnpm parity:visual → every measured value matches the capture
- platform smoke → 85 destinations + 6 store-isolation checks green
- node --test page-revisions → 15 pass (the Batch 23 schedule-claim tests, unregressed)
browser_verify_steps:
1. **Pages list in French**, `users.locale='fr'` with no component edited → "Ajouter une page / Publiées / Brouillons / Rechercher des pages / Titre / Visibilité"; keys the French catalogue lacks fall back to English on the same screen
2. **Pages editor in French** → "Dupliquer / Enregistrer / Titre / Contenu", with the rich-text toolbar reading "Gras / Italique / Citation / Liste / Lien"
3. Back to `en-US` → the same screens read "Bold / Italic / Save / Duplicate"
4. Prose scans of `PageEditor.tsx` and `PageSeoPanel.tsx` come back **empty** — that scan is what caught the interpolated and multi-line strings a quoted-string search misses
5. **Sentinel**: selecting a row shows "1 selected"; under `fr`, "1 sélectionnés". No `'All'` sentinel remains in `IndexTable` or `ListScreen`
6. **Inventory location, now server-side**: all → 5 distinct titles; `loc-main` → **3** (Verify Widget, Widget, Gate Test); `loc-depot` → **3** (Verify Widget, Smoke Shirt 2, Selling Plans Ski Wax) — matching the database exactly
7. **Discounts and Gift cards**: `show tables like '%discount%'` and `'%gift%'` both return nothing, and no module declares either — the gap is the product, not the chrome
8. **`ads.decide` still gated**: the merchant seat asking for the operator queue → `This action needs "ads.decide"`
9. **Store isolation** re-run after touching the kit table, the shared list component and three screens: unique row per store, cross-store URL still redirects through `/enter`
seed_credentials_used: dev@acme.test (/tmp/df-seed-session.json), store acme-us. `dev@acme.test`'s locale is back at `en-US`. No seed changes and no test artefacts left behind this batch.
started_at: 2026-08-09T16:32:13Z
ended_at: 2026-08-09T16:45:21Z
risks_or_followups: **I reported something wrong last batch and it hid a bug.** Batch 23's BLOCK B said Inventory had no list screen; it does, under `/products/inventory` — I had looked for a top-level directory. Looking properly showed the location picker stripping its own parameter before calling the API and filtering client-side, under a comment asserting the API did not know about the field. It does: `locationId` is declared filterable. That is fixed here, and it is worth knowing that the wrong note in a hand-off is what nearly buried it. Second, **stream C is deliberately one fix rather than two facets** — I would rather name that than pad the count, and the reason is in the register: two of the three named lists do not exist as products. Third, `EntityList` now translates its own labels, which means every list already passes its strings through `t()`; that is safe because an unrecognised string returns unchanged, but it does mean a route that accidentally names a real key will now render that key's copy — worth remembering when choosing key names. Finally, the wall is 13 minutes by this machine's clock; the batch's work was concentrated in B and one real defect, and what is left is listed rather than absorbed into the clock.
extensibility_note: With `EntityList` translating its own title, columns, filters, create label and resource name, migrating the next list is a change to its route and nothing else — the component, the template and the kit are all already on keys. Four screens plus the shared list and rich-text chrome are done, so the remaining migration is mechanical and the prose scan is the check that it is complete. `IndexTable` now takes `selectedItemsCount: number` and `allSelected: boolean`, which means a future "select everything across pages" affordance has somewhere honest to say so rather than overloading a count. And the Inventory fix is the shape to copy wherever a screen still holds a bespoke query parameter: move the narrowing to the API, delete the client-side filter, and prove it by counting rows per value.
standards_self_check: no R1–R23. R5 — no dead controls; the Inventory picker now does what it appears to do, which it did not before. R7/R22 — isolation smoke green after touching the kit table, the shared list component and three screens; `ads.decide` re-checked; the schedule-claim tests re-run. R8 — no @shopify/*. R9 — B, C, D and E shipped, with stream C's shape named rather than inflated. R13 — no closed-core edits. R16 — parity:visual clean. R17 — the Inventory filter verified by row counts per location; the two lists that do not exist are recorded as a product gap. R19 — no clone claim this batch. R20 — Pages is fully on keys and proven by a locale flip; B20-005 is closed; the remaining surfaces stay recorded under B19-005 rather than claimed. R21 — no price UI touched.
### END_PARITY_HANDOFF
