/**
 * Auth · application/access-review-service.ts
 * Looking through who and what else can reach the stores of a kept account.
 *
 * Somebody who signed up, never confirmed the address and keeps the account
 * (`domain/address-proof`) cannot be told apart from a person finding a
 * stranger's work under their address. A stranger may have given a second
 * account of their own, a partner or an app access, and each of those would
 * outlast a new password. So all of them are paused when the account is kept,
 * and only its owner opens them again, one by one or all together.
 * Layer: application.
 */

import { AuthRuleError } from '../domain';

export type AccessKind = 'person' | 'partner' | 'app' | 'address';

export interface WaitingAccess {
  readonly kind: AccessKind;
  readonly id: string;
  /** A person, a partner, an app, or the address events are sent to. */
  readonly name: string;
  readonly email: string | null;
  readonly roles: readonly { readonly name: string; readonly preset: string | null; readonly system: boolean }[];
  readonly storeNames: readonly string[];
  readonly storeId: string;
  readonly organizationId: string;
  /** The person's, the partner's or the app's own id, which `id` (of the seat, the link, the installation) is not. */
  readonly subjectId: string;
  /** A partner the reader works for: somebody else lets it back in. The reader can end it. */
  readonly readerWorksThere?: boolean;
}

/**
 * A colleague's own paused access. By address and not by name: whoever had
 * access knew the address already, and a name typed since is the owner's to give.
 */
export interface PausedSeat {
  readonly storeNames: readonly string[];
  readonly ask: readonly string[];
}

export type AccessWaiting = Pick<WaitingAccess, 'id' | 'storeId' | 'subjectId'>;

export interface AccessReviewPorts {
  waitingFor(userId: string): Promise<readonly WaitingAccess[]>;
  pausedSeatsOf(userId: string): Promise<readonly PausedSeat[]>;
  /** Lets all of them back in or none, and says which still waited. Refuses the reviewer's own partner. */
  letBackIn(reviewerId: string, ids: readonly string[]): Promise<readonly WaitingAccess[]>;
  endPerson(reviewerId: string, entry: AccessWaiting): Promise<boolean>;
  endAddress(entry: AccessWaiting): Promise<boolean>;
  endAppAddresses(entry: AccessWaiting): Promise<void>;
  /** The ordinary uninstall, which ends the app's tokens and its billing. */
  uninstall(appId: string, storeId: string): Promise<void>;
  /** The ordinary way a store takes a partner's access away. */
  endPartner(storeId: string, linkId: string): Promise<void>;
  audit(event: { action: string; userId: string; metadata: Record<string, unknown> }): Promise<void>;
}

/** The rule an organization keeps this session out by, or null. */
export type Refuses = (organizationId: string) => Promise<Error | null>;

export class AccessReviewService {
  constructor(private readonly ports: AccessReviewPorts) {}

  async list(
    userId: string,
    refuses: Refuses,
  ): Promise<readonly Omit<WaitingAccess, 'storeId' | 'subjectId' | 'organizationId'>[]> {
    return (await this.within(userId, refuses)).map(
      ({ storeId: _s, subjectId: _i, organizationId: _o, ...shown }) => shown,
    );
  }

  async isWaiting(userId: string, refuses: Refuses): Promise<boolean> {
    return (await this.within(userId, refuses)).length > 0;
  }

  /** What waits in the organizations that let this session in. One that does not shows it nobody's name. */
  private async within(userId: string, refuses: Refuses): Promise<readonly WaitingAccess[]> {
    const waiting = await this.ports.waitingFor(userId);
    const shut = new Set<string>();
    for (const id of new Set(waiting.map((entry) => entry.organizationId))) if (await refuses(id)) shut.add(id);
    return waiting.filter((entry) => !shut.has(entry.organizationId));
  }

  /** What a paused colleague is told instead of an error. */
  pausedFor(userId: string): Promise<readonly PausedSeat[]> {
    return this.ports.pausedSeatsOf(userId);
  }

  /**
   * Lets the named ones back in, or ends their access for good.
   *
   * Each id is looked up among what waits for THIS person, so one that belongs
   * to somebody else's store is as unknown as one that was made up. One of an
   * organization that keeps this session out is not decided, and says why.
   *
   * Letting in happens to all of them or to none. Ending an app goes through
   * its uninstall, which cannot be undone with the rest: there, one that fails
   * does not keep the others in. It still waits, shut, and the owner is told.
   */
  async decide(
    userId: string,
    asked: readonly string[],
    allow: boolean,
    refuses: Refuses,
  ): Promise<{ decided: number }> {
    const waiting = (await this.ports.waitingFor(userId)).filter(({ id }) => asked.includes(id));
    for (const organizationId of new Set(waiting.map((entry) => entry.organizationId))) {
      const refusal = await refuses(organizationId);
      if (refusal) throw refusal;
    }
    // Only what was judged here: something that begins to wait now was not.
    const ids = waiting.map(({ id }) => id);
    const decided: WaitingAccess[] = [];
    const failures: unknown[] = [];
    if (allow) {
      decided.push(...(await this.ports.letBackIn(userId, ids)));
    } else {
      for (const entry of waiting) {
        try {
          if (await this.end(userId, entry)) decided.push(entry);
        } catch (error) {
          failures.push(error);
        }
      }
    }
    for (const entry of decided) {
      await this.ports.audit({
        action: allow ? 'auth.access_review.allowed' : 'auth.access_review.removed',
        userId,
        metadata: { kind: entry.kind, id: entry.subjectId || entry.id, storeNames: entry.storeNames },
      });
    }
    if (failures.length > 0) throw failures[0];
    if (decided.length === 0) {
      throw new AuthRuleError('ids', 'That was already decided.', 'access.review.gone');
    }
    return { decided: decided.length };
  }

  private async end(userId: string, entry: WaitingAccess): Promise<boolean> {
    if (entry.kind === 'person') return this.ports.endPerson(userId, entry);
    if (entry.kind === 'address') return this.ports.endAddress(entry);
    if (entry.kind === 'partner') {
      await this.ports.endPartner(entry.storeId, entry.id);
      return true;
    }
    await this.ports.uninstall(entry.subjectId, entry.storeId);
    await this.ports.endAppAddresses(entry);
    return true;
  }
}
