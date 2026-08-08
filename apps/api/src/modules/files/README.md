# Files

The media library: what a merchant has uploaded, and where it is stored.

## Ubiquitous language

- **File** — one uploaded object. Its bytes are immutable; only its description
  and its status ever change.
- **Storage key** — where the bytes live *inside a store*. Always store-prefixed
  by the provider, never by the caller.
- **Address** — the public URL the bytes answer on. Built by the storage
  provider from configuration, never assembled by a screen.
- **Archived** — put away, still working. Anything already pointing at an
  archived file keeps loading.
- **Deleted** — the bytes are gone; the row stays so the library can still
  explain the gap later.

## The aggregate

`File` is the root, and it is a small one: a row and an object in a store. The
only invariant that spans both is that they exist together — which is why the
service writes bytes first, writes the row second, and removes the bytes if the
row fails. Two systems, no shared transaction, so the undo is the transaction.

## Storage is a provider, not a bucket

`StorageProvider` (in `core/adapters`) is the port. `LocalStorageProvider` is the
only implementation this install ships; an S3 one registers beside it under a
different name and nothing else changes:

```ts
registerStorageProvider('s3', (config) => new S3StorageProvider(config));
// STORAGE_PROVIDER=s3 STORAGE_BUCKET=… STORAGE_REGION=…
```

`STORAGE_PROVIDER` names one. An unregistered name fails at boot rather than on
a merchant's first upload.

## What is deliberately absent

- **SVG uploads.** An image everywhere else, a script host when served from our
  own origin. Supporting it means sanitising or serving from a separate domain,
  and neither is a quiet addition to an upload button.
- **The generic read surface.** Every REST-exposed resource gets list and get for
  free, and a file row without its address is useless. This module answers for
  its own reads so the address comes with them.
- **Image transforms.** No resizing, no format conversion, no CDN variants. The
  grid uses the original and the browser scales it, which is honest at this size
  and wrong at a hundred thousand files. That is a CDN's job and a later batch's.

## Extending it

- A new backend: implement `StorageProvider`, register it, name it in config.
- A file picker on another screen: import `FileView` from `contracts` and read
  `GET /files/files`. Nothing about storage leaks through that type.
