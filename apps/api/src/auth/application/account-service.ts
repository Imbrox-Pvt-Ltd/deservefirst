/**
 * Auth · application/account-service.ts
 * A person changing their own name and the language they read the admin in.
 * Layer: application.
 */

import type { UserId } from '@deservefirst/contracts';
import { fullName } from '@deservefirst/contracts';

import { AuthRuleError, assertAdminLocale, cleanPersonName, type User } from '../domain';

export interface AccountPorts {
  findUserById(id: UserId): Promise<User | null>;
  updateProfile(
    id: UserId,
    changes: { firstName?: string | null; lastName?: string | null; locale?: string },
  ): Promise<void>;
  /** Told when somebody who had no name has one, so their posts can carry it. */
  named(id: UserId, name: string): Promise<void>;
}

export interface AccountPatch {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly locale?: string;
}

export class AccountService {
  constructor(private readonly ports: AccountPorts) {}

  /** A key that is absent is left alone. */
  async update(userId: UserId, patch: AccountPatch): Promise<void> {
    const user = await this.ports.findUserById(userId);
    if (!user) throw new AuthRuleError('userId', 'That account no longer exists.');

    const firstName =
      patch.firstName === undefined ? undefined : cleanPersonName('firstName', patch.firstName);
    const lastName =
      patch.lastName === undefined ? undefined : cleanPersonName('lastName', patch.lastName);
    if (firstName === null) {
      throw new AuthRuleError('firstName', 'is required', 'account.error.firstName');
    }

    await this.ports.updateProfile(userId, {
      ...(firstName === undefined ? {} : { firstName }),
      ...(lastName === undefined ? {} : { lastName }),
      ...(patch.locale === undefined ? {} : { locale: assertAdminLocale(patch.locale) }),
    });

    const name = fullName({
      firstName: firstName ?? user.firstName,
      lastName: lastName === undefined ? user.lastName : lastName,
    });
    if (name !== null && fullName(user) === null) await this.ports.named(userId, name);
  }
}
