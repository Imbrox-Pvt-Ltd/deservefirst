### PARITY_HANDOFF
batch: 14
status: WAITING_ANALYST_VERIFY
gaps_claimed_fixed: B14-001 page body was a stored XSS hole, now sanitised on write; B10-004 partner top-bar search (B14-002) — parity:visual is clean for the first time; B03-003 Organization details read slice (B14-003); B02-004 body depth advanced
gaps_not_fixed: organisation writes — renaming, legal entities, org users, roles, security policy; no rich-text editing surface (the body is a textarea that now accepts safe HTML); the sanitiser is stricter than the reference and drops `style`; partner search has no index and does not search contents; org users/roles remain a batch of their own
files_changed:
- apps/api/src/core/entity-toolkit/rich-text.ts (new — allow-list sanitiser), core/entity-toolkit/index.ts
- apps/api/src/modules/content/application/index.ts (pages + policies sanitised on write; `removedFromBody` carried back)
- apps/api/src/modules/content/application/menu-blog-service.ts (blog posts sanitised on write)
- apps/api/src/modules/content/api/content.controller.ts (reports what was removed)
- apps/api/src/auth/application/partner-search.ts (new), auth/application/index.ts
- apps/api/src/auth/infrastructure/organization.repository.ts (new), auth/infrastructure/index.ts
- apps/api/src/main.ts (GET /partners/:id/search, GET /auth/organization — both thin)
- apps/api/src/composition-root.ts (partnerSearch + organizations wiring)
- packages/contracts/src/urls.ts (partnerPaths.search)
- apps/web/components/{PartnerSearchResults,OrganizationDetails}.tsx (new)
- apps/web/app/partners/[partnerId]/search/page.tsx (new), apps/web/app/organization/[orgId]/settings/organization-details/page.tsx (new)
- apps/web/components/{PartnerShell,DeveloperShell}.tsx (the search box asks a real question), apps/web/components/PageEditor.tsx (says what was removed)
- apps/api/src/core/tests/rich-text.test.mjs (new), apps/api/src/auth/tests/partner-search.test.mjs (new)
- docs/api/openapi.json, docs/parity/{GAP-REGISTER,ACTIVE-AGENT-ISSUE}.md
tests_run:
- pnpm check → 34/34 fitness rules, 743 files
- pnpm run ci → 1672 tests, 0 fail, 0 skipped
- ADMIN_SESSION=… pnpm parity:visual → **every measured value matches the capture** (B10-004 was the last mismatch)
- node --test rich-text → 16 pass over an adversarial corpus; partner-search → 9 pass, falsified: removing the minimum length, the per-source catch and the per-kind cap fails 4
browser_verify_steps:
1. BEFORE — PATCH a page body with `<script>window.__XSS_MARKER__=1</script><img src=x onerror=alert(1)>`; `demo.localhost/pages/about` served both intact
2. AFTER — same request stores `<p>Our story</p><img src="x"><a>tap</a>`; the storefront serves no script, no handler, no `javascript:` href, and the legitimate paragraph survives
3. The page editor shows "Saved, without script, onerror" rather than silently shortening the merchant's paste
4. Partner search `?q=hook` → Hooked Two + Hooked App; `?q=autumn` → the Batch 09 catalog; `?q=h` → "keep typing"; `?q=zzz` → "nothing matches"
5. The top-bar search box is back in both partner shells and measures 580px
6. `/organization/seed-org/settings/organization-details` → Acme Group, entities Acme Inc. (US, Corporation) and Acme India Pvt. Ltd. (IN), 2 stores with the entity each trades as
7. Another organisation's id in that URL → **404**, not this org rendered under that heading
8. `/store/acme-us` rail unchanged — no org or partner leak
seed_credentials_used: dev@acme.test (/tmp/df-seed-session.json; org seed-org "Acme Group", partner org 24de0e57 "Northbound Studio"), partner session /tmp/df-session.json
started_at: 2026-08-09T05:33:00Z
ended_at: 2026-08-09T05:55:39Z
risks_or_followups: The sanitiser is the risk worth reviewing closely — it is hand-written rather than a dependency, and it now decides what every page, post and policy may contain. It is allow-list (tokenise, re-emit only what is recognised) and covered by an adversarial corpus, but a second pair of eyes on `core/entity-toolkit/rich-text.ts` is the highest-value review in this batch. It is also stricter than the reference: `style` and any tag outside the list are dropped, which a merchant pasting from a word processor will notice — hence reporting removals rather than applying them silently. **Existing page bodies are not retro-sanitised**; they are cleaned the next time each is saved, so any body already holding a script keeps serving it until then. A migration pass over stored bodies is the obvious follow-up and was out of scope here.
extensibility_note: The sanitiser is in `core/entity-toolkit` beside the SEO helpers, so any entity with a body gets it by calling one function — pages, posts and policies already do, and the next one is a line. Partner search takes its sources and its URL builders as ports, so a new searchable kind is a port and a mapping rather than a change to the service, and the day a list is too big to filter in memory it becomes a search provider without the callers moving. The organisation read is its own repository, so the write half lands beside it.
standards_self_check: no R1–R16. R5 — the search box asks a real question and the org screen states which writes are absent; no fake hits and no dead toolbar. R7 — the org endpoint serves the session's own organisation and the page 404s a mismatched id. R8 — no @shopify/*. R13 — the merchant rail is untouched and the partner rail was not given a row it cannot serve. R16 — parity:visual is fully clean for the first time.
### END_PARITY_HANDOFF
