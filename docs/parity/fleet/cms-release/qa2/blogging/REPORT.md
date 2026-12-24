# QA round two: a merchant's first month of running a blog, in the admin

Build: `cms-base-1` (ee30f195). Database `deservefirst_qa2_blogging` (MariaDB), API 6121, admin 6221 (production build).
Browsers: Chromium, Firefox 146 (some checks also 150) and WebKit 26.0, all Playwright builds, not the retail browsers.
WebKit ran behind a local HTTPS front, because it does not keep the secure session cookie on http://localhost.

## Counts against ACCEPTANCE.md

| Area | PASS | FAIL | Not or only partly tested |
|---|---|---|---|
| ED | 17 | 1 (ED-9) | 3 (6 revert, 12, 14) |
| BA | 12 | 0 | 5 (5 feed and sitemap, 9, 12 tags, 13, 17) |
| CM | 10 | 0 | 7 (5, 10, 11, 13, 14, 15, 17) |
| NV | 19 | 1 (NV-10) | 6 (7 API, 19 Reply-To, 20, 21 limit, 22 queued email, 26 read-only seat) |
| MD | 7 | 0 | 4 (1 GIF and WEBP, 6, 7 bulk, 9) |
| TH | 8 | 0 | 6 (3 draft delete, 6, 7 paging, 8, 9, 13) |
| X | 4 | 0 | 3 (1 and 2 sampled, 6) |
| Total | 77 | 2 | 34 |

NV-17 and CM-9 count as PASS under their recorded differences. There are no separate PG rows; pages are ED-19.

Findings: B 0, S 10, L 21.

## The three old blockers

| Finding | Result | How it was proved |
|---|---|---|
| QB-B1 login email shown as author | Fixed | Home, blog list, feed and post show "Maya Okafor". The login address is on none of them. The only address found is the menu link I made to the contact address |
| QB-B2 bold then space | Fixed | Bold, italic and underline, by key and by button, in Chromium and Firefox: `plain<strong> word</strong> end`. Not repeated in WebKit |
| QB-B3 raw entities | Fixed | A post with `&`, `<`, quotes and double spaces reads correctly in the blog list, meta description and feed, and in the home preview |

## The old S findings

- Fixed: S1 (checked with a Content editor in an Asia/Tokyo store: dialog names the store zone, 09:00 stored as 00:00Z), S2, S4, S5, S6, S7, S8, S9, S10, S11 (25 screens), S13, S14, S16, S17, S18, S19, S21, S22, S23.
- **Not fixed: S3**, see QB2-S3.
- S12: fixed in the menu editor. The same fault is now in the post header, see L1.
- S15: recorded as an accepted difference (CMS-081).
- S20: organisation, languages and time zones work. Notifications is still for developers only, see L15.

## S: should fix

Each was reproduced twice unless a line says otherwise.

**QB2-S1 Browser Back loses the whole post, silently.** Fix this first.
Steps: Blog posts, Add blog post, type a title and text, press Back. Expected: the leave dialog. Actual in WebKit 26.0 and Firefox 146: the list opens, no dialog, and Forward shows an empty editor. Chromium and Firefox 150 warn.
Firefox 146 has no `window.navigation`, and `UnsavedGuard.tsx` returns early without it. WebKit does have it and still loses the text; I did not find that cause.
ACCEPTANCE rates ED-9 as S, so I did too, but this loses real work. Script `bk.mjs`. File `apps/web/components/platform/UnsavedGuard.tsx`.

**QB2-S2 Renaming the first blog empties the home page.**
Steps: Manage blogs, News, change the handle to `journal`, save. The home page says "The first post is on its way" although posts are live. Changing it back restores them; `journal2` empties it again. Nothing warns.
Folio falls back to a blog called `news` when the section has no blog chosen, and the shipped template chooses none. `shots/home-empty-after-blog-rename.png`. File `tools/platform-cli/blog-theme/sections/featured-posts.liquid`.

**QB2-S3 A quick theme change is lost (old QB-S3).**
Type in a section setting and click Pages in the rail within 300 ms: the change is gone, with no warning. Lost at 50, 150 and 300 ms, kept at 800. Script `y1.mjs`. Theme editor.

**QB2-S4 A post body cannot really be translated.**
With French on, Body and Excerpt are translated in a one-line text box, and the source is shown as raw HTML. No paragraphs or formatting are possible. File `apps/web/components/TranslationsEditorPanel.tsx`.

**QB2-S5 With a second language on, editors scroll into an empty screen.**
Post and menu editors scroll the whole window past the content and the top bar goes out of view: 2190 px extra on a post and 958 on a menu at 1280 wide, also at 390. Likely cause: visually hidden labels in the translation fields with no positioned parent. `shots/post-editor-scrolled-blank.png`.

