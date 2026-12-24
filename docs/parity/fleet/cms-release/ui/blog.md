# Gap list: blog posts, blogs, comments (role `blog`)

Base 04577585. The measure is `UI-REFERENCE.md` (role `lead`) with `REFERENCE.md` sections 2 to 5 and 11.
"R2" means section 2 of `REFERENCE.md`. Help pages were read again on 25 December 2026: posts, publishing, blogs,
comments, text editor. S1 function broken, S2 clearly different, S3 detail.

| # | Screen | Reference | Ours at the base | Size | Repair |
|---|---|---|---|---|---|
| B1 | Posts list | Title, Visibility, Author, Blog, Updated (order UNVERIFIED, decided by lead) | Title, Blog, Author, Visibility, Updated | S3 | blog |
| B2 | Post | Preview, Manage comments, Duplicate, Delete under one "More actions" menu (pattern) | four equal buttons in a row | S2 | shell (part), blog |
| B3 | Post, blog | Metafields before the search engine listing | after it | S3 | blog |
| B4 | Post, tags | "Frequently used tags", "View all tags", a dialog, "Apply changes" VERIFIED R3 | "Already used in this store", first eight by the alphabet; View all grew the card | S2 | blog |
| B5 | Text editor, table | Insert row above and below, column before and after, delete row, column, table VERIFIED | only below and after | S2 | blog |
| B6 | Text editor, link | Link to, Link title, Open this link in: the same or a new window VERIFIED | no title; one written elsewhere could not be changed | S2 | blog |
| B7 | Text editor, formats | Blockquote is one of the formats VERIFIED | a button of its own | S3 | blog |
| B8 | Text editor, alignment | one button that opens the choices VERIFIED | four buttons | S3 | blog |
| B9 | Text editor, names | Insert link, Insert video, Indent, Outdent, HTML VERIFIED | other words | S3 | blog |
| B10 | Blogs | "Create blog" when there is none VERIFIED R4; drawn as a list UNVERIFIED (pattern) | one card per blog; "Add blog" always | S2 | blog |
| B11 | Blog, comments | Disabled; Allowed, pending moderation; Allowed VERIFIED R5 | sentences | S3 | blog |
| B12 | Address changed | "Create a URL redirect" VERIFIED | "Redirect ... to the new address" | S3 | blog |
| B13 | All editors | a toast says that it was saved UNVERIFIED for posts | nothing says it | S2 | shell (part), blog |
| B14 | All | headings above cards, side column without cards | heading in each card | S2 | shell |

Known differences, kept on purpose: undo and redo, justify, code block and picture captions in the text editor; a
search field in the list of all tags; both redirect boxes of a blog are ticked (the reference has them empty; db308ff4
decided so that old links do not break, settled by the lead); Translations and Versions cards; canonical address and
indexing in the listing.

Not done: own list views (D2 of the lead); picture and product tabs and a Size menu in Insert image (role `pages` owns the
picker; ours sets the width in pixels); a separate Preview view of the text, because ours already shows the result.
