/**
 * Auth · infrastructure/access-review.repository.ts
 * Everybody and everything else with access to what a kept account owns:
 * paused when it is kept, listed for its owner, and let back in or ended.
 *
 * `paused` is a state of the seat, the partner link and the installation
 * themselves. Each is only worth something while it is `active` or `installed`,
 * so nothing that reads them has to know about this.
 *
 * `scope: 'none'` throughout: this spans every store of a company, and is
 * reached from a link that has no store. The stores are named in each statement.
 * Layer: infrastructure.
 */

import { randomUUID } from 'node:crypto';

import { fullName, type UserId } from '@deservefirst/contracts';

import { add, as, col, compare, now, or, type Condition, type Query } from '../../core/query';
import type { Allowed, GivesAccess } from '../../core/lasting-access';
import type { AccessWaiting, PausedSeat, WaitingAccess } from '../application/access-review-service';
import { assertNotTheirOwn, type PartnerSeats } from '../application/own-partner';
import { managesOrganization, managesStore } from '../domain';
import { heldRoles, textOf } from './held-roles';

type Row = Record<string, unknown>;

/** What somebody answers for in one company. */
interface Charge {
  readonly organizationId: string;
  /** The whole company, or only the stores below. */
  readonly whole: boolean;
  readonly stores: ReadonlyMap<string, string>;
}

/** Said on an address that events are sent to, so that only these are listed. */
const PAUSED_HERE = 'access-review';

const table = (query: Query, name: string, alias?: string) =>
  query.table<Row>(name, { scope: 'none', ...(alias ? { alias } : {}) });

const idsOf = (rows: readonly Row[], column: string): string[] => [
  ...new Set(rows.map((row) => textOf(row[column])).filter((id): id is string => id !== null)),
];

/**
 * The companies and stores this person opened themselves and still runs.
 *
 * Opened: a seat nobody invited them to. In a company they only work for, the
 * others are not theirs to stop.
 */
async function chargesOf(query: Query, userId: string): Promise<readonly Charge[]> {
  const mine = await table(query, 'memberships')
    .select('organization_id', 'store_id', 'invited_by')
    .where('user_id', userId)
    .where('status', 'active')
    .whereNull('deleted_at')
    .get();

  const charges: Charge[] = [];
  for (const organizationId of idsOf(mine, 'organization_id')) {
    const seats = mine.filter((row) => row.organization_id === organizationId);
    const opened = idsOf(seats.filter((row) => row.invited_by === null), 'store_id');
    if (opened.length === 0) continue;
    const seat = {
      userId, email: '', name: null, canSignIn: true,
      storeIds: idsOf(seats, 'store_id'),
      roles: await heldRoles(query, organizationId, userId),
    };
    const whole = managesOrganization(seat);
    const stores = await table(query, 'stores')
      .select('id', 'name')
      .where('organization_id', organizationId)
      .whereNull('deleted_at')
      .orderBy('name')
      .get();
    const run = stores
      .map((row) => [String(row.id), String(row.name ?? '')] as const)
      .filter(([id]) => whole || (opened.includes(id) && managesStore(seat, id)));
    if (run.length > 0) charges.push({ organizationId, whole, stores: new Map(run) });
  }
  return charges;
}

/** Seats of others in what somebody answers for. */
const seatsOf = (query: Query, charge: Charge, userId: string) => {
  const seats = table(query, 'memberships')
    .where('organization_id', charge.organizationId)
    .where('user_id', '<>', userId)
    .whereNull('deleted_at');
  return charge.whole ? seats : seats.whereIn('store_id', [...charge.stores.keys()]);
};

const changed = () => ({ updated_at: now(), version: add(col('version'), 1) });

/**
 * Stops everybody and everything else, until the owner has looked at them.
 *
 * In the transaction that ends the owner's own earlier ways in, and that holds
 * their companies (`withAccountHeld`): a stranger's
 * second account, made an owner beforehand, could otherwise put the real one
 * out before they had signed in once. Says whether anything waits.
 */
