# CMS release: the measure for look and structure

Role `lead`, 25 December 2026. Companion of [REFERENCE.md](REFERENCE.md) (behaviour, limits, permissions) and of
`PLAN/01-reference-url-and-screen-map.md` (addresses, Spring '26 screens). Facts that stand there are not repeated.
"SC" is the reference platform. Its name appears only inside source addresses.

## 1. Which look is the measure

**The look SC began to roll out on 15 September 2026.** VERIFIED [cl-new-look] [blog-new-look]. Reasons: the owner asked
for the current admin; the change covers every page; it arrives in every store without a choice.
The Spring '26 captures (`out/screenshots`, `PLAN/01`, `REQUIREMENT/STORE-*`) show the look **before** it. They stay
evidence for structure, order, labels and flows, never for the frame, colours, button shape or type.

| Mark | Meaning |
|---|---|
| VERIFIED [key] | read on the linked public page |
| VERIFIED-PICTURE [key] | seen in a picture SC published of the new look. Sizes are measured in it, on the assumption that the drawn window is 1440 px wide, so give or take 1-2 px |
| VERIFIED-CAPTURE | seen in our Spring '26 capture, older look |
| UNVERIFIED | no public source. We follow the general pattern in this file. Never fail a screen on such a line alone |

Limits. Nobody opened a live SC admin. The published pictures show an empty product list, an order record, a picture
editor and the open and closed navigation. **There is no picture of a filled list, a settings page, the blog editor,
themes or a phone in the new look**, so for these the measure is the public component documentation plus the help pages.
Nobody may write "exact" about them.
**Since 25 December 2026** pictures of a live admin at 1440 x 900 exist for the editors, new and existing. Rows marked
PICTURE-LIVE were measured in them and win over older ones.

What stays ours: brand colours and marks, icons, words that SC does not have, and everything under "additions to keep"
in REFERENCE.md section 15. SC's assistant has no counterpart here, so its floating bar is left out, not imitated.

## 2. Frame and navigation

| # | Fact | Mark |
|---|---|---|
| N1 | No top bar. Search, alerts and store picker are in the side navigation, which can be collapsed | VERIFIED [cl-new-look] |
| N2 | The frame is near black (#0a0a0a); the page is a white sheet in it, with 4 px of frame above, right and below it and 16 px round corners | VERIFIED-PICTURE, measured |
| N3 | Order from the top: mark alone at left with the collapse button at right; search field; primary rows; heading "Sales channels" with its rows; heading "Apps". Both headings are buttons with a chevron pointing right. At the bottom only Settings, then store picture and name with the alerts bell at right on the same row; there is no row for creating | VERIFIED-PICTURE. Ours: the heading puts its rows away, and the chevron turns down then. What theirs opens was not recorded. What can be created is found in the search |
| N4 | Open width 220 px. Rows 28 px high, 2 px apart, 14 px inset, 10 px round corners; 13 px text starting at 46 px; 16 px outline icon. Search 30 px high. The selected row and the search have a fill lit from the edge | VERIFIED-PICTURE, measured |
| N5 | Selected row: slightly lighter fill, text white. Other rows grey-white. Count (open orders) as a small round badge at the right end of its row | VERIFIED-PICTURE |
| N6 | Rows under a section open below the active section, without icons, indented to the parent's text, in a dimmer colour | VERIFIED-PICTURE |
| N7 | Collapsed: 60 px, icons only at the same heights as open, short lines instead of headings, search as an icon. At the bottom, from top: Settings, alerts, store picture | VERIFIED-PICTURE, measured in Settings |
| N8 | Order of primary rows. One picture has Home, Orders, Products, Customers, Growth, Discounts, Content, Markets, Finance, Analytics; two others show a shorter, different order. Keep ours (PLAN/01 3.4) | VERIFIED-PICTURE, contradictory |
| N9 | Content children: Metaobjects, Files, Menus, Blog posts | VERIFIED-CAPTURE (this closes an UNVERIFIED line of REFERENCE.md) |
| N10 | Search opens with Ctrl/Cmd+K. Results can be filtered by category; earlier searches can be cleared | VERIFIED [admin-overview] |
| N11 | Alerts: bell with the number not yet seen; the list opens; one alert or all can be marked read | VERIFIED [admin-overview] |
| N12 | Store picker: store name, recent stores, "View all" for a searchable list | VERIFIED [admin-overview] |
| N13 | Whether the collapsed state is remembered; hover names on collapsed rows; the content of the store menu (account, log out) | UNVERIFIED. Ours: remember it, show names on hover and focus, keep account and log out in the store menu |
| N14 | Phone browser: a bottom bar holds search; alerts and store picker are in the header of Home; Settings is reached through More | VERIFIED [admin-overview] [general]. Other entries of the bar UNVERIFIED |

## 3. Page header

| # | Fact | Mark |
|---|---|---|
| P1 | One slim row at the top of the sheet. Left: round white back button (28 px), icon of the section, name of the parent. Right: actions | VERIFIED-PICTURE |
| P2 | Right side order: secondary actions (as one "More actions" menu when several), primary action, then "..." | VERIFIED [title-bar] |
| P3 | Grouped icon buttons share one round white pill; previous/next record arrows are a pair in their own pill | VERIFIED-PICTURE |
| P4 | **Record and settings pages**: large title in the page below the row, about 24-26 px, medium weight, tight letters; status badge beside it; a grey 14 px line under it | VERIFIED-PICTURE; VERIFIED [page] |
| P5 | **Lists and wide pages**: no large title in the page; the title is in the slim row | VERIFIED [page] |
| P6 | When the large title scrolls away, the row shows it | VERIFIED [page]. Size S3 for us |
| P7 | One primary action per page | VERIFIED [page] |

## 4. Surfaces, type, controls

| # | Fact | Mark |
|---|---|---|
| S1 | Page is white and flat, with few containers | VERIFIED [blog-new-look] |
| S2 | A top-level section has its **heading above its card**, on the page, not in the card; an explaining line under the heading, not a paragraph in the card; count beside the heading; status and actions at the right end of the heading row | VERIFIED [new-look-dev] [details] |
| S3 | Card: white, hairline grey border, soft shadow, about 16 px round corners, 16 px inside; lists reach the card's edges | VERIFIED-PICTURE; VERIFIED [details] |
| S4 | **Side column has no cards**: headings on the page, thin lines between groups | VERIFIED [new-look-dev]; VERIFIED-PICTURE. Heading colour: grey in the pictures, normal text colour since release candidate 1 of 1 October [rc1]. Use the normal colour |
| S5 | Spacing on a 4 px grid; density does not change within a page | VERIFIED [layout] |
| S6 | Type: 14 px body on 20 px lines; section heading about 16-17 px medium; weights lighter than before | VERIFIED-PICTURE |
| S7 | Buttons are pills, about 28 px high. Primary near black with white text; secondary **grey fill without border**; destructive tinted red fill; tertiary without fill. In the page header, secondary buttons are white with a hairline border | VERIFIED [new-look-dev]; VERIFIED-PICTURE [title-bar] |
| S8 | Labels: verb first, sentence case, no full stop. Destructive tone only for what is hard to undo | VERIFIED [button] |
| S9 | Badge: small, about 20 px high, 6-8 px round corners, pill on phones; tones neutral, info, success, caution, warning, critical; optional icon at left; one or two words; own column in lists | VERIFIED [badge] [rc1] |
| S10 | Banner: tinted block without shadow, title and text in one block, up to two secondary buttons, can be closed where that is safe | VERIFIED [new-look-dev] [banner] |
| S11 | Text field: label above, about 10 px round corners, hairline border, help or error under it; select has the same height | VERIFIED-PICTURE; VERIFIED [rc1] |
| S12 | Dark mode exists | reported by merchants, not documented: UNVERIFIED in look |

### 4b. Measured sizes

SC's public components for app pages, drawn from its documentation examples in an empty page (window 1212 and 390 px) and
measured on 25 December 2026. Mark for all of this: VERIFIED [components]. They hold for a page inside the admin; the
admin's own frame was not measured. **Where a size here differs from one in section 3 or 4, this one counts.**

| Part | Size |
|---|---|
| Body text | 13 px on 20 px lines, weight 400; field labels 13 px, weight 500; help under a field 12 on 18 px, grey |
| Page title | record and settings pages 26 on 32 px, weight 500; list pages 13 px, weight 500, in the slim row |
| Heading in a dialog or empty state | 15 on 22 px, weight 500; a section's heading looks the same size |
| Button | 28 px high, 12 px text, weight 500, 12 px at the sides, pill; icon alone 28 x 28 px |
| Field and select | 30 px high, 12 px round corners, 12 px at the sides |
| Card | 20 px round corners, 16 px inside, 0 for a table |
| Dialog | 620 px wide, 24 px round corners; round white close button at the top right; actions at the bottom right |
| Badge | 20 px high, 8 px round corners, 12 px text, weight 500, 6 px at the sides |
| Banner | 20 px round corners, tinted, no border; its buttons keep the tint |
| Table | head row 31 px, light grey with 10 px round ends, 12 px grey text, weight 500; text row 33 px, row with a 36 px picture 49 px; a faint line between rows and no frame around a list that is its page (measured again 2026-12-25) |
| Switch | 32 x 16 px |
| Record page | columns 760 and 276 px with 48 px between them; settings page 784 px |
| Table on a phone | each row a block between lines: title bold, status at the top right, below it "name of the column ... value" |

Colours were seen as well, but ours stay our own. On phones a field's text stays at 16 px or more in our kit, so that the
browser does not zoom in when it gets the focus.

## 5. Screen types

**5.1 List.** Title and actions in the slim row; one card with the table reaching its edges; under it a centred "Learn more
about ..." line. VERIFIED [index].

| # | Fact | Mark |
|---|---|---|
| L1 | One rounded bar above the rows, 38 px high with 4 px inside: the present view with arrows up and down, "Search and filter", the columns at the end. 12 px under it a grey row of column heads, 31 px high; a head sorts and the sorted one has an arrow | VERIFIED-PICTURE (posts, pages, blogs, files, content types, December 2026). Same bar on all our lists |
| L2 | Filters are chips in the field. A list that was narrowed shows "Reset view" and "Save"; an own view offers "Update view" and "Save as new view" | names of the two buttons VERIFIED-PICTURE, the choice behind "Save" VERIFIED [list-views]. What opens in the field and in the pickers UNVERIFIED: no picture of them open |
| L3 | The view picker has Rename view, Duplicate view, Delete view for the present own view; built-in views cannot be changed | VERIFIED [list-views]. Dialogs: "Create new view" (name, "Create view"), "Rename view" ("Save"), "Duplicate view" ("Create view", keeps search and filters), "Delete view?" ("Delete view"). The order of rows is kept in a view on orders, products, customers, discounts, collections and metaobjects (VERIFIED [cl-views], 13 April 2026), so for us in the entries of a content type; on other lists it is not. Built by ui/api-lists (D2); a view does not keep columns |
| L4 | 50 rows a page; a click on a column name sorts and turns the order round | VERIFIED [list-views] |
| L5 | The whole row opens the record, the checkbox only selects. With a selection, the bulk actions take the place of the column heads, lowest ones move to "..." ; none of them is a primary button | VERIFIED [table]; place VERIFIED-CAPTURE (older look) |
| L6 | Selection is cleared after an action, a new search or filter | VERIFIED [table] [index] |
| L7 | Phone: rows become a list with the name first and the second line under it; own views cannot be made there | VERIFIED [table] [list-views]. Ours can, by the owner's wish. Without column heads the bar has a sort button |

**5.2 Record editor.** Two columns: what defines the record in the wide one, status and facts in the narrow one
(760 and 280 px with 48 px between them). The narrow one starts beside the title, has no cards, and thin lines between
its groups; what a group can do is an icon button beside its heading (date, eye, dots). A section of the wide column has
its heading above the card, 32 px after the last one. PICTURE-LIVE. On phones the narrow one follows below. New and existing record have the same page; delete is on the existing one only, behind three dots.

**5.3 Settings page.** The main navigation is collapsed, and a second dark column of 240 px stands beside it: back arrow
with "Settings", "Search settings", the organization with its stores counted and its rows, a line, the store
with its address, picture and rows, and at the foot the person signed in. The search and the person stay, the rows between
them scroll. The sheet holds the section alone, 784 px wide and centred, the title 60 px from its top. Actions stand at the
top right of the sheet. A page inside a section has the round back button with the section's icon and name there, and its
own title. General has no title of its own but the store's picture and name; "Store contact details" are a page at
`settings/general/store-contact-details`, "Store address" opens a dialog. VERIFIED-PICTURE. One save bar for the page
[settings-tpl]. Ours besides: the back arrow leads to the screen Settings was opened from. Phone: the list is a screen of
its own at `settings`, then the page, with a back button; UNVERIFIED, no picture.

**5.4 Dialog.** Title at left, close cross at right, text, buttons at the right end of the foot: secondary then primary.
Only for a decision or a short focused task, never one from another. The button repeats the verb ("Delete", not "OK"), and
the text says what follows. VERIFIED [modal]; button order VERIFIED-CAPTURE.

**5.5 Empty state.** One part for all lists. Inside the list's card, centred: optional picture, heading, one line, primary action, at most one
secondary. Empty list and "nothing matches" have different words; the second says how to change the filter.
VERIFIED [empty-state]. SC's own product list shows a full-page welcome instead (VERIFIED-PICTURE); we do not copy its art.

**5.6 Save bar.** Floating near-black pill, **top centre**, about 36 px high, over the header row: "Unsaved changes",
Discard (dark grey pill), Save (white pill). Shown only while something is unsaved. VERIFIED-PICTURE [save-bar] [blog-new-look].
Leaving with unsaved text: D6. An error keeps the bar, and the text.

**5.7 Toast.** At the **top** on the web, short, by itself for 5 to 11 seconds, waits while pointed at or focused; may carry
one action. VERIFIED [toast]. Success only; an error the person must act on is a banner or stands at the field.

**5.8 Phone.** One column; heading's primary action moves below the card rather than squeezing it [rc1]; no sideways
scrolling of the page; bottom bar (N14). Anything fixed at the bottom must not cover the last control.

**5.9 Always.** Keyboard reaches everything, focus is visible, focus returns to the opener after a dialog, icon-only
buttons have a name, status is not told by colour alone. Our rule, stricter than the reference where needed.

## 6. Screens of the release

Behaviour is in REFERENCE.md; here only structure. "R3" means its section 3.

| Screen | Structure and labels | Mark |
|---|---|---|
| Home | Greeting, then what needs doing. Contents of a blogging store are ours | UNVERIFIED |
| Blog posts | 5.1. Primary "Add blog post"; secondary "Manage blogs", "Manage comments" (absent without posts) | VERIFIED R2; columns UNVERIFIED: Title, Visibility, Author, Blog, Updated |
| Blog post | Wide: Title and Content in one card without a section heading; Excerpt; Search engine listing; Metafields (at the end, see field cards below). Narrow, in order: Visibility, Image, Organization (Author, Blog, Tags), Theme template. Excerpt and Search engine listing are read until their pencil is pressed. "Manage comments" and "View" above an existing one | PICTURE-LIVE; fields VERIFIED R3 |
| Blogs / Blog | "Add blog". Wide: Title, Search engine listing. Narrow: Comments as three answers, Theme template. Way back: posts, then blogs | PICTURE-LIVE; VERIFIED R4 |
| Comments | 5.1 with status views; no primary action | VERIFIED R5; columns UNVERIFIED |
| Pages / Page | As posts. "Add page". Narrow: Visibility, Template | PICTURE-LIVE; VERIFIED R6 |
| Files | "Upload files" primary. Thumbnail, name and type, alt text, date added, size, references | R8; columns UNVERIFIED |
| Menus / Menu | "Add menu". One column of 784 px: a card with Name and the handle as a line of text, then "Menu items": rows of 46 px with a handle and the name, "Add menu item" as the last row. A new menu shows the save bar at once | PICTURE-LIVE; VERIFIED R7 |
| URL redirects | Reached from Menus. "Create URL redirect" primary; Import, Export secondary | VERIFIED R10 |
| Metaobjects | Definitions list, "Add definition". A definition opens its entries, "Add entry"; search by display name | VERIFIED [entries] [metaobject-def] |
| Definition of a type | Name (type made from it, editable before the first save); Fields with "Add field", drag handles, required mark, row opens for rules and description; Field options (Display name, Display thumbnail); Metaobject options (Storefronts API access, Publish entries as web pages) | VERIFIED [metaobject-def] |
| Entry | Fields in the definition's order, each a line: name left, what it holds right as a pill that opens its input, "Add" when empty, False / True side by side. "References" below. Narrow: the type with its menu, status, handle (PICTURE-LIVE for an existing one). Status drop-down Active / Draft, **new entries are Active**; Delete then Delete | VERIFIED [entries] |
| Field definitions | Settings > "Metafields and metaobjects"; list of record types, each opens its definitions, "Add definition". Form order: Name; Namespace and key; Select type with One value / List of values; Add description; Validation; Storefront API access; pinned | VERIFIED [metafield-def] |
| Field cards on records | Section "Metafields" at the end of the wide column, pinned definitions shown, link to all; inside it "Add definition" | VERIFIED [metafield-def] |
| Themes | Live theme first with picture, name, Live, last saved, "Edit theme" and "..."; then "Draft themes"; "Import theme" | VERIFIED R9 |
| Theme editor | R9: top bar left / centre / right; settings on the right from 1600 px. Own frame, no main navigation. The live theme says "Active" here, "Live" in the theme list (the word in the editor read on the help page by `store`, not by the lead) | VERIFIED R9 |
| Preferences | 5.3; order in R9. Only sections that have an effect here | VERIFIED R9 |
| Settings > General | Store contact details (Store name, Store address); Store defaults (currency, unit system, weight unit, Time zone); Order ID format (commerce: hidden) | VERIFIED [general] |
| Settings > Users | "Add users" opens a page: details, emails with "Add", secure sign-in, Roles with "Assign", permission summary, Save. An invitation lasts 7 days and shows as "Pending". Roles below it, with "Add role" | VERIFIED [users] [invite] (read by settings) |
| Settings > Languages | "Add language"; per row "..." with Publish, Unpublish, Change default, Remove language (unpublished only) | VERIFIED [languages] |
| Settings > Policies | "Written policies": Return, Privacy, Terms of service, Shipping, Legal notice, Contact information. Each opens a rich text editor; "Insert template"; Save publishes | VERIFIED [policies] |
| Settings > Domains | "Connect existing domain", a dialog for the name, "Next", then "Connect domain"; primary domain first, status per domain | VERIFIED [domain-connect] (read by settings); status words UNVERIFIED |
| Account; sign in and up; create store | `REQUIREMENT/` captures and PLAN/01 3.1 and 3.2. Outside the admin frame; no evidence that they changed in September | VERIFIED-CAPTURE |
| Partner | Captured 25 December 2026. Light frame, a 56 px bar over a 240 px rail. Rail: Home, then Sales, App distribution and Themes with their modules; at the foot, without a heading, Organization (with Users and Payouts under it) and Dev dashboard. A row shows what is under it while one of them is open. Pages stand in the middle, 950 px wide, Home 740 | VERIFIED-CAPTURE |
| Dev dashboard | Captured 25 December 2026. Always dark, whatever the reader chose; no top bar, a rounded 220 px panel at the left: Apps, Stores, Catalogs; at its foot the organization's settings, the way to the partner dashboard and the organization itself. With an app open the panel shows that app's screens. Lists are one table under a search field, without tabs | VERIFIED-CAPTURE |
| Organization | Captured 25 December 2026. The name is the title; Business entities (Entity, Status, Type) and Stores (Store, Status, Type) are tables in panels, each with its button beside the heading; adding and renaming happen in a dialog. In the settings frame | VERIFIED-CAPTURE |
| Superadmin | No reference. Follows 5.1 to 5.7 as its own admin | our own |

Words. Where our word and SC's differ and both are in this table, use SC's label for the control. The rail and headings keep
"Content types" and "Custom fields" where a decision already chose them (CONTENT-TYPES.md).

## 7. Settled questions

| # | Question | Decision |
|---|---|---|
| D1 | Menu items that lead to a deleted page or post | Kept and marked, not deleted. Known difference, put to the owner |
| D2 | Own saved views on all lists; folders in Files | Being built on `ui/api-lists` (migrations 0043, 0044), folders only as far as they can be verified. Shell (tabs) and pages (files) leave room and show the controls only when they work |
| D2b | Theme code editor, app embeds | Not in this round. No control is shown for them |
| D3 | Preferences sections without an effect behind them | Not shown |
| D4 | Card headings | Through the kit (`title` of Card, sections of DetailScreen), never by hand |
| D5 | Partner frame | Stays as captured |
| D6 | Leaving with unsaved text | SC keeps the person on the page and shakes the save bar (VERIFIED [save-bar]). Ours asks and lets them leave without saving. Ours stays: tested, and it offers more |
| D8 | A blog's two redirect boxes | SC ticks neither (VERIFIED, REFERENCE.md section 4). Ours stay ticked (db308ff4), so old links keep working |
| D9 | Status words | Entries: Active / Draft, new ones start Active in the form for a person who may publish; API, import and duplicate keep their default. Pages and posts: Visible / Hidden |
| D7 | Marks of recognition | Colours, icons, logo, art and texts are ours. A detail that serves only as the reference's recognisable mark is not imitated |

[cl-new-look]: https://changelog.shopify.com/posts/see-the-shopify-admin-s-new-look
[blog-new-look]: https://www.shopify.com/blog/admin-new-look
[new-look-dev]: https://shopify.dev/docs/apps/build/app-home/polaris2
[rc1]: https://shopify.dev/changelog/posts/what-s-new-in-polaris-2-0-0-rc-1
[layout]: https://shopify.dev/docs/apps/design/layout
[title-bar]: https://shopify.dev/docs/api/app-home/v2.1-rc/app-bridge-web-components/title-bar
[page]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components/layout-and-structure/page
[table]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components/layout-and-structure/table
[button]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components/actions/button
[badge]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components/feedback-and-status-indicators/badge
[banner]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components/feedback-and-status-indicators/banner
[empty-state]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components/feedback-and-status-indicators/empty-state
[modal]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components/overlays/modal
[index]: https://shopify.dev/docs/api/app-home/v2.1-rc/patterns/templates/resource-index
[details]: https://shopify.dev/docs/api/app-home/v2.1-rc/patterns/templates/details
[settings-tpl]: https://shopify.dev/docs/api/app-home/v2.1-rc/patterns/templates/settings
[save-bar]: https://shopify.dev/docs/api/app-home/v2.1-rc/apis/user-interface-and-interactions/save-bar-api
[toast]: https://shopify.dev/docs/api/app-home/v2.1-rc/apis/user-interface-and-interactions/toast-api
[admin-overview]: https://help.shopify.com/en/manual/shopify-admin/shopify-admin-overview
[cl-views]: https://changelog.shopify.com/posts/search-filter-and-saved-views-for-orders-products-and-more
[list-views]: https://help.shopify.com/en/manual/shopify-admin/productivity-tools/searching-filtering-views
[general]: https://help.shopify.com/en/manual/intro-to-shopify/initial-setup/setup-business-settings
[users]: https://help.shopify.com/en/manual/your-account/users
[invite]: https://help.shopify.com/en/manual/your-account/users/invite-users
[domain-connect]: https://help.shopify.com/en/manual/domains/add-a-domain/connecting-domains/connect-domain-manual
[languages]: https://help.shopify.com/en/manual/markets/languages/manage-languages
[policies]: https://help.shopify.com/en/manual/checkout-settings/refund-privacy-tos
[metafield-def]: https://help.shopify.com/en/manual/custom-data/metafields/metafield-definitions/creating-custom-metafield-definitions
[metaobject-def]: https://help.shopify.com/en/manual/custom-data/metaobjects/building-a-metaobject
[entries]: https://help.shopify.com/en/manual/custom-data/metaobjects/creating-entries
[components]: https://shopify.dev/docs/api/app-home/v2.1-rc/web-components
