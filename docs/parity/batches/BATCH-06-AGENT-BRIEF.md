# Batch 06 — Agent brief (Files / media library — WordPress wedge)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §3.6.1, §3.8 (if storefront media), §4–§6 (esp. **§4.4 visual parity**, §4.6 providers, §4.7, §5.14 module DoD, §9.3 Files) · ADR 0006 amd. 2026-08-08  
**Sized for:** ~**5–6 hours** continuous coding-agent work (do not hand off a stub after 30–60 minutes)  
**Gaps:** `B02-003` (Files product — not honesty alone), related content media hooks as needed for upload→use  
**Out of scope:** Partner Catalogs / App ads / Organization, B03-005 monitoring, full rich-text WP editor (unless stretch), npm `@shopify/*` packages  

**Depends on:** Batch 05 Partner visual ACCEPT (or human override to run in parallel).

## Why this pack

WP media library blocker. Path `/store/{h}/content/files` exists as placeholder. Need Storage adapter + real Files module + admin UI matching SC Files density via owned `@deservefirst/ui`.

## Requirements / ADR / contracts

| Cite | Why |
|---|---|
| REQUIREMENT adapters / `StorageProvider` | Object storage behind an interface (§4.6 / R13) |
| ADR 0006 ownership + §4.4.1 | Match SC Files visually; copy into kit OK; no `@shopify/*` packages |
| §9.3 WordPress non-negotiables | Files / media library required |
| Gap `B02-003` | Placeholder today |
| Module author guide DoD | §5.14 |
| `storePaths` content/files | Canonical admin URL |

## Required design

1. **StorageProvider** for local/dev; S3-shaped config via env — no hardcoded buckets in UI (R2).  
2. **First-party Files module** (tier A): manifest routes + navigation contribution, permissions, entities/migrations as needed.  
3. **Admin UI** at `/store/{handle}/content/files`: list, upload, metadata, delete/archive — **real** actions (R5).  
4. Tenant-scoped API; isolation (§5.13).  
5. Injectability: storage provider + module seam.  
6. Visual match SC Files (§4.4.1).  
7. Full ~5–6h window; stretch if time: file picker on page/post, alt text, archived view.

## Non-goals

- Full CDN transforms / all SC Filters  
- Theme asset pipeline  
- npm `@shopify/*` — copy into `@deservefirst/ui` instead  

## Proof required

1. `/store/acme-us/content/files` — real UI, not placeholder.  
2. Upload → list after reload.  
3. Cross-store isolation.  
4. `pnpm check` green; extensibility_note.  
5. Visual density vs SC Files.

## Rejection reminders

R5 fake upload · R9 still placeholder · R13 no StorageProvider · R7 cross-tenant · R8 Shopify packages · R16 sparse Files UI · R1 hide nav

## Done when

§5 true for B02-003; analyst browser-accepts upload→list with SC-like chrome.
