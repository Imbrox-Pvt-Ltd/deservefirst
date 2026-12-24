# QA2 superadmin: module control, people and access

Commit tested: `cms-base-1` (ee30f195), MariaDB, production settings and build, real Chrome and HTTP.
Scripts are in `scripts/` (they expect the work folder named in `lib.mjs` and `env.sh`), pictures in `evidence/`.

## Verdicts

| Checks | Verdict |
|---|---|
| RA-1 to RA-12 | PASS |
| SU-1 to SU-8 | PASS |
| SS-1 to SS-6 | PASS (126 stores with one creation time: every store once) |
| MD-1 to MD-10 | PASS (MD-6 name search and type filter over HTTP, sorting in the browser) |
| X-1, X-4, X-5, X-7 | PASS (`pnpm check` exit 0) |
| X-2 | FAIL, F2 |
| X-3 | FAIL, F8 |
| X-6 | BLOCKED: no Postgres installation was available to this lane |

40 PASS, 2 FAIL, 1 BLOCKED (43 checks). MD-11 (L) was not run.

## Findings

**F1 (B). Signing in can end in an endless redirect.** Sign in, then press Back: 4 of 4 people (owner, blog author,
content editor, operator) got about 120 requests to `/lookup?rid=...`, then "Too many requests in a short time". It also
happens on a plain sign-in, with no Back: about 3 of 10 in one run, 1 of 24 in a later one, always people who land on the
store list. Expected: a finished sign-in goes to the store or the store list. Cause, read in the code: `urlForStep` answers
`/lookup` for every step that is not a sign-up step, also for `store-select` and `complete`, and `/lookup` redirects to it.
`apps/web/lib/auth-flow.ts`, `apps/web/app/lookup/page.tsx`. Scripts: `loop.mjs`, `back.mjs`.

**F2 (B). Any member of staff can put a store in their employer's organization.** As a content editor, `POST /stores` is
refused (403, `stores.create`). Then open `/partners`, create a partner account, and use "Create development store" (or
`POST /stores` with that `partnerId`). The store is made in the employer's organization, and the content editor is its
Store administrator, may invite people into it, and appears so in the owner's Users screen. Seen with a blog author over
HTTP and a content editor in the browser. Expected: the partner's own organization, or a refusal. `POST /stores` in
`apps/api/src/main.ts` skips the permission for a partner and then takes `context.organizationId`. Script: `devstore.mjs`.

**F3 (S). The password rule on screen is wrong.** Sign-up and password reset say "at least 8 characters"; the server
refuses fewer than 12. The invitation page says 12. `MIN_PASSWORD` in `SignupStep.tsx` and `ResetPassword.tsx`
(`apps/web/components/auth`) against `apps/api/src/auth/domain/credentials.ts`. Script: `pwt.mjs`.

**F4 (S). Staff of one store can read about all the others.** `GET /auth/organization` checks no permission. A blog
author and a one-store administrator get every store's name, handle and status, the legal entities and the head count; the
Organization screen shows it to the administrator. `apps/api/src/main.ts`, `organization.read` exists and is not asked for.

**F5 (S). "Blog author cannot publish" is only half true.** Publishing and hiding are refused, but the same person can
rewrite the text of a live post, public at once, and delete live posts and pages. Needs the owner's decision.

**F6 (S). No ready-made administrator for one store.** Users offers Blog author, Content editor and Organization owner. To
hand over one store, an owner must build a role by hand. `READY_MADE_ROLES` in `apps/api/src/auth/domain/store-access.ts`.

**F7 (S). Placeholder addresses reach merchants.** With `DF_STOREFRONT_HOST` set, Settings and Domains still show
`{handle}.stores.deservefirst.example` as the store's address, and the suspended page says to write to
`support@deservefirst.example`. Neither setting is named in UPGRADE.md or LAUNCH.md. `packages/config/src/branding.ts`.

**F8 (S). Partner screens are partly English in French.** "You do not work at a partner yet", "Create a partner account",
"Create", "Nothing here yet", "Where to go next", "Your seat here: owner.", "People", "API access", "Keep typing".
`apps/web/app/partners`.

**F9 (S). The post editor's Delete button is cut off on a phone.** At 390 px it ends at 407 px in English and 455 px in
French, and the page does not scroll sideways. The page editor is fine.

**F10 (S). An invitation whose email bounced is shown as "Withdrawn".** No reason is given, and the inviter was told it was
sent. Seen with two addresses.

Later (L):
- React error 418 in the console on every load of `/platform/stores`.
- "invited" is not translated in the operator's Users list, and those people have a Reactivate button that changes nothing.
- An operator's store page shows no owner once the owner was removed and invited back.
- Deleting a post's cover says places "will stop showing" it; the page keeps an image address that answers 404.
- Adding partner staff asks for a user ID, which no screen shows.
- `password1234` is accepted. A reason of 5,000 characters is accepted.
- "Create your first store" for people who have stores; "Start your free trial" where no trial exists.
- French uses both "courriel" and "adresse e-mail". "Autumn '26" and "DeserveFirst platform" stay English.
- Change access and Remove buttons do not name the person for a screen reader.
- Signed-out calls to store routes answer 400, not 401. Refusals over HTTP still name module ids.
- The list of failed emails has no screen, only an address.

## First round, tried again

All 16 are fixed: B1, S1 to S7, L1 to L8. S1: 30 rounds of simultaneous changes, none inconsistent. S4: with the decision
row removed by hand, both screens say undecided. L3: fixed on screen only.

## What held

- 289 API operations tried as each person; records of another store: 403 or 404, or untouched.
- Giving and removing a module on a store's page gives the same result as the module screen.
- Invited-only sign-up, also for a sign-up already begun; invitations still work.
- Two owners removing each other, and two operators suspending each other, at the same moment: one is always left.
- Removal and suspension end sessions at once. A one-store administrator cannot reach the other store's staff.
- Two stores in two tabs: a save, a settings change and a list in the older tab are refused with an explanation, nothing is
  written to the wrong store, and the typed text survives. The former session cookie name opens nothing.
- Partner screens say a module is off, in both languages; a stranger gets 403 on nine partner calls.
- Account name (emoji, Hebrew) and language are kept and follow to another browser.

## Installation

- **Fresh**: UPGRADE.md followed as written. 16 migrations, `operator:create`, publishing-only state correct.
- **Upgrade from 23a542d**: schema, seed, two accounts, stores and posts were made with the old code. Marks, `migrate` (14
  applied, 16 recorded), files, `theme:upgrade-starter`, `theme:default`, `owners:grant` and the crossing query all did
  what the guide says. Old passwords work, old posts are served. Columns and indexes equal a fresh installation. Without
  the marks it stops as described. The new `db:sync` refuses. After an earlier `db:sync` the same commands repair it.

## Not tested

Postgres; MySQL itself (MariaDB 11.7 only); a screen reader; a slow network; a real mail provider; HTTPS behind a proxy;
several API processes; partner access after a merchant grants it; two-step sign-in; Safari and Firefox. Every screen was
opened at both widths in both languages by all five people. Contact sheets were looked at for the owner (three of four
combinations, French desktop for the first 16 screens), the blog author (French desktop), the one-store administrator (two)
and the operator (all). The other combinations, and the content editor's, were checked by script for overflow and errors only.
