'use client';

/**
 * UI · i18n/provider.tsx
 * How a component reaches the translator without importing a locale.
 *
 * Context rather than a module-level singleton, for one reason that matters on
 * a server-rendered admin: two requests in the same process can be for two
 * merchants in two locales, and a singleton would serve whichever rendered
 * last. The provider is set once, high up, from the session's locale.
 *
 * `useTranslate` works with no provider above it and falls back to English.
 * That is deliberate: this admin has hundreds of components that have never
 * heard of translation, and a hook that throws would mean migrating all of them
 * in one batch or none.
 * Layer: ui.
 */

import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { BASE_LOCALE, createTranslator, type Catalogues, type Translator } from './translate';
import { EN } from './en';
import { FR } from './fr';

/** The locales this admin ships. A new one is an entry here and a catalogue. */
export const CATALOGUES: Catalogues = { en: EN, fr: FR };

const TranslationContext = createContext<Translator>(createTranslator(CATALOGUES, BASE_LOCALE));
const LocaleContext = createContext<string>(BASE_LOCALE);

export function TranslationProvider({
  locale,
  catalogues = CATALOGUES,
  children,
}: {
  readonly locale: string;
  /** Injectable so a test — or a future module-supplied catalogue — can add to it. */
  readonly catalogues?: Catalogues;
  readonly children: ReactNode;
}) {
  const translate = useMemo(() => createTranslator(catalogues, locale), [catalogues, locale]);
  return (
    <LocaleContext.Provider value={locale}>
      <TranslationContext.Provider value={translate}>{children}</TranslationContext.Provider>
    </LocaleContext.Provider>
  );
}

export function useTranslate(): Translator {
  return useContext(TranslationContext);
}

/** The reader's own locale, for what `Intl` names: a browser's may be another. */
export function useLocale(): string {
  return useContext(LocaleContext);
}