**QB2-S6 The public site shows UTC dates.**
Store in Asia/Tokyo. A post published on 24 December at 01:50 shows "December 23, 2026". Same for comments. Files `tools/platform-cli/blog-theme/snippets/date.liquid`, storefront Liquid engine.

**QB2-S7 A Blog author can change the live site.**
The role says "Cannot publish". The person could write a policy that was public at once (two policies), edit a live post, and delete a live post (404 afterwards; edit and delete done once each). Publishing a post, comments, messages, themes and redirects were refused as they should be. Policies, and changes to live posts, need only `content.manage`. If this is intended, the role text must say so. Script `i6.mjs`.

**QB2-S8 Settings show an address that does not work.**
Settings and Domains show `{handle}.stores.deservefirst.example` and say it always works, whatever `DF_STOREFRONT_HOST` is. Release must set the brand domain or read the real host. Files `apps/web/app/store/[handle]/settings/[[...section]]/page.tsx`, `packages/config/src/branding.ts`.

**QB2-S9 Policies lose their paragraphs.**
The field accepts "Plain text or simple HTML". Plain text is output with bare line breaks, so visitors see one block. Policy rendering.

**QB2-S10 Uploaded videos cannot be used.**
Files accepts video up to 1 GB, but the Video dialog takes only YouTube and Vimeo, the picture picker hides mp4, and `<video>` is removed from HTML. Allow it, or say so in Files.

## L: later

Most of these were seen once.

1. French at 390 px: the post's Delete button ends at 455 to 466 px, reachable only by scrolling sideways. In English it ends at 389 to 407. `shots/post-390-french-header.png`.
2. An invited person reads "Choose a password and you are in", then lands on Log in. Twice.
3. After saving a new post, keyboard focus drops to the page body.
4. Bold off, Enter, then insert a link: the link is bold. Twice.
5. YouTube on Folio has the default inset border, is 560 px wide and is not 16:9 on a phone.
6. Heading 6 then Enter gives another Heading 6. A numbered Word item after bullets joins the bullets.
7. Firefox saves an extra empty paragraph at the end of a post.
8. Text pasted over 255 characters into a title is cut without a word. The API refuses it properly.
9. A `javascript:` menu link only disables Add and gives no reason.
10. Deleting a page leaves its menu item marked "Deleted" (NV-10 FAIL). Visitors see no dead link.
11. Alt text added to a file later does not reach posts that already use it.
12. The store time zone starts as UTC, whatever the browser says.
13. "Add a custom domain" is ticked while DNS is still unverified.
14. Without `DF_DOMAIN_IPV4`, Domains tells merchants to point at 203.0.113.10, a documentation address. `.env.example` does not mention the setting.
15. Settings, Notifications holds only webhooks, with names like `auth.user.created`.
16. `/signup` is titled "Log in" and says "Contact your store owner".
17. "Create your first store" is an unbranded card with no sign out.
18. Two themes can both be called Folio, so the publish dialog is unclear.
19. Colour swatches are announced as hex codes.
20. Phone lists put Visibility off to the right, and four filters come before the first row.
21. Files has no video thumbnail, and its empty state speaks of products.

## What looks unfinished to a paying customer

The first-store card, the sign-up page, Notifications, the raw HTML in translations, the blank area under the editors, and the `.example` address.

## What held

- Text survived typing before ready, offline, expired session, slow save, reload, tab close and two-tab conflict in all three engines. API stopped was tested in Chromium. A 6 MB post is refused and kept.
- Keyboard only, Chromium: sign in, write, format, link, tag, publish, reopen, delete dialog. Escape returns focus.
- Another merchant's session got 404 for this store's posts, blogs, menus, comments and messages. The owner control got 200.
- Blog author got 403 for messages, export, redirects, themes and comments.
- Limits: title 255, 250 tags, tag 255. Live theme cannot be deleted. 67 redirects page past 50, and 55 were bulk deleted.
- Scheduling, private store, comments, subscribers export, files and theme publishing worked.
- `pnpm check` passes on this build, before this report was added.

## Not tested

- The "not or only partly tested" rows above; Postgres; retail Safari; screen readers; real phones.
- Real DNS, certificates and SMTP.
- Over-long text in Firefox (the test tool drops its paste data). Keyboard journey in Firefox and WebKit.
- French for sign-up, onboarding and error emails.
- Content types on the storefront: a known gap, not counted.

Scripts were written for this machine: they hold local paths and test accounts only.