export async function pauseOthers(tx: Query, userId: string, at: Date): Promise<boolean> {
  let paused = 0;
  for (const charge of await chargesOf(tx, userId)) {
    const storeIds = [...charge.stores.keys()];

    const others = idsOf(
      await seatsOf(tx, charge, userId).select('user_id').where('status', 'active').get(),
      'user_id',
    );
    paused += await seatsOf(tx, charge, userId).where('status', 'active').update({ status: 'paused', ...changed() });
    if (others.length > 0) {
      const sessions = table(tx, 'sessions')
        .where('organization_id', charge.organizationId)
        .whereIn('user_id', others)
        .whereNull('revoked_at');
      if (!charge.whole) sessions.whereIn('store_id', storeIds);
      await sessions.update({ revoked_at: at });
    }

    // Sent and not accepted yet: withdrawn, link and all.
    const waiting = await seatsOf(tx, charge, userId)
      .select('user_id', 'invitation_id')
      .whereIn('status', ['pending', 'undelivered'])
      .get();
    if (waiting.length > 0) {
      await seatsOf(tx, charge, userId)
        .whereIn('status', ['pending', 'undelivered'])
        .update({ status: 'revoked', ...changed() });
      const roles = table(tx, 'role_assignments')
        .where('organization_id', charge.organizationId)
        .whereIn('user_id', idsOf(waiting, 'user_id'));
      if (!charge.whole) roles.whereIn('store_id', storeIds);
      await roles.delete();
      const links = idsOf(waiting, 'invitation_id');
      if (links.length > 0) {
        await table(tx, 'verification_tokens')
          .whereIn('id', links)
          .where('status', 'pending')
          .update({ status: 'revoked' });
      }
    }

    const own = idsOf(
      await table(tx, 'partner_staff').select('partner_id').where('user_id', userId).where('status', 'active').get(),
      'partner_id',
    );
    const links = table(tx, 'partner_store_links')
      .whereIn('store_id', storeIds)
      .where('status', 'active')
      .whereNull('deleted_at');
    // Their own partner keeps the stores it built. Into any other it is let by somebody without a seat there.
    for (const id of own) {
      links.whereCondition(or(compare(col('created_by_partner'), '=', false), compare(col('partner_id'), '<>', id)));
    }
    // Whoever keeps the account did not approve this list: it opens nothing again until the store does.
    paused += await links.update({ status: 'paused', confirmed_at: null, ...changed() });

    // An app's lasting token is only good while the app is installed.
    paused += await table(tx, 'app_installations')
      .whereIn('store_id', storeIds)
      .where('status', 'installed')
      .whereNull('deleted_at')
      .update({ status: 'paused', ...changed() });
    await table(tx, 'app_tokens')
      .whereIn('store_id', storeIds)
      .whereNotNull('user_id')
      .whereNull('revoked_at')
      .update({ revoked_at: at });
    await table(tx, 'app_authorization_codes')
      .whereIn('store_id', storeIds)
      .whereNull('used_at')
      .update({ used_at: at });
    paused += await table(tx, 'webhook_subscriptions')
      .whereIn('store_id', storeIds)
      .where('status', 'active')
      .whereNull('deleted_at')
      .update({ status: 'paused', disabled_reason: PAUSED_HERE, ...changed() });
  }
  return paused > 0;
}

export class SqlAccessReview {
  constructor(
    private readonly query: Query,
    private readonly access: GivesAccess,
    private readonly partners: PartnerSeats,
  ) {}

  /** Everything that waits for this person. Empty for nearly everybody. */
  async waitingFor(userId: string): Promise<readonly WaitingAccess[]> {
    return this.waitingIn(this.query, await chargesOf(this.query, userId), userId);
  }

