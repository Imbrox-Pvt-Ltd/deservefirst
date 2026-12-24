# CMS release: reference behaviour and gaps

Lane `reference`. Read on 2026-12-23. Code compared at base `23a542d`; other lanes may already have
closed a gap listed here. "SC" is the reference platform. Platform names appear only inside source URLs.

## How to read the marks

- **VERIFIED [key]**: read on the linked public page. `[key]` is a link to the source.
- **VERIFIED-CAPTURE**: seen in our own Spring '26 capture (`PLAN/01-reference-url-and-screen-map.md`), before the September 2026 redesign.
- **UNVERIFIED**: no public source found. Do not fail a lane on an UNVERIFIED line alone.

Limits of this evidence:

- Nobody opened a live SC admin. Help docs describe steps, so pixel layout, exact column sets and exact
  empty-state or error wording are mostly UNVERIFIED.
- [blog-manage], [blog-posts], [blog-publish], [admin-overview] and the [cl-*] changelog pages were read as page text.
  The help site then showed a bot check to the script, which was stopped. Every other page was read
  through the web-fetch tool, which returns a summary, so check a quoted label again before copying it exactly.

## 1. Admin navigation

| Fact | Mark |
|---|---|
| Blogs moved from Online Store to Content on 20 March 2025. Content then held blogs, metaobjects and files | VERIFIED [cl-blogs-moved] |
| Content > Blog posts; Content > Menus; Content > Files; Content > Metaobjects | VERIFIED [blog-posts] [menus-edit] [files] [metaobject-entries] |
| Manage blogs and Manage comments are buttons on Blog posts, not rail rows | VERIFIED [blog-manage] [comments] |
| **Pages is Online Store > Pages**, not Content | VERIFIED [pages] [future-publishing] [templates] |
| Online Store opens the Themes page; Preferences is Online Store > Preferences | VERIFIED [themes-add] [preferences] |
| URL redirects is reached from Content > Menus > URL redirects | VERIFIED [redirects] |
| Online Store is under the Sales channels heading; Apps is a separate group | VERIFIED [admin-overview] |
| Primary order: Home, Orders, Products, Customers, Growth, Discounts, Content, Markets, Finance, Analytics, then Sales channels, Apps; Settings pinned at the bottom | VERIFIED-CAPTURE |
| Since 15 September 2026 (gradual rollout) search, alerts and the store picker sit in the side navigation, which can collapse | VERIFIED [cl-new-look] |
| Order inside Content: Metaobjects, Files, Menus, Blog posts | UNVERIFIED (the order used in our code comments; no public page states it) |
| Order inside Online Store: Themes, Pages, Preferences | UNVERIFIED |
| Whether the September redesign changed the primary order | UNVERIFIED |

Admin URLs: `/store/{h}/pages/new`, `/store/{h}/content/metaobjects`, `/store/{h}/themes` are VERIFIED-CAPTURE.
The article, blog, comment, menu, file and redirect admin paths are UNVERIFIED.

## 2. Blog posts list

| Fact | Mark |
|---|---|
| Buttons: Add blog post, Manage blogs, Manage comments. Manage comments is absent when the store has no posts | VERIFIED [blog-posts] [blog-manage] [comments] |
| Tabbed views above the list, with search and filters; a `+` creates a custom view; default views cannot be renamed or deleted | VERIFIED [list-views] |
| 50 rows per page by default | VERIFIED [list-views] |
| Search by title keyword; Visibility filter | VERIFIED [blog-publish] |
| Tag filter, one tag at a time | VERIFIED [tags] |
| Bulk: Set as visible, Set as hidden | VERIFIED [blog-publish] |
| Bulk: Add tags, Remove tags (desktop) | VERIFIED [tags] |
| The spreadsheet-style bulk editor does not support posts or pages. This is a different feature from the bulk actions above | VERIFIED [bulk-actions] |
| Columns cannot be edited on this list | VERIFIED [list-views] |
| Column names and order, sort options, Author and Blog filters, bulk delete, empty-state text | UNVERIFIED |

