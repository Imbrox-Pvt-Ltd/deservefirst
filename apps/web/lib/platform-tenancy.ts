/**
 * Web · lib/platform-tenancy.ts
 * The operator's stores and people, as the API sends them.
 *
 * Its own file rather than more of `types.ts`, which every screen shares.
 * Layer: web/lib.
 */

import type { Connection } from '@deservefirst/contracts';

import type { ApiResponse } from './types';

export type PlatformStoreStatus = 'active' | 'paused' | 'closed';
export type PlatformUserStatus = 'active' | 'invited' | 'suspended' | 'closed';

export interface PlatformStoreDto {
  readonly id: string;
  readonly name: string;
  readonly handle: string;
  readonly organizationName: string | null;
  readonly status: PlatformStoreStatus;
  readonly createdAt: string;
}

export interface PlatformStoreDetailDto extends PlatformStoreDto {
  readonly type: string;
  readonly owner: { readonly id: string; readonly email: string; readonly name: string } | null;
  readonly domains: readonly { readonly host: string; readonly role: string; readonly status: string }[];
  readonly plan: string | null;
  /** Its organization has a security rule on, which can be lifted for it. */
  readonly organizationRules: boolean;
  readonly modules: readonly {
    readonly moduleId: string;
    readonly label: string;
    readonly available: boolean;
    readonly decidedBy: 'platform' | 'store' | 'plan' | 'default' | 'undecided';
    readonly reason: string | null;
    readonly releaseState: 'off' | 'selected' | 'public';
    readonly decided: boolean;
    /** Sent back as `expectedVersion` with a change to the module's stores. */
    readonly version: number;
    readonly switchable: boolean;
    readonly listed: boolean;
  }[];
  readonly history: readonly {
    readonly id: string;
    readonly action: string;
    readonly actorLabel: string;
    readonly reason: string;
    readonly at: string;
  }[];
}

export interface PlatformUserDto {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly status: PlatformUserStatus;
  readonly isOperator: boolean;
  readonly isYou: boolean;
  readonly suspendedReason: string | null;
  readonly createdAt: string;
  readonly memberships: readonly {
    readonly storeId: string;
    readonly storeName: string;
    readonly storeHandle: string;
    readonly status: string;
  }[];
}

/** A list answer as the shared list template reads it. */
export function connectionOf<T>(response: {
  data: T[];
  meta: ApiResponse<T[]>['meta'];
}): Connection<T> {
  const totalCount = response.meta.pagination?.totalCount;
  return {
    nodes: response.data,
    ...(totalCount === undefined ? {} : { totalCount }),
    pageInfo: response.meta.pagination ?? {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
  };
}

/** Date and time, because the order of an incident is in the minutes. */
export function formatMoment(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(value));
}
