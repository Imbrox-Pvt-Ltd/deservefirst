# QA round two: public site and launch

Commit under test: tag `cms-base-1` (ee30f195). Lane: API 6122, database `deservefirst_qa2_storefront`.
The launch rehearsal used a clean clone, a database of its own and production mode.

Acceptance rows (X, BO, FS, TH; 42 in all): **PASS 35, FAIL 1, NOT TESTED 6**.
Findings: **B 0, S 7, L 14**.

FAIL: FS-8 (a blog with no description set has no meta description).
NOT TESTED: X-2 (only anonymous and other-store callers were tried, not limited roles), X-3, X-4 (only the theme, access and post controls were reloaded), X-6 (Postgres), BO-8 (enabling `catalog` worked, but the request used to prove the route was a bad one), TH-9.

## S: should be fixed

Line numbers are not given where the file was not traced to the exact line. "Likely" marks a guess at the cause.

**S1. Public dates use the server's time zone, not the store's.**
Set a store to Asia/Tokyo and open a post published 2026-12-20T16:42Z. It says December 20; in Tokyo it was December 21. Waiting 76 s changes nothing. Starting the API with `TZ=Asia/Tokyo` changes it to 21. Both themes. Likely: the `date` filter in `apps/api/src/storefront/engine/` gets no zone.

**S2. Search in French does not find French text.**
Translate a post to French, then search its French title or body at `/fr-fr/search`: no result. Its English title finds it. Both stores. Likely: `apps/api/src/storefront/infrastructure/sql-storefront-data.ts`.

**S3. A scheduled post reaches the lists up to about a minute late.**
Visit home, the blog and search just before the time. The post's own page, the feed and the sitemap were right after 0.4 s; home, blog, French pages and search after 40.5 s, on both stores. Scheduled pages: 10.5 s and 54.5 s. Likely: the page cache keeps its 60 s without knowing the next publishing time.

**S4. Folio: a very long tag makes the page scroll sideways.**
A 200-letter tag without spaces: the page is 1404 px too wide on a 390 px screen and 766 px too wide at 1280, three engines, on blog, tag and post pages. In the same picture an 80-letter German word makes a chip 583 px wide, which also passes the edge at 390. A 45-letter tag fits. The starter theme wraps it. Likely: tag chips in the Folio `theme.css`. `folio-long-tag-390.jpg`

**S5. Starter theme at 390 px: the search button reads "Sear / ch".**
Search page and 404 page. `starter-search-390.jpg`

**S6. Public pages show placeholder addresses.**
Open an address with no store, or a suspended store. The page links to `https://deservefirst.example`, `/start` and `support@deservefirst.example`, which cannot work. Seen in development and in production mode after following LAUNCH.md, which does not say they must be changed. `packages/config/src/branding.ts`, `storefront/application/platform-page.ts`.

**S7. A deleted page keeps its address.**
Delete a page and make it again with the same title: the new one gets `-2` and the old address is 404. Posts do not do this.

## L: later

1. Starter at 390 px: an ordinary five-column table breaks inside words ("Quan / tity"). Folio scrolls it. `starter-table-390.jpg`
2. A malformed address (`/%E0%A4%A`) shows raw JSON with a framework code.
3. An address over about 16 KB shows raw JSON (431). 414 and 413 are one line of plain text, without the theme.
4. 404 titles: only the store name under `/pages`, `/blogs`, `/policies` in Folio, and everywhere in the starter.
5. Starter: tag pages have the same title as their blog, and the French search title says "Search:".
6. `?page=999` answers 200 and names itself canonical.
7. Titles in Japanese, Russian or Hindi get the addresses `post`, `post-2`, `post-3`.
8. `figure` and `figcaption` are removed on save; the caption becomes loose text.
9. Right-to-left text: Folio's "Newer post" title sits away from its label on desktop; the starter aligns such list titles left.
10. The starter footer has no language switcher or policy links, and its forms do not move focus to the message.
11. A blog without a description has no meta description (FS-8).
12. Pictures inside a post body have no width and height.
13. Two themes called Folio give "Publish Folio? ... Folio will move to your draft themes". Nothing tells them apart.
14. LAUNCH.md, two gaps. Step 9 says the address is `<handle>`, and step 10 uses `my-blog`; naming the store "My Blog" gave `my-blog-54b6`, so the copied `curl` finds nothing. After the restore test, step 10 removes the folder but leaves `blog_restore`, a full copy of the data.

## Seen once, not counted