## 3. Blog post editor

The order below is the order of the desktop steps. Its split into main and side columns is UNVERIFIED.

| # | Field | Behaviour | Mark |
|---|---|---|---|
| 1 | Title | Up to 255 characters. The only field stated as required to save | VERIFIED [blog-posts] |
| 2 | Content | Rich text editor | VERIFIED [blog-posts] |
| 3 | Organization: Author | Drop-down of the owner and staff with admin access. Not POS-only staff or collaborators. Staff need the Blog posts and pages and Home permissions | VERIFIED [blog-posts] |
| 4 | Organization: Blog | Drop-down; a new blog can be created from it; blog name up to 255 characters | VERIFIED [blog-posts] |
| 5 | Image | Add image. Shown on the blog landing page | VERIFIED [blog-posts] |
| 6 | Excerpt | Hidden behind Add Excerpt, then a rich text editor. If empty, themes show part of the content without images or formatting | VERIFIED [blog-posts] |
| 7 | Tags | Create, pick from Frequently used tags, or View all tags then Apply changes. 255 characters each, 250 per post, not case sensitive | VERIFIED [blog-posts] [tags] |
| 8 | Online store: Theme template | Templates of the live theme only | VERIFIED [blog-publish] |
| 9 | Search engine listing | See section 11 | VERIFIED [blog-posts] |
| 10 | Visibility | Visible or Hidden. **New posts are Hidden** | VERIFIED [blog-posts] |

| Flow | Mark |
|---|---|
| Schedule: calendar icon, Set visibility date dialog, then Save. Default time is the next hour or half hour. Any minute can be typed | VERIFIED [future-publishing] |
| **Schedule times use the store's time zone** | VERIFIED [future-publishing] |
| A scheduled post shows its date beside Hidden; the date has edit and delete icons | VERIFIED [future-publishing] |
| Posts can be backdated | VERIFIED [blog-publish] |
| Delete blog post on the detail page, then Delete in a confirmation dialog | VERIFIED [blog-posts] |
| Manage comments opens from a single post | VERIFIED [comments] |
| Contextual save bar with Discard and Save, and an unsaved-changes notice | VERIFIED-CAPTURE (product form); UNVERIFIED for posts |
| Leave-page warning, save toast, validation wording, Duplicate, preview button | UNVERIFIED |

Rich text editor: views Edit, Preview, HTML; formats Paragraph, Heading 1-6, Blockquote; bold, italic, underline;
bulleted and numbered lists; indent, outdent; left, centre, right align; text and background colour; clear formatting;
table; link (Link to, Link title, open in); image (upload, product images, URL, size, alt text, spacing, alignment, wrap);
video embed. HTML is sanitised. VERIFIED [rich-text]. On-screen toolbar order is UNVERIFIED.

## 4. Manage blogs

| Fact | Mark |
|---|---|
| Every store has a default blog called News. More can be added | VERIFIED [blog-manage] |
| Add blog; Create blog when the store has none | VERIFIED [blog-manage] |
| Field order when adding: title (255), comment setting, Theme template, search engine listing, Save | VERIFIED [blog-manage] |
| Handle is editable in the search engine listing. No spaces | VERIFIED [blog-manage] |
| On a handle change: Create a URL redirect, and after it Create a URL redirect for blog posts. **Neither is selected by default** | VERIFIED [blog-manage] |
| The posts option is unavailable at 1,000 or more published posts, or without enough redirect allowance | VERIFIED [blog-manage] |
| Deleting a blog: whether it is refused or also deletes its posts; list columns; bulk actions | UNVERIFIED |

## 5. Comments

