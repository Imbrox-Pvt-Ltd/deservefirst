# Upgrading to the CMS release

Back up the database first: MySQL does not roll schema changes back. Stop the
running API. Then, from the repository root, where every command here is run:

```
pnpm install         # this release has a new dependency
pnpm build
export DATABASE_URL=mysql://user:password@host:3306/name
```

Start the API again after `migrate`, with the settings listed further down.
`P` stands for `node tools/platform-cli/bin/platform.mjs`.

**The API and the admin are one release.** Build both, and restart both. A new
admin in front of an old API opens, but its Home stays empty and parts of the
lists are missing.

**From the first release of 25 December 2026** to this version the
schema changes are 0045 to 0054: stop the API, `pnpm install`, `pnpm build`, `P migrate`, and
start both. Admin addresses that moved lead on to their new place.

## A database restored from a dump: look at its collation first

A dump keeps the collation of each table, and a new database has the one its
server prefers. When they differ, `migrate` stops inside 0011 with "Illegal mix
of collations" and leaves that file half done. Ask before migrating:

```sql
SELECT DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA
 WHERE SCHEMA_NAME = DATABASE();
SELECT TABLE_COLLATION, COUNT(*) FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' GROUP BY TABLE_COLLATION;
```

The second answer must be one line, and the same collation as the first. If only
the first differs, give the database the collation of its tables, then migrate:

```sql
ALTER DATABASE `name` CHARACTER SET utf8mb4 COLLATE <the collation of the tables>;
```

It changes what new tables get, not what is stored. If `migrate` has already
stopped inside 0011, run `DROP TABLE storefront_access;` as well (it is new and
empty) and migrate again. To move to another server,
create the database there with that same line before you restore. If the second
answer has several lines, stop: put back the backup and restore it into a
database made with the collation of its oldest tables.

## A database made by `db:sync`

It already has everything in 0001 and 0002. Record those two, then migrate:

```
P migrate:mark 0001
P migrate:mark 0002
P migrate            # applies 0003 to 0054; some numbers in between do not exist
P migrate:status     # forty-nine applied, none changed or missing
```

Without the two marks, `migrate` stops at 0001 with "Duplicate key name" and
changes nothing that matters: add the marks and run it again.

**Nobody loses a feature.** 0003 records every module as public when the
database already has stores, and a module that was switched off stays off.

**A code from an authenticator app opens one session.** 0038 adds the column that
remembers the last one used. Nobody sets two-step up again. Whoever turns it on
signs in with the next code, not with the one they just typed.

**Wrong authenticator codes count for the account.** 0041 adds two columns to
`users` for it, empty for everybody. From the fifth wrong code on there is a
wait after each, one minute at first and at most four hours, and the person gets
an email. A recovery code works during the wait, and a new password ends it.

**A partner organization keeps what its form asks.** 0042 adds twelve columns to
`partners` for its focus, address and contact, and one for when its maker agreed.
They are empty for every organization there is, which goes on as before. Only an
owner of the organization sees them, in its settings.

**Saved views and folders start empty.** 0043 adds a table for the views people
save of their lists. 0044 adds one for the folders of the file library, and a
column to `files` that says which folder a file is in. Every file stays at the top
of the library, and no address changes.

**Posts and pages come in the order they were changed.** What was changed last is
first, until somebody chooses another order. 0045 adds an index to `blog_posts`
and one to `pages` for it.

**Settings has more pages.** 0046 adds a store's brand, its own fields and indexes
for the activity log. 0047 adds an organization's sign-in rule and its network
policies; none is on until somebody saves one, and a policy needs
`TRUSTED_PROXIES`. 0048 adds the store's own email texts, who else gets its
emails, and the confirmed store address: until that address is confirmed, the
emails sent there only say that a message is waiting and link to it. The visitor's
words, name and address are no longer in them, so tell stores to confirm the
address under Settings, Notifications. The same holds for the owner and staff
whose own account is not confirmed. Every message is under Messages as before.
At most ten of these emails go out in a burst, then one every six minutes, for
each store and for each address; a notice once an hour stands for the rest. 0049 adds the consent banner and
custom pixels, both off.

