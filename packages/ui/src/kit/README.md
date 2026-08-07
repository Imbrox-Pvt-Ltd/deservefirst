# The kit

Our own components. ADR 0006 for why they exist rather than being installed.

## The constraint that shapes every API here

These components serve **two** surfaces, and the second one is the demanding
one:

1. **Our admin, and developer-hosted apps** (§22.1) — ordinary React, ordinary
   DOM. Nothing surprising.
2. **UI extensions** (§22.2) — third-party code in a **Web-Worker-style sandbox
   with a restricted API surface, not raw DOM**. The extension cannot draw
   anything. It describes a tree, the host renders it with these components.

Surface 2 is why the rules below are not stylistic preferences. An API that
works only in surface 1 can never be offered to extension authors, and
retrofitting it later means changing every component at once.

## Rules

**No `style` prop, and no `className` passthrough.** An extension that can set
arbitrary styles can cover the admin with a convincing fake — a login prompt, a
payout screen, a confirmation dialog. UI redressing is the whole risk of hosting
third-party UI, and an escape hatch on a component is the hole. Layout is
expressed with `padding`, `gap`, `align` and the other named props.

**Props must be serialisable.** A worker sends `{ type: 'Button', props: {…} }`
across a message boundary. Strings, numbers, booleans, and enumerated token
names cross it; DOM nodes, class instances and closures do not. Callbacks are
the exception — they become handles the host calls back through.

**Values come from enumerated scales, not free-form CSS.** `padding="400"` can
be validated at the boundary; `padding="13.5px"` cannot. This is also what keeps
an extension inside the design system rather than merely near it.

**No children-as-function, no cloneElement, no context reaching in.** A tree
that can be described as data can be sent as data. Anything requiring the child
to be a React element with a specific shape cannot cross the boundary.

Components that genuinely cannot satisfy this — anything needing measurement or
imperative focus control — belong in `components/`, which is admin-only and not
offered to extensions.