| Fact | Mark |
|---|---|
| Per-blog setting: Disabled; Allowed, pending moderation; Allowed | VERIFIED [comments] |
| **A new blog has comments turned off** | VERIFIED [comments] |
| Statuses in the admin: Pending (spam check running, not filterable), Approved, Not Approved, Spam, Removed | VERIFIED [comments] |
| API names: PENDING, PUBLISHED, UNAPPROVED, SPAM, REMOVED | VERIFIED [comment-status] |
| Every comment is spam-checked. Clean ones become Approved under Allowed, Not Approved under pending moderation | VERIFIED [comments] |
| Actions: Approve, Mark as spam, Unmark as spam, Delete comments then Delete. Deletion is permanent | VERIFIED [comments] |
| Approved cannot return to Not Approved | VERIFIED [comments] |
| Bulk approve and bulk delete | VERIFIED [comments] |
| No built-in reply | VERIFIED [comments] |
| Stored per comment: author, body, IP, user agent, created, published and updated dates, article | VERIFIED [comment-api] |
| Storefront fields `comment[author]`, `comment[email]`, `comment[body]` | VERIFIED [tpl-article] |
| Form posts to `/blogs/{blog}/{post}/comments#comment_form`; id `comment_form`; hidden `form_type=new_comment` | VERIFIED [liquid-form] |
| At most 50 comments per page through pagination | VERIFIED [liquid-article] |
| hCaptcha on contact and comment forms is on by default | VERIFIED [preferences] |
| List columns, order, filters, default view, merchant notification, length limit | UNVERIFIED |

Conflict: the help page says Unmark as spam **publishes** the comment even under moderation [comments]; the API page says it
returns to pending moderation [comment-api]. Follow the help page, which describes the admin screen.

## 6. Pages

| Fact | Mark |
|---|---|
| Online Store > Pages, Add page, then title and content | VERIFIED [pages] |
| Visibility is Visible or Hidden. **Hidden is the default**. A hidden page can be scheduled with the calendar icon | VERIFIED [pages] |
| Template drop-down in the sidebar, from the live theme only | VERIFIED [templates] |
| List: search by title, Visibility filter | VERIFIED [pages] |
| Bulk: Set as visible, Set as hidden, delete | VERIFIED [pages] |
| Delete page, then Delete. **Menu items linked to the page are deleted too** | VERIFIED [pages] |
| Saved pages can be previewed | VERIFIED [pages] |
| List columns, sorts, empty state, title limit; public shape `/pages/{handle}` | UNVERIFIED on the pages read |

## 7. Menus

| Fact | Mark |
|---|---|
| Defaults: Main menu (Home, Catalog, Contact), Footer menu (Search), and a Customer account menu when accounts are used | VERIFIED [menus-understand] |
| Three levels in total: a top item and two nested levels | VERIFIED [menus-nested] |
| Up to 10,000 items per menu and 1,000 menus per store | VERIFIED [menus-nested] |
| Item fields in order: Label, Link. The Link field is one searchable picker, and picking a destination fills an empty Label | VERIFIED [menus-edit] |
| Link types: Home page, Search, Collections, Products, Pages, Blogs, Blog posts, Policies, Customer accounts, external URL, `mailto:`; `#` for a header with no destination | VERIFIED [menus-edit] [menus-nested] |
| Add menu item, Add; Edit, Apply changes; trash icon, Remove; Save or Save menu | VERIFIED [menus-edit] |
| Drag handle reorders and nests | VERIFIED [menus-edit] [menus-nested] |
| Removing an item removes its children, after confirmation | VERIFIED [menus-edit] |
| 200 unsaved changes, then a save is required | VERIFIED [menus-edit] |
| Deleting a linked record deletes the menu item | VERIFIED [menus-edit] |
| Default handles (`main-menu`, `footer`), menu list columns, whether default menus can be deleted | UNVERIFIED |

## 8. Files

