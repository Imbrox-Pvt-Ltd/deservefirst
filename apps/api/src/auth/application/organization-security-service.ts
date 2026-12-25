/**
 * Auth · application/organization-security-service.ts
 * An organization's security rules: judging whoever arrives, and changing them.
 *
 * Nobody can save a rule that shuts themselves out. The new rules are judged
 * against the very request that brings them, with the organization held, so two
 * people changing them at once cannot do together what neither could alone. For
 * the day it happens all the same (an office gets a new address), an operator
 * lifts the rules: `lift`, and docs/LAUNCH.md.
 *
 * The rules are read on every request and never cached: a rule that holds in a
 * minute does not hold.
 * Layer: application.
 */

import type { UserId } from '@deservefirst/contracts';

import type { Query } from '../../core/query';
import {
  addressAllowed,
  PlatformRuleError,
  POLICY_LIMITS,
  policyFrom,
  refusalFor,
  requireReason,
  RuleFieldError,
  versionFrom,
  type Arrival,
  type NetworkPolicy,
  OrganizationRefusedError,
  type OrganizationRules,
  type PolicyDraft,
  type SecondStep,
} from '../domain';

export const MANAGES_SECURITY = 'organization.security.manage';

export interface SecurityState {
  readonly requireSecureSignIn: boolean;
  readonly people: number;
  readonly withSecondStep: number;
}

export interface ActivityEntry {
  readonly id: string;
  readonly action: string;
  /** Whom or what it was done to: an address, a policy's name. */
  readonly subject: string | null;
  readonly address: string | null;
  readonly device: string | null;
  readonly at: string;
  readonly actor: { readonly email: string; readonly name: string | null } | null;
}

export interface ActivityPage {
  readonly entries: readonly ActivityEntry[];
  readonly more: boolean;
}

/** The rules of one organization, held while they are changed. */
export interface RulesChange {
  /** Read here, not beside it: whoever waits for the organization has one connection, not two. */
  holdsEverywhere(userId: string, permission: string): Promise<boolean>;
  rules(): Promise<OrganizationRules>;
  policies(): Promise<readonly NetworkPolicy[]>;
  requireSecureSignIn(required: boolean): Promise<void>;
  add(policy: PolicyDraft): Promise<string>;
  /** False when it is gone, or not the version that was read. */
  update(id: string, policy: PolicyDraft, version: number): Promise<boolean>;
  remove(id: string): Promise<boolean>;
}

export interface OrganizationSecurityRecords {
  organizationOf(of: { readonly storeId: string } | { readonly partnerId: string }): Promise<string | null>;
  rules(organizationId: string): Promise<OrganizationRules>;
  policies(organizationId: string): Promise<readonly NetworkPolicy[]>;
  state(organizationId: string): Promise<SecurityState>;
  holdsEverywhere(userId: string, organizationId: string, permission: string): Promise<boolean>;
  withSecondStep(userId: string): Promise<boolean>;
  change<T>(organizationId: string, body: (change: RulesChange) => Promise<T>): Promise<T>;
  record(entry: {
    readonly organizationId: string;
    readonly actorId: string | null;
    readonly action: string;
    readonly subject: string | null;
    readonly address: string | null;
    readonly device: string | null;
  }): Promise<void>;
  activity(organizationId: string, before: string | null, limit: number): Promise<ActivityPage>;
  /** Drops what is older than an organization keeps. */
  forget(organizationId: string, before: Date): Promise<void>;
  /** Everything off, with `write` in the same transaction. False when nothing was on. */
  lift(organizationId: string, write: (tx: Query) => Promise<void>): Promise<boolean>;
}

/** Who is changing the rules, and from where. */
export interface SecurityActor {
  readonly organizationId: string;
  readonly userId: string;
  readonly address: string | null;
  readonly secondStep: SecondStep;
}

