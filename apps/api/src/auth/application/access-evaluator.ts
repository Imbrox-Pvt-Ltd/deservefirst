/**
 * Auth · application/access-evaluator.ts
 * ONE effective access decision, applied in a fixed order. Every store action
 * runs through this; no module may rely on its own permission logic alone.
 *
 * The order is not arbitrary, and the precedence rules are adopted from the
 * frozen contracts baseline:
 *   1. store boundary   — is this actor even in this store's context, and is
 *                         the store open: a suspended one refuses everybody
 *   2. actor access     — support sessions carry explicit, wildcard-free lists
 *   3. permission       — does any assigned role grant it
 *   4. module enabled   — a globally disabled module always wins over a store
 *   5. plan entitlement — plan denial always wins over a store enable
 * Layer: application.
 */

import type { RequestContext, StoreId } from '@deservefirst/contracts';

export type DenialReason =
  | 'no-store-context'
  | 'store-mismatch'
  | 'store-suspended'
  | 'support-session-expired'
  | 'permission-missing'
  | 'module-disabled'
  | 'not-entitled'
  | 'approval-required';

/**
 * What a refused actor READS, as a catalogue key (§4.9.4 / R32 / **B77-001**).
 *
 * Separate from `DenialReason` on purpose, and the distinction is the whole
 * shape: a `DenialReason` is a VOCABULARY other code switches on — `main.ts`
 * turns `not-entitled` into a 402 — while this is the sentence a person reads.
 * One `DenialReason` can carry two of these: a missing permission means
 * something different to a merchant whose role is short and to a support agent
 * whose session was issued with an explicit list, and merging them would have
 * cost the reader the only useful half of the message.
 *
 * Batch 77 keyed the failure PAGE and left this English underneath it, which
 * is how a French merchant read « Impossible de charger les cartes-cadeaux. »
 * above `No assigned role grants "giftCards.read".`
 */
export type AccessRefusal =
  | 'access.denied.noStoreContext'
  | 'access.denied.storeMismatch'
  | 'access.denied.storeSuspended'
  | 'access.denied.supportSessionExpired'
  | 'access.denied.supportPermissionMissing'
  | 'access.denied.permissionMissing'
  | 'access.denied.moduleDisabledPlatform'
  | 'access.denied.moduleDisabledStore'
  | 'access.denied.notEntitled';

/**
 * The values a refusal carries, and the whole list on purpose.
 *
 * Every member is an IDENTIFIER this platform already uses in its own URLs and
 * config — a permission name, a module id, a store id. None is a
 * platform-written English phrase, which is the rule **B58-005** exists to
 * hold: `{permission}` = `giftCards.read` is a code a merchant can quote to
 * whoever administers their roles; assembling `No assigned role grants` into a
 * param would just move the English one level in.
 */
export interface AccessRefusalParams {
  readonly permission?: string;
  readonly module?: string;
  readonly store?: string;
  readonly scope?: string;
}

export interface AccessDecision {
  readonly allowed: boolean;
  readonly reason: DenialReason | null;
  /** The catalogue key for what a person reads. Null when allowed. */
  readonly key: AccessRefusal | null;
  readonly params: AccessRefusalParams;
  readonly detail: string | null;
  /** Set when the action is permitted but needs a second authorised actor. */
  readonly requiresApproval: boolean;
}

/**
 * The English fragment a LOG carries for a refusal.
 *
 * Beside the union rather than at the deny site, for the reason the discounts
 * and redirects modules both landed on: a `message` written where it is thrown
 * is exactly the string that reaches the merchant. Here there is one copy, it
 * is plainly an operator's sentence, and what a person reads is looked up from
 * `key`.
 */
export function denialDetail(key: AccessRefusal, params: AccessRefusalParams): string {
  switch (key) {
    case 'access.denied.noStoreContext':
      return 'this action is store-scoped and no store context is active';
    case 'access.denied.storeMismatch':
      return `action targets store "${String(params.store)}" but the request is scoped to "${String(params.scope)}"`;
    case 'access.denied.storeSuspended':
      return 'this store is suspended';
    case 'access.denied.supportSessionExpired':
      return 'the support session has expired or been revoked';
    case 'access.denied.supportPermissionMissing':
      return `support access carries an explicit permission list and does not include "${String(params.permission)}"`;
    case 'access.denied.permissionMissing':
      return `no assigned role grants "${String(params.permission)}"`;
    case 'access.denied.moduleDisabledPlatform':
      return `module "${String(params.module)}" is disabled platform-wide`;
    case 'access.denied.moduleDisabledStore':
      return `module "${String(params.module)}" is not enabled for this store`;
    case 'access.denied.notEntitled':
      return `this store's plan does not include "${String(params.module)}"`;
  }
}

const ALLOW: AccessDecision = {
  allowed: true,
  reason: null,
  key: null,
  params: {},
  detail: null,
  requiresApproval: false,
};

const deny = (
  reason: DenialReason,
  key: AccessRefusal,
  params: AccessRefusalParams = {},
): AccessDecision => ({
  allowed: false,
  reason,
  key,
  params,
  detail: denialDetail(key, params),
  requiresApproval: false,
});

export interface AccessRequest {
  readonly context: RequestContext;
  readonly permission: string;
  /** The store the action targets, when it differs from the ambient context. */
  readonly targetStoreId?: StoreId;
  readonly moduleId?: string;
}

