/**
 * Auth · application/device-service.ts
 * Where a person is signed in, signing those places out, and a new password
 * for somebody who is signed in.
 *
 * No two-step code is asked for a new password. Whoever has the session and the
 * password can turn two-step off with them already, so the code would keep
 * nobody out. Two-step itself stays as it is.
 * Layer: application.
 */

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, type UserId } from '@deservefirst/contracts';

import {
  AuthRuleError,
  checkPasswordPolicy,
  deviceOf,
  generateToken,
  hashPassword,
  hashToken,
  isExpired,
  passwordReason,
  verifyPassword,
  type Device,
  type Session,
} from '../domain';

/** One place somebody is signed in. The id names it here and opens nothing. */
export interface SignedInDevice extends Device {
  readonly id: string;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly current: boolean;
}

export interface NewPassword {
  readonly userId: UserId;
  readonly passwordHash: string;
  /** The session it is changed in goes on under a new id: a copy of the old cookie ends. */
  readonly session: { readonly id: string; readonly newId: string; readonly refreshTokenHash: string };
  readonly at: Date;
}

export interface PasswordSet {
  /** How many other sessions ended. */
  readonly revoked: number;
  /** Of the session it was changed in. A new password makes it no longer. */
  readonly expiresAt: Date;
}

/** Each asks once more, on the person's own row, whether the caller is still signed in. */
export interface DeviceRecords {
  listForUser(userId: UserId): Promise<readonly Session[]>;
  /** False when it had ended already. */
  end(userId: UserId, sessionId: string, at: Date): Promise<boolean>;
  endOthers(userId: UserId, keepSessionId: string, at: Date): Promise<number>;
  setPassword(change: NewPassword): Promise<PasswordSet>;
}

export interface DevicePorts {
  now(): Date;
  newId(): string;
  findUserById(id: UserId): Promise<{ readonly email: string } | null>;
  passwordHashFor(id: UserId): Promise<string | null>;
  /** Writes to the address of the account. Not waited for. */
  tellPasswordChanged(id: UserId): void;
  audit(event: {
    action: string;
    userId: UserId;
    severity: 'info' | 'warning' | 'critical';
    metadata: Record<string, unknown>;
  }): Promise<void>;
}

/** The same for one that never was, one that has ended, and somebody else's. */
export class DeviceNotFoundError extends Error {
  readonly status = 404;
  readonly code = 'not_found';
  readonly reason = 'security.error.deviceGone';
  constructor() {
    super('That device is not signed in any more.');
    this.name = 'DeviceNotFoundError';
  }
}

/** One way: a session id is half of what a browser holds, and is never shown. */
const nameOf = (sessionId: string): string => hashToken(`device:${sessionId}`).slice(0, 32);

export class DeviceService {
  constructor(
    private readonly records: DeviceRecords,
    private readonly ports: DevicePorts,
  ) {}

  private async live(userId: UserId): Promise<readonly Session[]> {
    const now = this.ports.now();
    return (await this.records.listForUser(userId)).filter((session) => !isExpired(session, now));
  }

  async list(userId: UserId, currentSessionId: string): Promise<readonly SignedInDevice[]> {
    return (await this.live(userId)).map((session) => ({
      id: nameOf(session.id),
      ...deviceOf(session.userAgent),
      createdAt: session.createdAt,
      lastSeenAt: session.lastSeenAt,
      current: session.id === currentSessionId,
    }));
  }

  async signOut(userId: UserId, currentSessionId: string, deviceId: string): Promise<void> {
    const session = (await this.live(userId)).find((one) => nameOf(one.id) === deviceId);
    if (!session) throw new DeviceNotFoundError();
    if (session.id === currentSessionId) {
      throw new AuthRuleError('id', 'This is the device you are using. Log out instead.', 'security.error.thisDevice');
    }
    if (!(await this.records.end(userId, session.id, this.ports.now()))) throw new DeviceNotFoundError();
    await this.ports.audit({
      action: 'auth.session.revoked', userId, severity: 'warning', metadata: { device: deviceId },
    });
  }

  async signOutOthers(userId: UserId, currentSessionId: string): Promise<number> {
    const revoked = await this.records.endOthers(userId, currentSessionId, this.ports.now());
    await this.ports.audit({
      action: 'auth.sessions.revoked_others', userId, severity: 'warning', metadata: { revoked },
    });
    return revoked;
  }

  /**
   * `takeTry` refuses when too many passwords were tried. It comes before the
   * password is looked at and after the new one is, which tells nothing.
   */
  async changePassword(
    input: { userId: UserId; sessionId: string; current: string; next: string },
    takeTry: () => Promise<unknown>,
  ): Promise<PasswordSet & { readonly sessionId: string }> {
    const { userId } = input;
    const user = await this.ports.findUserById(userId);
    const policy = checkPasswordPolicy(input.next, { email: user?.email });
    if (!policy.ok) {
      const detail = policy.problems.join('; ');
      throw new AuthRuleError('newPassword', detail, passwordReason(detail), {
        min: PASSWORD_MIN_LENGTH,
        max: PASSWORD_MAX_LENGTH,
      });
    }

    const hash = await this.ports.passwordHashFor(userId);
    if (!hash) {
      throw new AuthRuleError(
        'currentPassword',
        'This account has no password yet. Ask for a link to set one.',
        'security.error.noPassword',
      );
    }
    await takeTry();
    if (!(await verifyPassword(input.current, hash))) {
      await this.ports.audit({ action: 'auth.password.change_refused', userId, severity: 'warning', metadata: {} });
      throw new AuthRuleError('currentPassword', 'That password is not right.', 'security.error.password');
    }

    const sessionId = this.ports.newId();
    const set = await this.records.setPassword({
      userId,
      passwordHash: await hashPassword(input.next),
      session: { id: input.sessionId, newId: sessionId, refreshTokenHash: hashToken(generateToken()) },
      at: this.ports.now(),
    });
    this.ports.tellPasswordChanged(userId);
    await this.ports.audit({ action: 'auth.password.changed', userId, severity: 'warning', metadata: { revoked: set.revoked } });
    return { ...set, sessionId };
  }
}
