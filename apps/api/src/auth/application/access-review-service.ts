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
  /** The person's or the app's own id, which `id` (of the seat, the installation) is not. */
  readonly subjectId: string;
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
  decidePerson(reviewerId: string, entry: AccessWaiting, allow: boolean): Promise<boolean>;
  decideAddress(reviewerId: string, entry: AccessWaiting, allow: boolean): Promise<boolean>;
  openApp(reviewerId: string, entry: AccessWaiting): Promise<boolean>;
  endAppAddresses(entry: AccessWaiting): Promise<void>;
  /** The ordinary uninstall, which ends the app's tokens and its billing. */
  uninstall(appId: string, storeId: string): Promise<void>;
  /** The ordinary answer to a partner, given by the store. */
  decidePartner(storeId: string, linkId: string, grant: boolean): Promise<void>;
  audit(event: { action: string; userId: string; metadata: Record<string, unknown> }): Promise<void>;
}

export class AccessReviewService {
  constructor(private readonly ports: AccessReviewPorts) {}

  async list(userId: string): Promise<readonly Omit<WaitingAccess, 'storeId' | 'subjectId'>[]> {
    return (await this.ports.waitingFor(userId)).map(({ storeId: _s, subjectId: _i, ...shown }) => shown);
  }

  async isWaiting(userId: string): Promise<boolean> {
    return (await this.ports.waitingFor(userId)).length > 0;
  }

  /** What a paused colleague is told instead of an error. */
  pausedFor(userId: string): Promise<readonly PausedSeat[]> {
    return this.ports.pausedSeatsOf(userId);
  }

  /**
   * Lets the named ones back in, or ends their access for good.
   *
   * Each id is looked up among what waits for THIS person, so one that belongs
   * to somebody else's store is as unknown as one that was made up.
   */
  async decide(userId: string, ids: readonly string[], allow: boolean): Promise<{ decided: number }> {
    const waiting = (await this.ports.waitingFor(userId)).filter((entry) => ids.includes(entry.id));
    let decided = 0;
    for (const entry of waiting) {
      if (!(await this.decideOne(userId, entry, allow))) continue;
      decided += 1;
      await this.ports.audit({
        action: allow ? 'auth.access_review.allowed' : 'auth.access_review.removed',
        userId,
        metadata: { kind: entry.kind, id: entry.subjectId || entry.id, storeNames: entry.storeNames },
      });
    }
    if (decided === 0) {
      throw new AuthRuleError('ids', 'That was already decided.', 'access.review.gone');
    }
    return { decided };
  }

  private async decideOne(userId: string, entry: WaitingAccess, allow: boolean): Promise<boolean> {
    if (entry.kind === 'person') return this.ports.decidePerson(userId, entry, allow);
    if (entry.kind === 'address') return this.ports.decideAddress(userId, entry, allow);
    if (entry.kind === 'partner') {
      await this.ports.decidePartner(entry.storeId, entry.id, allow);
      return true;
    }
    if (allow) return this.ports.openApp(userId, entry);
    await this.ports.uninstall(entry.subjectId, entry.storeId);
    await this.ports.endAppAddresses(entry);
    return true;
  }
}
