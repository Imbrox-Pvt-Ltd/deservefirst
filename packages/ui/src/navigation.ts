/**
 * UI · navigation.ts
 * Re-export. The navigation model moved to `@deservefirst/contracts` (B82-013)
 * so the API can read the core rail; it was never React, and its only import
 * was the URL grammar, which was already there.
 *
 * This file stays because `apps/web`, `AdminFrame`, `PartnerFrame`,
 * `SettingsScreen` and five test suites import the model from here, and a move
 * that renames every call site is a bigger change than the gap asked for.
 * Import from either path; they are the same objects.
 *
 * Named rather than `export *` on purpose: this file is re-exported by the
 * package barrel, and a blanket re-export would push the whole contracts
 * surface — Money, roles, the URL grammar — out through the design system,
 * which is a second way to import things that already have one home.
 * Layer: ui (re-export only).
 */

export {
  type NavItem,
  type NavSection,
  type ContributedNavItem,
  type SettingsNavRow,
  coreNavigation,
  composeNavigation,
  assertNavigationParents,
  corePartnerNavigation,
  composePartnerNavigation,
  coreDeveloperNavigation,
  composeDeveloperNavigation,
  developerAppNavigation,
  SETTINGS_NAV,
  SETTINGS_ORG_NAV,
} from '@deservefirst/contracts';
