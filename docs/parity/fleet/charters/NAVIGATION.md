# Charter · `navigation` · dev-16 / qa-04 · wave 1

**Owns** `packages/ui/src/navigation.ts` · the five navigation suites · `docs/public`
**Track** A (clone) for structure, B (superset) for the two additions below.

## The standing instruction

> Navigation must follow the reference product at least exactly. Improvements are welcome.
> It must be easy for developers and store owners to navigate and fix things. Do not complicate it.

Read that in order. **Familiarity first** — a store owner or app developer who knows the reference
product must never have to re-learn where anything is. An improvement that moves a row is not an
improvement; it is a tax on everyone who already knew.

## What is already right — do not touch

The primary rail is the reference IA in the captured order, and three properties make it hold:

- **Modules contribute, core declares.** `coreNavigation()` declares the whole shape; a module
  claims its section through its manifest. Enabling a module makes the entry appear; disabling it
  removes the entry *and* its routes. The menu cannot drift into a different shape per install.
- **`unavailable` is honest.** A reference section no module provides still renders, and resolves
  to "not part of this install" rather than a dead link or a 404. This is **better than the
  reference**, which has no such concept. Keep it. It is also the thing that caught B11-005, where
  three sections claimed emptiness over features that shipped.
- **`labelKey` travels with the entry.** The file is pure data with no translator, so the shell
  resolves the key at the render edge. That is why the rail is French on a French seat.

## Stream A — the parity gap (the only one)

**`Add`.** The reference rail carries a global create affordance; ours does not. One entry, pinned
like Settings, offering the creatable records this install actually has. It must list what exists
and nothing else — a create menu offering a record no module provides is the B11-003 shape.

*Settings is not a gap.* It is a pinned bottom row rendered by `AdminFrame` outside the core list,
which is where the reference puts it.

## Stream B — two improvements, both small

1. **`GET /platform/navigation`** — ~~does not exist~~ **it does**, and this charter said otherwise.
   `main.ts` has served it since the `admin.menu` hook landed, alongside `/platform/routes` and
   `/platform/hooks`; it is absent from `openapi.json`, which is why a search for it came back empty.
   What was actually missing is the part that matters: it returned every contribution to every
   caller with **no answer about the seat**, so the menu a person sees was still knowable only by
   being that person. **Done 2026-12-22:** each entry now carries `permitted`, and
   `GET /platform/permissions` returns the declared vocabulary, the caller's grants, and anything
   held that nothing declares.
2. **Permission-aware emptiness.** An entry the seat lacks permission for should say which
   permission, the way `access.denied.permissionMissing` already does on 403s. "Easy to fix things"
   means the screen names the missing grant instead of vanishing.

## Out of scope

Reordering the rail · renaming a section · a second navigation model for mobile · collapsing the
rail · a mega-menu · anything described as "modernising" the IA.

## Proof required

1. A test asserts the primary order as a **literal list**, so a reorder fails rather than passing
   quietly. Same for the settings rail's 21 rows.
   *This is the one place a literal copy of the rail is correct.* A test's expected value is an
   assertion, not a second source of truth — derive it from `navigation.ts` and it can no longer
   catch the reorder it exists to catch. Do not "fix" this into reading the model.
2. `Add` opens on a French seat and an English seat, listing only creatable records that exist.
3. Every entry still resolves: no orphan route, no collision, honest placeholder where unavailable.
4. `docs/public/NAVIGATION.md` matches what `navigation.ts` declares — verified by reading both,
   not by trusting the doc.
5. No competitor name anywhere in `docs/public` (§33.3). This is a **public** doc; the rule applies.

## REJECT if

The rail is reordered for taste · `Add` offers a record nothing can create · the public doc
describes the reflection endpoint before it is served · a section is hidden rather than marked
unavailable, because hiding half the IA misrepresents the shape of the admin.
