# DeserveFirst

A multi-tenant, module-driven commerce platform. One deployable app, hard module
boundaries, isolation enforced in the database, and a structure rigid enough that an
agent can build module N without re-deciding foundations.

## Quick start

```bash
pnpm install
cp .env.example .env             # MySQL/MariaDB for now — see docs/adr/0002

pnpm platform db:sync            # create the schema from every module manifest
pnpm platform seed               # org, entities, stores, products — and a storefront

pnpm --filter @deservefirst/api run build && pnpm --filter @deservefirst/api run dev
pnpm --filter @deservefirst/web dev          # http://localhost:3000
```

Then open <http://localhost:3000>, pick a store, and go to Products. Switching
between Acme US and Acme India shows the same product handles with different
currencies and no shared rows — the tenant boundary, visible.

## The storefront

`platform seed` also produces a working **storefront**, and prints where it is:

```
http://acme-us.localhost:4000/     Acme US,    USD
http://acme-in.localhost:4000/     Acme India, INR
```

Browsers and resolvers send every `*.localhost` name to the loopback address
with nothing in `/etc/hosts`, so those URLs work from a clean checkout with no
configuration. Use the port the API is listening on (`API_PORT`, default 4000).

Three things have to line up for a hostname to render a page, and the seed does
all three: a `store_domains` row so the host resolves to a store, a `themes` row
whose `role` is `main`, and the theme's files on disk. Miss any one and every URL
on the store answers the platform's branded **"Store not available"** — the
storefront is absent rather than degraded, which is why it is worth knowing that
the seed is what puts it there.

### A blog-only store

A store with every commerce module off is a website: blogs, pages, policies,
search and the contact form. To make one, or to reset it:

```bash
set -a; . ./.env; set +a
node tools/platform-cli/src/seed-blog-store.mjs     # http://journal.localhost:<API_PORT>/
```

It lives in its own organisation, so it and `platform seed` do not touch each
other. It has products that are hidden; `platform module:enable catalog
--store=journal` shows them, and running the script again hides them.

A theme asks whether an area exists by testing its route:
`{% if routes.cart_url %}`. The routes of a missing area are null.

### Private and open stores

A store somebody creates is **private**: every address answers its password page
until it is opened in **Online Store > Preferences**. The seeded stores are open.
Upgrading (migration `0011`) leaves every existing store as public as it was.
Whether a store is open is one row in `storefront_access`, read on every request;
a store with no row is private.

A theme draws the page in `templates/password`, with
`{% form 'storefront_password' %}` around `<input type="password" name="password">`
and the merchant's message in `shop.password_message`. A theme with no such
template, or no such field, gets a plain page from the platform instead.

### The theme

`theme/` is **gitignored**, so a fresh checkout contains no theme files at all.
The seed therefore installs the small **starter** theme this repository does ship
(`tools/platform-cli/seed-theme/`) into `theme/starter` and points both stores at
it. It is deliberately plain — enough to browse, search, add to a cart and check
out, and no more.

**To use a real theme instead** — the one manual step the seed cannot do for you:

```bash
# 1. put its files in the theme root, as a single directory
#    theme/<name>/{layout,templates,sections,snippets,assets,config,locales}
# 2. point the store's theme row at that directory
mysql -e "UPDATE themes SET source_ref = '<name>' WHERE store_id = 'seed-store-us'"
```

A commercial theme must never be committed here, which is why this is a manual
step rather than a seeded one. `platform theme:check <dir>` reports what in it
will not run on this platform, before you wire it up.

### Environment

| Variable | Default | What it does |
|---|---|---|
| `API_PORT` | `4000` | The port the API — admin **and** storefront — listens on. |
| `NODE_ENV` | `production` | `development` on your own machine: `run dev` sets it. It allows a built-in session secret and the mailbox at `/dev/mail`. Unset means production, and any other word stops the API. |
| `HOST` | `127.0.0.1` | The address the API and the admin listen on. The API takes one that other machines can reach only with `NODE_ENV=production`. |
| `DF_THEME_ROOT` | `theme` | Where theme directories live. Relative to the **install root** (the directory holding `pnpm-workspace.yaml`), not to the working directory — `pnpm --filter` starts the process in `apps/api`, and a relative path resolved from there found no theme and answered "This theme is incomplete" on every request. |
| `DF_STOREFRONT_HOST` | `stores.deservefirst.example` | The suffix under which a store answers on its own **platform subdomain**, `<handle>.<suffix>`. Set it to `localhost` to reach the seeded stores by handle at `http://acme-us.localhost:<port>/` as well as through their seeded domain row. Read by both the resolver and the theme editor's preview, so they cannot disagree. |
| `DF_PUBLIC_SITE_URL` | — | The operator's own site, linked from the page of an address with no store. Unset, there is no link. |
| `DF_SUPPORT_EMAIL` | — | Who a stranger or a suspended store may write to. Unset, no address is shown. |
| `DF_STOREFRONT_SCHEME` | `https` | Scheme for preview and canonical URLs. `http` in development. |
| `DF_STOREFRONT_PORT` | — | Port for those URLs, when it is not the default for the scheme. |

