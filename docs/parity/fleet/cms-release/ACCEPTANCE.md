# CMS release: acceptance checks

For QA. Read with `REFERENCE.md`, which holds the sources and the gap list. "SC" is the reference platform.

## Rules for a verdict

- **PASS** needs proof from a running stack: an HTTP exchange or a browser screenshot. A green unit test alone is not a PASS.
- **FAIL** names the check number, the steps, and what happened.
- **BLOCKED** means it could not be run. Say why. It never counts as a pass.
- Basis: **REF** is verified SC behaviour. **OURS** is our own requirement from the release goal or `RULES.md`,
  or a design choice SC's public docs do not settle.
- Priority: **B** blocks the release. **S** should pass; a failure needs a person's decision. **L** can wait.

### Checks that apply to every lane

| # | Pri | Check | Basis |
|---|---|---|---|
| X-1 | B | A second store's session gets 404 or 403, never data, for every new read and write using the first store's record ID | OURS |
| X-2 | B | Every new write without the needed permission is refused by the API, even when the button is hidden | OURS |
| X-3 | S | On a French seat, every new screen, error, badge and empty state is French | OURS |
| X-4 | S | Every new control changes stored data: act, reload, and the change is still there | OURS |
| X-5 | S | Two tabs edit one record. The second save reports a conflict and does not overwrite | OURS |
| X-6 | S | New list and write paths give the same result on MySQL and Postgres | OURS |
| X-7 | B | `pnpm check` passes, including the third-party name rule | OURS |

## 1. release-api

| # | Pri | Check | Basis |
|---|---|---|---|
| RA-1 | B | Each module can be set to off, selected stores, or public, and a read returns the saved state | OURS |
| RA-2 | B | Off: the module's admin API is refused on every store, and its rail rows are gone | OURS |
| RA-3 | B | Selected: a chosen store can use the module; a store not chosen is refused by the API, not only in the menu | OURS |
| RA-4 | B | Public: every store can use it, except one that turned it off for itself | OURS |
| RA-5 | B | A store owner cannot turn on a module that is off, or not released to their store | OURS |
| RA-6 | B | A module with no recorded decision is not public in the release setup. Commerce modules start off | OURS |
| RA-7 | B | Only an operator can change a release state. A store owner's session is refused | OURS |
| RA-8 | S | A change takes effect on the next request, or within a stated time, on every API process | OURS |
| RA-9 | S | Public storefront routes follow the state too: with a module off, its public pages return 404 | OURS |
| RA-10 | S | A module that others depend on cannot be turned off without a clear refusal or warning | OURS |
| RA-11 | S | Each change records who, when, old state, new state and reason | OURS |
| RA-12 | S | Selected to off to selected keeps the chosen store list, or the screen says it is cleared | OURS |

## 2. superadmin-ui

| # | Pri | Check | Basis |
|---|---|---|---|
| SU-1 | B | Every registered module is listed with its current state in words: Off, Selected stores, Public | OURS |
| SU-2 | B | Selected stores opens a store picker with search. The saved list shows after reload | OURS |
| SU-3 | B | Turning a module off asks for a reason and states the effect before it saves | OURS |
| SU-4 | B | A person who is not an operator cannot open the screen by URL | OURS |
| SU-5 | S | A failed save shows an error and the screen still shows the true stored state | OURS |
| SU-6 | S | Selected with no store chosen is refused, or clearly shown as reaching nobody | OURS |
| SU-7 | S | Dependencies are shown, for example that Content needs Files | OURS |
| SU-8 | S | The whole flow works with the keyboard, and focus returns after a dialog closes | OURS |

## 3. superadmin-stores

| # | Pri | Check | Basis |
|---|---|---|---|
| SS-1 | B | An operator can list all stores and find one by name or handle | OURS |
| SS-2 | B | A store's page shows, for each module, whether it works there and what blocks it: platform or store | OURS |
| SS-3 | B | Adding or removing a store here gives the same result as in the module screen | OURS |
| SS-4 | B | Non-operators are refused by the API, not only by the page | OURS |
| SS-5 | S | The list pages correctly past the first page and shows no store twice | OURS |
| SS-6 | S | The screen exposes no merchant secrets, passwords or customer data | OURS |

## 4. blog-only-storefront

Set up a store with Content and Files on and every commerce module off.

