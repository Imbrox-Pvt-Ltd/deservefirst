/**
 * Auth · application/role-service.ts
 * Roles an organisation writes for itself.
 *
 * Until now this install shipped one organisation role and it granted
 * organisation management, so "invite a colleague" and "hand somebody the keys"
 * were the same act — the screen said so, which was honest and not a fix.
 *
 * Three rules carry the weight here, and each is a way custom roles go wrong.
 *
 * A role only gains permissions the person writing it holds, in every store the
 * role can reach and not just the one they stand in. Without that, anybody who
 * can write a role can write one with every permission on the platform and hold
 * it themselves: the screen becomes the escalation. And only somebody who
 * manages the whole organisation writes its roles at all. Both are asked under
 * the lock that giving a role takes, so neither overtakes the other.
 *
 * A role may only grant ORGANISATION or STORE permissions. Platform permissions
 * govern the whole install and belong to an operator, who is not a bigger
 * merchant but a different actor.
 *
 * And a system role is not editable. They are the floor the platform reasons
 * about — the invite chooser, the last-administrator check and the seed all
 * name them — and letting an organisation rewrite one is how an install ends up
 * with an "Organization owner" that cannot administer anything.
 * Layer: application.
 */

import type { OrganizationId } from '@deservefirst/contracts';

import { managesOrganization, mayAddToRole, type StaffSeat, type StaffStore } from '../domain';

/**
 * A refusal whose message was written for the person reading it.
 *
 * Not `IdentityRuleError`: that names a RULE, which `sentenceFor` turns into
 * merchant-facing copy from a table — and a rule with no entry there surfaces
 * as "That value is not accepted", which is exactly what these refusals did on
 * their first run. These sentences already say what to do, and some of them
 * count things ("held by 3 people"), so a lookup table is the wrong shape.
 */
export class RoleRuleError extends Error {
  readonly status = 422;
  constructor(
    readonly field: string,
    detail: string,
    /** The catalogue key the same sentence has, and its values. */
    readonly reason?: string,
    readonly params?: Readonly<Record<string, string | number>>,
  ) {
    super(detail);
    this.name = 'RoleRuleError';
  }
}

export interface RoleSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly permissions: readonly string[];
  readonly system: boolean;
  /** How many people hold it — a role in use cannot be deleted from under them. */
  readonly memberCount: number;
  /** The ready-made role it came from, whose name every screen can translate. */
  readonly preset?: string | null;
}

/** One permission a role may grant, as its module declared it. */
export interface GrantablePermission {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly category: string;
  /** The module that declared it. Left out, it is offered whatever is switched off. */
  readonly moduleId?: string;
}

/** Whoever writes a role: who they are, and what they hold in the store they stand in. */
export interface RoleWriter {
  readonly actorId: string;
  readonly actingPermissions: readonly string[];
}

export interface RoleRecords {
  list(organizationId: OrganizationId): Promise<readonly RoleSummary[]>;
  seats(): Promise<readonly StaffSeat[]>;
  stores(): Promise<readonly StaffStore[]>;
  insert(role: {
    id: string;
    organizationId: OrganizationId;
    name: string;
    description: string | null;
    permissions: readonly string[];
  }): Promise<void>;
  update(
    organizationId: OrganizationId,
    roleId: string,
    changes: { name: string; description: string | null; permissions: readonly string[] },
  ): Promise<void>;
  remove(organizationId: OrganizationId, roleId: string): Promise<void>;
  /** Whether anybody holds this role in particular stores only. */
  heldInStores(organizationId: OrganizationId, roleId: string): Promise<boolean>;
}

export interface RolePorts {
  newId(): string;
  /** Reads alone, for a screen. */
  records(organizationId: OrganizationId): RoleRecords;
  /** Reading, asking and writing as one, in turn with whoever gives roles out. */
  exclusively<T>(
    organizationId: OrganizationId,
    body: (records: RoleRecords) => Promise<T>,
  ): Promise<T>;
  /** Whether a permission reaches past one store, into the organisation. */
  isOrganizationOnly(permission: string): boolean;
  /** Every permission any enabled module declares, with its category. */
  grantable(): readonly GrantablePermission[];
  /** The modules at least one of the organisation's stores can use. */
  availableModules?(organizationId: OrganizationId): Promise<ReadonlySet<string>>;
}

export class RoleService {
  constructor(private readonly ports: RolePorts) {}

