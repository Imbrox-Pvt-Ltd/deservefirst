'use client';

/**
 * Web · components/StoreIdentity.tsx
 * What the open store is called and where readers find it.
 *
 * A search listing shows both, on every editor, so the store layout says it
 * once. Empty where nobody said it, and the listing then names the path alone.
 * Layer: web.
 */

import { createContext, useContext, type ReactNode } from 'react';

export interface StoreIdentityValue {
  readonly name: string;
  /** Host, and port where it has one, without a protocol. Null when this install has none. */
  readonly address: string | null;
}

const Identity = createContext<StoreIdentityValue>({ name: '', address: null });

export function StoreIdentity({ name, address, children }: StoreIdentityValue & { readonly children: ReactNode }) {
  return <Identity.Provider value={{ name, address }}>{children}</Identity.Provider>;
}

export const useStoreIdentity = (): StoreIdentityValue => useContext(Identity);
