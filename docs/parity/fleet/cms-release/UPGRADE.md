# Upgrading to the CMS release

Back up the database first: MySQL does not roll schema changes back. Set
`DATABASE_URL`, build the API with the packages it uses, and run every command
from the repository root:

```
pnpm --filter "@deservefirst/api..." build
```

`P` stands for `node tools/platform-cli/bin/platform.mjs`.

## A database made by `db:sync`

It already has everything in 0001 and 0002. Record those two, then migrate:

```
P migrate:mark 0001
P migrate:mark 0002
P migrate            # applies 0003 to 0012
P migrate:status     # twelve applied, none changed or missing
```

Without the two marks, `migrate` stops at 0001 with "Duplicate key name" and
changes nothing that matters: add the marks and run it again.

**Nobody loses a feature.** 0003 records every module as public when the
database already has stores, and a module that was switched off stays off.

Do not use `db:sync` for this upgrade: it cannot record release states, and
commerce with no recorded state is off for every store. It stops before changing
anything on a database that has stores and none recorded, and prints the
commands above.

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
- **Menus.** New stores get a main menu and a footer menu. Existing stores do
  not: add menus with the handles `main-menu` and `footer` under Content, Menus.
  Until then the Folio theme shows Home and the main blog.

## A new install

```
P migrate            # applies 0001 to 0012 on an empty database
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
- **The admin's address.** Set `WEB_PUBLIC_URL` to the admin as a browser
  reaches it. A write from a page at any other address is refused. If saving
  fails, look for `Refused a POST` in the admin's log.
- **Everybody signs in once more**, because the session cookie has a new name
  (`__Host-df_session`). Browsers accept it over HTTPS only, or on `localhost`.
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
  changing the secret loses the ones still waiting. Adding somebody to a
  partner's staff sends no email: tell them yourself.
- **Webhooks** go to public addresses only. One that points at this server or a
  private network, by number or by name, is marked "Given up" after one attempt.

## Release setup: publishing only

A new install is already set up this way. On an upgraded one, turn commerce off
in this order, because nothing may stay on without what it needs:

```
for m in orders catalog catalogs inventory checkout payments delivery discounts gift-cards customers; do
  P module:disable $m --reason="Publishing-only release"
done
P module:states
```

An operator can do the same at `/platform/modules`, and can release a module to
selected stores there. Turning a module off hides it and closes its addresses;
its data stays. To bring commerce back, run `module:enable` in the reverse order.
