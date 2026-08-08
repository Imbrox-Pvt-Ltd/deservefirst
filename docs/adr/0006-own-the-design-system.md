# ADR 0006 — Own the design system

Status: accepted · 2026-08-07 · supersedes the component-library choice in ADR 0001

## The finding

`@shopify/polaris` is **not MIT**, though it is widely described that way and was
recorded that way in this repository. Its `package.json` says
`SEE LICENSE IN LICENSE.md`, and that file is MIT's text with a field-of-use
restriction appended:

> The rights granted above may only be exercised to develop and distribute
> applications that **integrate or interoperate with Shopify software or
> services**, and in the case of external, stand-alone applications that do not
> embed directly inside Shopify, the rights granted above may only be exercised
> to develop and distribute applications that are **dissimilar and visually
> distinct from Shopify products and services (including the internal
> administration page of a Shopify merchant store)**, as determined by Shopify
> in its sole discretion.

`@shopify/polaris-tokens` and `@shopify/polaris-icons` carry the identical
clause. All three were verified against the installed packages.

We fail both limbs:

1. DeserveFirst does not integrate or interoperate with Shopify. It is a
   standalone competitor, so the first grant never applies.
2. The product brief is an exact visual match of that admin. "Dissimilar and
   visually distinct" is the opposite of the requirement, and the test is
   Shopify's sole discretion — there is no objective bar to clear.

The second point has an uncomfortable property: **the better we execute the
brief, the clearer the breach.** Every pixel closer is evidence. This is not a
risk that decays with effort; it grows.

## Two problems, kept apart

**Licence.** Solved by not shipping their code. Unambiguous, acted on now.

**Trade dress.** Copying a distinctive look is a separate question that no
choice of library answers. Functional patterns — a navigation rail, an index
table, a two-column detail page — are ordinary. A pixel-identical clone of a
distinctive product's appearance is not the same thing. This ADR does not decide
it; it records that it is a live question needing counsel before launch, and
that it is now a free product choice rather than something forced by tooling.

## Decision

Build `@deservefirst/ui` as our own component library.

### Ownership rule (binding — updated 2026-08-08)

**Forbidden:** depending on or importing npm packages  
`@shopify/polaris`, `@shopify/polaris-tokens`, `@shopify/polaris-icons`, App Bridge,
or any other Shopify field-of-use UI package at runtime or in `package.json`.
Fitness must fail the build on those imports (R8).

**Allowed (product owner 2026-08-08):** copy reference implementation **into**
`@deservefirst/ui` (components, token values, icon SVGs as needed) so that we
**own and maintain** the source under DeserveFirst. After copy:

- Code lives only under `@deservefirst/ui` (or clearly DF-owned paths).
- No remaining `import from '@shopify/…'` in app or kit code.
- Headers / provenance note that this is DF-owned source adapted for our kit
  (do not ship Shopify trademarks in public package marketing).
- We may edit freely for visual parity and brand tokens; colour distinctiveness
  can come later without waiting on Shopify releases.

**Not allowed:** “thin re-export” wrappers that still resolve to `@shopify/*` at
build time, or documenting the kit as “Polaris” / Shopify-branded publicly.

Counsel note (non-blocking for engineering): field-of-use terms may still be
argued to attach to copied source; product owner accepts that track separately.
Engineering rule for agents is the ownership rule above.

### Dependencies

Two tiers, because most of what we use needs no library at all:

- **Layout, typography and surfaces** — `Text`, `BlockStack`, `InlineStack`,
  `Box`, `Card`, `Badge`, `Banner`, `Button`. Ours outright. These are flex
  containers and styled text; a dependency here buys nothing.
- **Controls with real interaction semantics** — `Select`, `Checkbox`, and
  later `Modal`, `Popover`, `Tooltip`. **Radix UI (MIT)** for behaviour and
  accessibility, styled by us. This is what imbrox already uses, so the two
  codebases converge instead of maintaining two answers.

### The package's own licence

Permissive — **MIT**. §22 plans third-party UI extensions hosted in the admin,
checkout and theme surfaces; those extensions need this kit or every installed
app looks foreign inside the product. That makes the kit an ecosystem asset, and
the point of an ecosystem asset is adoption.

Shopify's restriction exists to protect exactly that asset, and we could copy
the model. We deliberately do not, at least at first: the moat is the platform,
the merchants and the app store, not the buttons. A restriction mostly deters
the developers we are trying to attract. It can be added later; it cannot be
taken back.