**Changing two-step sign-in asks for a code as well as the password.** So do new
recovery codes. Somebody who is still logged in and has neither the phone nor a
recovery code can no longer turn it off with the password alone: tell people
before the upgrade, while it still works. 0054 adds which organizations have
logged a session out. "Log out of all devices" now also counts for a session that
is in another company's store at that moment.

**Partners can work in a client's store again.** 0051 adds who confirmed an
access. One given before it opens nothing until the store approves it again, in
Settings > Users. Nobody can approve a partner they work for themselves: somebody
else in the store has to. Every access now opens the store's admin (`store.read`),
also one that was approved without it: nothing has to be done for that. 0053 adds which partners changed a custom pixel, so
that the store is told of them when it ends an access; for pixels made before it,
nobody is named.

**An app needs the platform's approval outside its developer's own stores.** A
scope marked as restricted (`read_customer_contact`) that nobody approved can only
be installed on a store the app's partner made. A store that has such an app
already keeps it as it is. This lists them, to approve under Platform > Apps or to
speak to the store about:

```sql
SELECT s.handle AS store, a.name AS app, a.status, a.distribution, p.name AS partner, i.installed_at
  FROM app_installations i
  JOIN apps a ON a.id = i.app_id
  JOIN partners p ON p.id = a.partner_id
  JOIN stores s ON s.id = i.store_id
 WHERE i.status IN ('installed', 'paused') AND i.deleted_at IS NULL
   AND JSON_CONTAINS(i.granted_scopes, '"read_customer_contact"')
   AND NOT EXISTS (SELECT 1 FROM app_scope_approvals d
                    WHERE d.app_id = a.id AND d.scope = 'read_customer_contact'
                      AND d.status = 'approved' AND d.deleted_at IS NULL)
   AND NOT EXISTS (SELECT 1 FROM partner_store_links l
                    WHERE l.partner_id = a.partner_id AND l.store_id = i.store_id AND l.deleted_at IS NULL
                      AND (l.created_by_partner = 1 OR l.transferred_at IS NOT NULL)
                      AND s.organization_id = p.organization_id);
```

**Partners can submit leads, and an app has a history.** 0050 adds a table for
each. Leads start empty. An app's history starts with what its installations and
released versions still say, and grows from there. An operator who may manage
people may also answer leads (`platform.leads.manage`); add the right to any
other operator role that should.

**Deleted pages give their address back.** 0031 does it for the ones already
deleted, so a new page may take the address an old one had.

Do not use `db:sync` for this upgrade: it cannot record release states, and
commerce with no recorded state is off for every store. It stops before changing
anything on a database that has stores and none recorded, and prints the
commands above.

**If an earlier copy of `db:sync` has already run on it**, modules went off for
every store and `migrate` stopped at 0003 with "Duplicate column name". The
commands above now finish it: run all of them. Every module nobody has decided
about since is public again, and one an operator switched off stays off.

### Then, once

- **Files.** Content now needs the file library, and the switches enforce it. A
  store that turned files off earlier keeps its pages and posts but cannot
  choose images. Find such stores and turn files on:
  ```
  SELECT store_id FROM store_module_states WHERE module_id = 'files' AND enabled = 0;
  P module:enable files --store=<handle>
  ```
- **Photographs and films.** Until now a photograph was public with everything the
  phone wrote into it, the place included. From the first start on, no address
  gives that away, for old files too, and nobody has to do anything. In the
  background the stored files are cleaned as well: up to 15 seconds a minute for
  each store, and at once for a file somebody asks for. That is about 24 minutes
  for 10,000 photographs in one store, by estimate. Each file changed
  gets a new address, so afterwards **purge `/files` once at your CDN**: copies it
  took earlier still hold the place. Not cleaned: WebM films, PDF and MP3 files,
  and captions inside a film. Do not upload one of those if it says where you
  live. 0040 adds the column that says which files are done. A file with a part
  that cannot be read stays as it is and stays public; it may still hold the
  place. The log counts them, the file's page in the admin says so, and this
  lists them:
  ```
  SELECT store_id, id, name FROM files WHERE cleaned = 2 AND deleted_at IS NULL;
  ```
  A disk or storage that fails is something else: such a file answers 503 until it
  can be cleaned, is tried again every hour, and is never marked as done. These
  wait, and the log says why:
  ```
  SELECT store_id, id, name FROM files WHERE cleaned < 0 AND deleted_at IS NULL;
  ```
