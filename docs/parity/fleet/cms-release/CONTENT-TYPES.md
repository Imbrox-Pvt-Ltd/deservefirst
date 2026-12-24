# Content types, custom fields and custom post types

The plan every lane builds from. Approved on 2026-12-23. "SC" is the reference platform; its name
appears only inside source URLs. The reference was read on its public pages on the same day.

**R** = this release. **L** = later. **NC** = not confirmed in the reference's public docs.
**Ours** = we do it although the reference does not, or its docs do not say so.
"Ours now" describes `cms/content-fields` at `5e1f7626`.

## 1. Comparison

### Fields

| Capability | Reference | Ours now | Plan |
|---|---|---|---|
| Basic types | Text, rich text, integer, decimal, true/false, date, date and time, URL, link, colour, rating, language, JSON, money, id, about 30 measurements | 8 basic types | R: add date and time, link, colour, rating. L: JSON, language, id; money and measurements wait for commerce |
| List forms | All except true/false, JSON, rich text, multi-line text, money, id, language | Entries only | R: every type above that has one |
| References | Entry, file, page, post, mixed; product, collection, customer, order, company | Entry, file | R: page, post, mixed. L: commerce ones |
| Blog reference | Not in the type list | None | R, ours |
| Rules | Required (entry fields), min/max length, min/max number and date, decimal places, pattern (RE2), up to 128 choices, allowed domains, file kinds, list min/max | Required only, on entries | R: all of these. L: JSON schema |
| Ready-made definitions | 17 for fields, all product, variant or customer. For types, only product review and knowledge-base facts | None | R, ours: Recipe, Project, Event, Author, FAQ, Testimonial; post subtitle, reading time, sources |
| Pinned, with an order | Up to 50 per kind of record | Column exists, unused | R |
| Filter admin lists by a field | Products, orders, companies and entries; not JSON or rich text. Posts and pages are not listed | None | R for entries. For posts and pages: R, ours |
| Sort by a field | NC | None | R, ours: number, date, short text |
| Unique values | Text, URL, integer | None | R |
| Bulk edit | Products and variants. NC for posts, pages, entries | None | R, ours: set one field, publish, hide or delete, up to 250 at a time |
| Limits | 256 definitions per kind; most values 65,536 characters; lists 128, entry lists 1,024 | 256; 65,536; 128 | Keep ours |

### Types and entries

| Capability | Reference | Ours now | Plan |
|---|---|---|---|
| Draft or active | Can be switched on per type; new entries start active | Always on | R. In the form a new entry starts active for whoever may publish, and as a draft for an author. The API, an import and a copy still make a draft unless told otherwise |
| Translations | Can be switched on per type | Entry handle only | R: every text field |
| Web pages, SEO fields | Two switches; title and description come from chosen fields | None | R, plus a per-entry override, ours |
| Display name; thumbnail | Both | Name only | R: both |
| Handle | Editable. Themes read entries by type and handle | Made once, unique per store, not editable | R: editable, unique per type |
| Storefront access | A switch for the storefront API; it does not hide data from themes | Fields: a stricter switch that also hides from themes. Types: none | R: the same stricter switch for types, ours |
| Editing a type in use | Adding fields is allowed. NC for removing, changing type or making required | Refuses all three when entries exist | R: see section 3 |
| "Used in" | NC | Exists | R: from an index, not a search through stored text |
| Limits | 128 merchant types (256 on top plans), 40 fields, 1,000,000 entries per type. The docs disagree on app types: 128 or 256 | None | R: 128 types, 40 fields; entry limit set from measurement |
| Import and export | CSV for products and customers. NC for entries | None | R, ours: see section 3 |
| Schedule, history, restore | NC for all three | Posts have them | R, ours |

### Themes

| Capability | Reference | Ours now | Plan |
|---|---|---|---|
| Entry by type and handle | Yes; 20 handles a page | None | R |
| Loop over a type | 50 without paging, 250 with; 1,000 different entries per type on a page | None | R: 50, and 100 with paging |
| Connect a setting to a field | 100 per template, 50 per setting | Text, rich text, image, URL, colour, page, post, blog, entry, and lists of posts and entries | Done; a blog is ours. Not done: a field of each entry in a list, a setting of a setting, video |
| Entry and entry-list settings | One type per setting, up to 50 entries | The same, chosen in a picker | Done |
| Post-list setting | Yes, up to 50 posts | The same | Done |
| Template per type | `templates/metaobject/{type}.json`, plus alternates | None | R |
| List page template | NC, believed absent | None | R, ours |

### Public pages