## Scope, measured

39 names are exported through `primitives.ts`. Counted by real usage across
every screen:

| tier | components | usages | share |
|---|---|---|---|
| top 9 | Text, BlockStack, InlineStack, Button, Box, TextField, Card, Banner, Badge | 1,227 | **91%** |
| next 10 | Page, Select, Checkbox, InlineGrid, Divider, Layout, Link, Spinner, ButtonGroup, Tag | ~100 | 8% |
| hard, used | IndexTable, IndexFilters, Pagination, ResourceList/Item, ContextualSaveBar | ~11 | 1% |
| **unused** | Modal, Popover, ActionList, Navigation, TopBar, Toast, DataTable, DropZone, Frame, EmptyState, RadioButton | **0** | — |

Three things fall out of this:

- **Eleven exports are dead**, including most of the genuinely hard ones. They
  are deleted rather than reimplemented. `primitives.ts` had been exporting an
  aspirational surface, not a used one.
- **Nine simple components cover 91% of every usage**, and all nine are layout,
  text or a styled box. This is far less work than the export count suggests.
- **`IndexTable` is the only real piece of engineering**, at 7 usages.

Only 5 source files import the vendor directly — `primitives.ts` and four
templates. 59 screens import solely through `@deservefirst/ui` and do not change
at all. That boundary was built for this and is now the thing that makes it
affordable.

## Consequences

- Control metrics become ours. The reference's 46/48px auth controls could not
  be matched while Polaris dictated 32px; that constraint disappears.
- We stop inheriting a third party's design decisions and upgrade cycle.
- We own accessibility, which Polaris was providing. Radix covers it for the
  interactive controls; the layout tier has little to get wrong, but keyboard
  and focus behaviour on `Button` and `TextField` is now our responsibility and
  needs tests.
- Work stops on new Polaris-based screens immediately. Every one added between
  now and the swap is debt.

## Migration order

1. Delete the 11 unused exports. Free.
2. The nine-component tier, own implementation — 91% of usage.
3. Auth screens first as the proving ground: small, self-contained, and the ones
   wanted pixel-exact anyway.
4. The next-10 tier; Radix arrives here for `Select` and `Checkbox`.
5. `IndexTable`, `IndexFilters` and the four templates.
6. Remove the dependency and add a fitness rule failing the build on any import
   of it, so it cannot come back.

---

## Amendment — visual parity + owned source (2026-08-08) — binding

**Status:** accepted by product owner (human) · 2026-08-08 · amends trade-dress stance **and** replaces the old clean-room “never copy” rule with the **ownership rule** above.

### Decision

1. **No Shopify packages (hard):** never depend on or import `@shopify/polaris`, `@shopify/polaris-tokens`, `@shopify/polaris-icons`, App Bridge, or other Shopify field-of-use UI packages (R8). Fitness fails the build on those imports.
2. **Copy into our kit (allowed):** agents **may** copy reference UI source (components, tokens, icons) **into** `@deservefirst/ui` so DeserveFirst **owns** and maintains it. After copy there must be **zero** runtime/`package.json` dependency on `@shopify/*` for UI.
3. **Implementation surface:** all admin / Partner / Dev Dashboard UI is consumed only through **`@deservefirst/ui`** (+ Radix where this ADR already allows).
4. **Visual / styling target:** **100% visual match** to SC surfaces via our owned kit — layout, spacing, type, chrome, density, controls, icons.
5. **Brand differentiation (deferred):** later colour/token pass for distinctiveness; until then SC-like look is intentional.
6. **Trade dress / counsel:** product owner owns legal risk separately. Gap `B01-007` = visual match program via owned kit.

### What agents must do

- Side-by-side visual parity when UI is in batch scope.
- Prefer extending or **vendoring-into** `@deservefirst/ui` to hit the look — then own/edit under DF.
- Remove any remaining `@shopify/*` UI package imports from apps (migrate call sites to `@deservefirst/ui`).

### What agents must not do

- Add `@shopify/polaris*` / App Bridge (etc.) to `package.json` or import them from node_modules.
- Leave thin re-exports that still pull Shopify packages at build time.
- Use competitor product names in shipped UI copy.
- Market the kit publicly as “Polaris” / Shopify-branded.
