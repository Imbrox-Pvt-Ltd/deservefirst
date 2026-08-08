# Batch 10 — Agent brief (Content Pages depth + Files visual — B02-004 / B02-003 visual)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, **§3.6.1**, **§4.4 / §4.4.1**, §4.6, §5.14, §5–§6 · ADR 0006  
**Sized for:** ~**4.5–6 hours** continuous coding-agent work — **binding**.  
**Recent miss:** Batches 05–09 finished in ~18–45 minutes wall. That is an **undersized brief / early handoff** pattern. This pack **must** consume the window with Content product depth + visual work — not a thin polish pass.  
**Gaps:** `B02-004` Pages depth (editor / templates / SEO); `B02-003` Files **visual** vs SC (product already ACCEPT).  
**Depends on:** Batch 06 Files product; Batch 07 store chrome; existing `content` module pages list/editor.

**Out of scope:** Fake Discounts/Markets, App ads campaigns, Partner Catalogs items model, npm `@shopify/*`, Settings tree (unless stream F after A–E green)

---

## Hour budget (binding — do not skip streams)

| Stream | ~Hours | Deliverable |
|---|---:|---|
| **A · SC walk + gap notes** | 0.75–1.0 | Walk SC Online Store → Pages list + one page editor (SEO/search sidebar, template, visibility). Capture or cite shots under `docs/parity/shots/` / `out/screenshots`. Write a short field checklist in BLOCK B. |
| **B · Pages list product/visual** | 0.75–1.0 | `/store/{h}/pages` density vs SC: filters/tabs, columns, empty, create CTA, search/query in URL. Close obvious R16 misses on the list via `@deservefirst/ui` (no Polarism npm). |
| **C · Page editor depth** | 1.0–1.25 | Editor UX: title/body/handle, Save vs Publish separation kept honest, insert image from Files library (already wired — prove + harden), conflict reload, template control **or** honest “not part of this install” if templates aren’t modeled (R5). |
| **D · SEO / search listing** | 1.0–1.25 | Persist and edit SEO title, meta description, and search/visibility fields the content model already supports (or add columns/migrations if missing). UI in the editor sidebar matching SC job (not a fake preview that doesn’t save). Domain tests for write + readback. |
| **E · Files visual (Content)** | 0.5–0.75 | Side-by-side Files library vs SC Files chrome/density (B02-003 visual debt). Improve `@deservefirst/ui` Files list/grid only — no StorageProvider rewrite. |
| **F · Mandatory continue (wall &lt; ~4.5h)** | remaining | **Not optional.** Ship **all** of: (1) URL redirects **admin list** for system redirect rules already written on handle change; (2) page **duplicate** + storefront **preview** link; (3) Pages listed under Content children (or Online Store) so the rail matches the URL; (4) Files **visual** density pass — ask human for SC Files login if no capture; do not claim “blocked on capture” without requesting it. Rich text / scheduling need product decisions — **do not** use those as an early-exit excuse while 1–4 remain. |

**Hand-off rule:** If `ended_at − started_at` &lt; **3 hours**, BLOCK B must list skipped streams. Analyst will **REJECT R9/undersize** when implementable F items remain. “Needs product decision” applies only to rich text / revisions / schedule — **not** redirects UI, duplicate, preview, nav placement, or Files chrome.

---

## Why this pack

Batch 09 closed Partner **Catalogs** product. Store **Pages** are path-PARITY only (`B02-004`) — list/editor exist but SEO/templates/depth vs SC Online Store → Pages are not proven. Files product works; **visual** vs SC is still open. One Content-coherent pack fills a real ~5h window (WordPress/Magento CMS wedge).

## Requirements / ADR / contracts

| Cite | Why |
|---|---|
| Gap B02-004 | Pages depth open |
| Gap B02-003 | Files visual debt |
| `content` manifest / `storePaths` pages | Routes already contracted |
| §4.6 / R13 | Nav contributions stay compose-driven; no closed Content rail |
| §4.7 / R5 | Real SEO writes; no dead template picker |
| §4.4.1 / R16 | Match SC Pages + Files density via owned kit |
| ADR 0006 | No `@shopify/polaris*` |

## Required design (detail)

### Domain / API
- Confirm which SEO/search fields exist on `Page` today; add only what the editor will save.  
- Publish/draft already separate from Save — keep that; add search engine listing / SEO fields with version-aware PATCH.  
- Tenant isolation tests (R7).  

### UI — Pages
- List: SC-family IndexTable / filters.  
- Detail: two-column layout (body + SEO/visibility sidebar) or closest owned-kit equivalent.  
- Template: real select **or** honest omission — never a dropdown that no-ops.  

### UI — Files
- Grid/list density, empty, detail panel closer to SC Files; keep upload→list.  

### Injectability
- Content/Files remain first-party modules; no hardcoding partner items into merchant rail.

## Non-goals

- Catalog product membership  
- App ads / Org admin  
- Full theme template system  
- npm `@shopify/*`  

## Proof required

1. Browser seed `acme-us`: create or edit page → set SEO fields → save → reload → values persist; publish still works.  
2. Pages list not sparse vs SC family (R16) for touched chrome.  
3. Files library visibly closer to SC (note residual debt if any).  
4. No merchant-rail partner leak; R8 clean.  
5. Multi-hour wall; streams A–E reflected in `files_changed`.

## Rejection reminders

R5 dead SEO/template controls · R9 thin polish claiming depth · R10 half-migration · R13 closed Content · R8 Shopify packages · R16 sparse Pages/Files · Undersize wall ≪ 3h with A–E incomplete

## Done when

B02-004 Pages depth slice browser-accepted (SEO persist + editor/list improvement); Files visual advanced or residual debt explicit; hour budget largely consumed.
