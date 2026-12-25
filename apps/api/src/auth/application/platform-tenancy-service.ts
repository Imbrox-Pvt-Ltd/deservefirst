/**
 * Auth · application/platform-tenancy-service.ts
 * What an operator can see and stop: every store, and every person.
 *
 * Runs in a PLATFORM context throughout. These reads span tenants on purpose,
 * and `platformContext()` is how the tenant guard is told so. Who is allowed to
 * ask is settled before this is reached, by the platform guard in the transport.
 *
 * Not here: impersonation. Signing in as a merchant needs consent, a time limit
 * and its own trail, and is later work.
 * Layer: application.
 */

import type { StoreId, UserId } from '@deservefirst/contracts';

import type { ModuleAvailability, ReleaseState, StoreModuleRelease } from '../../core/platform-state';
import { platformContext, withRequestContext } from '../../core/tenant-context';
import { PlatformRuleError, assertMaySuspendUser, requireReason } from '../domain/platform-tenancy';
import type { StoreStatus, UserStatus } from '../domain/platform-tenancy';

export interface PlatformListRequest<TStatus extends string> {
  readonly text: string;
  readonly status: TStatus | null;
  readonly sort: { readonly field: string; readonly direction: 'asc' | 'desc' };
  readonly after: string | null;
  readonly before: string | null;
  readonly limit: number;
}

export interface PlatformPage<T> {
  readonly nodes: readonly T[];
  readonly pageInfo: {
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
    readonly startCursor: string | null;
    readonly endCursor: string | null;
  };
  /** Every match, not only this page's. */
  readonly totalCount: number;
}

export interface PlatformStoreRow {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly organizationName: string | null;
  readonly status: StoreStatus;
  readonly createdAt: Date;
}

export interface PlatformStoreRecord extends PlatformStoreRow {
  readonly type: string;
  readonly organizationId: string;
  readonly owner: { readonly id: string; readonly email: string; readonly name: string } | null;
  readonly domains: readonly { readonly host: string; readonly role: string; readonly status: string }[];
  /** The organization has a security rule on. If it has shut itself out, an operator lifts it. */
  readonly organizationRules: boolean;
  /** Modules the store has set for itself, either way. */
  readonly storeDecisions: ReadonlySet<string>;
}

/** `default` is on, `undecided` is off, and neither has a decision on file. */
export type ModuleDecider = 'platform' | 'store' | 'plan' | 'default' | 'undecided';

export interface PlatformStoreModule {
  readonly moduleId: string;
  readonly label: string;
  readonly available: boolean;
  readonly decidedBy: ModuleDecider;
  readonly reason: string | null;
  /**
   * The release, so this store can be added to it or taken off from here.
   * `version` is what the change is sent back with, as `expectedVersion`.
   */
  readonly releaseState: ReleaseState;
  readonly decided: boolean;
  readonly version: number;
  /** False for a module the platform cannot run without. */
  readonly switchable: boolean;
  /** This store is on the module's list. It only decides access in `selected`. */
  readonly listed: boolean;
}

export interface OperatorAction {
  readonly id: string;
  readonly action: string;
  readonly actorId: string;
  readonly actorLabel: string;
  readonly reason: string;
  readonly at: Date;
}

export interface PlatformStoreDetail extends Omit<PlatformStoreRecord, 'storeDecisions'> {
  /** Null: no plan is modelled yet, and inventing a name would mislead support. */
  readonly plan: string | null;
  readonly modules: readonly PlatformStoreModule[];
  readonly history: readonly OperatorAction[];
}

export interface PlatformUserRow {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly status: UserStatus;
  readonly isOperator: boolean;
  /** Why they are suspended. Null for anybody who is not. */
  readonly suspendedReason: string | null;
  readonly createdAt: Date;
  readonly memberships: readonly {
    readonly storeId: string;
    readonly storeName: string;
    readonly storeHandle: string;
    readonly status: string;
  }[];
}

export interface StatusChange<TStatus extends string> {
  readonly id: string;
  readonly from: TStatus;
  readonly to: TStatus;
  readonly action: string;
  readonly actorId: string;
  readonly reason: string;
  readonly at: Date;
}

