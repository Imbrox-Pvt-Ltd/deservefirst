'use client';

/**
 * Web · components/LanguageNames.tsx
 * What each language is called, in the reader's own, for any screen in a store.
 *
 * Worked out on the server and handed down. Browsers carry their own lists of
 * names, and Safari's says "English (US)" where the server's says "English
 * (United States)". A screen that asked the browser was drawn twice from two
 * lists, so React rebuilt the whole page on every load.
 * Layer: web.
 */

import { createContext, useContext, type ReactNode } from 'react';

const Names = createContext<Readonly<Record<string, string>>>({});

export function LanguageNames({
  names,
  children,
}: {
  readonly names: Readonly<Record<string, string>>;
  readonly children: ReactNode;
}) {
  return <Names.Provider value={names}>{children}</Names.Provider>;
}

/** The name of a language, or its code when this install does not know it. */
export function useLanguageName(): (locale: string) => string {
  const names = useContext(Names);
  return (locale) => names[locale] ?? locale;
}