- **Installed starter and Folio themes.** The command covers both. Folio copies
  gain the new password page, header and footer, and a "Custom field" block for
  posts and pages. Older starter copies print titles and search terms
  unescaped. A store serves its own copy, so new code alone does not fix it. Do
  this after `migrate`, with the new code in place, also where an earlier copy of
  this release already runs: long tags, tables and the search button on a phone,
  and the titles of missing pages, are mended in the theme's own files.
  ```
  P theme:upgrade-starter            # reports, changes nothing
  P theme:upgrade-starter --write    # [--store=<id>] for one store
  ```
  It also turns the copy into a plain blog theme: dates, pictures, tags, pages
  and a menu, in place of the old development page. A file somebody edited is
  left alone, and each line to change is listed. An edited translation keeps its
  words and gains the missing ones.

  Until it is run, an older starter copy shows an empty Cart link even where
  selling is off. An unedited Folio home page loses its email sign-up, because
  nothing sends posts by email. A merchant can add the section back, and its
  words now say what it does: the address is kept under Messages, Subscribers.

  **Comments become visible.** The older copies had no comment form. After the
  update, every blog whose comments are open or moderated shows one. The report
  names those blogs under COMMENTS before anything is written. The command
  changes no blog's setting: to keep the form off, set that blog's comments to
  Disabled first, under Content, Blog posts, Manage blogs.
- **Themes that print the reader's address.** A page of an uploaded theme that
  prints `request.url` or `request.query_string` is drawn anew at each visit,
  because its text belongs to one reader. Nothing has to be done; a theme that
  prints them on every page is slower.
- **Pages kept from before the update.** The API keeps finished pages in its own
  memory, so stopping it, as above, removes them all. A shared cache in front of
  it may hold an old page for one more minute. Clear it if it has a button for
  that, or wait: an old page can carry `noindex`, or its first reader's address.
- **Stores with no theme.** A store made through the API before this release may
  never have had one, and its site answers 404, "Store not available". Give those
  stores the theme a new store opens with:
  ```
  P theme:default            # lists them, changes nothing
  P theme:default --write    # [--store=<handle>] for one
  ```
  A store that has any theme, live or not, is left alone. Run it on the machine
  that holds the theme files, with the API's own `DF_THEME_ROOT` if it is set.
- **Redirects.** 0037 brings every saved address to one spelling, so `/%61bout`
  and an address in another script, encoded or half encoded, still work. It
  needs the built API, as `migrate` always does, and says how many it changed.
  Where two redirects turn out to be the same address, the one that answered
  before stays and the other is deleted. Do not record 0037 with `migrate:mark`:
  its work would be skipped.
- **Names of entries.** On MariaDB, 0023 wrote an emoji in the name of an entry as
  "?". 0039 gives those entries the name they have in their own field again, and
  changes nothing else. It needs the built API too, and says how many it changed.
  Do not record 0039 with `migrate:mark`. An old entry whose handle holds a space
  keeps it, and its page opens under that address.
- **Authors.** 0013 takes every email address out of the author of posts and
  revisions. A person without a name is credited as the store until they add one
  under their name in the top bar, Your account.
- **Messages.** What visitors write is read under Messages, and emailed to the
  store's contact address, or to its owner, once that address is confirmed.
  Until then the email only says that a message is waiting. Addresses left in a
  sign-up form move to Subscribers there. Deleting a message and exporting
  subscribers need a new permission, `store.messages.manage`. Roles that manage
  staff get it; any other role that reads messages now only reads them.