| Fact | Mark |
|---|---|
| Upload files, up to 200 at once | VERIFIED [files] |
| Images: JPEG, PNG, WEBP, HEIC, GIF; 20 MB; 25 MP; aspect ratio 100:1 to 1:100 | VERIFIED [files] |
| Video: MOV, MP4, WEBM; 1 GB; 10 minutes. Other files: 20 MB, any type except HTML; fewer types on trial plans | VERIFIED [files] |
| Search by name; filters File size, Type, Used in, Alt text | VERIFIED [files] |
| Sort by Date added (newest first is the default), File name, Size, each in both directions | VERIFIED [files] |
| Saved views and folders with subfolders. Deleting a folder deletes its contents | VERIFIED [files] |
| Where a search looks, the rules for folder names, how deep folders go | UNVERIFIED. **Decision:** the open folder and everything below it; 1 to 255 characters without a slash, each name once in its folder whatever its case; no limit on depth beyond the 10,000 files and folders below one top folder |
| Row link icon copies the URL. A thumbnail opens preview and edit | VERIFIED [files] |
| Alt text, rename (the old URL stops working), replace with the same format, focal point, download | VERIFIED [files] |
| Select files, Delete files, confirm | VERIFIED [files] |
| Column names and order, empty state, upload error wording | UNVERIFIED |

Conflict: the same page says a replaced file keeps its URL and also that its link changes [files]. Treat as UNVERIFIED.

## 9. Themes and theme editor

| Fact | Mark |
|---|---|
| The live theme is at the top of Online Store with the store domain and its last saved date. Others are under Draft themes | VERIFIED [themes-publish] |
| Badges: Live, Draft, Trial | VERIFIED [themes-add] |
| Buttons: Edit theme, Publish (drafts), and a menu with Preview, Duplicate, Edit code, Download theme file, Delete | VERIFIED [themes-add] [themes-publish] [themes-duplicate] [themes-download] [themes-delete] [edit-code]; menu order UNVERIFIED |
| Publish asks for confirmation. The old theme moves to Draft themes with its changes kept | VERIFIED [themes-publish] |
| Duplicate is named "Copy of {name}" | VERIFIED [themes-duplicate] |
| The live theme cannot be deleted. Deletion is permanent and confirmed | VERIFIED [themes-delete] |
| Import theme > Upload zip file; one ZIP under 50 MB | VERIFIED [themes-add] |
| 20 themes on standard plans, 100 on the top plan | VERIFIED [themes-add] |
| A download is emailed as a ZIP | VERIFIED [themes-download] |
| Editor top bar, left: Sections, Theme settings, App embeds. Centre: theme name with status, Market, Template. Right: assistant, inspector, mobile preview, undo, redo, Save | VERIFIED [editor-features] |
| Settings panel is on the right at 1600 px or wider, and slides up from the bottom when narrower | VERIFIED [editor-features] |
| Navigation moved from the left to the top bar on 25 March 2026 | VERIFIED [cl-editor-nav] |
| Create template dialog: Name, Based on. 1,000 templates in total | VERIFIED [templates] |
| Template types in order: Products, Collections, Collections list, Gift card, Pages, Cart, Blogs, Blog posts, Search, Password, 404 | VERIFIED [templates] |

Preferences, in order: Store access (Private mode); Social sharing image and SEO (home title, meta description, image, hreflang);
Automatic redirection; Spam protection; Crawler access. Trusted domains is described later on the page. VERIFIED [preferences].

## 10. URL redirects

| Fact | Mark |
|---|---|
| Create URL redirect: Redirect from, Redirect to, Save redirect | VERIFIED [redirects] |
| Target may be a path, a full external URL, or `/` | VERIFIED [redirects] |
| 301. **Fires only when the old URL is a 404** | VERIFIED [redirects] |
| 100,000 per store, higher on the top plan | VERIFIED [redirects] |
| Blocked prefixes: `/apps`, `/application`, `/cart`, `/carts`, `/orders`, `/services`, `/shop`. Fixed: `/products`, `/collections`, `/collections/all` | VERIFIED [redirects] |
| Search, a Date added filter, saved views | VERIFIED [redirects] |
| Import: Add File, Upload file, review, Import redirects. An existing source is **updated**. Summary: New, Updated, Incorrect | VERIFIED [redirects] |
| Export to CSV | VERIFIED [redirects] |
| Edit one at a time. Select, Delete selected redirects, Delete | VERIFIED [redirects] |
| CSV header names, list columns, empty state | UNVERIFIED |

