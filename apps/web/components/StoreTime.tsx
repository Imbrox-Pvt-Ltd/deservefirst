'use client';

/**
 * Web · components/StoreTime.tsx
 * The open store's clock, for any screen inside it.
 *
 * Each screen used to choose a zone: UTC, the server's or the browser's. The
 * store layout provides the one answer, so a component asks for a date and
 * cannot get the zone wrong.
 * Layer: web.
 */

import { createContext, useContext, type ReactNode } from 'react';

import { formatMerchantDate } from '../app/format-merchant-date';
import type { StoreClock } from '../lib/content-admin';

const Clock = createContext<StoreClock>({ timeZone: 'UTC', locale: 'en' });

export function StoreTime({ clock, children }: { clock: StoreClock; children: ReactNode }) {
  return <Clock.Provider value={clock}>{children}</Clock.Provider>;
}

/** The clock itself, for a field that asks for a moment on it. */
export const useStoreClock = (): StoreClock => useContext(Clock);

/** Writes a moment on the store's clock. Empty when there is none. */
export function useStoreTime(): (
  value: string | null | undefined,
  options?: { readonly withTime?: boolean },
) => string {
  const { timeZone, locale } = useContext(Clock);
  return (value, options) => formatMerchantDate(value, locale, { ...options, timeZone }) ?? '';
}

/** Writes a day that has no time of its own, such as the last day of an offer. */
export function useCalendarDate(): (value: string | null | undefined) => string {
  const { locale } = useContext(Clock);
  return (value) => formatMerchantDate(value, locale) ?? '';
}
