# Developer

What a builder does: the apps they build and the catalogs they publish.

The other half of the split ADR 0001 D9 describes. A partner organisation sells
and gets paid on the **Partner** dashboard; it builds on the **Dev Dashboard**.
Batch 03 moved Stores across and left the rest behind — this module owns the
developer surface's remaining rows so the split is one decision rather than a
migration that stopped halfway.

## Why a module and not a shell edit

`DeveloperShell` held a hardcoded rail until this landed, which §4.6.2 names
outright as the anti-pattern: "closed developer rail grown per feature in
shell". Adding Apps meant editing the shell, and so would the next one. Now a
row is a manifest entry with `surface: 'developer'` and the shell has never
heard of it.

## What is here

Declarations only — navigation, routes and permissions for the developer
surface. The screens read the partner app endpoints that already exist
(`/partners/{id}/apps/...`), because an app belongs to the organisation whether
you reached it from the build side or the distribution side.

- **Apps** — the apps this organisation builds: versions, functions, API health.
- **Catalogs** — declared by `developerPaths.catalogs` and honest about not
  being built. The path existed in contracts long before anything served it,
  which is how a contract quietly becomes fiction.

## The store rail's Add app (**B82-006**)

A merchant does not start an install from this module, or from the store
rail. An app is installed by the app, through the consent screen at
`/store/{handle}/oauth/authorize`, which needs a `client_id` the merchant
cannot invent. There is no marketplace and no in-admin install page, so this
module declares no store-admin Add app and no destination of `/`. Settings →
Apps lists what is already installed and can remove it; labelling that
screen Add would be a different lie.

## Extending it

A new developer destination is a manifest entry plus an App Router page under
`/dashboard/{orgId}/…`. No edit to `DeveloperShell`, `coreDeveloperNavigation`,
or any list in `packages/ui`.