## 11. Search engine listing

| Fact | Mark |
|---|---|
| Section shows a preview; a pencil opens the fields | VERIFIED [blog-posts] [blog-manage] [pages] |
| Field order: Page title, Meta description, URL handle | VERIFIED [blog-posts] [blog-manage] [pages] |
| Title may be cut after 70 characters. Description after 160 (blogs, pages) or 320 (posts). These are advice, not refusals | VERIFIED [blog-manage] [pages] [blog-posts] |
| Create a URL redirect on a handle change: **selected by default for posts and pages, not for blogs** | VERIFIED [blog-posts] [pages] [blog-manage] |
| Canonical, noindex or nofollow controls in this section | UNVERIFIED; not mentioned on any page read. Ours are additions |

## 12. Public URLs, feeds and sitemap

| Fact | Mark |
|---|---|
| Blog `/blogs/{blog}`; tag filter `/blogs/{blog}/tagged/{tag}`; several tags joined with `+` | VERIFIED [tpl-blog] |
| Post `/blogs/{blog}/{post}` | VERIFIED [liquid-form] (from the comment form action) |
| **Every blog has a feed at `/blogs/{blog}.atom`** | VERIFIED [blog-publish] |
| Feed entry count, order, full text or excerpt, tag feeds, a `<link>` in the page head | UNVERIFIED. Community posts disagree |
| Up to 50 articles per page through pagination | VERIFIED [liquid-blog] |
| `next_article` is the **older** post and `previous_article` the **newer** one | VERIFIED [liquid-blog] |
| `/sitemap.xml` links to sitemaps for products, collections, blogs and pages, and updates itself | VERIFIED [sitemap] |
| Sitemap is not reachable while the store is private | VERIFIED [sitemap] |

## 13. Staff permissions

| Permission | Covers | Mark |
|---|---|---|
| Online store: Blog posts and pages | View, create, change, publish and delete both. **One permission** | VERIFIED [permissions] |
| Content: Menus | View, create, change, delete | VERIFIED [permissions] |
| Content: Metaobject definitions, and Entries | View; Create and edit; Delete, for each | VERIFIED [permissions] |
| Files | View, Create, Edit, Delete. The first three are selected with any Content, Products or Online store permission | VERIFIED [permissions] |
| Online store: Themes; Edit code | Separate permissions | VERIFIED [permissions] |
| Store settings: Manage settings | Includes the Preferences page | VERIFIED [permissions] |
| URL redirects; comment moderation | UNVERIFIED which permission governs them | UNVERIFIED |

Predefined roles: Online store editor has all Content, all Online store, and Files except delete. Merchandiser has all Content and
Files except delete. Marketer has Menus only. VERIFIED [roles].

## 14. Superadmin module control

SC has no public equivalent, so there is no reference to match. The requirement is ours: off, selected stores, or public, per module.

## 15. Gaps in our code at `23a542d`

Found by reading code, not by running it. "Blocker" means the release goal fails without it.

### Blockers

