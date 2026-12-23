# Upgrading to the CMS release

Back up the database first: MySQL does not roll schema changes back. Set
`DATABASE_URL`, build the API, and run every command from the repository root.
`P` stands for `node tools/platform-cli/bin/platform.mjs`.

## A database made by `db:sync`

It already has everything in 0001 and 0002. Record those two, then migrate:

```
P migrate:mark 0001
P migrate:mark 0002
P migrate            # applies 0003 to 0009
P migrate:status     # nine applied, none changed or missing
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
  It also turns the copy into a plain blog theme: dates, pictures, tags, pages
  and a menu, in place of the old development page. A file somebody edited is
  left alone, and each line to change is listed. An edited translation keeps its
  words and gains the missing ones.

  **Comments become visible.** The older copies had no comment form. After the
  update, every blog whose comments are open or moderated shows one. The report
  names those blogs under COMMENTS before anything is written. The command
  changes no blog's setting: to keep the form off, set that blog's comments to
  Disabled first, under Content, Blog posts, Manage blogs.
- **Menus.** New stores get a main menu and a footer menu. Existing stores do
  not: add menus with the handles `main-menu` and `footer` under Content, Menus.
  Until then the Folio theme shows Home and the main blog.

- **Content policy.** Browsers can now be told to refuse any script or style on
  a storefront that neither the platform nor the theme's own files wrote. An
  upgraded install only reports, as before, until `DF_CSP_ENFORCE=true` is set;
  a new one gets that line from `.env.example`. Set `DF_ADMIN_ORIGIN` with it,
  or the theme editor's preview stays empty.
  Both built-in themes run with it on. The platform marks a theme's own script
  files by itself. It does not mark a theme's inline `<script>`, an `onclick`
  attribute, or a script from another address: those stop. Run
  `P theme:check <folder>` on an uploaded theme, which lists the inline scripts.
  To go back to reporting, set `DF_CSP_ENFORCE=false` and restart the API.
  `DF_CSP=off` sends no policy at all.

## A new install

```
P migrate            # applies 0001 to 0009 on an empty database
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