- **Owners.** Until now a person who signed up ran their store but did not own
  their organization, so they could not open a second store or define a content
  type. New sign-ups do. For the people already there, list them, read the list,
  and only then apply it:
  ```
  P owners:grant             # lists who would own what, changes nothing
  P owners:grant --write
  ```
  It widens what those people can do, so no migration runs it for you. Where it
  is not certain who created an organization, it names the reason and leaves it.
  That includes organizations whose store a partner may enter or has asked to.
  A partner who was removed or refused does not count.

  An organization that was left alone keeps working, but nobody in it can open a
  second store or define a content type. Ask the customer who the owner is, then
  name that person. The id is in the list, in brackets:
  ```
  P owners:grant --organization=<id> --owner=<email>
  P owners:grant --organization=<id> --owner=<email> --write
  ```
  Both print the organization, its stores and the person. The command refuses if
  there is an owner already, or if the person cannot enter any of its stores. It
  also refuses somebody who works for a partner linked to the store, because the
  store may be a client's and an owner can remove everybody else from it. Add
  `--although-partner` only when you know that the store is the partner's own.
  Each role given is in the audit log, the table `operator_actions`.

  **"Never confirmed".** The command also refuses an address that was never
  confirmed, as most are after this upgrade. The owner confirms it, not you:
  1. The owner signs in as always and opens their store. Above its pages stands
     "Confirm your email". They press "Resend confirmation" and open the link in
     the email. Nobody is interrupted. Then run the command again.
  2. Only if they forgot their password: they choose "Forgot password?" on the
     sign-in page and open the link themselves. The page asks "Did you make
     this?". They must choose "This is mine, keep it". Tell them so beforehand:
     "I did not make this, start fresh" gives them an empty account and takes
     the store away from them for good.
     Keeping it signs out every device, turns two-step codes off and withdraws
     open invitations. Colleagues, partners and apps cannot get in until the
     owner has pressed "Let back in" for each of them.
- **Stores in somebody else's organization.** Before this release a new account
  could place a store in another organization. This query lists stores, seats and
  permissions that may have crossed. It only reads. The answer holds names and
  email addresses, and each row is a question to ask, not a verdict:
  ```
  mysql --table -h <host> -u <user> -p <database> < tools/security/stores-in-another-organisation.sql
  ```
  Lists 4 and 5 are stores that staff built from a partner account inside the
  company they work for. New ones go to an organisation of the partner's own;
  the old ones are not moved.
- **Staff who can enter no store.** Invitations used to let people in without a
  store. The upgrade gives nobody access. Open Settings, Users: they are marked
  "No store access yet", with Give access beside them.
- **Apps.** Nobody can approve an app for more than they may do themselves in
  that store. Managing apps alone used to be enough, so read the list under
  Settings, Apps once. Apps already installed keep what they were given. A
  personal (online) token now carries only what its person holds at that moment,
  and nothing once they are removed or suspended.
- **Your own apps.** `PATCH …/seo` changes only the fields it is sent. One that is
  left out now stays as it is; to empty it, send it as `""` or `null`, and a
  checkbox as `false`. A name it does not know is refused with 422.
- **Menus.** New stores get a main menu and a footer menu. Existing stores do
  not: add menus with the handles `main-menu` and `footer` under Content, Menus.
  Until then the Folio theme shows Home and the main blog.

### Content policy: three steps, in this order

**Until you finish them, any script in a theme runs in the browser of everybody
who opens that site, whoever wrote it.** An upgraded install starts this way,
because a theme with scripts of its own may stop working when they are refused.
The API says so in its log at every start. A new install has the policy on.

1. **Look at what would be refused.** The platform marks a theme's own script
   files by itself. It does not mark an inline `<script>`, an `onclick`
   attribute, or a script from another address. Two ways to find them:
   - `P theme:check <folder>` lists the inline scripts of a theme.
   - Open the pages of each site with the browser's console open. Each thing
     that would be refused is a line that names the Content Security Policy.
     This needs `DF_CSP` unset.

   **The platform does not collect these reports.** To receive the ones from
   visitors' browsers, set `DF_CSP_REPORT_URI` to the address of a service that
   does, restart the API, and wait some days.
2. **Repair those themes.** Move an inline script and what an `onclick` did into
   a file in the theme's `assets` folder. Do the same with a script from another
   address, or leave it out. Both built-in themes need nothing.
3. **Turn it on.** Set `DF_CSP_ENFORCE=true`, and `DF_ADMIN_ORIGIN` to the
   admin's address, or the theme editor's preview stays empty. Restart the API.
   The warning is gone from the log, and `P doctor` says that browsers refuse
   scripts the theme does not own.