| # | Lane | Gap | File |
|---|---|---|---|
| G1 | release-api | Only on or off. There is no "selected stores" state | `apps/api/src/core/platform-state/module-state.service.ts` |
| G2 | release-api | A module with no recorded decision is on, so unfinished commerce modules are public by default | same file |
| G3 | superadmin-ui | The Modules screen offers only Turn off everywhere and Turn back on | `apps/web/components/PlatformModules.tsx` |
| G4 | superadmin-stores | The operator rail has Apps, Scope requests, API explorer and Modules. There is no Stores screen to pick stores from | `apps/web/components/OperatorShell.tsx` |
| G5 | blog-api | Post PATCH reads only title, body, status and publishedAt. `excerpt` and `author` are dropped although the service accepts them; `blogId` and `handle` cannot be changed | `apps/api/src/modules/content/api/content.controller.ts` |
| G6 | blog-api | No create or delete for blogs, no delete for posts or pages, and nothing sets `commentPolicy` | same file |
| G7 | blog-api | No image or template field on posts, and no route writes post tags | `apps/api/src/modules/content/contracts/index.ts` |
| G8 | editor-ui | The editor has title, body, date and SEO only. Author, Blog, Image, Excerpt, Tags, Template and Delete are missing | `apps/web/components/BlogPostEditor.tsx` |
| G9 | editor-ui | Content is a plain text box. The shared "rich" editor only inserts HTML tags into a text box | same file; `packages/ui/src/kit/RichTextEditor.tsx` |
| G10 | editor-ui | Wrong schedule time: `toLocalInput` prints UTC, and saving parses it as browser time. Outside UTC, revert to draft then Schedule moves the date by the offset | `apps/web/components/BlogPostEditor.tsx` |
| G11 | comments | No comment storage, moderation screen or API. The form is accepted, then answers "not available on this store yet" | `apps/api/src/storefront/api/storefront.handler.ts` |
| G12 | comments | The comment form posts to `/comments`, not `/blogs/{blog}/{post}/comments`, and carries no post in its action | `apps/api/src/storefront/engine/tags/structure.ts` |
| G13 | feeds-seo | No Atom feed. `.atom` is parsed off the path and then ignored, so `/blogs/news.atom` resolves to the HTML blog page | `apps/api/src/storefront/domain/routing.ts` |

### Should fix

| # | Lane | Gap | File |
|---|---|---|---|
| G14 | comments | The default News blog is created as moderated. SC starts with comments off | `apps/api/src/modules/content/application/menu-blog-service.ts` |
| G15 | feeds-seo | `/blogs/{blog}/tagged/{tag}` is read as a post called "tagged", so it is a 404 | `apps/api/src/storefront/domain/routing.ts` |
| G16 | feeds-seo | Next and previous post are reversed: ours makes next the newer post | `apps/api/src/storefront/infrastructure/sql-storefront-data.ts` (`adjacentArticles`) |
| G17 | feeds-seo | Blogs have no search listing: no API route, and the page uses only the blog title | `content.controller.ts`; `storefront.handler.ts` |
| G18 | editor-ui | Blog handle is read-only, and posts have no handle field, so there is no redirect choice either | `apps/web/components/BlogDetail.tsx`, `BlogPostEditor.tsx` |
| G19 | editor-ui | Blog list has no Add blog button and no comment setting | `apps/web/components/BlogsList.tsx`, `BlogDetail.tsx` |
| G20 | editor-ui | No bulk actions on posts or pages; no tag filter; no Manage comments button | `apps/web/components/EntityList.tsx`, `apps/web/app/store/[handle]/content/articles/page.tsx` |
| G21 | editor-ui | Words differ: Published and Draft instead of Visible and Hidden; Publish now and Revert to draft instead of a Visibility choice | `packages/ui/src/i18n/en.ts`, `fr.ts`, `BlogPostEditor.tsx` |
| G22 | editor-ui | Hard-coded English: Live, Scheduled, Draft, Goes live, Visibility, Schedule, Publish now, Revert to draft, Save | `BlogPostEditor.tsx` |
| G23 | editor-ui | Opening Add blog post or Add page creates an "Untitled" record at once, so leaving the screen still leaves a draft | `apps/web/components/BeginCreate.tsx` |
| G24 | editor-ui | A contextual save bar exists in the kit but the post, blog, page and menu editors do not use it. No leave-page guard was found | `packages/ui/src/kit/ContextualSaveBar.tsx` |
| G25 | editor-ui | Schedule times follow the browser, not the store time zone. List dates are shown in UTC | `PageEditor.tsx`, `apps/web/app/format-merchant-date.ts` |
| G26 | navigation | Pages sits under Content. SC has it under Online Store. Online Store has no Pages or Preferences row | `packages/contracts/src/navigation.ts`, `content.manifest.ts` |
| G27 | navigation | URL redirects hangs under Online Store. SC reaches it from Menus | `apps/api/src/storefront/storefront.manifest.ts` |
| G28 | navigation | Menu links need a typed path and a pasted record ID. SC has one search picker | `apps/web/components/MenuEditor.tsx` |
| G29 | navigation | Menu items cannot be reordered. There is no blog post, `#` or `mailto:` link, and Remove does not confirm | `MenuEditor.tsx`, `apps/api/src/modules/content/domain/menu.ts` |
| G30 | navigation | Redirects run before routing, so a rule can hide a live page. SC fires them only on a 404 | `storefront.handler.ts` |
| G31 | navigation | Redirects: no edit, export, search, paging or bulk delete; import is pasted text, limited to 2,000 rows, and refuses an existing source instead of updating it; external targets are refused | `apps/web/components/RedirectList.tsx`, `apps/api/src/storefront/application/redirect-service.ts` |
| G32 | media | No HEIC. No rename, replace, folders, bulk delete, or Used in, size and alt text filters | `apps/api/src/modules/files/domain/file.ts`, `apps/web/components/FilesLibrary.tsx` |
| G33 | themes | Library has upload, customise and publish only. No duplicate, rename, delete, download or preview, and Publish does not confirm | `apps/web/components/ThemeLibrary.tsx` |
| G34 | themes | Page template choice is stored but not used by the storefront. Blogs and posts have no template field | `apps/web/app/store/[handle]/pages/page.tsx` (its own note), `content/contracts/index.ts` |
| G35 | themes | Starter blog and article templates show no date, image, excerpt, tags, comments, paging or feed link | `tools/platform-cli/seed-theme/templates/blog.liquid`, `article.liquid` |
| G36 | themes | The article object has no `moderated`, `comment_post_url`, `template_suffix` or `metafields` | `apps/api/src/storefront/domain/drops/content.ts` |

