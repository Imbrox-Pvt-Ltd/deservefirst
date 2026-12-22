/**
 * UI · components/rail-sections.ts
 * Which navigation sections the admin rail draws (**B82-006**).
 *
 * One function, in a file of its own, for a reason the rest of this package
 * makes unavoidable: `AdminFrame.tsx` imports React, icons and the translator,
 * and its compiled form cannot be loaded outside a bundler — so a decision
 * taken inside it is a decision no test can ask about, and the dead control
 * this closes survived precisely because nothing could ask. Extracting it is
 * what the fix and the proof of the fix have in common.
 * Layer: ui (pure data; no React).
 */

import type { NavSection } from '../navigation';

/**
 * The sections worth drawing — the ones that lead somewhere.
 *
 * A section heading in this rail is a disclosure control: a button with a
 * chevron, saying "there is more under here". Drawn over an empty `items` list
 * it says that and is wrong, which is the dead affordance R5 forbids in a row
 * wearing a heading's clothes. `AdminFrame` already refuses to draw the Add row
 * when `createOptions` is empty for exactly this reason; this is the same rule
 * applied to the thing above the rows.
 *
 * Deliberately NOT done by deleting the section from `coreNavigation`: that
 * list is the reference product's information architecture and should keep
 * saying so. A module that installs an apps surface contributes into `apps` and
 * the heading comes back by itself, with no edit to core (R13). Emptiness is a
 * render-time fact — it depends on which modules are installed and which
 * permissions the seat holds — so it is decided where rendering happens.
 */
export function railSections(
  sections: readonly NavSection[],
): readonly NavSection[] {
  return sections.filter((section) => section.items.length > 0);
}
