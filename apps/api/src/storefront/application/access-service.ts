/**
 * Storefront · application/access-service.ts
 * Opening a store, making it private, and the password and message that go
 * with being private.
 * Layer: application.
 */

import {
  NEVER_OPENED,
  STORE_PASSWORD_MAX,
  STORE_PASSWORD_MIN,
  VISITOR_MESSAGE_MAX,
  type StorefrontAccess,
  type StorefrontAccessState,
} from '../domain/storefront-access';

/** What the admin is told. The password itself is not kept, so it cannot be shown. */
export interface StoreAccessView {
  readonly state: StorefrontAccessState;
  readonly hasPassword: boolean;
  readonly message: string | null;
  readonly version: number;
}

export type AccessRefusal =
  | 'access.error.state'
  | 'access.error.passwordShort'
  | 'access.error.passwordLong'
  | 'access.error.messageLong'
  | 'access.error.changed';

export class AccessRefused extends Error {
  readonly status: number;
  readonly code: string;
  constructor(
    readonly reason: AccessRefusal,
    readonly pointer?: 'state' | 'password' | 'message',
    readonly params: Readonly<Record<string, number>> = {},
  ) {
    super(`Store access refused: ${reason}`);
    this.name = 'AccessRefused';
    const conflict = reason === 'access.error.changed';
    this.status = conflict ? 409 : 422;
    this.code = conflict ? 'conflict' : 'validation_failed';
  }
}

export interface AccessPorts {
  read(): Promise<StorefrontAccess | null>;
  /** False when the stored version is no longer `next.version - 1`. */
  write(next: StorefrontAccess): Promise<boolean>;
  hash(password: string): Promise<string>;
  changed(change: { readonly state: StorefrontAccessState; readonly was: StorefrontAccessState }): Promise<void>;
}

export class AccessService {
  constructor(private readonly ports: AccessPorts) {}

  async get(): Promise<StoreAccessView> {
    return viewOf((await this.ports.read()) ?? NEVER_OPENED);
  }

  /** Only what is named changes. A null password removes it. */
  async save(input: {
    readonly state?: unknown;
    readonly password?: unknown;
    readonly message?: unknown;
    readonly expectedVersion?: unknown;
  }): Promise<StoreAccessView> {
    const current = (await this.ports.read()) ?? NEVER_OPENED;
    if (typeof input.expectedVersion === 'number' && input.expectedVersion !== current.version) {
      throw new AccessRefused('access.error.changed');
    }
    if (input.state !== undefined && input.state !== 'private' && input.state !== 'open') {
      throw new AccessRefused('access.error.state', 'state');
    }

    const message = input.message === undefined ? current.message : messageOf(input.message);
    const next: StorefrontAccess = {
      state: input.state ?? current.state,
      message,
      // Last, because hashing is the one step that costs anything.
      passwordHash:
        input.password === undefined
          ? current.passwordHash
          : input.password === null
            ? null
            : await this.ports.hash(passwordOf(input.password)),
      version: current.version + 1,
    };

    if (!(await this.ports.write(next))) throw new AccessRefused('access.error.changed');
    await this.ports.changed({ state: next.state, was: current.state });
    return viewOf(next);
  }
}

function viewOf(access: StorefrontAccess): StoreAccessView {
  return {
    state: access.state,
    hasPassword: access.passwordHash !== null,
    message: access.message,
    version: access.version,
  };
}

function passwordOf(value: unknown): string {
  const password = typeof value === 'string' ? value : '';
  if (password.trim().length < STORE_PASSWORD_MIN) {
    throw new AccessRefused('access.error.passwordShort', 'password', { min: STORE_PASSWORD_MIN });
  }
  if (password.length > STORE_PASSWORD_MAX) {
    throw new AccessRefused('access.error.passwordLong', 'password', { max: STORE_PASSWORD_MAX });
  }
  return password;
}

/** Plain text with its line breaks; blank means "not set". */
function messageOf(value: unknown): string | null {
  const text = (typeof value === 'string' ? value : '')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')
    .trim();
  if (text.length > VISITOR_MESSAGE_MAX) {
    throw new AccessRefused('access.error.messageLong', 'message', { max: VISITOR_MESSAGE_MAX });
  }
  return text === '' ? null : text;
}
