/**
 * Auth · domain/platform-tenancy.ts
 * The rules an operator's decision about a tenant or a person must satisfy.
 *
 * A suspended store is stored as `paused`, the status the model already had and
 * the storefront already read. Nothing a merchant can reach writes that column,
 * so `paused` means exactly one thing: an operator stopped this store.
 *
 * Refusals carry a catalogue key, because an operator reads them in their own
 * language; the English beside each key is for a log.
 * Layer: domain (pure).
 */

import type { Store, User } from './identity';

export type StoreStatus = Store['status'];
/** `invited`: an address somebody wrote to, who has not signed in yet. */
export type UserStatus = User['status'] | 'invited';

export const STORE_STATUSES: readonly StoreStatus[] = ['active', 'paused', 'closed'];
export const USER_STATUSES: readonly UserStatus[] = ['active', 'invited', 'suspended', 'closed'];

/** Holding this is what lets somebody undo a suspension, so one must remain. */
export const USER_MANAGEMENT_PERMISSION = 'platform.users.manage';

export const REASON_MAX_LENGTH = 500;

const REFUSALS = {
  'platform.refusal.reasonRequired': { status: 422, code: 'validation_failed', detail: 'a reason is required' },
  'platform.refusal.reasonTooLong': { status: 422, code: 'validation_failed', detail: 'the reason is too long' },
  'platform.refusal.unknownFilter': { status: 422, code: 'validation_failed', detail: 'that filter or value is not supported here' },
  'platform.refusal.storeNotFound': { status: 404, code: 'not_found', detail: 'no such store' },
  'platform.refusal.userNotFound': { status: 404, code: 'not_found', detail: 'no such user' },
  'platform.refusal.storeStatus': { status: 409, code: 'conflict', detail: 'the store is not in a status this applies to' },
  'platform.refusal.userStatus': { status: 409, code: 'conflict', detail: 'the user is not in a status this applies to' },
  'platform.refusal.self': { status: 409, code: 'conflict', detail: 'an operator cannot suspend themselves' },
  'platform.refusal.lastOperator': { status: 409, code: 'conflict', detail: 'the last operator cannot be suspended' },
  'platform.refusal.noRules': { status: 409, code: 'conflict', detail: 'the organization has no security rule switched on' },
  // Shared with the access evaluator: a token and a session read one sentence.
  'access.denied.permissionMissing': { status: 403, code: 'forbidden', detail: 'a permission is missing' },
  'access.denied.storeSuspended': { status: 403, code: 'forbidden', detail: 'this store is suspended' },
} as const;

export type PlatformRefusal = keyof typeof REFUSALS;

/** Shaped for the transport's generic mapper: status, code, key, values, field. */
export class PlatformRuleError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(
    readonly reason: PlatformRefusal,
    readonly params: Readonly<Record<string, string | number>> = {},
    readonly pointer?: string,
  ) {
    super(REFUSALS[reason].detail);
    this.name = 'PlatformRuleError';
    this.status = REFUSALS[reason].status;
    this.code = REFUSALS[reason].code;
  }
}

/** The reason as it is stored. Mandatory both ways: undoing needs a why too. */
export function requireReason(raw: unknown): string {
  const reason = typeof raw === 'string' ? raw.trim() : '';
  if (reason === '') throw new PlatformRuleError('platform.refusal.reasonRequired', {}, 'reason');
  if (reason.length > REASON_MAX_LENGTH) {
    throw new PlatformRuleError('platform.refusal.reasonTooLong', { max: REASON_MAX_LENGTH }, 'reason');
  }
  return reason;
}

/**
 * Whether this person may be suspended by that one.
 *
 * `others` is every OTHER active account able to manage users. Counting
 * operators of any kind would let the last person who can undo a suspension be
 * suspended while a read-only operator looked on.
 */
export function assertMaySuspendUser(input: {
  readonly actorId: string;
  readonly targetId: string;
  readonly targetIsOperator: boolean;
  readonly othersWhoCanManageUsers: number;
}): void {
  if (input.actorId === input.targetId) throw new PlatformRuleError('platform.refusal.self');
  if (input.targetIsOperator && input.othersWhoCanManageUsers === 0) {
    throw new PlatformRuleError('platform.refusal.lastOperator');
  }
}
