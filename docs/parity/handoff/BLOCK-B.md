### PARITY_HANDOFF
batch: 23
status: WAITING_ANALYST_VERIFY
track: A (every stream)
gaps_claimed_fixed: B23-001 Organization details fully on i18n keys, plus the Products residual banner title the analyst named (B19-005 continue); B23-002 the multi-node schedule race investigated and retired with evidence — the claim already exists, and the noisy log that came with it is fixed (B21-002 follow-up); B23-003 facet filters on Messages and Customer segments; B23-004 the seed created no contact messages, so that list had never been rendered with a row
gaps_not_fixed: Pages is the remaining large screen still on literals (B19-005) and B20-005's sentinel stands; Discounts, Gift cards and Inventory have NO list screens at all, so there is nothing to facet — a product gap rather than a chrome one, and the reason this batch took Messages and Segments; the executor still exposes no transaction API (nothing here needs one); the French catalogue proves the fallback chain and is not a translated product; App ads still has no delivery; blog/policy schedule and the ads detail route untouched
files_changed:
- apps/web/components/OrganizationDetails.tsx (every user-visible string onto keys), packages/ui/src/i18n/{en.ts,fr.ts}
- apps/web/components/ProductsList.tsx (the `Could not archive` banner title onto a key)
- apps/api/src/modules/content/application/index.ts (a lost claim is no longer reported as a failure)
- apps/api/src/modules/content/tests/page-revisions.test.mjs (the concurrency tests, and the double's error name corrected to the one the real repository throws)
- apps/web/app/store/[handle]/{messages,customers/segments}/page.tsx (declared facets), apps/api/src/modules/customers/contracts/index.ts (`match` declared filterable)
- tools/platform-cli/src/seed.mjs (five contact messages per store, across the statuses a merchant triages by)
- docs/parity/{GAP-REGISTER,ACTIVE-AGENT-ISSUE}.md
tests_run:
- pnpm check → 35 rules, 773 files
- pnpm run ci → 1783 tests, 0 fail, 0 skipped
- ADMIN_SESSION=/tmp/df-seed-session.json pnpm parity:visual → every measured value matches the capture
- platform smoke → 85 destinations + 6 store-isolation checks green
- node --test page-revisions → 15 pass
- falsified: remove the version predicate from the repository double → two writes land on the same due page and the concurrency test fails; stop skipping `StaleWriteError` → the "no failure is logged" test fails
- **two of my own test mistakes were caught and fixed rather than left passing.** The first concurrency test called `publishDue()` twice, which does not reproduce the race — the first finishes and the second's own query finds nothing due, so it passed with *every* guard removed. It now freezes the due-snapshot so both callers read before either writes, and asserts the number of **writes** rather than published results. Separately, the double threw `OptimisticLockError`, a name nothing in this platform raises; the real repository throws `StaleWriteError`, so no test could have caught code switching on it.
browser_verify_steps:
1. **Organization details in French.** `users.locale='fr'`, no component edited → "Organisation / L'entreprise sous laquelle ces boutiques opèrent / 2 boutiques · 1 personne / Nom de l'organisation / Entités juridiques / Enregistrer / Boutiques / Utilisateurs / Envoyer l'invitation"
2. Keys the French catalogue does not carry fall back to English on the same screen — the chain working, not a hole
3. Back to `en-US` → "Organization / The business these stores trade under / 2 stores · 1 person / Organization name / Save / Business entities"
4. A prose scan of `OrganizationDetails.tsx` finds **no** user-visible literals left
5. **Messages facet** by row counts: 5 → `status:new` **2**, `status:spam` **1**, `status:replied` **1**
6. An unknown status → "No messages match these filters. Clear filters" — filtered-empty distinct from empty
7. **Segments facet**: created a real "VIP or in France" segment through the API (`201`) so both sides are provable; 3 → `match:all` **2** (Browser segment, Subscribed), `match:any` **1**
8. **`ads.decide` still gated**: the merchant seat asking for the operator queue → `This action needs "ads.decide"`
9. **Store isolation** re-run after touching three lists and the org screen: unique row per store, cross-store URL still redirects through `/enter`
seed_credentials_used: dev@acme.test (/tmp/df-seed-session.json), store acme-us. Seed changed: five contact messages per store. Test artefacts left behind: one customer segment, "VIP or in France", created through the real API to make the `match:any` side provable. `dev@acme.test`'s locale is back at `en-US`.
started_at: 2026-08-09T16:07:13Z
ended_at: 2026-08-09T16:25:07Z
risks_or_followups: The main thing to read is **B23-002**, because it closes a named risk by argument and evidence rather than by adding code. `AggregateRepository.update` carries `AND version = expectedVersion` and raises `StaleWriteError` on zero rows, so of two schedulers reading the same due page exactly one write lands — the row is claimed by the predicate. `FOR UPDATE SKIP LOCKED` would have needed a transaction the executor does not expose, so it would have taken a lock with nothing holding it: worse than nothing, because it reads as protection. If you disagree with that reasoning, the test is the place to argue — it freezes the snapshot so both callers genuinely race, and it fails when the predicate is removed. Second, this batch's stream C was constrained by the product rather than by chrome: **Discounts, Gift cards and Inventory have no list screens**, so there was nothing to facet, and I took Messages and Segments instead. Third, declaring `match` filterable on the segment resource is a real API change, small but real — it widens what the list engine accepts on that entity. Finally, the wall is 18 minutes by this machine's clock; B, C, D and E all shipped and what is left is listed rather than absorbed into the clock.
extensibility_note: Three screens plus the shared list chrome are now keys-only, so the pattern for the fourth is settled: a catalogue block, `useTranslate()`, and a scan for prose that must come back empty — the scan is what caught the interpolated counts and the multi-line description my first pass missed. `snapshotDue(n)` in the content tests is the shape any future concurrency test wants: freeze what the next n readers see, then assert writes rather than results, because counting results passes for the wrong reason. And the seed now carries messages alongside orders and the store-only products, which means a fresh install has something on every list a merchant opens daily — the precondition for proving any facet at all.
standards_self_check: no R1–R23. R5 — no dead controls; the segment facet is only offered because the resource now declares the field filterable, which is what stops it returning a named 422. R7/R22 — isolation smoke green after touching three lists and the organisation screen; `ads.decide` re-checked and still refuses a merchant seat. R8 — no @shopify/*. R9 — B, C, D and E shipped; skipped streams named. R13 — no closed-core edits. R16 — parity:visual clean. R17 — Messages and Segments verified by row counts with filtered-empty distinct; the lists that do not exist are named as a product gap rather than implied done. R19 — no clone claim this batch. R20 — Organization is fully on keys and proven by a locale flip; Pages and the remainder stay recorded. R21 — no price UI touched.
### END_PARITY_HANDOFF