- The theme editor's first preview after loading 2,000 posts answered 503, "sections/featured-posts.liquid took too long to render". The machine was busy. 6 more editor openings and 52 direct requests were all 200, slowest 609 ms.
- With 90 tags, Folio's blog page starts with a wall of tag chips.

## What held

- **Pages**: 240 captures (20 addresses, 2 themes, 3 engines, 1280 and 390 px, English and French): right status, one h1, no sideways scroll, no broken picture. Screenshots were looked at. Folio looks finished; the starter looks plain and has the defects above.
- **Forms**: errors keep the typed text, moderation, 429, honeypot, HTML shown as text, in three engines and both languages. A forged left-most `X-Forwarded-For` does not escape the comment limit.
- **Freshness**: over 700 checks after writes, in plain, gzip and br, were right on the next visit, apart from S3.
- **Privacy**: crawls of 163 and 158 addresses, and requests across stores, showed no hidden, future or other-store content and no staff email.
- **Accessibility**: axe found nothing in either theme at 1280, 390 and 320 px. Keyboard, focus, 200% zoom and reduced motion held.
- **Editor**: a change shows in the preview, is not public before Save, and is public after. Undo, redo, mobile preview, publish and delete confirmations work. A second tab gets a conflict and overwrites nothing.
- **`pnpm check`** passes.

## Round-one findings

Proved fixed: SF-1 to SF-8, SF-10 to SF-22, SF-24, SF-25, SF-26.
Partly: SF-23 (right-to-left lists are right in Folio, not in the starter; the space after a table is right in both).
Not proved: SF-9 (comment forms appearing after an upgrade). UPGRADE.md covers it now, but I did not upgrade a store with old blogs.

Upgrade: no database of the old release was available. I built one from migrations 0001 and 0002, added stores, and followed UPGRADE.md. `db:sync` refused and named the recovery; the recovery worked; the module list then equalled a new install. This is weaker than a real old database.

## LAUNCH.md rehearsal

Clean clone, install, build, settings, migrate, doctor, test email, operator, closing sign-up, first post with a picture, opening the store, password email, backup, restore into a copy, update, going back without a migration, and going back after one (using a migration added for the test): all worked as written. `doctor` named the pending migration and the database newer than the code.

Different from the guide:
- macOS, not Linux. Folders under a scratch path, so `chown`, the `blog` user and `sudo` were not used.
- nginx was not installed. `scripts/proxy.mjs` copies its names, headers and limits; the nginx file itself was never loaded.
- A local certificate authority instead of certbot. A fake mail server with STARTTLS and a password.
- Programs started by hand, not by systemd.
- `DF_RENDER_THREADS=2`, to spare the shared database.
- Releases 1 and 2 were the same commit.

## Speed with 2,003 posts

Production mode, over HTTP on the machine itself, load average 11 to 17, measured after two restarts.

| Page | Cold | Warm median | Gzip |
|---|---|---|---|
| Home (first request after a start) | 114-134 ms | 1.1 ms | 2.3 KB |
| Blog, first page | 52-53 ms | 0.5-0.6 ms | 3.9 KB |
| Blog, page 200 | 34-43 ms | 0.5-1.1 ms | 3.9 KB |
| Tag | 39-57 ms | 0.4-0.6 ms | 3.7 KB |
| Search | 18-42 ms | 0.4-0.5 ms | 1.3-2.2 KB |
| Feed (not cached) | 13-20 ms | 6.5-8.5 ms | 34.8 KB |
| Post sitemap (not cached) | 20-22 ms | 13-18 ms | 21.4 KB |

400 different posts, 8 at a time: 44 and 55 a second, median 145 and 135 ms, none failed.
Whole page in a browser: home 8 requests, 18-22 KB; blog 10, 24 KB; post 4, 12-15 KB. The test pictures are simple drawings, so photographs will weigh more. `width=` really resizes (1600 px, 21.5 KB; 200 px, 1.9 KB).

## Not tested

The six rows above; nginx, systemd, certbot and a reboot; reaching the ports from another machine; a blog on its own domain; a real old-release database; real email delivery; screen readers; real phones; two-step sign-in; videos.

## Scripts

`scripts/` holds what was used, as it was used. They need `Q` (a scratch folder), `PLAYWRIGHT_MODULES`, and the seeded stores; `sf.mjs` also needs `FORBIDDEN_NAMES`. The `l*`, `th*`, `tabs` and `slow2` scripts carry the handle of the rehearsal store.
