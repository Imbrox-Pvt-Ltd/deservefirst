/**
 * Auth · infrastructure/partner.repository.ts
 * Reading and writing partners, their staff, and their links to client stores.
 *
 * These tables are platform-scoped: a partner exists above any one store, and
 * its link rows are precisely the records that say which stores it may touch.
 * Scoping them to a store would be circular — the row that decides access
 * cannot itself be behind that access.
 * Layer: infrastructure.
 */

import {
  PARTNER_PROFILE_FIELDS,
  type OrganizationId,
  type PartnerId,
  type PartnerProfile,
  type StoreId,
  type UserId,
} from '@deservefirst/contracts';

import { type SqlDialect, postgresDialect } from '../../core/list-engine/dialect';
import { snakeCase } from '../../core/entity-toolkit/column-mapping';
import type { Allowed } from '../../core/lasting-access';
import { asOwned, type Partner, type PartnerStaff, type PartnerStoreLink } from '../domain/partner';

interface PartnerRow extends Record<string, unknown> {
  id: string;
  owner_user_id: string;
  name: string;
  status: string;
  payout_currency: string | null;
  website_url: string | null;
  organization_id: string | null;
  version: number;
}

interface StaffRow extends Record<string, unknown> {
  id: string;
  partner_id: string;
  user_id: string;
  role: string;
  status: string;
}

interface LinkRow extends Record<string, unknown> {
  id: string;
  partner_id: string;
  store_id: string;
  status: string;
  access_level: string;
  permissions: unknown;
  created_by_partner: number | boolean;
  requested_at: Date;
  decided_at: Date | null;
  revoked_reason: string | null;
  confirmed_at: Date | null;
  confirmed_by: string | null;
  /** Only where links are listed. */
  owned?: unknown;
}

interface StoreColumns {
  store_organization_id: string;
  store_handle: string;
  store_name: string;
  store_status: string;
  store_time_zone: string;
}

const STORE_COLUMNS = ['organization_id', 'handle', 'name', 'status', 'time_zone'] as const;

/** A store somebody else owns, and the seat that may lead into it. */
export interface ClientLink {
  readonly partnerId: PartnerId;
  readonly link: PartnerStoreLink;
  readonly member: PartnerStaff;
  readonly store: {
    readonly id: StoreId;
    readonly organizationId: OrganizationId;
    readonly handle: string;
    readonly name: string;
    readonly status: string;
    readonly timeZone: string;
  };
}

function toPartner(row: PartnerRow): Partner {
  return {
    id: row.id as PartnerId,
    ownerUserId: row.owner_user_id as UserId,
    name: row.name,
    status: row.status as Partner['status'],
    payoutCurrency: row.payout_currency,
    websiteUrl: row.website_url,
    version: Number(row.version),
  };
}

const PROFILE_COLUMNS = PARTNER_PROFILE_FIELDS.map((field) => [field, snakeCase(field)] as const);

const profileValues = (profile: Partial<PartnerProfile>): Record<string, string | null> =>
  Object.fromEntries(
    PROFILE_COLUMNS.filter(([field]) => profile[field] !== undefined).map(([field, column]) => [
      column,
      profile[field] ?? null,
    ]),
  );

function toStaff(row: StaffRow): PartnerStaff {
  return {
    id: row.id,
    userId: row.user_id as UserId,
    role: row.role as PartnerStaff['role'],
    status: row.status as PartnerStaff['status'],
  };
}

