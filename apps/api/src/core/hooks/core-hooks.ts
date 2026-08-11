/**
 * Core · hooks/core-hooks.ts
 * The platform's own handlers — the first things registered against its own
 * hooks (**B-HOOK-001** / §4.11).
 *
 * These exist because the engine had to be proved on a production list rather
 * than in a test (§4.11.5: an uncalled HookManager is R10 debt, the same lesson
 * as B40-005). What is here is not a demonstration written to have a call site:
 * it is a real fix that the hook is the right shape for.
 *
 * **Surface scoping.** `/platform/navigation` answers with every module's
 * contribution — store, partner and developer alike — and each of the three
 * shells filtered the list itself, in the browser, with a comment in the store
 * shell describing the bug that taught them to: partner entries reached a
 * merchant's rail, so Sales and Themes rendered in a shop's admin pointing at
 * `/partners/:partnerId/…` with the placeholder never substituted.
 *
 * Three copies of one rule is three chances to lose it, and any fourth consumer
 * — a second admin, a mobile client, an app reading the platform surface —
 * starts from the broken default. The knowledge belongs where the question is
 * asked. A hook is the right shape rather than an `if` in the endpoint because
 * the answer depends on WHO is asking, which is exactly the runtime condition
 * §4.11.4 says manifests cannot express.
 * Layer: core.
 */

import type { HookContext } from '@deservefirst/contracts';

import type { HookManager } from './hook-manager';

/** The shape the navigation hook passes along. Structural, not imported. */
export interface NavigationEntry {
  readonly moduleId: string;
  readonly surface?: 'store' | 'partner' | 'developer';
  readonly [key: string]: unknown;
}

/**
 * Registers the platform's own handlers.
 *
 * Called from the composition root with the same manager every module uses, so
 * core has no privileged path — it registers as `core`, at a tier the registry
 * checks, against a key in the same catalogue.
 */
export function registerCoreHooks(hooks: HookManager): void {
  hooks.register<readonly NavigationEntry[]>({
    moduleId: 'core',
    tier: 'platform',
    kind: 'filter',
    target: 'admin.menu',
    /**
     * Early, so every later handler sees only the entries for this surface.
     *
     * A module refining "the menu" should not have to know that four of the
     * rows belong to somebody else's shell.
     */
    priority: 0,
    handler: (entries, context: HookContext) => {
      /**
       * Which SHELL is asking, from `data` rather than from `context.surface`.
       *
       * Two different words that both mean "surface" meet here and are not the
       * same thing. `HookContext.surface` is where a hook fires — admin, api,
       * checkout, frontend. A navigation entry's `surface` is which rail it
       * belongs to — the merchant's, a partner's, a developer's. Both are right
       * in their own vocabulary; using one for the other would make
       * `admin.menu` unfireable from anywhere but the admin, which is true
       * today and would not survive the first mobile client.
       */
      const shell = context.data?.shell;
      if (typeof shell !== 'string' || shell === '') return entries;

      /**
       * Absent means `store`.
       *
       * Every navigation declaration written before surfaces existed meant the
       * merchant's rail, and the store shell already encoded exactly this. It
       * is the same rule, in one place now.
       */
      return entries.filter((entry) => (entry.surface ?? 'store') === shell);
    },
  });
}