| Capability | Reference | Ours now | Plan |
|---|---|---|---|
| Address | `/pages/{type}/{entry}` | None | R, the same |
| Redirect on rename | Type: an option, off by default. Entry: optional | None | R; on by default, with a checkbox, is ours |
| Menus | Links to an entry | None | R; a link to a type is ours |
| Sitemap | Yes | None | R |
| Search | NC | None | R |
| Feed, structured data, list page | NC | None | R, ours |

### Apps

| Capability | Reference | Ours now | Plan |
|---|---|---|---|
| Permissions | Separate read and write for entries and for definitions | One content permission covers entries; apps cannot change definitions | R: the four separate ones; old permissions keep working |
| Notices to apps | NC | None for entries | R: created, updated, published, hidden, deleted |
| GraphQL; app-owned types; public storefront API | Yes | GraphQL always answers 422 | L: each is its own project. REST covers this release |

## 2. Decisions

1. Patterns run in a linear-time library: exact version pinned, licence and upkeep checked, pure
   JavaScript or WebAssembly so nothing needs compiling.
2. Entry handles are unique per type, not per store.
3. Redirects are on by default when an address changes, with a checkbox.
4. Only `content.definitions.manage`, an organisation permission, creates or changes types.
5. Theme settings connected to fields come last.
6. If time gets short: 0, A, C, D, E and the indexes of B ship first. Bulk edit, CSV, app permissions
   and connected settings follow.

## 3. Rules for every lane

- **An entry with a page is public content.** Every rule already won for posts applies: private
  stores, no staff email addresses, no draft leaks, cached pages, input limits, the page's own store
  on every action, and keeping what somebody typed before the page was ready.
- **Publishing needs `content.publish`**, whichever way it is asked for: create, save, schedule, bulk,
  import or app. An author may write drafts.
- **What visitors have of a field or a type needs `content.publish` too**, beside the right to define
  it, while live or scheduled content is behind it. For a field of posts, pages or blogs that means
  content which holds a value in it: showing or hiding the field, changing its choices, deleting it,
  adding a deleted one again with its values, and erasing them for good. For a type: its name, address,
  settings and template, and removing, renaming, erasing or changing the kind of a field, or putting
  back one that such entries still fill. Free for whoever defines fields: a field that no such content
  fills, adding a field, its order, its label on a post, page or blog, its description, and rules for
  later saves. A field's key never changes, nor does the kind of one on a post, page or blog. Each
  route that writes a definition is in the table of `field-definition-rights.e2e` or
  `entry-live-rights.e2e`; one that is in neither fails the test.
- **Erasing values for good** says how many records lose theirs, is refused when that number has
  moved, and is written to the history with the field, the number, the person and the time.
- **A stored value is never deleted silently.** Removing a field hides its values. Erasing them is a
  separate action somebody confirms. The screen first says how many entries hold a value. A field
  may become required while entries exist; each is checked at its next save. A field changes type only
  where every stored value still fits.
- **A connected setting** is stored as the words a theme would write, `{{ metaobject.title.value }}`,
  with its fixed value beside it under `<setting>:fixed`. The kind of the setting decides how the value
  is printed, never what the field holds. A field that is empty, gone, private or of another kind
  leaves the fixed value. A setting that names a page, a post, a blog or an entry follows a rename:
  the old handle is kept in `earlier_handles`, for an entry in the transaction that saves the new one.
  Whoever has a handle today is meant by it, before anybody who had it earlier. Themes name a type by
  its key, which never changes, so a type may be renamed and moved freely.
- **Import** always shows a preview, and writes nothing until it is confirmed. One import can be undone
  as a whole while its entries are unchanged.
- **Address clashes** are checked both ways: page handles, their translations and type addresses. A
  live page wins over a redirect. `/pages/a/b` is a 404 when `a` is not a type with pages.
- **Renaming a type** redirects its list and every live entry, in batches that can resume.
- **Uploaded themes** fall back from the type's template to the generic entry template, then to `page`
  with a title and body built from the entry. Lists do the same.
- **Admin menu:** types with pages appear by name under Content, at most 10, then "All content types".

## 4. Lanes

| Lane | Owns | Starts after |
|---|---|---|
| **0 Foundation** | `packages/contracts`, `content.manifest.ts`, migrations, repositories, stub ports and routes | first, alone |
| **A Fields and rules** | Field types, validation, safe patterns, field definition screens, ready-made definitions | 0 |
| **B Lists and indexes** | Index writer and backfill, filters, sorting, bulk edit, "Used in" | 0 |
| **C Entry editor** | Entry and type screens, schedule, preview, history, translations | A |
| **D Public pages** | Routing, addresses, redirects, menus, sitemap, search, feeds, SEO, cache | 0 |
| **E Themes** | Entry drops, paging, template choice, Folio and starter templates | 0 |
| **F Theme editor** | Pickers, connected settings, template list and preview | E |
| **G Apps, import, export** | App permissions, notices, CSV | A and B |