| # | Pri | Check | Basis |
|---|---|---|---|
| BO-1 | B | `/`, `/blogs/{blog}`, `/blogs/{blog}/{post}`, `/pages/{page}` and `/search` return 200 | OURS |
| BO-2 | B | `/products/...`, `/collections`, `/cart` and `/checkout` return 404 with the theme's 404 page, never 500 | OURS |
| BO-3 | B | No page shows a cart, price, product or checkout link | OURS |
| BO-4 | B | Hidden and future-dated posts return 404, and are absent from lists, search, feed and sitemap | REF for hidden posts; OURS for the full list |
| BO-5 | S | Search returns posts and pages only | OURS |
| BO-6 | S | The admin rail shows no commerce rows as working screens | OURS |
| BO-7 | S | The store home screen in the admin loads without commerce data or errors | OURS |
| BO-8 | S | Turning commerce on restores its routes with no data loss | OURS |

## 5. blog-api

| # | Pri | Check | Basis |
|---|---|---|---|
| BA-1 | B | Create a post with a title only: 201, Hidden, and its public URL is 404 | REF |
| BA-2 | B | An empty title is refused. 255 characters is accepted, 256 is refused. Same for blog titles | REF for the limit |
| BA-3 | B | Author, excerpt, blog, handle, tags, image and template each survive save and re-read | REF |
| BA-4 | B | Create, rename and delete a blog. Deleting a blog that has posts behaves as documented and leaves no orphan posts | OURS |
| BA-5 | B | Delete a post. Its URL, list row, feed entry and sitemap entry are gone | REF for delete |
| BA-6 | B | Set comments to disabled, moderated and allowed on a blog; each value re-reads | REF |
| BA-7 | B | Publish now makes the URL 200. Hide makes it 404 | REF |
| BA-8 | B | A post dated two minutes ahead is 404 before the time and 200 after it, with no manual step | REF |
| BA-9 | S | A past publish date is accepted and orders the post by that date | REF |
| BA-10 | S | 250 tags are accepted, 251 refused. A 256-character tag is refused. `News` and `news` are one tag | REF |
| BA-11 | B | `<script>`, event attributes and `javascript:` links are removed from body and excerpt on write | OURS |
| BA-12 | S | Bulk visible, bulk hidden, add tags and remove tags report the result for each post | REF for the actions |
| BA-13 | S | Two posts with the same title both save, with different handles | OURS |
| BA-14 | S | Changing a post handle with the redirect option makes the old URL 301 to the new one. Without it, the old URL is 404 | REF |
| BA-15 | S | Changing a blog handle can redirect the blog, and separately its published posts | REF |
| BA-16 | S | The list filters by visibility and tag and searches by title | REF |
| BA-17 | S | An author from another store, or an unknown author, is refused | REF for staff-only authors |

## 6. editor-ui

| # | Pri | Check | Basis |
|---|---|---|---|
| ED-1 | B | The post editor has Title, Content, Excerpt, search listing, Visibility, Image, Author, Blog, Tags and Theme template | REF |
| ED-2 | B | The Content field is visual: bold, headings, lists, link, image and table show as formatted, with an HTML view | REF |
| ED-3 | B | Switching visual to HTML and back does not lose content | OURS |
| ED-4 | B | A new post shows Hidden selected | REF |
| ED-5 | B | Schedule for 09:00 in a store whose time zone differs from the browser. It goes live at 09:00 store time | REF |
| ED-6 | B | Save a scheduled post twice, and revert then re-schedule it. The time does not move | OURS |
| ED-7 | B | Delete blog post asks for confirmation, then returns to the list | REF |
| ED-8 | B | Any edit shows the save bar with Discard and Save. Discard restores every field | REF (capture, on another form) |
| ED-9 | S | Leaving with unsaved edits warns first | OURS |
| ED-10 | S | Opening Add blog post and leaving without saving creates no post | OURS |
| ED-11 | S | Excerpt is hidden behind Add Excerpt and accepts formatted text | REF |
| ED-12 | S | Author offers store staff only. Blog offers existing blogs and creating a new one | REF |
| ED-13 | S | Tags can be typed, picked from used tags, and removed | REF |
| ED-14 | S | The search listing shows a live preview, and warns past 70 title characters without refusing | REF |
| ED-15 | S | The redirect option is pre-selected for posts and pages, and not for blogs | REF |
| ED-16 | S | Labels are Visible and Hidden, and a scheduled post shows its date beside Hidden | REF |
| ED-17 | S | Manage blogs has Add blog, and a blog has title, comment setting, template and search listing | REF |
| ED-18 | S | The list has Set as visible and Set as hidden for selected rows, a Visibility filter and a tag filter | REF |
| ED-19 | S | Pages: Visible or Hidden, schedule, template, delete with confirmation, bulk visible, hidden and delete | REF |
| ED-20 | S | A failed save keeps everything the person typed and says what to fix | OURS |
| ED-21 | S | Lists differ between "nothing yet" and "nothing matches", and the second can clear filters | OURS |