### Later

| # | Lane | Gap | File |
|---|---|---|---|
| G37 | media | No video, 3D model or general file types | `apps/api/src/modules/files/domain/file.ts` |
| G38 | navigation | No collapsible rail with search, alerts and store picker inside it | not checked beyond the navigation model |
| G39 | editor-ui | View and manage are split for content, and blogs, pages and menus share them. SC separates Menus from Blog posts and pages | `content.manifest.ts` |
| G40 | themes | No code editor, app embeds, market menu or inspector parity | `apps/web/components/theme-editor/ThemeEditor.tsx` |
| G41 | blog-api | A published post must have a body. SC states only the title is required | `apps/api/src/modules/content/domain/blog.ts` |

### Saved views of lists

| Fact | Source |
|---|---|
| Whether views belong to a person or to the store, how many there may be, how long a name | UNVERIFIED. **Decision:** per person per store, 50 a list, 40 characters |
| A view keeps "any filter, column, and sort configuration" on Orders, Products, Customers, Discounts, Collections and Metaobjects | VERIFIED [cl-views], 13 April 2026. Of our lists this is the entries of a content type: they keep their order |
| Elsewhere "sort order isn't maintained for a particular view" | VERIFIED [views], undated. So posts, pages, comments, files and redirects do not keep it. Ours also not on the list of content types, which the entry does not clearly mean |
| The entry also names columns | Not built: our views keep no choice of columns |

Our additions to keep, not gaps: page version history, translations beside the text, the broken-redirect report, canonical and noindex controls, Folio's "Custom field" block on posts and pages (SC connects a field to a setting in the theme editor instead). The seed theme has no sections or blocks, so it cannot show a field without a change to the theme.

## 16. Decisions needed from a person