After lane 0 is frozen, a change to the manifest, a migration or a shared contract goes through its
owner. `storefront.handler.ts` belongs to D; E sends D its changes. Each lane adds its English and
French strings as one block under its own prefix.

### What lane 0 froze

Shared names are in `packages/contracts/src/content-types.ts`: the settings of a type, limits, orders,
`contentTypePath`, `entryPath`, `publishesPages`, `entryFieldKey` and import states. A type's settings
travel as `settings`, long field text under `values`, both within the input limits.

| Part | Where a lane plugs in |
|---|---|
| Field rules (A) | `rules`, `filterable` and `uniqueValues` on an entry's field; `position`, `filterable` and `uniqueValues` on a post's. The API drops them until A reads them in `entryFieldsFrom` |
| Erasing hidden values (A) | `hiddenFields` on the type. Removing a field hides it; erasing is a new confirmed route |
| Indexes (B) | `FieldIndex` in `content-type-ports.ts`, wrapped around every entry save (`saving`) and told of every type change and deletion; `entry-index.routes.ts`. `typeChanged` also renames entries when the naming field moves |
| History (C) | `EntryHistory`, `entry-history.routes.ts` |
| Addresses (D) | `TypeAddresses.takenBy`; `contentTypeAt`, `entryAt`, `entriesOf` in `storefront-ports.ts`. Announcing entries whose date has come |
| Themes (E) | `contentTypeNamed`, `entriesOf`, `PublicEntry` in `storefront/domain/content-types.ts` |
| Import (G) | `content_imports`, `content_import_rows`, `entry-import.routes.ts`. A `csv` field takes 1 MB; a larger file must be streamed |

New kinds of value, each also as `list.…`: `date_time`, `link`, `color`, `rating`, `page_reference`,
`article_reference`, `blog_reference` and `mixed_reference`. Rule names: `min`, `max`, `minLength`,
`maxLength`, `pattern`, `choices`, `precision`, `fileKinds` and `hosts`.

Events: `content.entry.created`, `updated`, `published`, `unpublished` and `deleted`, and
`content.definition.updated` and `deleted`. Each carries the type's address; `definition.updated` also
carries `previousAddress` and `hadPages`, `entry.deleted` carries `wasVisible`.

Permissions: entries are written with `content.manage`, shown or hidden with `content.publish`; types
are written and deleted with `content.definitions.manage`. Deleting a type needs `?entries=` with the
number of entries it has.

### Lists by field and bulk edit, as built

- A save, its index rows and its references are one transaction. A build of the index takes the row of
  its list in `content_index_runs` alone; saves share it. A build stops and goes on where it was, 200
  entries at a time, and lists say "being prepared" until it is done.
- `typeChanged` takes that row before the type is written, as a save does. The other order can deadlock.
- A second try for a taken address (`writeNamed`) stays outside the transaction: Postgres ends a
  transaction at the first refused insert.
- A list first asks the index for at most 2,000 matching records. Few are named in the query; many are
  walked in the order asked for. Totals are exact.
- Bulk edit answers for each item. What is live or scheduled is refused without `content.publish`, and
  so is an item that changed after the list was opened.
- The first column names an entry, so the field that names it has no column of its own.

### Lists by field, measured

100,000 entries with 7 filterable fields beside a store of 50, pages of 50, 40 runs each, on a
development machine at a load of 7 to 11. Milliseconds, 50th / 95th percentile, total included:

| List | MySQL | Postgres |
|---|---|---|
| By name | 18 / 20 | 13 / 15 |
| One condition | 25 / 27 | 21 / 47 |
| One condition, sorted by another field | 25 / 28 | 20 / 23 |
| Three conditions, sorted | 41 / 44 | 26 / 29 |
| Published, one condition, sorted (24,998 found) | 92 / 108 | 23 / 56 |
| Draft, one condition, sorted (8,335 found) | 170 / 191 | **359 / 562** |

Building the index took 121 s on MySQL and 80 s on Postgres, in 500 parts of at most 2.0 s. Changing
the type answered in 0.14 s. The index of the 100,000 entries takes 790 MB on MySQL, against 128 MB for
the entries. Only one list misses the target: drafts with one condition on Postgres, 764 ms at the 95th percentile
without the total. It is the worst case on purpose. In this data every draft begins with one of two
words late in the alphabet, so a walk by name passes 62,653 values before the first 50 drafts. Each
value costs one or two lookups. Drafts spread evenly were not measured.