## 7. comments

| # | Pri | Check | Basis |
|---|---|---|---|
| CM-1 | B | A new blog has comments off. The form is absent, and a direct POST stores nothing | REF |
| CM-2 | B | Moderated: a posted comment is stored as Not Approved and is not public until approved | REF |
| CM-3 | B | Allowed: a clean comment is public at once | REF |
| CM-4 | B | The form posts to `/blogs/{blog}/{post}/comments` and the comment is attached to that post | REF |
| CM-5 | B | Missing name, invalid email or empty body is refused, and the page keeps what was typed | OURS |
| CM-6 | B | Approve, Mark as spam, Unmark as spam and Delete each change the public page as expected | REF |
| CM-7 | B | A comment containing HTML or script shows as harmless text on the site and in the admin | OURS |
| CM-8 | B | The commenter's email and IP appear nowhere in public HTML, feed or theme data | OURS |
| CM-9 | S | Unmark as spam publishes the comment, even on a moderated blog | REF (sources conflict; follows the help page) |
| CM-10 | S | Approved cannot be set back to Not Approved | REF |
| CM-11 | S | Bulk approve and bulk delete work. Delete asks for confirmation | REF |
| CM-12 | S | Filters exist for Approved, Not Approved and Spam. Opening from a post shows only its comments | REF for the statuses |
| CM-13 | S | Comments on a hidden or future post are refused | OURS |
| CM-14 | S | Many posts from one source in a short time are limited | OURS |
| CM-15 | S | The public count equals the number of approved comments. More than 50 comments page correctly | REF |
| CM-16 | S | Manage comments is reachable from Blog posts, and hidden when there are no posts | REF |
| CM-17 | S | Deleting a post removes its comments from the moderation list | OURS |

## 8. feeds-seo

| # | Pri | Check | Basis |
|---|---|---|---|
| FS-1 | B | `/blogs/{blog}.atom` returns 200 with an Atom content type and parses as valid XML | REF |
| FS-2 | B | The feed holds visible posts only, with absolute links that return 200 | REF for the feed; OURS for the content |
| FS-3 | B | Titles with `&`, `<`, quotes and French accents keep the feed and sitemap valid | OURS |
| FS-4 | S | An unknown blog's feed is 404 | OURS |
| FS-5 | S | Entries are newest first, up to a stated number, and each ID stays the same after an edit | OURS |
| FS-6 | S | Blog pages contain a feed link in the head | OURS |
| FS-7 | B | `/sitemap.xml` leads to blog, post and page URLs. Hidden, future and noindex items are absent | REF for the types; OURS for noindex |
| FS-8 | B | Post, page and blog each output one title, one description and one canonical link | OURS |
| FS-9 | S | A saved page title and description appear in the public HTML of a post, a page and a blog | REF |
| FS-10 | S | `/blogs/{blog}/tagged/{tag}` lists only matching posts. `a+b` lists posts with both | REF for the URL; OURS for "both" |
| FS-11 | S | The next post is the older one, and the previous post is the newer one | REF |
| FS-12 | S | With no description set, the excerpt is used, then the body text | OURS |
| FS-13 | S | A private store does not expose its feed or sitemap | REF for the sitemap |

## 9. navigation

