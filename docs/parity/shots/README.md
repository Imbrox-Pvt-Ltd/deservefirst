# Batch 05 — Partner chrome, as rendered

Headless Chrome at 1710×1000, device scale 2, signed in as a partner owner.
Taken from the running build, not from a design file.

Compare against `REQUIREMENT/PARTNER-FLOW/IMAGE-16.png`, which is the only
capture of the reference partner dashboard and the source of every measurement
in this batch.

| File | URL |
|---|---|
| `batch-05-partner-overview.png` | `/partners/{id}` |
| `batch-05-partner-sales.png` | `/partners/{id}/partner_leads` |
| `batch-05-partner-themes.png` | `/partners/{id}/themes` |
| `batch-05-partner-payouts.png` | `/partners/{id}/payouts` |
| `batch-05-partner-settings.png` | `/partners/{id}/settings` |
| `batch-05-partner-team.png` | `/partners/{id}/team` |
| `batch-05-dev-stores.png` | `/dashboard/{id}/stores` — now the same chrome family |
| `batch-05-org-picker.png` | `/partners` — outside the shell; the regression check |
| `batch-05-partner-sales-dark.png` | dark scheme; no reference capture exists, so it uses the platform's own dark scale |

## Batch 06 — Files / media library

| File | What it shows |
|---|---|
| `batch-06-files-library.png` | `/store/{handle}/content/files` — real thumbnails served from storage, sizes and pixel dimensions read from each file's own header |
| `batch-06-files-detail.png` | A file open: its address, alt text, Archive and Delete, taken straight after a real browser upload |
| `batch-06-files-archived.png` | The Archived tab, with an honest empty state |
| `batch-06-files-seed-store.png` | The same library on the **seed** store `acme-us` as `dev@acme.test` — the path the first attempt failed on |
| `batch-06-page-image-picker.png` | Upload → use: a library image inserted into a page body, saved, and still there after a reload |

There is **no SC Files capture in `REQUIREMENT/`**, so unlike Batch 05 these
were not measured against a reference. They match the store admin chrome the
analyst accepted, and the visual comparison against SC Files is open.

## Batch 07 — Store admin chrome

Measured against `out/screenshots/admin/home/interactions/admin__products.png`
and `admin__content.png` — the SC admin captures already in the repo, decoded
for their pixel values rather than eyeballed. `pnpm parity:visual` now carries
an admin table alongside the partner one.

| File | What it shows |
|---|---|
| `batch-07-admin-home.png` | Store home — dark bar, grey rail, near-white pane |
| `batch-07-admin-products.png` | Products list with the rail's child treatment |
| `batch-07-admin-content.png` | Content children in the reference's order; one pill treatment per column |
| `batch-07-admin-placeholder.png` | An unbuilt section, still honest (R5) |
| `batch-07-admin-dark.png` | Dark scheme, unaffected by the light-scoped values |

## Batch 08 — Partner build depth on the Dev Dashboard

| File | What it shows |
|---|---|
| `batch-08-dev-apps.png` | `/dashboard/{org}/apps` — the apps list on the surface that builds them |
| `batch-08-dev-app-hub.png` | One app: its client id and the three surfaces this platform has for it |
| `batch-08-dev-app-versions.png` | Versions, from the real API, with the rail still saying where you are |
| `batch-08-dev-catalogs.png` | Catalogs — honest about not being built, at the URL the contract has always named |

The rail in these is **composed from manifests**. `DeveloperShell` held a
hardcoded list until this batch, which §4.6.2 names as the anti-pattern.

## Batch 09 — Catalogs, as a product

| File | What it shows |
|---|---|
| `batch-09-catalogs-list.png` | `/dashboard/{org}/catalogs` — real rows from the database, status pills, and the handle each keeps |
| `batch-09-catalogs-create.png` | The create form: two fields, because two is what the product stores |
| `batch-09-catalogs-published.png` | A catalog published in the browser; only the transitions the domain allows are offered |

There is **no SC Catalogs capture** in the repo, so unlike Batch 07 these were
not measured against a reference. They use the partner chrome the analyst
accepted in Batch 05; the comparison against SC Catalogs is open.

## Batch 10 — Pages depth + Files search

| File | What it shows |
|---|---|
| `batch-10-page-seo.png` | The editor's Search engine listing panel: a server-built preview, the fields that persist, and the honest note about templates |
| `batch-10-pages-list.png` | The Pages list with the URL column a merchant scans for |
| `batch-10-files-search.png` | Files filtered by a search that is in the URL — the box used to do nothing |

There is **no SC capture of the Pages list or the page editor** in the repo, so
these were not measured against a reference. They use the store chrome measured
in Batch 07; the comparison against SC Online Store → Pages is open.