Released as it is: this release runs on MySQL, where every list measured meets the target. A status beside
each indexed value should shorten the walk, but publishing an entry would then rewrite its index rows. To
be looked at again when Postgres is used for real.

## 5. Migrations

| Number | Holds |
|---|---|
| 0022 | Types: pages on, address, SEO fields, switches, thumbnail. Entry handles unique per type |
| 0023 | Entries: publish date, author, template, stored display name, SEO |
| 0024 | Field definitions: order, filterable, unique |
| 0025 | Field value index |
| 0026 | Reference index |
| 0027 | Entry versions |
| 0028 | Import runs |
| 0029, 0030 | Spare, for fixes |

## 6. Risks and proof

1. **Filtering by a field.** Values sit in JSON or long text with no usable index. 0025 adds one row per
   filterable value, written in the same transaction as the record. Proof: 100,000 entries in one store
   beside a small store, on MySQL and Postgres, query plans kept. Proposed target: under 200 ms at the
   95th percentile.
   Measured on 2026-12-24, see "Lists by field, measured" below.
2. **Pages with many references.** At most 256 different records on a page, 4 levels deep, loaded in
   batches. Proof: a page at the limit; proposed ceiling of 20 queries.
   Measured: a page at every limit takes 17. The first request to an idle site takes 26: 9 of them
   find the store, its theme, its domain and its modules, and none of those 9 grows with entries.
   Lists inside lists multiply, so a page prints at most 20,000 items of them, the same entry counted each
   time; what comes after is empty, the page is still shown, and the theme editor says so. An entry is
   built once a page for each level, and its fields when they are read. 128 entries of 40 fields that each
   name the other 127, two levels deep, need 23 MB of the 384 a render has.
3. **Merchant patterns.** Linear-time engine, patterns up to 200 characters, imports off the main thread.
   Proof: known slow patterns against 65,536 characters while another request is timed.
4. **Renaming a type with thousands of entries.** Proof at 10,000.
5. **Page cache.** Every entry save clears the store's pages, so an import clears once per batch.
6. **The handle index** changes on live data. Handles were unique per store, so existing rows fit.

Every lane: tests that fail without the change, both databases, a second store that must see nothing,
author and editor roles, English and French, 390 px. D, E and F also need a real browser on Folio, the
starter theme and one uploaded theme.

## 7. Sources

- Types and entries: [web pages](https://help.shopify.com/en/manual/custom-data/metaobjects/webpages), [switches](https://shopify.dev/docs/apps/build/metaobjects/use-metaobject-capabilities), [redirect option](https://shopify.dev/docs/api/admin-graphql/latest/input-objects/MetaobjectCapabilityDefinitionDataOnlineStoreInput), [entry updates](https://shopify.dev/docs/api/admin-graphql/latest/mutations/metaobjectupdate), [managing types](https://shopify.dev/docs/apps/build/metaobjects/manage-metaobject-definitions), [entries](https://help.shopify.com/en/manual/custom-data/metaobjects/creating-entries), [limits](https://shopify.dev/docs/apps/build/metaobjects/metaobject-limits), [limits changelog](https://shopify.dev/changelog/increased-limits-for-metafields-and-metaobjects), [ready-made types](https://shopify.dev/docs/apps/build/custom-data/metaobjects/list-of-standard-definitions)
- Fields: [types](https://shopify.dev/docs/apps/build/metafields/list-of-data-types), [rules](https://shopify.dev/docs/apps/build/metafields/list-of-validation-options), [switches](https://shopify.dev/docs/apps/build/metafields/use-metafield-capabilities), [limits](https://shopify.dev/docs/apps/build/metafields/metafield-limits), [access](https://shopify.dev/docs/apps/build/custom-data/metafields/definitions/use-access-controls-metafields), [pinning](https://help.shopify.com/en/manual/custom-data/metafields/pinning-metafield-definitions), [ready-made fields](https://shopify.dev/docs/apps/build/metafields/list-of-standard-definitions)
- Themes and menus: [entry templates](https://shopify.dev/docs/storefronts/themes/architecture/templates/metaobject), [settings](https://shopify.dev/docs/storefronts/themes/architecture/settings/input-settings), [connected settings](https://shopify.dev/docs/storefronts/themes/architecture/settings/dynamic-sources), [menu links](https://shopify.dev/docs/api/admin-graphql/latest/enums/MenuItemType)
- Apps and files: [permissions](https://shopify.dev/docs/api/usage/access-scopes), [product CSV](https://help.shopify.com/en/manual/products/import-export/using-csv)
