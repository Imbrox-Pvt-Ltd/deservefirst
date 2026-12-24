/**
 * Web · lib/redirects.ts
 * The "date added" filter of the redirects list: its choices, and the moment each begins.
 * Layer: web/lib.
 */

const DAYS = { week: 7, month: 30, quarter: 90, year: 365 } as const;

export type AddedWithin = keyof typeof DAYS;

export const ADDED_WITHIN = Object.keys(DAYS) as readonly AddedWithin[];

/** Reads the choice out of an address. An unknown one narrows nothing. */
export const addedWithinFrom = (value: string | null): AddedWithin | '' =>
  ADDED_WITHIN.find((choice) => choice === value) ?? '';

export const addedSince = (within: AddedWithin, now: Date): string =>
  new Date(now.getTime() - DAYS[within] * 24 * 60 * 60 * 1000).toISOString();
