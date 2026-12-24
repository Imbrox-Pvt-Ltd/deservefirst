# Files

The media library: what a merchant has uploaded, and where it is stored.

## Ubiquitous language

- **File** — one uploaded object: a row, and bytes under a key.
- **Version** — a short hash of the current bytes, carried in the address as
  `?v=`. An address with the current version is cached for a year; any other
  address of the same file still answers, and is revalidated.
- **Replace** — new bytes of the same type under the same key. The storefront names
  the current version in every page it sends, so everything that
  shows the file shows the new one.
- **Rename** — changes the name people see and nothing else. The key is settled at
  upload, so nothing that shows the file has to be found and rewritten. An address
  is answered by the id in it: one written under another name still works.
- **Folder** — where a file lies in the library, and nothing else: not part of its
  key or its address, so a file moves without anything that shows it noticing. A
  folder may hold folders. Deleting one deletes the files in it, after the person
  was told how many, and nothing when the number has changed since.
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

`StorageProvider` (in `core/adapters`) is the port. `STORAGE_PROVIDER` picks one,
and an unregistered name or an incomplete configuration fails at boot rather than
on a merchant's first upload.

| Variable | For |
|---|---|
| `STORAGE_PROVIDER` | `local` (default) or `s3`, any S3-compatible service |
| `STORAGE_ROOT` | `local`: the directory |
| `STORAGE_BUCKET`, `STORAGE_REGION` | `s3` |
| `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_SESSION_TOKEN` | `s3`; the token only for temporary credentials |
| `STORAGE_ENDPOINT` | `s3`: a compatible service's own address, used path-style |
| `STORAGE_PREFIX` | Shares one directory or bucket between installs |
| `STORAGE_PUBLIC_URL` | A CDN in front of this API's `/files` route |
| `STORAGE_QUOTA_BYTES` | The most one store may keep; unset is no limit |
| `STORAGE_MAX_VIDEO_BYTES` | The most one video may be: 1 GB when unset, 2147483647 at most |
| `STORAGE_SPOOL_DIR` | Where a video waits until it is accepted; the temporary directory when unset |

The `s3` provider is tested against a local server that verifies its signatures.
It has not been run against a real bucket.

## What makes an upload safe

1. The type comes from the bytes (`domain/file-type.ts`), and the stored
   extension from the type. The sender's name and type decide nothing.
2. An SVG is rebuilt from an allowlist (`domain/svg.ts`); the original is not kept.
3. Every response forbids script and sniffing (`domain/serving.ts`).
4. Both halves of an address are checked before a path or a key is built
   (`domain/object-path.ts`).

## What a camera writes beside the picture

A phone writes the place, its serial number, its owner's name and a small copy
of the uncropped picture into every photograph. No public address gives any of it
away, as far as the file can be read. It is taken out of the file as it stands (`core/media`), so nothing is
encoded again; the way up and the colour profile stay.

- **At upload**, so the original is never kept, and a large file is read once and
  not for every reader.
- **Before anything is sent**, for files stored earlier. The first request for one
  also stores it clean. `files.clean-stored` does the rest: a store has up to 15
  seconds a minute. A changed file has a new version, so pages name a new address.

**Only what is recognised as such a note is touched.** A part that nobody here
knows, a size that makes no sense and bytes behind the end stay as they are, byte
for byte. The file is accepted and sent all the same, and `unchecked` says that a
position may still be in it: the person reads so at the upload and on the file's
page, and the job counts such files in the log and does not try them again
(`files.cleaned` is 2, `core/media/unreadable.ts` says what counts). A changed file is compared with the stored one before it
takes its place, and must draw or play the same bytes.

**A failure of the server is something else.** A disk, storage or memory that fails
says nothing about the file, so it is never marked as clean or as unreadable. An
upload is refused with 503, to be sent again; a file from before is not sent but
answers 503 with `no-store`. The row counts the failed tries below zero. After
five it is tried in the first five minutes of every hour, and never given up.

A copy that a browser or a CDN took before that stays where it is for up to a
year, under the old address. Purge `/files` at the CDN once after the upgrade.

| File | What goes |
|---|---|
| JPEG, PNG, WebP, GIF, AVIF | Notes of cameras and programs (EXIF, XMP, IPTC, words, content credentials) and small copies for previews |
| JPEG with more behind it | The same in the brighter version, the second picture or the film that a phone puts there. They stay |
| MP4, MOV | Notes, and tracks of measurements such as a camera's position |
| WebM, PDF, MP3 | **Nothing.** The same for captions inside a film, where a drone may write its position |
| Pictures and films in a theme | As above, when sent. The theme's own copy stays as it is |

## Large files

Video may be up to 1 GB; every other file 20 MB, because it has to be held in
memory to be checked. A video is written to `STORAGE_SPOOL_DIR` as it arrives,
hashed on the way, then moved or sent to storage, and served a piece at a time.
An upload is refused when it would leave the disk with less than 1 GB.

It reaches the API through the admin (`apps/web/lib/send-upload.ts`), which reads
from the browser only as fast as the API takes it. Three uploads of 1 GB at once
add about 60 MB to the admin and 100 MB to the API, fast or slow. Do not go back
to `fetch` there: it keeps a copy of the whole body.

A proxy in front of the admin has limits of its own on the size of a body and on
how long it may take.

## When files stop answering

`application/serving-gate.ts` is asked before any byte is read. With the module
off for the store the route answers 404; with the store suspended, 503. The
platform-wide switch applies at once, a store's own within ten seconds.

**Copies already held elsewhere remain.** An address with its version is cached
for up to a year by browsers and any CDN, and turning a store off does not recall
them. Purge the CDN when that matters.

## When a file is deleted

Its address stops at once, whether or not storage removed the bytes. The row is
marked `removing` first, and the gate carries the addresses of such files, so a
picture costs no question of its own. When storage refuses, the log says so and
`files.remove-left-behind` tries again every ten minutes; `removed` means gone.
Files deleted before this was recorded are tried once too. With several API
processes, another one may serve a refused file for up to ten seconds.

## Sized copies

`image_url` and `image_tag` write `width`, `height`, `crop`, `format` and
`pad_color`; the `/files` route answers them, in WebP when the browser accepts it.
The image library comes with the admin's framework and is looked for, not
required: without it the original is served. `crop: 'center'` centres on the
file's focal point when it has one.

## Used in

Read from the content each time, never from a table of links. Columns come from
the declared resources, so a new image field is covered once it is declared with
a text, JSON or file type. Custom fields, metaobject entries, theme files and the
home page's sharing image are searched too, by address or by a file's id alone.
Revision history is not: a file only an old revision shows counts as unused.

## What is deliberately absent

- **HEIC.** Most browsers cannot draw one; the refusal says to save a JPEG.
- **Folders and saved views.**
- **The generic read surface.** A file row without its address is useless, so this
  module answers for its own reads.

## Extending it

- A new backend: implement `StorageProvider`, register it, name it in config.
- A file picker on another screen: `apps/web/components/FilePicker.tsx`.
