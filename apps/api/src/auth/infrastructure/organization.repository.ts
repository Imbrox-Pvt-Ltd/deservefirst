/**
 * Auth · infrastructure/organization.repository.ts
 * The organisation as its own settings screen reads it.
 *
 * `organizationPaths` has contracted `/organization/{id}/settings/...` since the
 * reference map was written and nothing served any of it, so the scope the
 * reference calls first-class — above the store, owning users, entities and the
 * store list — had no screen at all.
 *
 * Organisation-scoped rather than store-scoped: these tables have no `store_id`
 * and the caller's membership is proved before this runs, which is why the
 * queries filter on the organisation id instead.
 * Layer: infrastructure.
 */


interface Row extends Record<string, unknown> {}

export interface OrganizationBusinessEntity {
  readonly id: string;
  readonly name: string;
  readonly countryCode: string;
  readonly companyType: string | null;
  /** Whether a registration number is stored — never the number itself. */
  readonly hasTaxRegistrationId: boolean;
  readonly archivedAt: string | null;
}

export interface OrganizationStore {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  readonly type: string | null;
  readonly status: string | null;
  readonly businessEntityId: string | null;
}

export interface OrganizationMember {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
  readonly status: string;
  /** Roles held anywhere in this organisation, store-level ones included. */
  readonly roles: readonly string[];
  readonly storeCount: number;
}

export interface OrganizationProfile {
  readonly id: string;
  readonly name: string;
  readonly version: number;
  readonly entities: readonly OrganizationBusinessEntity[];
  readonly stores: readonly OrganizationStore[];
  readonly memberCount: number;
}

import {
  add,
  and,
  as,
  caseWhen,
  col,
  compare,
  countDistinct,
  isNull,
  now,
  or,
  type Query,
} from '../../core/query';

export class SqlOrganizationRepository {
  /**
   * Organisation-scoped tables, none of which carries a `store_id` — so every
   * statement is `scope: 'none'` and the organisation id the caller passes is
   * the predicate that matters.
   */
  constructor(private readonly query: Query) {}

  private text(value: unknown): string | null {
    return value === null || value === undefined || String(value).trim() === ''
      ? null
      : String(value);
  }

  async profile(organizationId: string): Promise<OrganizationProfile | null> {
    const organization = await this.query
      .table<Row>('organizations', { scope: 'none' })
      .select('id', 'name', 'version')
      .where('id', organizationId)
      .whereNull('deleted_at')
      .first();
    if (!organization) return null;

    const [entities, stores, memberCount] = await Promise.all([
      this.entities(organizationId),
      this.stores(organizationId),
      this.memberCount(organizationId),
    ]);

    return {
      id: String(organization.id),
      name: String(organization.name ?? ''),
      version: Number(organization.version ?? 1),
      entities,
      stores,
      memberCount,
    };
  }

