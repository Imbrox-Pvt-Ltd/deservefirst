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

## A database made by `db:sync`

It already has everything in 0001 and 0002. Record those two, then migrate:

```
P migrate:mark 0001
P migrate:mark 0002
P migrate            # applies 0003 to 0014
P migrate:status     # fourteen applied, none changed or missing
```

Without the two marks, `migrate` stops at 0001 with "Duplicate key name" and
changes nothing that matters: add the marks and run it again.

**Nobody loses a feature.** 0003 records every module as public when the
database already has stores, and a module that was switched off stays off.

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
- **Installed starter themes.** Older copies print titles and search terms
  unescaped. A store serves its own copy, so new code alone does not fix it:
  ```
  P theme:upgrade-starter            # reports, changes nothing
  P theme:upgrade-starter --write    # [--store=<id>] for one store
  ```
  A file somebody edited is left alone, and each line to change is listed.
- **Stores with no theme.** A store made through the API before this release may
  never have had one, and its site answers 404, "Store not available". Give those
  stores the theme a new store opens with:
  ```
  P theme:default            # lists them, changes nothing
  P theme:default --write    # [--store=<handle>] for one
  ```
  A store that has any theme, live or not, is left alone. Run it on the machine
  that holds the theme files, with the API's own `DF_THEME_ROOT` if it is set.
- **Authors.** 0013 takes every email address out of the author of posts and
  revisions. A person without a name is credited as the store until they add one
  under their name in the top bar, Your account.
- **Staff who can enter no store.** Invitations used to let people in without a
  store. The upgrade gives nobody access. Open Settings, Users: they are marked
  "No store access yet", with Give access beside them.
- **Menus.** New stores get a main menu and a footer menu. Existing stores do
  not: add menus with the handles `main-menu` and `footer` under Content, Menus.
  Until then the Folio theme shows Home and the main blog.

## A new install

```
P migrate            # applies 0001 to 0014 on an empty database
```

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
| `SESSION_SECRET` | The API does not start. It signs sessions, previews and file links. |
| `SMTP_HOST`, or `MAIL_TRANSPORT=disabled` | The API does not start. |
| `HOST` | **Changed.** Both listen on `127.0.0.1` only. They used to accept connections from any machine. |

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
  changing the secret loses the ones still waiting. Adding somebody to a
  partner's staff sends no email: tell them yourself.
- **Webhooks** go to public addresses only. One that points at this server or a
  private network, by number or by name, is marked "Given up" after one attempt.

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
