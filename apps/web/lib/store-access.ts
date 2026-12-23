/**
 * Web · lib/store-access.ts
 * Whether the store being looked at is open to everybody.
 * Layer: web/lib.
 */

import { apiFetch } from './api';

export interface StoreAccessDto {
  readonly state: 'private' | 'open';
  readonly hasPassword: boolean;
  readonly message: string | null;
  readonly version: number;
}

/** Null when it could not be read, or this person may not know. Never a guess. */
export async function readStoreAccess(): Promise<StoreAccessDto | null> {
  return apiFetch<StoreAccessDto>('/storefront/access').then(
    ({ data }) => data,
    () => null,
  );
}
