'use client';

/**
 * Web · app/providers.tsx
 * Design-system provider and brand theme. Every screen renders inside this, so
 * re-theming or swapping the underlying component library is a change here and
 * nowhere else (§8.1).
 * Layer: web.
 */

import type { ReactNode } from 'react';
import {
  ColorSchemeProvider,
  EarlyInput,
  PendingProvider,
  StreamedContent,
  TopProgress,
  TranslationProvider,
  cssVarsFor,
  useColorScheme,
} from '@deservefirst/ui';

/**
 * Split from `Providers` because it has to be INSIDE ColorSchemeProvider to
 * read the resolved scheme, and the design system's provider is what applies
 * the theme to the document.
 */
/**
 * Emits the kit's colour tokens for the resolved scheme.
 *
 * There is no vendor provider under this any more. That package supplied an
 * i18n context and wrote a theme class onto <html>; the kit needs neither — it
 * reads `var(--df-*)` from this element, so the scheme changes by swapping the
 * values here and nothing re-renders to find out.
 */
function ThemedRoot({ children }: { children: ReactNode }) {
  const { resolved } = useColorScheme();

  return (
    <div style={cssVarsFor(resolved)}>
      {/* First, so it hears a field before anything else on the page can. */}
      <EarlyInput />
      {/* Above every screen, so one indicator serves the whole app. */}
      <TopProgress />
      <StreamedContent>{children}</StreamedContent>
    </div>
  );
}

export function Providers({
  children,
  locale = 'en',
}: {
  children: ReactNode;
  /**
   * The signed-in person's locale, passed from the server.
   *
   * Context rather than a module singleton: two requests in one process can be
   * for two merchants in two locales, and a singleton would serve whichever
   * rendered last.
   */
  locale?: string;
}) {
  return (
    <ColorSchemeProvider>
      <TranslationProvider locale={locale}>
        <PendingProvider>
          <ThemedRoot>{children}</ThemedRoot>
        </PendingProvider>
      </TranslationProvider>
    </ColorSchemeProvider>
  );
}