| # | Pri | Check | Basis |
|---|---|---|---|
| NV-1 | B | Content holds Metaobjects, Files, Menus and Blog posts, and each opens a working screen | REF for membership; order UNVERIFIED |
| NV-2 | S | Pages and Preferences are under Online Store, or a person has recorded the decision to differ | REF |
| NV-3 | S | URL redirects can be opened from Menus | REF |
| NV-4 | B | One searchable link picker finds pages, blogs, posts and policies. Nobody types a record ID | REF |
| NV-5 | S | Picking a destination fills an empty label, and keeps one already typed | REF |
| NV-6 | B | Items can be reordered and nested by dragging and by keyboard, and the storefront shows the saved order | REF for drag; OURS for keyboard |
| NV-7 | B | Three levels save. A fourth cannot be made, in the screen or through the API | REF |
| NV-8 | S | `#`, `https:` and `mailto:` links save. `javascript:` is refused | REF; OURS for the refusal |
| NV-9 | S | Removing an item with children asks for confirmation and removes the children | REF |
| NV-10 | S | Deleting a page removes its menu item, and no menu shows a dead link | REF |
| NV-11 | S | A new store has Main menu and Footer menu | REF |
| NV-12 | B | A redirect answers 301 to its target | REF |
| NV-13 | S | A redirect whose source is a live page does not hide that page, or a person has recorded the decision to differ | REF |
| NV-14 | S | Import updates an existing source, and reports new, updated and incorrect rows | REF |
| NV-15 | S | Redirects can be edited, searched, exported and bulk deleted. More than 50 can all be reached | REF; OURS for paging |
| NV-16 | S | Reserved paths are refused with a reason | REF |
| NV-17 | S | A seat with Menus permission only can edit menus but not posts, or the difference is recorded | REF |
| NV-18 | S | Content ends with a Messages row and its unread count. SC has no such row: it only emails what the contact form sends. **Added on purpose**, so a message is not lost when an email is | OURS, a recorded difference |
| NV-19 | B | A sent contact form is stored, listed under Messages, and emailed to the store's contact address, or to the owner when there is none. The visitor is in Reply-To and never in From | REF that it is emailed; OURS for the rest |
| NV-20 | B | With email off or failing, the message is still stored and shown | OURS |
| NV-21 | S | The same message sent twice within ten minutes is one. After ten messages in an hour, one notice replaces the single emails | OURS |
| NV-22 | B | Deleting a message removes its row and any email still waiting. No store can read, change or delete another's | OURS |
| NV-23 | S | A theme's email sign-up is under Subscribers in Messages: once per address, with no email and no unread count. Sign-ups stored before are there too | OURS; SC makes a customer of each |
| NV-24 | B | The subscribers export holds this store's addresses only, opens in a spreadsheet without running a cell, and is written in the store's history | OURS |
| NV-25 | B | Removing a subscriber erases every sign-up of that address | OURS |
| NV-26 | B | Deleting a message, removing a subscriber and exporting need `store.messages.manage`. Somebody who may only read gets 403 for all three and sees no button for them. The ready-made Blog author and Content editor roles see no messages at all | OURS |

## 10. media

| # | Pri | Check | Basis |
|---|---|---|---|
| MD-1 | B | JPEG, PNG, GIF and WEBP upload, list and open at their public URL | REF |
| MD-2 | B | A file over 20 MB is refused with the limit stated, and leaves no partial row or file | REF for the limit |
| MD-3 | B | HTML, and a script renamed to `.png`, are refused by content, not by name | REF for HTML; OURS for content checks |
| MD-4 | B | A picture can be uploaded or chosen inside the post editor, for both the image field and the content | REF |
| MD-5 | S | Alt text saves and appears on the storefront | REF |
| MD-6 | S | Search by name, filter by type, and sort by date, name and size in both directions | REF |
| MD-7 | S | Delete asks for confirmation. Bulk delete works | REF |
| MD-8 | S | Deleting a file used by a post warns first, and the post page still loads | OURS |
| MD-9 | S | Several files upload together, and one failure does not stop the others | REF for several files |
| MD-10 | S | Copy link gives a URL that opens in a signed-out browser | REF |
| MD-11 | L | HEIC, folders, rename, replace, focal point, video | REF |

## 11. themes

| # | Pri | Check | Basis |
|---|---|---|---|
| TH-1 | B | The live theme is first with a Live badge. Others are under Draft themes | REF |
| TH-2 | B | Publish asks for confirmation. The old theme moves to drafts with its changes kept | REF |
| TH-3 | B | The live theme cannot be deleted, in the screen or through the API. A draft can, after confirmation | REF |
| TH-4 | S | Duplicate creates "Copy of {name}" as a draft, and editing the copy leaves the original unchanged | REF |
| TH-5 | B | A bad ZIP is refused with a reason and installs nothing. Paths that leave the theme folder are refused | OURS |
| TH-6 | S | A ZIP of 50 MB or more is refused with the limit stated | REF |
| TH-7 | B | The starter theme shows a full blog: list with image, date and excerpt; post with author, date, tags and comments; paging | OURS |
| TH-8 | S | A post, blog and page each use their chosen template. A missing template falls back to the default | REF |
| TH-9 | S | The template picker offers the live theme's templates only | REF |
| TH-10 | B | In the editor, a change shows in the preview, is not public before Save, and is public after | OURS |
| TH-11 | S | The editor can open blog and blog post templates with real content in the preview | REF for the templates |
| TH-12 | S | Undo, redo, mobile preview and Save are in the top bar | REF |
| TH-13 | S | A theme can be previewed without publishing it | REF |
| TH-14 | S | A theme can be downloaded as a ZIP and installed again | REF; SC emails the file, ours may download it |

## What cannot be judged yet

These have no public source: list columns and their order, exact empty and error wording, sort options for posts and pages,
the result of deleting a blog with posts, feed size and content, and the order of the Content and Online Store rows.
Someone with access to a live SC store can settle them in one visit.
