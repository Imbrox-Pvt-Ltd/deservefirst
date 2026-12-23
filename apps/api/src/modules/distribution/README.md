# Distribution

What a partner organisation **sells**, as opposed to what it builds.

Batch 03 split building onto the Dev Dashboard and left distribution on the
Partner dashboard. This module is that half: the referrals a partner puts
forward (**Sales**), the themes they offer merchants (**Themes**), and what the
platform owes them for it (**Payouts**).

## Why these three live together

They are one business process seen at three moments. A referral becomes a
merchant, a merchant earns the partner a share, and the share is settled. Split
across three modules, every one of them would depend on the other two.

## What is here today

Declarations only: navigation, routes and permissions for the partner surface.
Nothing records a lead, prices a theme listing or moves money yet — the screens
say so rather than pretending, and this module is the seam those capabilities
land behind when they are built.

- **Leads** — a referral and its kind (`PARTNER_LEAD_KINDS` in contracts).
- **Theme listings** — a catalogue entry, not a store's installed theme.
- **Payouts** — a settlement view over a provider this install does not have.

## The store rail's Add app (**B82-006**)

Selling an app is not installing one. This module contributes partner-surface
rows only, and declares no store-admin Add app: there is no merchant-started
install route for such a row to open, and pointing it at `/` would take the
merchant out of their store.

## Extending it

Adding a partner destination is a manifest entry plus an App Router page. No
edit to `PartnerShell`, `corePartnerNavigation`, or any list in `packages/ui` —
that is the whole point of the composition seam (§31.2, §4.6).