To go back to reporting, set `DF_CSP_ENFORCE=false` and restart the API.
`DF_CSP=off` sends no policy at all; the warning stays.

## A new install

```
P migrate            # applies 0001 to 0054 on an empty database
```

For a whole server, from nginx to backups, follow [LAUNCH.md](../../../LAUNCH.md).
No marks and no `db:sync`. Pages, blogs, files and the online store are on.
Commerce, apps and the developer tools are off until an operator releases them.
A store created through the normal screens opens with the Folio theme and both
menus. Folio is read from `tools/platform-cli/blog-theme`, so deploy that folder
or point `DF_DEFAULT_THEME` at a copy.

### The first operator

Nobody can open the operator screens until one exists:

```
P operator:create owner@example.com
```

It prints a link that works once, for 30 minutes, to set the password. The link
starts with `WEB_PUBLIC_URL`; pass `--web=https://admin.example.com` to name
another address. If it expires, run the same command again for a new one.

- `--prompt` asks for the password on the terminal, without showing it, instead
  of printing a link. A password is never an argument.
- `--add` is needed for every operator after the first.
- A person who already has a confirmed account becomes an operator and keeps
  their password.

Each run is recorded in `operator_actions`, with the system account that ran it.

`P seed` is for development only.

## Settings a deployment needs

**Never set `NODE_ENV=development` on a server.** It relaxes every safeguard
below. Unset counts as production, and an unknown word (`prod`, `staging`) stops
the API. A machine used for development now has to say so: `run dev` does.

| Setting | Without it, in production |
|---|---|
| `SESSION_SECRET` | The API does not start. It signs sessions, previews and file links. **Changed.** It does not start either with one that is easy to guess: under 16 characters, one piece repeated, a sequence such as the alphabet or a keyboard row, or placeholder words such as `change-me`. Make one with `openssl rand -hex 32`. A new value signs everybody out and loses emails still waiting, so check yours before you upgrade. |
| `SMTP_HOST`, or `MAIL_TRANSPORT=disabled` | The API does not start. |
| `DATABASE_URL` | **Changed for MySQL 8 on another machine.** Without an ending that says how the connection is protected, the API does not start, because the password could be read on the way. Add `?tls=<certificate file>`, or on a private network `?allowPublicKeyRetrieval=true`: see [LAUNCH.md](../../../LAUNCH.md), "A database on another machine". Nothing changes for MariaDB, or for a database on the same machine. |
| `HOST` | **Changed.** Both listen on `127.0.0.1` only. They used to accept connections from any machine. |
| `TRUSTED_PROXIES` | **New.** Behind a proxy, everybody shares one sign-in limit, and store cookies are not `Secure`. |
| `WEB_PUBLIC_URL` | **Changed.** Over plain HTTP, except on `localhost`, the admin refuses every save. Over HTTPS it works without. |

- **Put stores on a domain of their own.** The built-in names keep them under the
  same parent as the admin (`stores.example.com` beside `admin.example.com`).
  Prefer a second registered domain for stores, `DF_STOREFRONT_HOST=example-shops.com`.
  A theme is somebody else's JavaScript, and a browser treats everything under
  one registered domain as one site: it sends the admin's cookies with requests
  from a store page, and lets that page set cookies for the parent, which the
  admin then receives. The admin checks the origin of every write, so this is a
  second wall and not the only one. Stores still share a domain with each other
  and can set cookies there, unless you add it to the Public Suffix List.
- **The addresses people are shown.** Until these are set, nothing is shown in
  their place. Give the API and the admin the same values; `P doctor` warns
  about each one that is missing.
  - `DF_STOREFRONT_HOST` is also the address under Settings and Settings, Domains.
  - `DF_PUBLIC_SITE_URL=https://example.com` is your own site, linked from the
    page of an address with no store.
  - `DF_SUPPORT_EMAIL=help@example.com` is who that page, and the one in place of
    a suspended store's admin, say to write to.
  - `DF_DOMAIN_CNAME` and `DF_DOMAIN_IPV4` are what somebody connecting their own
    domain is told to point it at.
- **The admin's address.** Set `WEB_PUBLIC_URL` to the admin as a browser
  reaches it. A write from a page at any other address is refused. If saving
  fails, look for `Refused a POST` in the admin's log.
