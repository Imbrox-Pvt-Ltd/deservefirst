/**
 * Core · hooks/hook-registry.ts
 * Every extension point this platform documents, and nothing else (§4.11.1).
 *
 * **A catalogue, not a convention.** The alternative — any string is a hook —
 * is what produces hundreds of opaque names, half of them typos that never fire
 * and never error. `HookManager.register` refuses a key that is not here, so a
 * module registering against `admin.menus` fails at boot with a message rather
 * than working silently for a year in the wrong direction.
 *
 * **What is deliberately absent is the point of §4.11.3.** There is no
 * `order.statuses`, no `request.statuses`, no `payment.methods` — nothing that
 * would let a handler invent or delete a core domain code. Those enums are
 * owned vocabularies (§4.7 / R31): reports, transitions, facets, i18n keys and
 * every installed app depend on the set being fixed. The reference content platform allows it
 * and the result is a status a merchant's own theme has never heard of.
 *
 * The merchant pain behind that request is real — advanced operations do want
 * their own stages — and DeserveFirst answers it with a first-class,
 * store-configured workflow vocabulary shown ALONGSIDE the core status, which
 * is its own product (§4.11.3). Not with a filter that any module can push into
 * the enum.
 * Layer: core.
 */

import type { HookKeyDeclaration } from '@deservefirst/contracts';

/**
 * The keys this platform ships.
 *
 * Small on purpose. §4.11.4 says manifests stay primary for declaration and
 * hooks refine at runtime where declaration is too static, so a key earns its
 * place by having a call site that cannot be expressed as a manifest entry —
 * not by being a place somebody might one day want to hook.
 */
export const CORE_HOOK_KEYS: readonly HookKeyDeclaration[] = [
  /**
   * One key, because one call site fires it.
   *
   * A second — `admin.menu.entry`, for refining a single row by id — was
   * written and removed before this shipped: nothing fired it and nothing
   * registered against it, which is a documented capability that does not
   * exist. That is the B40-005 / B43-005 shape, and a catalogue is exactly the
   * wrong place for it, because a catalogue is what an integrator trusts. The
   * whole-list filter already allows per-row work; a key earns its place when a
   * caller needs it.
   */
  {
    key: 'admin.menu',
    kind: 'filter',
    description:
      "The store admin's navigation, after manifests are collected. Handlers may add, relabel, " +
      'hide or reorder entries; the value is the full list and the context carries the store and user.',
  },
];

/**
 * Whether a key would let a handler rewrite a core domain vocabulary.
 *
 * Used by the fitness rule and by `declare`-time review rather than at runtime:
 * the check is on the CATALOGUE, because by the time a call exists it is too
 * late to argue about whether the key should have been added.
 *
 * Deliberately a name check. A key called `order.statuses` is that platform's
 * mistake whatever its handler happens to do today, and the point is to keep
 * the shape out of the catalogue rather than to police each handler.
 */
const CLOSED_VOCABULARY = /\b(status|statuses|state|states|kinds?|methods?)\b/i;

export function wouldOpenCoreVocabulary(key: string): boolean {
  /**
   * `*.presentation.*` is allowed and is the intended escape hatch: relabelling
   * a KNOWN status, colouring its badge, hiding it for a role. §4.11.3 draws
   * the line at inventing or removing codes, not at how they are displayed.
   */
  if (key.includes('.presentation.')) return false;
  return CLOSED_VOCABULARY.test(key);
}
