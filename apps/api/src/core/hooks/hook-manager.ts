/**
 * Core · hooks/hook-manager.ts
 * The engine modules extend the platform through (§4.11 / **B-HOOK-001**).
 *
 * The product decision this implements: DeserveFirst gets the extensibility depth of the
 * reference modular commerce and content platforms — global → entity → instance scopes, actions and filters, lists
 * as filterable data — without their plugin-maintenance hell and without the dead end
 * where showing one extra thing means building a whole custom screen.
 *
 * Four things here are not obvious and each is the difference between a hook
 * engine and a footgun:
 *
 * **The tier is checked, not declared.** §4.11.2 is non-negotiable: a partner's
 * code never runs in process. A registration claiming `tier: 'platform'` is
 * checked against the module id it names, and a module the platform does not
 * know is refused. Developer-facing names may look alike; the engine does not
 * care what a caller calls itself.
 *
 * **The key must be declared.** A registry of allowed keys, not hundreds of
 * ad-hoc strings. This is what stops the quiet failure where a module registers
 * against `admin.menus` — plural — and never runs, which nobody notices because
 * nothing errors. Registration refuses; the typo is a boot failure, not a
 * year-long silence.
 *
 * **Scope expansion happens here, once.** A call site fires `admin.menu` with a
 * context and the manager runs the global, entity and instance forms in order.
 * §4.11.1 asks for exactly this so app code does not chain three string names
 * at every call site, which is how three subtly different chains appear.
 *
 * **A filter that throws stops the chain; an action that throws does not.** A
 * filter has produced no value to carry forward, so continuing would mean
 * silently using the input as though the handler had agreed with it. An action
 * is a side effect nobody is waiting on, and one module's failure must not
 * take the request down — the same rule the event bus already follows.
 * Layer: core.
 */

import {
  expandHookTargets,
  hookAlias,
  parseHookAlias,
  targetFromContext,
  type HookContext,
  type HookKeyDeclaration,
  type HookRegistrationInput,
  type HookTarget,
  type HookTier,
} from '@deservefirst/contracts';

interface Registration {
  readonly moduleId: string;
  readonly tier: HookTier;
  readonly kind: 'action' | 'filter';
  readonly priority: number;
  readonly sequence: number;
  readonly handler: (value: unknown, context: HookContext) => unknown;
}

/**
 * Refused registration or refused call.
 *
 * Its own error because these are programming mistakes at boot, not merchant
 * input: the message is for whoever is wiring a module, and it says what to do.
 */
export class HookRefused extends Error {
  readonly status = 500;
  constructor(message: string) {
    super(message);
    this.name = 'HookRefused';
  }
}

/**
 * How the engine knows who is calling.
 *
 * A port rather than a list baked in here, because "which modules are
 * first-party" is a fact about the running platform — the module registry knows
 * it — and duplicating that knowledge would give two answers the day a module
 * is added. Absent means nothing is first party, which fails closed: an engine
 * that cannot tell who is calling must refuse everyone rather than trust
 * everyone.
 */
export interface HookTierPort {
  isPlatformModule(moduleId: string): boolean;
}

export class HookManager {
  private readonly keys = new Map<string, HookKeyDeclaration>();
  private readonly registrations = new Map<string, Registration[]>();
  private sequence = 0;

  constructor(
    private readonly tiers: HookTierPort = { isPlatformModule: () => false },
    /**
     * Where a failing ACTION is reported.
     *
     * Actions do not throw out — see the file header — so without this a
     * handler could fail forever in silence, which is the same shape as a
     * subscriber that never runs.
     */
    private readonly reportError: (error: unknown, context: { key: string; moduleId: string }) => void = () => {},
  ) {}

  /**
   * Declares a hook key. Redeclaring the same key with the same kind is fine —
   * two modules may both document that they fire it — but changing its kind is
   * refused, because a caller cannot know which one it got.
   */
  declare(declaration: HookKeyDeclaration): void {
    const existing = this.keys.get(declaration.key);
    if (existing && existing.kind !== declaration.kind) {
      throw new HookRefused(
        `Hook "${declaration.key}" is already declared as a ${existing.kind} and cannot also be a ${declaration.kind}.`,
      );
    }
    this.keys.set(declaration.key, declaration);
  }

  /** Every declared key, for the catalogue endpoint and the fitness rules. */
  declared(): readonly HookKeyDeclaration[] {
    return [...this.keys.values()].sort((left, right) => left.key.localeCompare(right.key));
  }