  private async waitingIn(query: Query, charges: readonly Charge[], userId: string): Promise<readonly WaitingAccess[]> {
    const found: WaitingAccess[] = [];
    for (const charge of charges) {
      const storeIds = [...charge.stores.keys()];
      const named = (rows: readonly Row[]) => idsOf(rows, 'store_id').flatMap((id) => charge.stores.get(id) ?? []);
      const at = (kind: WaitingAccess['kind'], row: Row, over: Partial<WaitingAccess>): WaitingAccess => ({
        kind,
        id: String(row.id),
        name: String(row.name ?? ''),
        email: null,
        roles: [],
        storeNames: named([row]),
        storeId: String(row.store_id ?? ''),
        organizationId: charge.organizationId,
        subjectId: '',
        ...over,
      });

      const seats = await this.people(query, charge, userId);
      const roles = seats.length > 0 ? await heldRoles(query, charge.organizationId) : [];
      for (const person of idsOf(seats, 'user_id')) {
        const theirs = seats.filter((row) => row.user_id === person);
        const first = theirs[0]!;
        const email = String(first.email ?? '');
        found.push(
          at('person', first, {
            name: fullName({ firstName: first.first_name, lastName: first.last_name }) ?? email,
            email,
            subjectId: person,
            storeNames: named(theirs),
            roles: roles
              .filter((role) => role.userId === person)
              .map(({ name, preset, system }) => ({ name, preset, system })),
          }),
        );
      }

      const partners = await table(query, 'partner_store_links', 'l')
        .select(
          as(col('l.id'), 'id'), as(col('l.store_id'), 'store_id'),
          as(col('l.partner_id'), 'partner_id'), as(col('p.name'), 'name'),
        )
        .join('partners', compare(col('p.id'), '=', col('l.partner_id')), 'p')
        .whereIn('l.store_id', storeIds)
        .where('l.status', 'paused')
        .whereNull('l.deleted_at')
        .get();
      const theirs = await this.partners.seatsAmong(userId as UserId, idsOf(partners, 'partner_id'), { tx: query });
      found.push(...partners.map((row) => at('partner', row, {
        subjectId: String(row.partner_id), readerWorksThere: theirs.has(String(row.partner_id)),
      })));

      const apps = await table(query, 'app_installations', 'i')
        .select(
          as(col('i.id'), 'id'), as(col('i.store_id'), 'store_id'),
          as(col('i.app_id'), 'app_id'), as(col('a.name'), 'name'),
        )
        .join('apps', compare(col('a.id'), '=', col('i.app_id')), 'a')
        .whereIn('i.store_id', storeIds)
        .where('i.status', 'paused')
        .whereNull('i.deleted_at')
        .get();
      found.push(...apps.map((row) => at('app', row, { subjectId: String(row.app_id) })));

      const addresses = await table(query, 'webhook_subscriptions')
        .select('id', 'store_id', 'app_id', 'url')
        .whereIn('store_id', storeIds)
        .where('status', 'paused')
        .where('disabled_reason', PAUSED_HERE)
        .whereNull('deleted_at')
        .get();
      // An app's own addresses are decided with the app.
      const withApp = (row: Row) =>
        apps.some((app) => app.app_id === row.app_id && app.store_id === row.store_id);
      found.push(
        ...addresses.filter((row) => !withApp(row)).map((row) => at('address', row, { name: String(row.url) })),
      );
    }
    return found;
  }

  /** Where this person's own access is paused, and who can open it again. */
  async pausedSeatsOf(userId: string): Promise<readonly PausedSeat[]> {
    const paused = await table(this.query, 'memberships', 'm')
      .select(as(col('m.organization_id'), 'organization_id'), as(col('m.store_id'), 'store_id'), as(col('s.name'), 'name'))
      .join('stores', compare(col('s.id'), '=', col('m.store_id')), 's')
      .where('m.user_id', userId)
      .where('m.status', 'paused')
      .whereNull('m.deleted_at')
      .whereNull('s.deleted_at')
      .orderBy('s.name')
      .get();
    const found: PausedSeat[] = [];
    for (const organizationId of idsOf(paused, 'organization_id')) {
      const here = paused.filter((row) => row.organization_id === organizationId);
      const openers = await table(this.query, 'memberships', 'm')
        .distinct()
        .select(as(col('u.id'), 'id'), as(col('u.email'), 'email'))
        .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
        .where('m.organization_id', organizationId)
        .where('m.status', 'active')
        .whereNull('m.invited_by')
        .whereNull('m.deleted_at')
        .where('u.status', 'active')
        .get();
      const ask: string[] = [];
      for (const opener of openers) {
        const theirs = (await chargesOf(this.query, String(opener.id))).find(
          (charge) => charge.organizationId === organizationId,
        );
        // Only somebody who is shown the whole of it can open the whole of it.
        if (theirs && here.every((row) => theirs.stores.has(String(row.store_id)))) ask.push(String(opener.email));
      }
      found.push({ storeNames: here.map((row) => String(row.name ?? '')), ask });
    }
    return found;
  }

