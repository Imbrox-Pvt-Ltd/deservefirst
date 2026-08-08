# Batch 02 — Agent brief (Content URL canonicalisation)

**Protocol:** `docs/PARITY-TEST-AND-ACCEPTANCE-STANDARDS.md` §2.1, §4–§6  
**Gaps:** `B02-001`, `B02-002`, `B02-005` (Files placeholder honesty only — not the Files product)  
**Out of scope:** Building the Files media library (B02-003), Partner/Dev (B03), auth (done in Batch 01)

## Problem

SC Spring ’26 Content paths (browser-verified):

| Surface | SC path | DF path today |
|---|---|---|
| Blog posts | `/store/{h}/content/articles` | `/store/{h}/blogs` |
| Menus | `/store/{h}/content/menus` | `/store/{h}/navigation` |
| Files | `/store/{h}/content/files` | same path, placeholder product |
| Metaobjects | `/store/{h}/content/metaobjects` | already aligned |
| Pages | `/store/{h}/pages` | already aligned |

Theme/app developers expect SC paths. Divergent admin URLs break muscle memory and future theme tooling.

## Required design (proper fix — not a patch)

1. **Canonical URLs in `packages/contracts` `urls.ts`** — `blogs` → `content/articles` (and post detail paths), `navigation` → `content/menus`. One source of truth.
2. **App Router routes move** (or rewrite) to the canonical paths. Prefer real routes under `app/store/[handle]/content/…` matching SC.
3. **Permanent redirects** from old paths (`/blogs`, `/blogs/…`, `/navigation`, `/navigation/…`) to the new ones — bookmarks must not 404.
4. **Nav / manifests** must link only to canonical paths.
5. **Files (B02-005 slice):** path already matches. Do **not** build CDN/storage in this batch. Either keep the honest “not part of this install” page **or** remove/hide the nav item until a real module exists — no fake upload UI. Prefer keeping the honest placeholder if SC nav parity requires the item visible.
6. Fitness / URL map tests updated so a regression to `/blogs` or `/navigation` fails CI.

## Non-goals

- Implementing file upload, CDN, or gift cards / discounts / markets
- Pixel-matching SC content editors
- Changing storefront public URLs (`/blogs/{blog}/{post}` on the shop) unless contracts already require it — **admin** parity is this batch; storefront public paths are a separate decision if they differ from admin

## Proof required

1. Logged in → open `/store/acme-us/content/articles` → Blog posts list (200, real screen).  
2. `/store/acme-us/blogs` → redirects to `/store/acme-us/content/articles`.  
3. `/store/acme-us/content/menus` → Menus list; `/navigation` redirects there.  
4. Content nav “Blog posts” / “Menus” hit canonical paths (check link hrefs).  
5. Files still honest (placeholder or hidden) — no dead upload control.  
6. `pnpm check` / relevant tests green.

## Rejection reminders

- R1: only changing the nav label while leaving `/blogs` as the real route  
- R2: hardcoded handles  
- R5: fake Files upload  
- R10: half-migrated routes (some screens old path, some new) without redirects  

## Done when

§5 true for B02-001, B02-002, and the B02-005 honesty slice; analyst browser-accepts.