export interface AccessPorts {
  /** An operator stopped this store. Read live: a cached yes is not a stop. */
  isStoreSuspended(storeId: StoreId): Promise<boolean>;
  /**
   * Platform-wide availability: the module both loaded cleanly AND is permitted
   * by the platform admin. Async because the operator's decision is stored, and
   * answering it from memory would mean a kill switch that lags a deploy behind.
   */
  isModuleEnabledGlobally(moduleId: string): Promise<boolean>;
  isModuleEnabledForStore(storeId: StoreId, moduleId: string): Promise<boolean>;
  isEntitled(storeId: StoreId, moduleId: string): Promise<boolean>;
  permissionRequiresApproval(permission: string): boolean;
  supportSessionValid(sessionId: string, now: Date): Promise<boolean>;
}

export class AccessEvaluator {
  constructor(
    private readonly ports: AccessPorts,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async evaluate(request: AccessRequest): Promise<AccessDecision> {
    const { context, permission } = request;

    // 1. Store boundary. Organization membership alone never grants store data
    //    access — a store context must be active.
    const storeId = request.targetStoreId ?? context.storeId;
    if (storeId === null) {
      return deny('no-store-context', 'access.denied.noStoreContext');
    }
    if (context.storeId !== null && storeId !== context.storeId) {
      return deny('store-mismatch', 'access.denied.storeMismatch', {
        store: String(storeId),
        scope: String(context.storeId),
      });
    }

    // Before permissions, so everybody in a stopped store reads the same true
    // sentence rather than being sent to ask for a role.
    if (await this.ports.isStoreSuspended(storeId)) {
      return deny('store-suspended', 'access.denied.storeSuspended');
    }

    // 2. Support access is time-bound and enumerated. A stale session is not a
    //    reduced-permission session; it is no session.
    if (context.supportSessionId !== null) {
      const valid = await this.ports.supportSessionValid(context.supportSessionId, this.now());
      if (!valid) {
        return deny('support-session-expired', 'access.denied.supportSessionExpired');
      }
      if (!context.permissions.includes(permission)) {
        return deny('permission-missing', 'access.denied.supportPermissionMissing', { permission });
      }
    }

    // 3. Permission. Wildcards are deliberately not supported — "*" is how a
    //    support role quietly becomes an admin role.
    if (!context.permissions.includes(permission)) {
      return deny('permission-missing', 'access.denied.permissionMissing', { permission });
    }

    // 3b. An app is a guest of the `apps` module, whatever it is calling. With
    //     that module gone its token still names real permissions, and would
    //     otherwise keep reading every other module's data.
    if (context.actorType === 'app' && request.moduleId !== 'apps') {
      const refusal = await this.moduleRefusal(storeId, 'apps');
      if (refusal) return refusal;
    }

    if (request.moduleId) {
      // 4. Global disable beats a store enable, always.
      const refusal = await this.moduleRefusal(storeId, request.moduleId);
      if (refusal) return refusal;

      // 5. Plan denial beats a store enable, always.
      if (!(await this.ports.isEntitled(storeId, request.moduleId))) {
        return deny('not-entitled', 'access.denied.notEntitled', { module: request.moduleId });
      }
    }

    if (this.ports.permissionRequiresApproval(permission)) {
      return { allowed: true, reason: null, key: null, params: {}, detail: null, requiresApproval: true };
    }

    return ALLOW;
  }

  private async moduleRefusal(
    storeId: StoreId | null,
    moduleId: string,
  ): Promise<AccessDecision | null> {
    if (!(await this.ports.isModuleEnabledGlobally(moduleId))) {
      return deny('module-disabled', 'access.denied.moduleDisabledPlatform', { module: moduleId });
    }
    if (storeId !== null && !(await this.ports.isModuleEnabledForStore(storeId, moduleId))) {
      return deny('module-disabled', 'access.denied.moduleDisabledStore', { module: moduleId });
    }
    return null;
  }

  /**
   * The module question alone, for a route that has no permission to ask about:
   * one an app reaches by its token, or one that belongs to an organisation and
   * so has no store. Throws like `assert`.
   */
  async assertModule(moduleId: string, storeId: StoreId | null = null): Promise<void> {
    const refusal = await this.moduleRefusal(storeId, moduleId);
    if (refusal) throw new AccessDeniedError(moduleId, refusal);
  }

  /** Throws instead of returning — the shape most call sites want. */
  async assert(request: AccessRequest): Promise<AccessDecision> {
    const decision = await this.evaluate(request);
    if (!decision.allowed) {
      throw new AccessDeniedError(request.permission, decision);
    }
    return decision;
  }
}

export class AccessDeniedError extends Error {
  readonly status: number;
  /**
   * The catalogue key and its values, where the transport looks for them.
   *
   * `reason` here is the KEY, not the `DenialReason` — `decision.reason` keeps
   * that, because `main.ts` switches on it to answer 402 for an entitlement
   * failure. Two fields because they answer two questions: one is what the
   * platform does about it, the other is what the person is told.
   */
  readonly reason: AccessRefusal | null;
  readonly params: AccessRefusalParams;

  constructor(
    readonly permission: string,
    readonly decision: AccessDecision,
  ) {
    super(decision.detail ?? `access denied for "${permission}"`);
    this.name = 'AccessDeniedError';
    this.reason = decision.key;
    this.params = decision.params;
    // Entitlement failures are a billing problem, not an authorisation one, and
    // the client should be able to tell the difference without parsing a string.
    this.status = decision.reason === 'not-entitled' ? 402 : 403;
  }
}