  /**
   * Registers a handler, or refuses and says why.
   *
   * Every refusal below is a real failure mode rather than defensive
   * programming, and each one fails at BOOT — the moment a module is wired —
   * rather than at the first request that would have needed it.
   */
  register<TValue>(input: HookRegistrationInput<TValue>): () => void {
    const target = this.targetOf(input.target);
    const declaration = this.keys.get(target.key);

    if (!declaration) {
      throw new HookRefused(
        `"${target.key}" is not a declared hook. Declare it in the registry before registering against it — ` +
          'an undeclared key is a handler that never runs and never says so.',
      );
    }

    if (declaration.kind !== input.kind) {
      throw new HookRefused(
        `"${target.key}" is a ${declaration.kind}, and "${input.moduleId}" registered a ${input.kind}. ` +
          'A filter returns a value and an action does not; the two are not interchangeable.',
      );
    }

    /**
     * **§4.11.2, and the reason this class exists rather than a Map of
     * callbacks.** A partner's code does not run in process — not for a menu,
     * not for anything. Partners extend through Functions, UI slots, webhooks
     * and metafields, which are sandboxed, observable and revocable; an
     * in-process filter is none of those, and one that mutated an order status
     * or a price would do it inside the platform's own transaction.
     *
     * The claim is checked against the registry rather than believed, so a
     * package that declares `tier: 'platform'` and is not a first-party module
     * is refused here.
     */
    const allowedTiers = declaration.tiers ?? ['platform'];
    if (!allowedTiers.includes(input.tier)) {
      throw new HookRefused(
        `"${target.key}" accepts ${allowedTiers.join(' / ')} handlers, and "${input.moduleId}" registered as ${input.tier}. ` +
          'Partner extensions run through Functions, UI extensions, webhooks and metafields — never in process.',
      );
    }

    if (input.tier === 'platform' && !this.tiers.isPlatformModule(input.moduleId)) {
      throw new HookRefused(
        `"${input.moduleId}" registered a platform hook and is not a first-party module. ` +
          'The tier is checked against the module registry, not taken from the registration.',
      );
    }

    const alias = hookAlias(target);
    const registration: Registration = {
      moduleId: input.moduleId,
      tier: input.tier,
      kind: input.kind,
      priority: input.priority ?? 10,
      // Ties break by registration order rather than arbitrarily, so a module
      // adding two handlers at the same priority gets them in the order it
      // wrote them.
      sequence: (this.sequence += 1),
      handler: input.handler as Registration['handler'],
    };

    const list = this.registrations.get(alias) ?? [];
    list.push(registration);
    list.sort((left, right) => left.priority - right.priority || left.sequence - right.sequence);
    this.registrations.set(alias, list);

    return () => {
      const current = this.registrations.get(alias) ?? [];
      this.registrations.set(
        alias,
        current.filter((entry) => entry !== registration),
      );
    };
  }

  /**
   * Runs the filter chain for a key and returns the transformed value.
   *
   * The context decides the chain: a call with `{entity: 'product', entityId:
   * '123'}` runs `admin.menu`, `product.admin.menu` and
   * `product:123.admin.menu` in that order, widest first, each handler seeing
   * what the previous one returned.
   *
   * A handler that throws stops the chain and the error propagates. That is
   * deliberate and is the opposite of the action rule: a filter that failed has
   * produced no value, and carrying on would silently use the input as though
   * the handler had approved it — which is exactly the "reported success it did
   * not deliver" shape this codebase keeps finding (B42-002, B44-004).
   */
  async applyFilters<TValue>(key: string, value: TValue, context: HookContext = {}): Promise<TValue> {
    this.assertDeclared(key, 'filter');

    let current = value;
    for (const target of expandHookTargets(targetFromContext(key, context))) {
      for (const registration of this.registrations.get(hookAlias(target)) ?? []) {
        current = (await registration.handler(current, context)) as TValue;
      }
    }
    return current;
  }

  /**
   * Runs the action chain for its side effects.
   *
   * A failing handler is reported and the chain continues: an action is a
   * notification, and one module's broken listener must not take down the
   * request that triggered it. Where a hook genuinely needs to stop the work —
   * a before_save that refuses — the key declares `allowsShortCircuit` and the
   * CALLER checks the result, rather than every action gaining the power to
   * abort by throwing.
   */
  async doAction(key: string, payload: unknown, context: HookContext = {}): Promise<void> {
    this.assertDeclared(key, 'action');

    for (const target of expandHookTargets(targetFromContext(key, context))) {
      for (const registration of this.registrations.get(hookAlias(target)) ?? []) {
        try {
          await registration.handler(payload, context);
        } catch (error) {
          this.reportError(error, { key, moduleId: registration.moduleId });
        }
      }
    }
  }

  /** Who is registered against a key, for the catalogue and for tests. */
  handlersFor(target: HookTarget | string): readonly { moduleId: string; tier: HookTier; priority: number }[] {
    const alias = hookAlias(this.targetOf(target));
    return (this.registrations.get(alias) ?? []).map((registration) => ({
      moduleId: registration.moduleId,
      tier: registration.tier,
      priority: registration.priority,
    }));
  }

  private targetOf(target: HookTarget | string): HookTarget {
    return typeof target === 'string' ? parseHookAlias(target, this.keys.keys()) : target;
  }

  /**
   * A call against an undeclared key is a mistake in the CALLER.
   *
   * Refused rather than quietly returning the input, for the reason the whole
   * file exists: a call site that fires `admin.menus` and silently gets its own
   * value back looks like a hook that nobody has registered against, and is
   * indistinguishable from one until somebody tries to extend it.
   */
  private assertDeclared(key: string, kind: 'action' | 'filter'): void {
    const declaration = this.keys.get(key);
    if (!declaration) {
      throw new HookRefused(`"${key}" is not a declared hook, so nothing can be registered against it.`);
    }
    if (declaration.kind !== kind) {
      throw new HookRefused(`"${key}" is a ${declaration.kind}; it cannot be run as a ${kind}.`);
    }
  }
}
