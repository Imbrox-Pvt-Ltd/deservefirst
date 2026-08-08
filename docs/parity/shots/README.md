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