1. G26: move Pages under Online Store to match SC, or keep it under Content. The older navigation charter forbids reordering the rail.
2. G30: match SC, or keep rules that win over live pages.
3. Blog delete when the blog has posts: SC behaviour is UNVERIFIED, so choose refuse or cascade.
4. Feed size and content: UNVERIFIED, so choose a number and state it.

[blog-manage]: https://help.shopify.com/en/manual/online-store/blogs/adding-a-blog
[blog-posts]: https://help.shopify.com/en/manual/online-store/blogs/writing-blogs/working-with-blog-posts
[blog-publish]: https://help.shopify.com/en/manual/online-store/blogs/publishing-blogs
[comments]: https://help.shopify.com/en/manual/online-store/blogs/managing-comments
[pages]: https://help.shopify.com/en/manual/online-store/add-edit-pages
[menus-edit]: https://help.shopify.com/en/manual/online-store/menus-and-links/editing-menus
[menus-nested]: https://help.shopify.com/en/manual/online-store/menus-and-links/drop-down-menus
[menus-understand]: https://help.shopify.com/en/manual/online-store/menus-and-links/understanding-navigation
[redirects]: https://help.shopify.com/en/manual/online-store/menus-and-links/url-redirect
[files]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/file-uploads
[preferences]: https://help.shopify.com/en/manual/online-store/setting-up/preferences
[themes-add]: https://help.shopify.com/en/manual/online-store/themes/adding-themes
[themes-publish]: https://help.shopify.com/en/manual/online-store/themes/managing-themes/publishing-themes
[themes-duplicate]: https://help.shopify.com/en/manual/online-store/themes/managing-themes/duplicating-themes
[themes-delete]: https://help.shopify.com/en/manual/online-store/themes/managing-themes/removing-themes
[themes-download]: https://help.shopify.com/en/manual/online-store/themes/managing-themes/downloading-themes
[editor-features]: https://help.shopify.com/en/manual/online-store/themes/customizing-themes/theme-editor/features-overview
[edit-code]: https://help.shopify.com/en/manual/online-store/themes/customizing-themes/edit-code/edit-theme-code
[templates]: https://help.shopify.com/en/manual/online-store/themes/theme-structure/templates
[rich-text]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/rich-text-editor
[tags]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/using-tags
[future-publishing]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/future-publishing
[list-views]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/searching-filtering-views
[bulk-actions]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/bulk-actions
[metaobject-entries]: https://help.shopify.com/en/manual/custom-data/metaobjects/creating-entries
[sitemap]: https://help.shopify.com/en/manual/promoting-marketing/seo/find-site-map
[permissions]: https://help.shopify.com/en/manual/your-account/users/roles/permissions/store-permissions
[roles]: https://help.shopify.com/en/manual/your-account/users/roles/predefined-roles
[admin-overview]: https://help.shopify.com/en/manual/shopify-admin/shopify-admin-overview
[cl-blogs-moved]: https://changelog.shopify.com/posts/blogs-moved-to-the-content-section-in-admin
[cl-views]: https://changelog.shopify.com/posts/search-filter-and-saved-views-for-orders-products-and-more
[views]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/searching-filtering-views
[cl-new-look]: https://changelog.shopify.com/posts/see-the-shopify-admin-s-new-look
[cl-editor-nav]: https://changelog.shopify.com/posts/redesigned-theme-editor-navigation
[comment-status]: https://shopify.dev/docs/api/admin-graphql/latest/enums/CommentStatus
[comment-api]: https://shopify.dev/docs/api/admin-graphql/latest/objects/Comment
[liquid-form]: https://shopify.dev/docs/api/liquid/tags/form
[liquid-article]: https://shopify.dev/docs/api/liquid/objects/article
[liquid-blog]: https://shopify.dev/docs/api/liquid/objects/blog
[tpl-article]: https://shopify.dev/docs/storefronts/themes/architecture/templates/article
[tpl-blog]: https://shopify.dev/docs/storefronts/themes/architecture/templates/blog