  /**
   * The legal entities the organisation trades as.
   *
   * The registration NUMBER is deliberately not selected — nobody reads one off
   * a settings page, and every export it lands in is one more place it can
   * leak. WHETHER one is on file is selected, because the form collects it: a
   * merchant who typed a tax id and saw no trace of it afterwards had no way to
   * tell whether it had been stored, which is its own kind of dishonest screen.
   */
  private async entities(organizationId: string): Promise<readonly OrganizationBusinessEntity[]> {
    const rows = await this.query
      .table<Row>('business_entities', { scope: 'none' })
      .select(
        'id',
        'name',
        'country_code',
        'company_type',
        'archived_at',
        as(
          caseWhen(
            [
              {
                when: or(
                  isNull(col('tax_registration_id')),
                  compare(col('tax_registration_id'), '=', ''),
                ),
                then: 0,
              },
            ],
            1,
          ),
          'has_tax_id',
        ),
      )
      .where('organization_id', organizationId)
      .whereNull('deleted_at')
      .orderBy('name', 'ASC')
      .get();

    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      countryCode: String(row.country_code ?? ''),
      companyType: this.text(row.company_type),
      hasTaxRegistrationId: Number(row.has_tax_id ?? 0) === 1,
      archivedAt: row.archived_at ? new Date(String(row.archived_at)).toISOString() : null,
    }));
  }

  private async stores(organizationId: string): Promise<readonly OrganizationStore[]> {
    const rows = await this.query
      .table<Row>('stores', { scope: 'none' })
      .select('id', 'handle', 'name', 'type', 'status', 'business_entity_id')
      .where('organization_id', organizationId)
      .whereNull('deleted_at')
      .orderBy('name', 'ASC')
      .get();

    return rows.map((row) => ({
      id: String(row.id),
      handle: String(row.handle ?? ''),
      name: String(row.name ?? ''),
      type: this.text(row.type),
      status: this.text(row.status),
      businessEntityId: this.text(row.business_entity_id),
    }));
  }

  /**
   * Renames the organisation.
   *
   * Optimistic like every other write on the platform: the caller says which
   * version it read, and a rename that lost a race is refused rather than
   * quietly overwriting the other one. Returns false when nothing matched, so
   * the caller can tell "gone" from "changed underneath you".
   */
  async rename(organizationId: string, name: string, expectedVersion: number): Promise<boolean> {
    const affected = await this.query
      .table('organizations', { scope: 'none' })
      .where('id', organizationId)
      .where('version', expectedVersion)
      .whereNull('deleted_at')
      .update({ name, updated_at: now(), version: add(col('version'), 1) });
    return affected > 0;
  }

  /**
   * Records a legal entity.
   *
   * Written here rather than through the identity repository's own creator
   * because that one takes a fully-formed domain object with an organisation
   * already resolved; this screen has an organisation from the session and four
   * fields from a form.
   */
  async addEntity(
    organizationId: string,
    entity: {
      id: string;
      name: string;
      countryCode: string;
      companyType: string | null;
      taxRegistrationId: string | null;
    },
  ): Promise<void> {
    await this.query.table('business_entities', { scope: 'none' }).insert([
      {
        id: entity.id,
        organization_id: organizationId,
        handle: null,
        created_at: now(),
        updated_at: now(),
        version: 1,
        name: entity.name,
        country_code: entity.countryCode,
        company_type: entity.companyType,
        tax_registration_id: entity.taxRegistrationId,
        archived_at: null,
      },
    ]);
  }

  /**
   * Archives or restores an entity.
   *
   * Archived rather than deleted, and the difference matters here more than
   * most: an entity that invoiced a customer last year has to keep existing for
   * that invoice to mean anything. Archiving takes it out of the list of
   * companies a new store can be assigned to and leaves the history alone.
   */
  async setEntityArchived(
    organizationId: string,
    entityId: string,
    archived: boolean,
  ): Promise<boolean> {
    const affected = await this.query
      .table('business_entities', { scope: 'none' })
      .where('organization_id', organizationId)
      .where('id', entityId)
      .whereNull('deleted_at')
      .update({
        archived_at: archived ? now() : null,
        updated_at: now(),
        version: add(col('version'), 1),
      });
    return affected > 0;
  }

  /** How many live stores trade as this entity — asked before archiving one. */
  async storesUsingEntity(organizationId: string, entityId: string): Promise<number> {
    return this.query
      .table('stores', { scope: 'none' })
      .where('organization_id', organizationId)
      .where('business_entity_id', entityId)
      .whereNull('deleted_at')
      .count();
  }

  /**
   * Who holds a seat in this organisation.
   *
   * Grouped per person rather than per membership: somebody with access to
   * three stores is one colleague, and a list that repeats them three times is
   * a list nobody can count. The store count is what tells two otherwise
   * identical rows apart.
   */
  async members(organizationId: string): Promise<readonly OrganizationMember[]> {
    const rows = await this.query
      .table<Row>('memberships', { scope: 'none', alias: 'm' })
      .select(
        as(col('m.user_id'), 'user_id'),
        as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
        as(col('m.status'), 'status'),
        as(col('m.store_id'), 'store_id'),
        as(col('r.name'), 'role_name'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      .leftJoin(
        'role_assignments',
        and(
          compare(col('ra.user_id'), '=', col('m.user_id')),
          compare(col('ra.organization_id'), '=', organizationId),
        ),
        'ra',
      )
      .leftJoin('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .where('m.organization_id', organizationId)
      .whereNull('m.deleted_at')
      // Same rule as the count: an invitation is not a seat until accepted.
      .whereCondition(or(isNull(col('m.status')), compare(col('m.status'), '=', 'active')))
      .orderBy('u.email', 'ASC')
      .get();

    const byUser = new Map<
      string,
      { member: OrganizationMember; stores: Set<string>; roles: Set<string> }
    >();
    for (const row of rows) {
      const userId = String(row.user_id);
      const entry = byUser.get(userId);
      const role = this.text(row.role_name);
      const storeId = this.text(row.store_id);

      if (entry) {
        if (role) entry.roles.add(role);
        if (storeId) entry.stores.add(storeId);
        continue;
      }

      byUser.set(userId, {
        member: {
          userId,
          email: String(row.email ?? ''),
          // Assembled here so a person with only a first name is not "Ada undefined".
          name:
            [row.first_name, row.last_name]
              .map((part) => (part === null || part === undefined ? '' : String(part).trim()))
              .filter((part) => part !== '')
              .join(' ') || null,
          status: String(row.status ?? 'active'),
          roles: [],
          storeCount: 0,
        },
        stores: new Set(storeId ? [storeId] : []),
        roles: new Set(role ? [role] : []),
      });
    }

    return [...byUser.values()].map((entry) => ({
      ...entry.member,
      roles: [...entry.roles].sort(),
      storeCount: entry.stores.size,
    }));
  }

  /**
   * How many people hold a seat here.
   *
   * A count rather than the list: who they are is the Users screen's question,
   * and answering it here would be a second place that has to agree about it.
   *
   * **Seats, not rows.** Once invitations existed, a `pending` membership
   * started counting as a colleague — so the screen said "3 people" for an
   * organisation two people could sign into.
   */
  private async memberCount(organizationId: string): Promise<number> {
    const rows = await this.query
      .table<{ total: number | string }>('memberships', { scope: 'none' })
      .select(as(countDistinct('user_id'), 'total'))
      .where('organization_id', organizationId)
      .whereNull('deleted_at')
      .whereCondition(or(isNull(col('status')), compare(col('status'), '=', 'active')))
      .get();
    return Number(rows[0]?.total ?? 0);
  }
}