  private people(query: Query, charge: Charge, userId: string): Promise<readonly Row[]> {
    const seats = table(query, 'memberships', 'm')
      .select(
        as(col('m.id'), 'id'), as(col('m.user_id'), 'user_id'), as(col('m.store_id'), 'store_id'),
        as(col('u.email'), 'email'), as(col('u.first_name'), 'first_name'), as(col('u.last_name'), 'last_name'),
      )
      .join('users', compare(col('u.id'), '=', col('m.user_id')), 'u')
      .where('m.organization_id', charge.organizationId)
      .where('m.user_id', '<>', userId)
      .where('m.status', 'paused')
      .whereNull('m.deleted_at')
      .orderBy('m.created_at');
    if (!charge.whole) seats.whereIn('m.store_id', [...charge.stores.keys()]);
    return seats.get();
  }

  /** All of them in one transaction, so that nobody is let in half way through. */
  async letBackIn(reviewerId: string, ids: readonly string[]): Promise<readonly WaitingAccess[]> {
    const back = await this.answering(reviewerId, async (allowed, charges) => {
      const opened: WaitingAccess[] = [];
      const meant = (await this.waitingIn(allowed.tx, charges, reviewerId)).filter((entry) => ids.includes(entry.id));
      const partners = meant.filter(({ kind }) => kind === 'partner').map(({ subjectId }) => subjectId);
      await assertNotTheirOwn(this.partners, reviewerId as UserId, partners, allowed);
      for (const entry of meant) {
        if (await this.putBack(allowed, charges, reviewerId, entry)) opened.push(entry);
      }
      return opened;
    });
    return back ?? [];
  }

  /**
   * Holds every company the reviewer answers for, and then reads again which
   * those are: one they lost between the list and the button is not decided, and
   * neither is one that came after and is not held. Null when there is none.
   */
  private async answering<T>(
    reviewerId: string,
    body: (allowed: Allowed, charges: readonly Charge[]) => Promise<T>,
  ): Promise<T | null> {
    const companies = (await chargesOf(this.query, reviewerId)).map((charge) => charge.organizationId);
    if (companies.length === 0) return null;
    return this.access.give({ companies }, async (allowed) => {
      const charges = await chargesOf(allowed.tx, reviewerId);
      return body(allowed, charges.filter((charge) => companies.includes(charge.organizationId)));
    });
  }

  private async putBack(
    allowed: Allowed,
    charges: readonly Charge[],
    reviewerId: string,
    entry: WaitingAccess,
  ): Promise<boolean> {
    if (entry.kind === 'person') return this.decidePerson(allowed, charges, reviewerId, entry, true);
    if (entry.kind === 'app') return this.openApp(allowed, entry);
    if (entry.kind === 'address') return this.decideAddress(allowed.tx, entry, true);
    /**
     * Only the state the pause took is given back; what the partner may do and
     * when that was approved stay as written. This approves nothing, so it does
     * not ask whether approving is offered (`PartnerService.decideStoreAccess`).
     */
    const links = await table(allowed.tx, 'partner_store_links')
      .where('id', entry.id).where('store_id', entry.storeId).where('status', 'paused')
      .update({ status: 'active', ...changed() });
    return links > 0;
  }

  /** A store left without anybody by this gets the reviewer's own seat: that gives, too. */
  async endPerson(reviewerId: string, entry: AccessWaiting): Promise<boolean> {
    return (await this.answering(reviewerId, (allowed, charges) =>
      this.decidePerson(allowed, charges, reviewerId, entry, false))) ?? false;
  }