export interface OrganizationSecurityPorts {
  readonly records: OrganizationSecurityRecords;
  /**
   * False when this server cannot tell its visitors apart: in production with no
   * TRUSTED_PROXIES, everybody has the address of the admin's own server.
   */
  readonly addressesKnown: boolean;
  now(): Date;
  recordLift(tx: Query, lift: { storeId: string; actorId: string; reason: string; at: Date }): Promise<void>;
  audit(event: {
    action: string;
    userId: UserId | null;
    storeId: null;
    severity: 'info' | 'warning' | 'critical';
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

const KEPT_DAYS = 180;

export class OrganizationSecurityService {
  constructor(private readonly ports: OrganizationSecurityPorts) {}

  // --- whoever arrives -------------------------------------------------------

  async refusal(organizationId: string, arrival: Arrival): Promise<OrganizationRefusedError | null> {
    if (arrival.as === 'person' && arrival.signedOutOf.includes(organizationId)) {
      return new OrganizationRefusedError('access.denied.signedOut');
    }
    return refusalFor(await this.ports.records.rules(organizationId), arrival);
  }

  /**
   * Where a session is: the store's rules, and for somebody a partner sends the
   * partner's own as well. `byPartner` says whose rule it was.
   */
  async refusalInStore(
    of: { readonly organizationId: string; readonly partnerId: string | null },
    arrival: Arrival,
  ): Promise<{ readonly error: OrganizationRefusedError; readonly byPartner: boolean } | null> {
    const error = await this.refusal(of.organizationId, arrival);
    if (error) return { error, byPartner: false };
    const home = of.partnerId ? await this.ports.records.organizationOf({ partnerId: of.partnerId }) : null;
    const theirs = home && home !== of.organizationId ? await this.refusal(home, arrival) : null;
    return theirs && { error: theirs, byPartner: true };
  }

  /** An app's token names a store or, for a build server, a partner. */
  async admitApp(
    of: { readonly storeId: string } | { readonly partnerId: string },
    address: string | null,
    actsFor: string | null,
  ): Promise<void> {
    const organizationId = await this.ports.records.organizationOf(of);
    if (!organizationId) return;
    const rules = await this.ports.records.rules(organizationId);
    const secondStep = actsFor === null || !rules.requireSecureSignIn
      ? null
      : (await this.ports.records.withSecondStep(actsFor)) ? 'on' : 'off';
    const refused = refusalFor(rules, { as: 'app', address, actsFor: secondStep });
    if (refused) throw refused;
  }

  /** Somebody at a partner, whose company has rules of its own. */
  async admitToPartner(partnerId: string, arrival: Arrival): Promise<void> {
    const organizationId = await this.ports.records.organizationOf({ partnerId });
    const refused = organizationId ? await this.refusal(organizationId, arrival) : null;
    if (refused) throw refused;
  }

  // --- the screens -----------------------------------------------------------

  async overview(actor: SecurityActor): Promise<SecurityState & { readonly you: SecondStep; readonly canManage: boolean }> {
    const [state, canManage] = await Promise.all([
      this.ports.records.state(actor.organizationId),
      this.manages(actor),
    ]);
    return { ...state, you: actor.secondStep, canManage };
  }

  async networkPolicies(actor: SecurityActor): Promise<{
    readonly policies: readonly NetworkPolicy[];
    readonly address: string | null;
    readonly addressesKnown: boolean;
  }> {
    await this.assertManages(actor);
    return {
      policies: await this.ports.records.policies(actor.organizationId),
      address: actor.address,
      addressesKnown: this.ports.addressesKnown,
    };
  }

  async activity(actor: SecurityActor, before: string | null): Promise<ActivityPage> {
    await this.assertManages(actor);
    return this.ports.records.activity(actor.organizationId, before, 50);
  }

  // --- changing the rules ----------------------------------------------------

  async setSecureSignIn(actor: SecurityActor, required: unknown): Promise<void> {
    if (typeof required !== 'boolean') {
      throw new RuleFieldError('requireSecureSignIn', 'Say yes or no.', 'network.error.enabled');
    }
    if (required && actor.secondStep !== 'proved') {
      throw new RuleFieldError(
        'requireSecureSignIn',
        'Whoever requires a second step has to have given one in this session.',
        actor.secondStep === 'off' ? 'orgSecurity.error.turnOnFirst' : 'orgSecurity.error.signInAgain',
      );
    }
    await this.change(actor, (change) => change.requireSecureSignIn(required));
    await this.tell(actor, 'organization.secure_sign_in', { required });
  }

  async addPolicy(actor: SecurityActor, body: Readonly<Record<string, unknown>>): Promise<{ id: string; name: string }> {
    const policy = this.draft(body);
    const id = await this.change(actor, async (change) => {
      if ((await change.policies()).length >= POLICY_LIMITS.policies) {
        throw new RuleFieldError('name', 'Too many policies.', 'network.error.tooManyPolicies', { max: POLICY_LIMITS.policies });
      }
      return change.add(policy);
    });
    await this.tell(actor, 'organization.network_policy.created', { policyId: id });
    return { id, name: policy.name };
  }

  async changePolicy(
    actor: SecurityActor,
    id: string,
    body: Readonly<Record<string, unknown>>,
  ): Promise<{ id: string; name: string }> {
    const policy = this.draft(body);
    const version = versionFrom(body.version);
    await this.change(actor, async (change) => {
      if (!(await change.policies()).some((entry) => entry.id === id)) throw noSuchPolicy();
      if (!(await change.update(id, policy, version))) {
        throw Object.assign(new Error('Somebody else changed this policy.'), {
          status: 409, code: 'conflict', reason: 'network.error.changed',
        });
      }
    });
    await this.tell(actor, 'organization.network_policy.changed', { policyId: id });
    return { id, name: policy.name };
  }

  async removePolicy(actor: SecurityActor, id: string): Promise<{ name: string }> {
    const name = await this.change(actor, async (change) => {
      const policy = (await change.policies()).find((entry) => entry.id === id);
      if (!policy || !(await change.remove(id))) throw noSuchPolicy();
      return policy.name;
    });
    await this.tell(actor, 'organization.network_policy.removed', { policyId: id });
    return { name };
  }

  /** An address rule on a server that sees one address for everybody admits all or none. */
  private draft(body: Readonly<Record<string, unknown>>): PolicyDraft {
    const policy = policyFrom(body);
    if (policy.enabled && !this.ports.addressesKnown) {
      throw new RuleFieldError('enabled', 'Set TRUSTED_PROXIES first.', 'network.error.addressesUnknown');
    }
    return policy;
  }

  private async change<T>(actor: SecurityActor, body: (change: RulesChange) => Promise<T>): Promise<T> {
    return this.ports.records.change(actor.organizationId, async (change) => {
      if (!(await change.holdsEverywhere(actor.userId, MANAGES_SECURITY))) throw doesNotManage();
      const result = await body(change);
      // Judged as they now are. Removing one of two can shut its author out as well.
      if (!addressAllowed((await change.rules()).policies, 'people', actor.address)) {
        throw new RuleFieldError(
          'addresses',
          'These rules would shut out whoever saves them.',
          'network.error.shutsYouOut',
          { address: actor.address ?? '?' },
        );
      }
      return result;
    });
  }

  private manages(actor: SecurityActor): Promise<boolean> {
    return this.ports.records.holdsEverywhere(actor.userId, actor.organizationId, MANAGES_SECURITY);
  }

  /** In the whole organization. A role in one store must not decide for the others. */
  private async assertManages(actor: SecurityActor): Promise<void> {
    if (!(await this.manages(actor))) throw doesNotManage();
  }

  private tell(actor: SecurityActor, action: string, metadata: Record<string, unknown>): Promise<void> {
    return this.ports.audit({
      action, userId: actor.userId as UserId, storeId: null, severity: 'warning',
      metadata: { organizationId: actor.organizationId, ...metadata },
    });
  }

  // --- what was done ---------------------------------------------------------

  /** Never in the way of what it describes. */
  async record(entry: Parameters<OrganizationSecurityRecords['record']>[0]): Promise<void> {
    try {
      await this.ports.records.record(entry);
      if (entry.action === 'signedIn') {
        await this.ports.records.forget(
          entry.organizationId, new Date(this.ports.now().getTime() - KEPT_DAYS * 86_400_000),
        );
      }
    } catch (error) {
      console.error('[security] An entry of an organization\'s activity was not written.', error);
    }
  }

  // --- the operator ----------------------------------------------------------

  /**
   * Lets an organization back in that has shut itself out. The policies stay,
   * switched off. Named by one of its stores, because that is the record an
   * operator has open and the one its history is kept on.
   */
  async lift(input: { storeId: string; actorId: string; reason: unknown }): Promise<{ lifted: true }> {
    const reason = requireReason(input.reason);
    const organizationId = await this.ports.records.organizationOf({ storeId: input.storeId });
    if (!organizationId) throw new PlatformRuleError('platform.refusal.storeNotFound');
    const at = this.ports.now();
    const lifted = await this.ports.records.lift(organizationId, (tx) =>
      this.ports.recordLift(tx, { storeId: input.storeId, actorId: input.actorId, reason, at }));
    if (!lifted) throw new PlatformRuleError('platform.refusal.noRules');
    await this.record({
      organizationId, actorId: null, action: 'rulesLifted', subject: null, address: null, device: null,
    });
    await this.ports.audit({
      action: 'platform.organization.rules_lifted', userId: input.actorId as UserId, storeId: null,
      severity: 'critical', metadata: { organizationId, reason },
    });
    return { lifted: true };
  }
}

const doesNotManage = () =>
  new PlatformRuleError('access.denied.permissionMissing', { permission: MANAGES_SECURITY });

const noSuchPolicy = () =>
  Object.assign(new Error('No such policy.'), { status: 404, code: 'not_found', reason: 'network.error.gone' });