export interface PlatformTenancyRepository {
  listStores(request: PlatformListRequest<StoreStatus>): Promise<PlatformPage<PlatformStoreRow>>;
  findStore(id: string): Promise<PlatformStoreRecord | null>;
  storeStatus(id: string): Promise<StoreStatus | null>;
  storeHandle(id: string): Promise<string | null>;
  listUsers(request: PlatformListRequest<UserStatus>): Promise<PlatformPage<PlatformUserRow>>;
  userStatus(id: string): Promise<UserStatus | null>;
  history(subjectType: 'store' | 'user', subjectId: string): Promise<readonly OperatorAction[]>;
  /** The status and its audit row, or neither. False when `from` no longer holds. */
  changeStoreStatus(change: StatusChange<StoreStatus>): Promise<boolean>;
  /**
   * Same promise, with sessions revoked in the same transaction and `allow`
   * asked while other operators' changes are held off. Null when `from` no
   * longer holds.
   */
  changeUserStatus(
    change: StatusChange<UserStatus>,
    allow: (facts: { targetIsOperator: boolean; othersWhoCanManageUsers: number }) => void,
  ): Promise<{ readonly sessionsRevoked: number } | null>;
}

export interface PlatformTenancyPorts {
  readonly repository: PlatformTenancyRepository;
  modules(): readonly { readonly id: string; readonly label: string }[];
  /** The operator's side of each module, read fresh. */
  moduleReleases(storeId: StoreId): Promise<readonly StoreModuleRelease[]>;
  moduleAvailability(storeId: StoreId, moduleId: string): Promise<ModuleAvailability>;
  isEntitled(storeId: StoreId, moduleId: string): Promise<boolean>;
  /** Drops everything this process has cached about how a store answers. */
  forgetStorefront(storeId: string): Promise<void>;
  /** Keeps what a store had waiting to send from all leaving at once. */
  spaceOutWebhooks(storeId: string): Promise<void>;
  audit(event: {
    action: string;
    userId: UserId | null;
    storeId: StoreId | null;
    severity: 'info' | 'warning' | 'critical';
    metadata: Record<string, unknown>;
  }): Promise<void>;
  now(): Date;
}

const across = <T>(work: () => Promise<T>): Promise<T> => withRequestContext(platformContext(), work);

export class PlatformTenancyService {
  constructor(private readonly ports: PlatformTenancyPorts) {}

  listStores(request: PlatformListRequest<StoreStatus>): Promise<PlatformPage<PlatformStoreRow>> {
    return across(() => this.ports.repository.listStores(request));
  }

  listUsers(request: PlatformListRequest<UserStatus>): Promise<PlatformPage<PlatformUserRow>> {
    return across(() => this.ports.repository.listUsers(request));
  }

  store(id: string): Promise<PlatformStoreDetail> {
    return across(async () => {
      const record = await this.ports.repository.findStore(id);
      if (!record) throw new PlatformRuleError('platform.refusal.storeNotFound');

      const { storeDecisions, ...store } = record;
      const releases = new Map(
        (await this.ports.moduleReleases(id as StoreId)).map((entry) => [entry.moduleId, entry]),
      );
      const [modules, history] = await Promise.all([
        Promise.all(
          this.ports.modules().map((module) =>
            this.moduleFor(
              id as StoreId,
              module,
              releases.get(module.id),
              storeDecisions.has(module.id),
            ),
          ),
        ),
        this.ports.repository.history('store', id),
      ]);
      return { ...store, plan: null, modules, history };
    });
  }

