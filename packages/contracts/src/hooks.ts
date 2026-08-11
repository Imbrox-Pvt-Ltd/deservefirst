/**
 * Contracts · hooks.ts
 * The shape of an extension point: what can be hooked, by whom, and where.
 *
 * **B-HOOK-001 / §4.11.** The product decision behind this is that modules
 * extend the platform by registering against a manager, not by editing the
 * shell's arrays — the extensibility depth of the reference modular
 * commerce and content platforms without their plugin-maintenance hell and without the dead end of building a whole custom screen to show one
 * extra thing.
 *
 * Three shapes live here because they are a CONTRACT rather than an
 * implementation: a module declaring a hook, a caller firing one, and the
 * fitness rules that check both have to agree on them, and none of those may
 * import the API's core.
 * Layer: contracts.
 */

/**
 * Who is registering.
 *
 * The engine checks this rather than trusting the caller's word — see
 * `HookManager.register`. §4.11.2 is non-negotiable: a first-party module runs
 * in process and may transform data; a partner's code does not, ever, whatever
 * the developer-facing name looks like. A partner extends through Functions,
 * UI slots, webhooks and metafields, all of which are sandboxed, observable and
 * revocable. In-process registration is none of those.
 */
export type HookTier = 'platform' | 'partner';

/** Actions have effects; filters transform a value and return it (§4.11.1). */
export type HookKind = 'action' | 'filter';

/**
 * Where a hook applies, structurally.
 *
 * §4.11.1 requires this to be a record rather than a string, and the reason is
 * scope inheritance: `product:123.form.before_render` has to expand to the
 * entity and global forms of itself, and doing that by slicing strings at every
 * call site is how three subtly different parsers appear. Strings remain the
 * public spelling — `alias()` below is the one place they are produced, and
 * `parseHookAlias` the one place they are read.
 */
export interface HookTarget {
  /** The base capability, e.g. `admin.menu`, `form.before_render`. */
  readonly key: string;
  /** The entity this applies to, when it applies to one. */
  readonly entity?: string;
  /** One record of that entity — the narrowest scope there is. */
  readonly entityId?: string;
  /** Where it fires: `admin`, `api`, `checkout`, `frontend`. */
  readonly surface?: 'admin' | 'api' | 'checkout' | 'frontend';
}

/**
 * What a handler is told about the moment it is running in.
 *
 * §4.11.1 asks for a context object rather than an ever-growing positional
 * argument list, and the reason is not tidiness: a hook signature that grows an
 * argument breaks every registered handler in every module, so the ones that
 * exist quietly stop being called correctly. A record grows without breaking
 * anybody.
 *
 * `store` and `user` are present so a handler can vary by tenant and by role —
 * which is the whole point of a runtime hook over a static manifest — and
 * deliberately as ids only. A handler that wants the record fetches it through
 * a port that respects the query guard; handing over a hydrated user would be a
 * way to widen PII by accident (§4.11.2).
 */
export interface HookContext {
  readonly entity?: string;
  readonly entityId?: string;
  readonly area?: string;
  readonly mode?: 'create' | 'edit' | 'view' | 'list';
  readonly surface?: HookTarget['surface'];
  readonly storeId?: string | null;
  readonly userId?: string | null;
  /** Anything the call site knows that the hook key documents. */
  readonly data?: Readonly<Record<string, unknown>>;
}

export interface HookRegistrationInput<TValue = unknown> {
  /** The registering module or app. Checked against the tier, not trusted. */
  readonly moduleId: string;
  readonly tier: HookTier;
  readonly kind: HookKind;
  readonly target: HookTarget | string;
  /** Lower runs first. Equal priorities run in registration order. */
  readonly priority?: number;
  readonly handler: (value: TValue, context: HookContext) => TValue | Promise<TValue>;
}

/**
 * A hook key the platform documents and allows.
 *
 * §4.11.1 asks for a catalogue rather than hundreds of ad-hoc opaque strings,
 * and this is the enforcement of it: `register` refuses a key that is not
 * declared. That refusal is what stops the failure mode where a module
 * registers against `admin.menus` (plural), never runs, and nobody notices for
 * a year — the same class as B40-005, caught at registration instead of never.
 */
export interface HookKeyDeclaration {
  readonly key: string;
  readonly kind: HookKind;
  /** What the value is, in one line, for the catalogue. */
  readonly description: string;
  /**
   * Whether a handler may stop the chain (§4.11.1 short-circuit).
   *
   * Per key rather than global, because "stop" means something different for a
   * before_save action (abort the save) and for a menu filter (nothing — a
   * module hiding the rest of the menu is not a feature).
   */
  readonly allowsShortCircuit?: boolean;
  /**
   * Which tiers may register. Absent means platform only.
   *
   * There is no key today that partners may register in process, and the field
   * exists so that fact is written down per key rather than assumed.
   */
  readonly tiers?: readonly HookTier[];
}

/** The public spelling of a target: `product:123.form.before_render`. */
export function hookAlias(target: HookTarget): string {
  if (target.entityId && target.entity) return `${target.entity}:${target.entityId}.${target.key}`;
  if (target.entity) return `${target.entity}.${target.key}`;
  return target.key;
}

/**
 * Reads the public spelling back into a target.
 *
 * Deliberately conservative: a name with no recognisable entity prefix is a
 * bare key, not a guess. `admin.menu` must not parse as entity `admin` with key
 * `menu`, or every global hook would silently become an entity-scoped one that
 * never fires.
 */
export function parseHookAlias(alias: string, knownKeys: Iterable<string>): HookTarget {
  const keys = new Set(knownKeys);
  if (keys.has(alias)) return { key: alias };

  const dot = alias.indexOf('.');
  if (dot <= 0) return { key: alias };

  const prefix = alias.slice(0, dot);
  const key = alias.slice(dot + 1);
  const colon = prefix.indexOf(':');

  return colon > 0
    ? { key, entity: prefix.slice(0, colon), entityId: prefix.slice(colon + 1) }
    : { key, entity: prefix };
}

/**
 * The chain a call fires, widest first: global → entity → instance.
 *
 * §4.11.1's illustrative order. Widest first because a specific handler should
 * see what the general ones did and be able to overrule them — the instance
 * knows most about itself. `doAction`'s reverse-order needs are per key and
 * documented there rather than assumed here.
 */
export function expandHookTargets(target: HookTarget): HookTarget[] {
  const chain: HookTarget[] = [{ key: target.key, ...(target.surface ? { surface: target.surface } : {}) }];

  if (target.entity) {
    chain.push({
      key: target.key,
      entity: target.entity,
      ...(target.surface ? { surface: target.surface } : {}),
    });
    if (target.entityId) {
      chain.push({
        key: target.key,
        entity: target.entity,
        entityId: target.entityId,
        ...(target.surface ? { surface: target.surface } : {}),
      });
    }
  }

  return chain;
}

/** The target a context implies for a base key — so call sites do not chain names. */
export function targetFromContext(key: string, context: HookContext): HookTarget {
  return {
    key,
    ...(context.entity ? { entity: context.entity } : {}),
    ...(context.entityId ? { entityId: context.entityId } : {}),
    ...(context.surface ? { surface: context.surface } : {}),
  };
}