  /**
   * What an organisation may put in a role of its own.
   *
   * Organisation and store permissions only. Platform permissions are an
   * operator's, and partner permissions belong to a partner organisation —
   * neither is something a merchant's role should be able to hand out.
   */
  async grantable(organizationId: OrganizationId): Promise<readonly GrantablePermission[]> {
    const available = await this.ports.availableModules?.(organizationId);
    const offered = this.ports
      .grantable()
      .filter((entry) => entry.category === 'organization' || entry.category === 'store')
      // Asked per declaration: two modules may declare one permission, and
      // either being on is enough to give it.
      .filter((entry) => !available || !entry.moduleId || available.has(entry.moduleId));

    /**
     * One entry per permission, not one per category.
     *
     * A permission declared for both `organization` and `store` arrived twice,
     * and a chooser listing "Manage users" two rows apart is a chooser nobody
     * can use — the same defect the invite role chooser had when seeding left
     * nine identically named roles.
     */
    const byKey = new Map<string, GrantablePermission>();
    for (const entry of offered) if (!byKey.has(entry.key)) byKey.set(entry.key, entry);
    return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label));
  }

  async list(organizationId: OrganizationId): Promise<readonly RoleSummary[]> {
    return this.ports.records(organizationId).list(organizationId);
  }

  /** What this person may put in a role, so the screen offers no more than a save accepts. */
  async mayAdd(organizationId: OrganizationId, writer: RoleWriter): Promise<readonly string[]> {
    const offered = await this.grantable(organizationId);
    const records = this.ports.records(organizationId);
    const [seats, stores] = await Promise.all([records.seats(), records.stores()]);
    const actor = seats.find((seat) => seat.userId === writer.actorId);
    if (!actor || !managesOrganization(actor)) return [];
    return offered
      .map(({ key }) => key)
      .filter((key) => mayAddToRole(actor, key, stores, writer.actingPermissions));
  }

  /** Refuses whoever does not manage the whole organisation; answers what the others may add. */
  private async writerOf(
    records: RoleRecords,
    writer: RoleWriter,
  ): Promise<(permission: string) => boolean> {
    const actor = (await records.seats()).find((seat) => seat.userId === writer.actorId);
    if (!actor || !managesOrganization(actor)) {
      throw new RoleRuleError(
        'roleId',
        'Only somebody who manages the whole organisation can change its roles.',
        'organization.roles.error.notManager',
      );
    }
    const stores = await records.stores();
    return (permission) => mayAddToRole(actor, permission, stores, writer.actingPermissions);
  }

  async create(input: RoleWriter & {
    organizationId: OrganizationId;
    name: string;
    description: string | null;
    permissions: readonly string[];
  }): Promise<RoleSummary> {
    const name = input.name.trim();
    if (name === '') throw new RoleRuleError('name', 'Give the role a name people will recognise.', 'organization.roles.error.nameRequired');
    if (name.length > 255) throw new RoleRuleError('name', 'That name is too long for the field it is stored in.', 'organization.roles.error.nameTooLong');
    const offered = await this.grantable(input.organizationId);

    return this.ports.exclusively(input.organizationId, async (records) => {
      const mayAdd = await this.writerOf(records, input);
      const existing = await records.list(input.organizationId);
      if (existing.some((role) => role.name.toLowerCase() === name.toLowerCase())) {
        throw new RoleRuleError('name', 'A role with that name already exists in this organization.', 'organization.roles.error.nameTaken');
      }

      const permissions = this.assertGrantable(input, { mayAdd, offered });
      const id = this.ports.newId();
      const description = input.description?.trim() || null;
      await records.insert({ id, organizationId: input.organizationId, name, description, permissions });
      return { id, name, description, permissions, system: false, memberCount: 0 };
    });
  }

  async update(input: RoleWriter & {
    organizationId: OrganizationId;
    roleId: string;
    name: string;
    /** Left out, it stays as it is: a form without the field must not empty it. */
    description?: string | null;
    permissions: readonly string[];
  }): Promise<void> {
    const offered = await this.grantable(input.organizationId);
    await this.ports.exclusively(input.organizationId, async (records) => {
      const mayAdd = await this.writerOf(records, input);
      const roles = await records.list(input.organizationId);
      const role = roles.find((entry) => entry.id === input.roleId);
      if (!role) throw new RoleRuleError('roleId', 'That is not a role in this organization.', 'organization.roles.error.gone');
      if (role.system) {
        throw new RoleRuleError(
          'roleId',
          'That is a built-in role. Those cannot be edited, because the platform refers to them by name.',
          'organization.roles.error.builtIn',
        );
      }

      const name = input.name.trim();
      if (name === '') throw new RoleRuleError('name', 'Give the role a name people will recognise.', 'organization.roles.error.nameRequired');
      if (
        roles.some(
          (entry) => entry.id !== input.roleId && entry.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        throw new RoleRuleError('name', 'A role with that name already exists in this organization.', 'organization.roles.error.nameTaken');
      }

      /**
       * What this role holds and nobody can be shown stays in it.
       *
       * Its module is switched off, so the screen has no checkbox for it, and a
       * save that did not mention it would quietly take it away. It would be
       * missing on the day the module comes back. Nothing is gained either: only
       * what the role already had is kept.
       */
      const hidden = role.permissions.filter((key) => !offered.some((entry) => entry.key === key));
      const permissions = this.assertGrantable(input, { mayAdd, offered, hidden, had: role.permissions });
      /**
       * A role given for one store stays a store role. Adding "Manage users" to it
       * here would hand the whole organisation to people who were let into one
       * shop, without anybody having chosen that.
       */
      if (
        permissions.some((key) => this.ports.isOrganizationOnly(key)) &&
        (await records.heldInStores(input.organizationId, input.roleId))
      ) {
        throw new RoleRuleError(
          'permissions',
          'People hold this role in particular stores, so it cannot reach the whole organisation. Create another role for that.',
          'organization.roles.error.heldInStores',
        );
      }
      await records.update(input.organizationId, input.roleId, {
        name,
        description: input.description === undefined ? role.description : input.description?.trim() || null,
        permissions,
      });
    });
  }

  /**
   * Deleting a role.
   *
   * Refused while anybody holds it. The alternative — deleting it and letting
   * their assignments dangle — leaves people with a role id that resolves to
   * nothing, which is not "no permissions" so much as "nobody can tell what
   * they have".
   */
  async remove(organizationId: OrganizationId, roleId: string, writer: RoleWriter): Promise<void> {
    await this.ports.exclusively(organizationId, async (records) => {
      await this.writerOf(records, writer);
      const roles = await records.list(organizationId);
      const role = roles.find((entry) => entry.id === roleId);
      if (!role) throw new RoleRuleError('roleId', 'That is not a role in this organization.', 'organization.roles.error.gone');
      if (role.system) {
        throw new RoleRuleError('roleId', 'That is a built-in role and cannot be deleted.', 'organization.roles.error.builtIn');
      }
      if (role.memberCount > 0) {
        throw new RoleRuleError(
          'roleId',
          `${role.memberCount} ${role.memberCount === 1 ? 'person holds' : 'people hold'} that role. Move them to another one first.`,
          'organization.roles.error.inUse',
          { count: role.memberCount },
        );
      }
      await records.remove(organizationId, roleId);
    });
  }

  private assertGrantable(
    input: RoleWriter & { readonly permissions: readonly string[] },
    { mayAdd, offered, had = [], hidden = [] }: {
      readonly mayAdd: (permission: string) => boolean;
      readonly offered: readonly GrantablePermission[];
      /** What the role grants already. Leaving it in gives nobody anything. */
      readonly had?: readonly string[];
      readonly hidden?: readonly string[];
    },
  ): readonly string[] {
    const chosen = [...new Set(input.permissions.map((key) => key.trim()).filter(Boolean))].filter(
      (key) => !hidden.includes(key),
    );
    if (chosen.length + hidden.length === 0) {
      throw new RoleRuleError('permissions', 'Choose at least one thing this role can do.', 'organization.roles.error.empty');
    }

    const allowed = new Map(offered.map((entry) => [entry.key, entry]));
    for (const key of chosen) {
      const permission = allowed.get(key);
      /**
       * Unknown, or outside what a merchant's role may carry. Both answer the
       * same way on purpose: naming which platform permissions exist would make
       * this endpoint a catalogue of what to go looking for.
       */
      if (!permission) {
        throw new RoleRuleError('permissions', 'That includes something this organization cannot grant.', 'organization.roles.error.cannotGrant');
      }
      if (had.includes(key) || mayAdd(key)) continue;
      if (input.actingPermissions.includes(key)) {
        throw new RoleRuleError(
          'permissions',
          `You do not have "${permission.label}" in every store, and a role can be given in all of them.`,
          'organization.roles.error.notYoursEverywhere',
          { permission: key },
        );
      }
      throw new RoleRuleError(
        'permissions',
        `You do not have "${permission.label}" yourself, so you cannot give it to somebody else.`,
        'organization.roles.error.notYours',
        { permission: key },
      );
    }

    return [...chosen, ...hidden];
  }
}