  /**
   * The effective answer, and the level it came from.
   *
   * `off` is whatever the state service says blocked it, so this cannot
   * disagree with the gate. `on` names the nearest explicit decision, and
   * `default` when nobody has made one. A module the platform withholds with
   * nothing on file is `undecided`: "blocked by the platform" would send
   * support looking for an operator's reason that was never written.
   */
  private async moduleFor(
    storeId: StoreId,
    module: { readonly id: string; readonly label: string },
    release: StoreModuleRelease | undefined,
    decidedByStore: boolean,
  ): Promise<PlatformStoreModule> {
    // The release itself, as the module's own screen reads it. A row may exist
    // only to carry a store list, with nothing decided.
    const decided = release?.decided ?? false;
    const base = {
      moduleId: module.id,
      label: module.label,
      releaseState: release?.releaseState ?? 'off',
      decided,
      version: release?.version ?? 0,
      switchable: release?.switchable ?? false,
      listed: release?.listed ?? false,
    };
    const state = await this.ports.moduleAvailability(storeId, module.id);
    if (!state.available) {
      if (state.blockedBy === 'platform' && !decided) {
        return { ...base, available: false, decidedBy: 'undecided', reason: null };
      }
      return { ...base, available: false, decidedBy: state.blockedBy, reason: state.reason };
    }
    if (!(await this.ports.isEntitled(storeId, module.id))) {
      return { ...base, available: false, decidedBy: 'plan', reason: null };
    }
    const decidedBy: ModuleDecider = decidedByStore
      ? 'store'
      : decided
        ? 'platform'
        : 'default';
    return { ...base, available: true, decidedBy, reason: null };
  }

  /**
   * Read from the table on every call, never cached: this is the gate, and a
   * second process holding "active" for a minute is a store that is not
   * suspended.
   */
  async isStoreSuspended(storeId: string): Promise<boolean> {
    return (await this.ports.repository.storeStatus(storeId)) === 'paused';
  }

  storeHandle(storeId: string): Promise<string | null> {
    return this.ports.repository.storeHandle(storeId);
  }

  async setStoreSuspended(input: {
    storeId: string;
    suspend: boolean;
    reason: unknown;
    actorId: string;
  }): Promise<PlatformStoreDetail> {
    const reason = requireReason(input.reason);
    const from: StoreStatus = input.suspend ? 'active' : 'paused';
    const to: StoreStatus = input.suspend ? 'paused' : 'active';
    const action = input.suspend ? 'store.suspended' : 'store.reactivated';

    await across(async () => {
      const current = await this.ports.repository.storeStatus(input.storeId);
      if (current === null) throw new PlatformRuleError('platform.refusal.storeNotFound');

      // First, while the store is still held: once it is active the next drain
      // may already be sending.
      if (!input.suspend && current === from) await this.ports.spaceOutWebhooks(input.storeId);

      // The write decides, not the read above: two operators can both read
      // "active", and only one of them suspended the store.
      const changed =
        current === from &&
        (await this.ports.repository.changeStoreStatus({
          id: input.storeId, from, to, action, actorId: input.actorId, reason, at: this.ports.now(),
        }));
      if (!changed) throw new PlatformRuleError('platform.refusal.storeStatus');

      await this.ports.forgetStorefront(input.storeId);
      await this.ports.audit({
        action: `platform.${action}`,
        userId: input.actorId as UserId,
        storeId: input.storeId as StoreId,
        severity: 'warning',
        metadata: { reason },
      });
    });
    return this.store(input.storeId);
  }

  async setUserSuspended(input: {
    userId: string;
    suspend: boolean;
    reason: unknown;
    actorId: string;
  }): Promise<{ id: string; status: UserStatus; sessionsRevoked: number }> {
    const reason = requireReason(input.reason);
    const from: UserStatus = input.suspend ? 'active' : 'suspended';
    const to: UserStatus = input.suspend ? 'suspended' : 'active';
    const action = input.suspend ? 'user.suspended' : 'user.reactivated';

    return across(async () => {
      const current = await this.ports.repository.userStatus(input.userId);
      if (current === null) throw new PlatformRuleError('platform.refusal.userNotFound');

      const outcome =
        current === from
          ? await this.ports.repository.changeUserStatus(
              { id: input.userId, from, to, action, actorId: input.actorId, reason, at: this.ports.now() },
              (facts) => {
                if (input.suspend) {
                  assertMaySuspendUser({ actorId: input.actorId, targetId: input.userId, ...facts });
                }
              },
            )
          : null;
      if (!outcome) throw new PlatformRuleError('platform.refusal.userStatus');

      await this.ports.audit({
        action: `platform.${action}`,
        userId: input.actorId as UserId,
        storeId: null,
        severity: 'warning',
        metadata: { subjectId: input.userId, reason, sessionsRevoked: outcome.sessionsRevoked },
      });
      return { id: input.userId, status: to, sessionsRevoked: outcome.sessionsRevoked };
    });
  }
}