  endAddress(entry: AccessWaiting): Promise<boolean> {
    return this.decideAddress(this.query, entry, false);
  }

  /** Every paused seat of one person, opened again or ended with its roles. */
  private async decidePerson(
    allowed: Allowed,
    charges: readonly Charge[],
    reviewerId: string,
    entry: AccessWaiting,
    allow: boolean,
  ): Promise<boolean> {
    const { tx } = allowed;
    for (const charge of charges) {
      const seat = await seatsOf(tx, charge, reviewerId)
        .select('id').where('id', entry.id).where('status', 'paused').first();
      if (!seat) continue;
      const paused = () =>
        seatsOf(tx, charge, reviewerId).where('user_id', entry.subjectId).where('status', 'paused');
      if (allow) return (await paused().update({ status: 'active', ...changed() })) > 0;

      const storeIds = idsOf(await paused().select('store_id').get(), 'store_id');
      const ended = await paused().update({ status: 'revoked', deleted_at: now(), ...changed() });
      const staysSomewhere = await table(tx, 'memberships')
        .where('organization_id', charge.organizationId)
        .where('user_id', entry.subjectId)
        .where('status', 'active')
        .whereNull('deleted_at')
        .count();
      const roles = table(tx, 'role_assignments')
        .where('organization_id', charge.organizationId)
        .where('user_id', entry.subjectId);
      if (staysSomewhere > 0) roles.whereIn('store_id', storeIds);
      if (staysSomewhere === 0 || storeIds.length > 0) await roles.delete();
      await this.takeOver(allowed, charge, reviewerId, storeIds);
      return ended > 0;
    }
    return false;
  }

  /** A store only the removed person had a seat in is not left without anybody. */
  private async takeOver({ tx }: Allowed, charge: Charge, userId: string, storeIds: readonly string[]): Promise<void> {
    if (!charge.whole || storeIds.length === 0) return;
    const seated = idsOf(
      await table(tx, 'memberships')
        .select('store_id')
        .whereIn('store_id', storeIds)
        .whereIn('status', ['active', 'paused'])
        .whereNull('deleted_at')
        .get(),
      'store_id',
    );
    const empty = storeIds.filter((id) => charge.stores.has(id) && !seated.includes(id));
    if (empty.length === 0) return;
    await table(tx, 'memberships').insert(
      empty.map((storeId) => ({
        id: randomUUID(), organization_id: charge.organizationId, user_id: userId,
        store_id: storeId, status: 'active', invited_by: userId,
      })),
    );
  }

  /** The app's installation again, with the addresses it is told things at. */
  private async openApp({ tx }: Allowed, entry: AccessWaiting): Promise<boolean> {
    const opened = await table(tx, 'app_installations')
      .where('id', entry.id).where('store_id', entry.storeId).where('status', 'paused')
      .update({ status: 'installed', ...changed() });
    if (opened > 0) await this.addresses(tx, entry.storeId, compare(col('app_id'), '=', entry.subjectId), true);
    return opened > 0;
  }

  async endAppAddresses(entry: AccessWaiting): Promise<void> {
    await this.addresses(this.query, entry.storeId, compare(col('app_id'), '=', entry.subjectId), false);
  }

  private async decideAddress(query: Query, entry: AccessWaiting, allow: boolean): Promise<boolean> {
    return (await this.addresses(query, entry.storeId, compare(col('id'), '=', entry.id), allow)) > 0;
  }

  private addresses(query: Query, storeId: string, which: Condition, allow: boolean): Promise<number> {
    return table(query, 'webhook_subscriptions')
      .where('store_id', storeId)
      .whereCondition(which)
      .where('status', 'paused')
      .where('disabled_reason', PAUSED_HERE)
      .update(
        allow
          ? { status: 'active', disabled_reason: null, ...changed() }
          : { status: 'disabled', deleted_at: now(), ...changed() },
      );
  }
}