```bash
pnpm check                       # the fitness suite — what blocks a merge
pnpm typecheck                   # the same typecheck `ci` runs, on its own
pnpm ci                          # build · typecheck · fitness · test, exactly as CI runs
pnpm platform routes             # every composed route, and who owns it
pnpm platform module:new <name>  # scaffold a module to the Standard
pnpm platform doctor             # is this server ready for other people? See docs/LAUNCH.md
pnpm platform doctor <name>      # validate one module
```

### The end-to-end suites

Eight suites in `apps/api/tests/` drive a running stack. Most of them **write** —
they sign up users, create stores, fill carts and delete rows. They are told
which stack to use and **never guess**; unset means skipped, not localhost.

| Variable | Suite | Example |
|---|---|---|
| `API_TEST_URL` | `auth-journey` | `http://127.0.0.1:4000` |
| `DF_STORE_ORIGIN` | `storefront-purchase`, `seed-cart`, `seed-collections` | `http://acme-us.localhost:4000` |
| `DF_BLOG_STORE_ORIGIN` | `blog-only-storefront` | `http://journal.localhost:4000`, with `API_TEST_URL`; seed the blog-only store first |
| `DF_STORE_PRODUCT` | `storefront-purchase`, `seed-cart` | optional — a handle to drive; otherwise taken from the product sitemap |
| `DATABASE_URL` | `mysql-integration`, `identity-isolation`, `blog-only-composition` | the **server**; each worktree gets its own schema under it, provisioned on first run |
| `DF_TEST_DATABASE_URL` | both of the above | names the schema yourself, verbatim, instead of deriving one |

Running `pnpm test` with none of them set is correct and green: the suites report
as skipped and say which variable would enable them.

## Layout

```
apps/api                 the modular monolith (Fastify — see ADR 0003)
  src/core/              the kernel: tenant context, registry, entitlements,
                         event bus, cache, rate limit, adapters, observability
  src/auth/              identity
  src/modules/<name>/    product modules — all identical shape
apps/web                 admin (Next.js App Router)
packages/contracts       cross-module types, the module manifest, the URL map
packages/config          branding tokens and platform config
packages/ui              design system: primitives, theme, four screen templates
tools/platform-cli       the `platform` command
tools/fitness            the fitness functions
```

## The one rule

Every module has the same skeleton — `domain/ application/ infrastructure/ api/
events/ contracts/ config/ tests/` plus a README and a manifest — and the layer law
runs one way: `api → application → domain`. A module imports nothing from another
module except its published `contracts/`. **If it is not declared in the manifest, the
platform does not load it.**

This is not documentation. `pnpm check` fails the build on a cross-module import, a
layer violation, an invalid manifest, an untenanted query, a missing file header, a
competitor name, a hardcoded brand string, a re-implemented Core primitive, or a
sensitive parameter in a URL schema. A rule a test enforces beats a rule in a doc.

## Where to read next

| You want | Read |
|---|---|
| the architecture law | `REQUIREMENT/platform_architecture_core_auth.md` (§0–§36) |
| how to add a module | `REQUIREMENT/module_author_guide.md` |
| what screens and URLs to build | `PLAN/01-reference-url-and-screen-map.md` |
| what already exists elsewhere | `PLAN/02-imbrox-reuse-assessment.md` |
| what order to build in | `PLAN/03-master-build-plan.md` |
| why the stack is what it is | `docs/adr/0001-foundation-decisions.md` |
| why MySQL, and what it costs | `docs/adr/0002-mysql-interim-database.md` |
| why not NestJS | `docs/adr/0003-fastify-transport-without-nest.md` |

## Naming

The platform name and every brand value live in `packages/config/src/branding.ts` and
are referenced through tokens — renaming is a one-file change. Shipped code, comments,
UI and public docs must never name a third-party platform; use the aliases defined in
that same file. Both rules are enforced by the fitness suite.