/** JSON columns come back parsed on one driver and as text on another. */
function toList(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value as string[];
  if (typeof value === 'string' && value.length > 0) {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function toLink(row: LinkRow): PartnerStoreLink {
  const link: PartnerStoreLink = {
    id: row.id,
    storeId: row.store_id as StoreId,
    status: row.status as PartnerStoreLink['status'],
    accessLevel: row.access_level as PartnerStoreLink['accessLevel'],
    permissions: toList(row.permissions),
    createdByPartner: Boolean(row.created_by_partner),
    requestedAt: row.requested_at,
    decidedAt: row.decided_at,
    revokedReason: row.revoked_reason,
    confirmedAt: row.confirmed_at ?? null,
    confirmedBy: row.confirmed_by ?? null,
  };
  return Number(row.owned ?? 0) > 0 ? asOwned(link) : link;
}

import { keysetPage, type KeysetRequest } from '../../core/list-engine/keyset-page';
import { inWindow, type MergeWindow } from '../../core/list-engine/merged-page';
import { add, and, as, col, compare, count, isNotNull, isNull, now, or, scalar, star, type Query } from '../../core/query';

async function organizationOn(query: Query, id: PartnerId): Promise<OrganizationId | null> {
  const row = await query
    .table<{ organization_id: string | null }>('partners', { scope: 'none' })
    .select('organization_id')
    .where('id', id)
    .first();
  return (row?.organization_id ?? null) as OrganizationId | null;
}

export class SqlPartnerRepository {
  /**
   * Partners are organisation-level, not store-level, and none of these tables
   * carries a `store_id` — so every statement here is `scope: 'none'` and the
   * predicate that matters is the partner or user id the caller passes.
   *
   * The hand-rolled `runWrite` this replaces branched on the dialect to pick
   * between `RETURNING` and the driver's affected count. That branch is the
   * adapter's now: `update()` reports what it changed on either engine.
   */
  constructor(private readonly query: Query) {}

  /**
   * Whether store `s` is the own store of the owner of partner `p`.
   *
   * The seat that opens the store, and one nobody invited them to, which only
   * opening the store writes. Not the owner role: accounts from before it
   * existed do not have it, and their stores open all the same. A colleague's
   * seat in a client's store opens it too, and does not make it theirs.
   */
  private owned() {
    return as(
      scalar(
        this.query
          .table('memberships', { scope: 'none', alias: 'm' })
          .select(count())
          .whereCondition(compare(col('m.store_id'), '=', col('s.id')))
          .whereCondition(compare(col('m.user_id'), '=', col('p.owner_user_id')))
          .where('m.status', 'active')
          .whereNull('m.invited_by')
          .whereNull('m.deleted_at')
          .whereCondition(isNull(col('s.deleted_at'))),
      ),
      'owned',
    );
  }

  async findById(id: PartnerId): Promise<Partner | null> {
    const row = await this.query
      .table<PartnerRow>('partners', { scope: 'none' })
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? toPartner(row) : null;
  }

  async insert(partner: Partner, profile: Partial<PartnerProfile> = {}, agreedAt: Date | null = null): Promise<void> {
    await this.query.table('partners', { scope: 'none' }).insert([
      {
        id: partner.id,
        owner_user_id: partner.ownerUserId,
        name: partner.name,
        status: partner.status,
        payout_currency: partner.payoutCurrency,
        website_url: partner.websiteUrl,
        version: partner.version,
        ...profileValues(profile),
        agreed_at: agreedAt,
      },
    ]);
  }

  /**
   * What the organization says about itself, read by itself. It holds a person's
   * contact, so no other read of a partner carries it along by accident.
   */
  async profileOf(id: PartnerId): Promise<{ profile: PartnerProfile; agreedAt: Date | null } | null> {
    const row = await this.query
      .table<Record<string, unknown> & { agreed_at: Date | null }>('partners', { scope: 'none' })
      .select(...PROFILE_COLUMNS.map(([, column]) => column), 'agreed_at')
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    if (!row) return null;
    const profile = Object.fromEntries(
      PROFILE_COLUMNS.map(([field, column]) => [field, (row[column] as string | null) ?? null]),
    ) as unknown as PartnerProfile;
    return { profile, agreedAt: row.agreed_at ?? null };
  }

  /**
   * Updates by version, and reports whether the row moved.
   *
   * The caller turns `false` into a 409. Deciding it from the driver's affected
   * count rather than re-reading the version is the only way that is honest
   * under concurrency: a re-read can see the winner's value and conclude it won.
   */
  async update(partner: Partner, profile: Partial<PartnerProfile> = {}): Promise<boolean> {
    const affected = await this.query
      .table('partners', { scope: 'none' })
      .where('id', partner.id)
      // The version is the guard, in the WHERE. A re-read can see the winner's
      // value and conclude it won.
      .where('version', partner.version)
      .update({
        name: partner.name,
        status: partner.status,
        payout_currency: partner.payoutCurrency,
        website_url: partner.websiteUrl,
        owner_user_id: partner.ownerUserId,
        ...profileValues(profile),
        version: add(col('version'), 1),
      });
    return affected > 0;
  }

  /** The organisation that owns this partner's stores, or null before the first. */
  async organizationOf(id: PartnerId): Promise<OrganizationId | null> {
    return organizationOn(this.query, id);
  }

  /**
   * The same, made with `found` when there is none yet.
   *
   * The partner's row is written first and read second: that write is the lock.
   * Two first requests are answered in turn, and the second finds what the
   * first one made.
   */
  async ensureOrganization(
    { tx }: Allowed,
    id: PartnerId,
    found: () => Promise<OrganizationId>,
  ): Promise<OrganizationId> {
    const partner = () => tx.table('partners', { scope: 'none' }).where('id', id);
    await partner().update({ updated_at: now() });
    const existing = await organizationOn(tx, id);
    if (existing) return existing;
    const organizationId = await found();
    await partner().update({ organization_id: organizationId });
    return organizationId;
  }

  // --- staff -----------------------------------------------------------------

  async staffFor(partnerId: PartnerId): Promise<readonly PartnerStaff[]> {
    /**
     * Joined to the user, so the team screen can name people.
     *
     * A LEFT join: a member whose user row has gone is still a member of this
     * partner, and dropping the row would make somebody disappear from a team
     * they can still act on. They show as their id, which is at least true.
     */
    const rows = await this.query
      .table<StaffRow & { email?: unknown; first_name?: unknown; last_name?: unknown }>(
        'partner_staff',
        { scope: 'none', alias: 's' },
      )
      .select(
        star('s'),
        as(col('u.email'), 'email'),
        as(col('u.first_name'), 'first_name'),
        as(col('u.last_name'), 'last_name'),
      )
      .leftJoin('users', compare(col('u.id'), '=', col('s.user_id')), 'u')
      .where('s.partner_id', partnerId)
      .whereNull('s.deleted_at')
      .orderBy('s.created_at', 'ASC')
      .get();

    return rows.map((row) => {
      const full = [row.first_name, row.last_name]
        .filter((part) => typeof part === 'string' && part.trim() !== '')
        .join(' ')
        .trim();
      return {
        ...toStaff(row),
        email: row.email === null || row.email === undefined ? null : String(row.email),
        name: full === '' ? null : full,
      };
    });
  }

  async insertStaff(partnerId: PartnerId, member: PartnerStaff): Promise<void> {
    await this.query.table('partner_staff', { scope: 'none' }).insert([
      {
        id: member.id,
        partner_id: partnerId,
        user_id: member.userId,
        role: member.role,
        status: member.status,
      },
    ]);
  }

  async saveStaff(member: PartnerStaff): Promise<void> {
    await this.query
      .table('partner_staff', { scope: 'none' })
      .where('id', member.id)
      .update({ role: member.role, status: member.status });
  }

  /**
   * Every partner this user works for.
   *
   * Drives the partner picker and, more importantly, session resolution: it is
   * how a request learns it is being made by partner staff at all.
   */
  async partnersFor(
    userId: UserId,
  ): Promise<readonly { partner: Partner; organizationId: string | null; member: PartnerStaff }[]> {
    const rows = await this.query
      .table<PartnerRow & StaffRow>('partner_staff', { scope: 'none', alias: 's' })
      .select(
        star('p'),
        as(col('s.id'), 'staff_id'),
        as(col('s.role'), 'staff_role'),
        as(col('s.status'), 'staff_status'),
      )
      .join('partners', compare(col('p.id'), '=', col('s.partner_id')), 'p')
      .where('s.user_id', userId)
      .where('s.status', 'active')
      .whereNull('s.deleted_at')
      .whereNull('p.deleted_at')
      .get();

    return rows.map((row: PartnerRow & StaffRow) => ({
      partner: toPartner(row),
      organizationId: row.organization_id,
      member: {
        id: String(row.staff_id),
        userId: userId,
        role: String(row.staff_role) as PartnerStaff['role'],
        status: String(row.staff_status) as PartnerStaff['status'],
      },
    }));
  }

  // --- links to client stores ------------------------------------------------

  /**
   * This partner's client stores, with each store's name and handle.
   *
   * Joined rather than left to the caller to look up: a partner dashboard
   * listing eleven opaque store ids is not a dashboard, and resolving them one
   * at a time is the N+1 that turns a page into a page load.
   */
  async linksFor(
    partnerId: PartnerId,
  ): Promise<readonly { link: PartnerStoreLink; storeName: string | null; storeHandle: string | null }[]> {
    const rows = await this.query
      .table<LinkRow & { store_name: string | null; store_handle: string | null }>(
        'partner_store_links',
        { scope: 'none', alias: 'l' },
      )
      .select(star('l'), as(col('s.name'), 'store_name'), as(col('s.handle'), 'store_handle'), this.owned())
      .join('partners', compare(col('p.id'), '=', col('l.partner_id')), 'p')
      .leftJoin('stores', compare(col('s.id'), '=', col('l.store_id')), 's')
      .where('l.partner_id', partnerId)
      .whereNull('l.deleted_at')
      .orderBy('l.requested_at', 'DESC')
      .get();
    return rows.map((row: LinkRow & { store_name: string | null; store_handle: string | null }) => ({
      link: toLink(row),
      // Null when the store was deleted out from under the link — shown as
      // "no longer exists" rather than crashing the list.
      storeName: row.store_name,
      storeHandle: row.store_handle,
    }));
  }

  /**
   * The store a merchant-recognisable identifier names, or null.
   *
   * A HANDLE is a store's public address — it is the subdomain its storefront
   * answers on — so resolving one discloses nothing a partner could not learn
   * by typing it into a browser. That is what makes it safe to accept here, and
   * it is why the internal id is no longer the only way to ask for access
   * (gap B03-004).
   *
   * Deleted stores are excluded, so a handle freed by a deletion does not
   * resolve to the record that used to hold it.
   */
  async storeByHandle(
    handle: string,
  ): Promise<{ id: StoreId; name: string; handle: string } | null> {
    const row = await this.query
      .table<{ id: string; name: string; handle: string }>('stores', { scope: 'none' })
      .select('id', 'name', 'handle')
      .where('handle', handle)
      .whereNull('deleted_at')
      .first();
    return row ? { id: row.id as StoreId, name: row.name, handle: row.handle } : null;
  }

  /** The store a verified address of its own belongs to. */
  async storeByDomain(host: string): Promise<StoreId | null> {
    const row = await this.query
      .table<{ store_id: string }>('store_domains', { scope: 'none', alias: 'd' })
      .select('d.store_id')
      .join('stores', compare(col('s.id'), '=', col('d.store_id')), 's')
      .where('d.host', host)
      .where('d.status', 'verified')
      .whereNull('d.deleted_at')
      .whereNull('s.deleted_at')
      .first();
    return row ? (row.store_id as StoreId) : null;
  }

  /** The partners asking for, or holding, access to one store. */
  async linksForStore(
    storeId: StoreId,
  ): Promise<readonly { partnerId: PartnerId; partnerName: string; link: PartnerStoreLink }[]> {
    const rows = await this.query
      .table<LinkRow & { partner_name: string }>('partner_store_links', {
        scope: 'none',
        alias: 'l',
      })
      .select(star('l'), as(col('p.name'), 'partner_name'), this.owned())
      .join('partners', compare(col('p.id'), '=', col('l.partner_id')), 'p')
      .join('stores', compare(col('s.id'), '=', col('l.store_id')), 's')
      .where('l.store_id', storeId)
      .whereNull('l.deleted_at')
      .orderBy('l.requested_at', 'DESC')
      .get();

    return rows.map((row) => ({
      partnerId: row.partner_id as PartnerId,
      partnerName: row.partner_name,
      link: toLink(row),
    }));
  }

  async findLink(partnerId: PartnerId, storeId: StoreId): Promise<PartnerStoreLink | null> {
    const row = await this.query
      .table<LinkRow>('partner_store_links', { scope: 'none' })
      .where('partner_id', partnerId)
      .where('store_id', storeId)
      .whereNull('deleted_at')
      .first();
    return row ? toLink(row) : null;
  }

  async findLinkById(id: string): Promise<{ partnerId: PartnerId; link: PartnerStoreLink } | null> {
    const row = await this.query
      .table<LinkRow>('partner_store_links', { scope: 'none' })
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? { partnerId: row.partner_id as PartnerId, link: toLink(row) } : null;
  }

  /**
   * A question to the store's owner. It opens nothing. False when this partner
   * already has a link to that store: the partner's row is held first, so of
   * several asking at once the second finds what the first one wrote.
   */
  async insertRequest(partnerId: PartnerId, link: PartnerStoreLink): Promise<boolean> {
    return this.query.transaction(async (tx) => {
      // Before anything is read: a transaction sees the rows as at its first read.
      await tx.table('partners', { scope: 'none' }).where('id', partnerId).update({ updated_at: now() });
      const existing = await tx.table('partner_store_links', { scope: 'none' })
        .select('id').where('partner_id', partnerId).where('store_id', link.storeId).whereNull('deleted_at').first();
      if (existing) return false;
      await this.writeLink(tx, partnerId, { ...link, status: 'pending' });
      return true;
    });
  }

  /** Whether this store refused or removed a partner this person works for, and has not let it ask again. */
  async refusedBy(storeId: StoreId, userId: UserId): Promise<boolean> {
    const row = await this.query
      .table('partner_store_links', { scope: 'none', alias: 'l' })
      .select('l.id')
      .join('partner_staff', compare(col('m.partner_id'), '=', col('l.partner_id')), 'm')
      .where('l.store_id', storeId).where('l.status', 'revoked').whereNull('l.deleted_at')
      .where('m.user_id', userId).where('m.status', 'active').whereNull('m.deleted_at')
      .first();
    return row !== null;
  }

  /** Of these partners, the ones this person has a seat at, or was invited to. */
  async seatsAmong(userId: UserId, partnerIds: readonly string[], within?: { readonly tx: Query }): Promise<ReadonlySet<string>> {
    if (partnerIds.length === 0) return new Set();
    const rows = await (within?.tx ?? this.query)
      .table<{ partner_id: string }>('partner_staff', { scope: 'none' })
      .select('partner_id')
      .where('user_id', userId).whereIn('partner_id', [...partnerIds])
      .whereIn('status', ['active', 'invited']).whereNull('deleted_at')
      .get();
    return new Set(rows.map((row) => String(row.partner_id)));
  }

  /** The store a partner built, open to them from the start. */
  async insertGranted({ tx }: Allowed, partnerId: PartnerId, link: PartnerStoreLink): Promise<void> {
    await this.writeLink(tx, partnerId, link);
  }

  private async writeLink(query: Query, partnerId: PartnerId, link: PartnerStoreLink): Promise<void> {
    await query.table('partner_store_links', { scope: 'none' }).insert([
      {
        id: link.id,
        partner_id: partnerId,
        store_id: link.storeId,
        status: link.status,
        access_level: link.accessLevel,
        permissions: JSON.stringify(link.permissions),
        created_by_partner: link.createdByPartner,
        requested_at: link.requestedAt,
        decided_at: link.decidedAt,
        revoked_reason: link.revokedReason,
      },
    ]);
  }

  /** The store's answer. */
  answerLink({ tx }: Allowed, link: PartnerStoreLink, from: PartnerStoreLink['status']): Promise<boolean> {
    return this.moveLink(tx, link, from);
  }

  /** The stores a partner opened here, those it handed over included. */
  private opened(partnerId: PartnerId) {
    return this.query
      .table<Record<string, unknown>>('partner_store_links', { scope: 'none', alias: 'l' })
      .leftJoin('stores', and(compare(col('s.id'), '=', col('l.store_id')), isNull(col('s.deleted_at'))), 's')
      .where('l.partner_id', partnerId)
      .whereCondition(or(compare(col('l.created_by_partner'), '=', true), isNotNull(col('l.transferred_at'))));
  }

  async referralsFor(partnerId: PartnerId, request: KeysetRequest) {
    const page = await keysetPage(
      this.opened(partnerId).select(
        as(col('l.id'), 'id'),
        as(col('l.created_at'), 'created_at'),
        as(col('l.transferred_at'), 'transferred_at'),
        as(col('s.name'), 'store_name'),
        as(col('s.handle'), 'store_handle'),
        as(col('s.status'), 'store_status'),
      ),
      'l', 'created_at', request,
    );
    const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
    return {
      ...page,
      nodes: page.nodes.map((row) => ({
        id: String(row.id),
        storeName: text(row.store_name),
        storeHandle: text(row.store_handle),
        storeStatus: text(row.store_status),
        referredAt: new Date(row.created_at as Date),
        transferredAt: row.transferred_at ? new Date(row.transferred_at as Date) : null,
      })),
    };
  }

  async referralCounts(partnerId: PartnerId, since: Date) {
    const open = () => this.opened(partnerId).where('s.status', 'active');
    const [active, recent] = await Promise.all([open().count(), open().where('l.created_at', '>=', since).count()]);
    return { active, since: recent };
  }

  /** What stores answered when this partner asked to work in them, for its notifications. */
  async answersFor(partnerId: PartnerId, window: MergeWindow) {
    const rows = await inWindow(
      this.query
        .table<Record<string, unknown>>('partner_store_links', { scope: 'none', alias: 'l' })
        .select(as(col('l.id'), 'id'), as(col('l.decided_at'), 'decided_at'), as(col('l.status'), 'status'), as(col('l.revoked_reason'), 'revoked_reason'), as(col('s.name'), 'store_name'))
        .join('stores', compare(col('s.id'), '=', col('l.store_id')), 's')
        .where('l.partner_id', partnerId)
        .where('l.created_by_partner', false)
        .whereIn('l.status', ['active', 'revoked'])
        .whereNotNull('l.decided_at')
        .whereNull('l.deleted_at'),
      'l.decided_at', 'l.id', window,
    ).get();
    return rows.map((row) => ({
      id: String(row.id),
      at: new Date(row.decided_at as Date),
      approved: row.status === 'active',
      storeName: String(row.store_name),
      reason: row.revoked_reason === null ? null : String(row.revoked_reason),
    }));
  }

  /** Handed over: the partner asks again from here, whatever the link said. */
  handOverLink(link: PartnerStoreLink, from: PartnerStoreLink['status']): Promise<boolean> {
    // Kept from here on: the link itself forgets that they made the store.
    return this.moveLink(this.query, { ...link, status: 'pending' }, from, { transferred_at: link.requestedAt });
  }

  private async moveLink(
    query: Query,
    link: PartnerStoreLink,
    from: PartnerStoreLink['status'],
    also: Readonly<Record<string, Date>> = {},
  ): Promise<boolean> {
    const changed = await query
      .table('partner_store_links', { scope: 'none' })
      .where('id', link.id)
      // What was decided was decided about this state. Without it a transfer
      // that read an active link could undo the owner's refusal.
      .where('status', from)
      .update({
        status: link.status,
        access_level: link.accessLevel,
        permissions: JSON.stringify(link.permissions),
        created_by_partner: link.createdByPartner,
        requested_at: link.requestedAt,
        decided_at: link.decidedAt,
        revoked_reason: link.revokedReason,
        ...also,
        confirmed_at: link.confirmedAt ?? null,
        confirmed_by: link.confirmedBy ?? null,
      });
    return changed > 0;
  }

  /** Put away for good, so that a new question can be asked. Nothing is opened by it. */
  async forgetLink(id: string, from: PartnerStoreLink['status']): Promise<boolean> {
    const changed = await this.query
      .table('partner_store_links', { scope: 'none' })
      .where('id', id)
      .where('status', from)
      .whereNull('deleted_at')
      .update({ status: 'revoked', confirmed_at: null, deleted_at: now() });
    return changed > 0;
  }

  /** The client stores this person's seats may lead into. What each opens is for the service to say. */
  async clientLinksOf(userId: UserId, storeId?: StoreId): Promise<readonly ClientLink[]> {
    const read = this.query
      .table<LinkRow & StoreColumns & { staff_id: string; staff_role: string }>(
        'partner_store_links', { scope: 'none', alias: 'l' },
      )
      .select(star('l'), ...STORE_COLUMNS.map((name) => as(col(`s.${name}`), `store_${name}`)),
        as(col('m.id'), 'staff_id'), as(col('m.role'), 'staff_role'))
      .join('partner_staff', compare(col('m.partner_id'), '=', col('l.partner_id')), 'm')
      .join('partners', compare(col('p.id'), '=', col('l.partner_id')), 'p')
      .join('stores', compare(col('s.id'), '=', col('l.store_id')), 's')
      .where('m.user_id', userId)
      .where('m.status', 'active')
      .where('p.status', 'active')
      .where('l.status', 'active')
      .where('l.created_by_partner', false)
      .whereNotNull('l.confirmed_at')
      .whereNull('l.deleted_at')
      .whereNull('m.deleted_at')
      .whereNull('p.deleted_at')
      .whereNull('s.deleted_at');
    if (storeId) read.where('l.store_id', storeId);
    return (await read.get()).map((row) => ({
      partnerId: row.partner_id as PartnerId,
      link: toLink(row),
      member: { id: row.staff_id, userId, role: row.staff_role as PartnerStaff['role'], status: 'active' },
      store: {
        id: row.store_id as StoreId,
        organizationId: row.store_organization_id as OrganizationId,
        handle: row.store_handle, name: row.store_name, status: row.store_status, timeZone: row.store_time_zone,
      },
    }));
  }

  /** One store on this partner's list, with what its page shows. */
  async storeFor(partnerId: PartnerId, storeId: StoreId) {
    const row = await this.query
      .table<LinkRow & Record<string, unknown>>('partner_store_links', { scope: 'none', alias: 'l' })
      .select(star('l'), as(col('s.name'), 'store_name'), as(col('s.handle'), 'store_handle'),
        as(col('s.type'), 'store_type'), as(col('s.created_at'), 'store_created_at'),
        as(col('s.address_country_code'), 'store_country'), as(col('s.contact_email'), 'store_email'), this.owned())
      .join('partners', compare(col('p.id'), '=', col('l.partner_id')), 'p')
      .join('stores', compare(col('s.id'), '=', col('l.store_id')), 's')
      .where('l.partner_id', partnerId)
      .where('l.store_id', storeId)
      .whereNull('l.deleted_at')
      .whereNull('s.deleted_at')
      .first();
    if (!row) return null;
    const words = (value: unknown) => (value ? String(value) : null);
    return {
      link: toLink(row),
      name: String(row.store_name),
      handle: String(row.store_handle),
      type: words(row.store_type),
      country: words(row.store_country),
      email: words(row.store_email),
      createdAt: row.store_created_at as Date,
    };
  }
}