- **Everybody signs in once more**, because the session cookie has a new name
  (`__Host-df_session`). Browsers accept it over HTTPS only. Most also accept it
  on `http://localhost`; Safari does not, and there signing in returns to the
  first screen without a message. Try the admin in another browser, or over HTTPS.
- **The proxy.** Set `TRUSTED_PROXIES` to the addresses the proxy and the admin
  connect from, for the API and the admin alike. All on one machine:
  `TRUSTED_PROXIES=127.0.0.1`. Elsewhere, name each one, or a range that holds
  only them: `TRUSTED_PROXIES=10.0.0.5,10.0.0.6`. Never name a range visitors
  connect from. The proxy must keep the `Host` it was sent, add the visitor to
  `X-Forwarded-For` and set `X-Forwarded-Proto` itself. In nginx:

  ```nginx
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  ```

  **Uploads.** A video may now be 1 GB, and nginx refuses anything over 1 MB
  unless told: set `client_max_body_size 1100m;` for the admin. A video waits in
  the temporary directory while it arrives. If the API runs as a service that
  may not write there, set `STORAGE_SPOOL_DIR` to a folder it may write.

  Those headers are ignored from any other address, so a proxy that changes
  `Host` needs this setting before anything can be saved.
- **Listen address.** Behind a proxy on the same machine, leave `HOST` empty. In
  a container, or with the proxy elsewhere, set `HOST=0.0.0.0` and let the
  firewall decide who reaches the ports.
- **Email.** `SMTP_HOST` also needs `MAIL_FROM_EMAIL` and `WEB_PUBLIC_URL`, and
  usually `SMTP_USERNAME` and `SMTP_PASSWORD`; `.env.example` explains each one.
  Check them with `pnpm mail:test you@example.com` before opening to anybody.
  An operator reads what became of each message at
  `GET /2026-01/platform/mail-messages?status=failed`. It is kept for 30 days.
  `SMTP_TLS=none` works only to a relay on the same machine, and the old
  `SMTP_SECURE` stops the API: remove it and set `SMTP_TLS`.
  With `MAIL_TRANSPORT=disabled`, resets and invitations are refused, and
  operators get their password link from `operator:create`.
- **Known limits of email.** Messages wait encrypted with `SESSION_SECRET`, so
  changing the secret loses the ones still waiting.
- **Partners** can create stores of their own and work in them. Adding people
  to a partner account, access to a client's store, and handing a store to a
  client are not available yet. A store that was handed over in an earlier
  release never left the partner, and is listed as theirs again.
  Access approved earlier is kept, opens nothing, and can be removed under
  Settings, Users.
- **Webhooks** go to public addresses only. One that points at this server or a
  private network, by number or by name, is marked "Given up" after one attempt.

## Required on an existing installation: switch commerce off

This release is for publishing. **On an installation that already has stores, the
next section is a required step.** The upgrade takes nothing away by itself, so
until you do it, commerce, apps and the developer tools stay public for every
store. One known fault comes with them (CMS-287): on a slow machine, a quote can
be sent although an installed app refused it.

Afterwards, check that it worked:

- **On the Modules screen** (`/platform/modules`), choose "Public" under "Release
  state". Only Content, Files, Online store, Platform and Identity are left.
  "Off" lists the others, each with the reason you gave.
- **One call that must be refused**, with the address of your API, and without
  signing in:

  ```
  curl -i http://127.0.0.1:4000/2026-01/functions/points
  ```

  It has to answer `403` with `access.denied.moduleDisabledPlatform`. A `401`
  means that the module is still on. A running API notices a change after a few
  seconds; no restart is needed.

## Release setup: publishing only

A new install is already set up this way. On an upgraded one, turn commerce, apps
and the developer tools off in this order, because nothing may stay on without
what it needs:

```
for m in ads billing functions apps developer distribution \
  orders catalog catalogs inventory checkout payments delivery discounts gift-cards customers; do
  P module:disable $m --reason="Publishing-only release"
done
P module:states
```

An operator can do the same at `/platform/modules`, and can release a module to
selected stores there. Turning a module off hides it and closes its addresses;
its data stays. To bring commerce back, run `module:enable` in the reverse order.
