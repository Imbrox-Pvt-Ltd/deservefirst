'use client';

/**
 * Web · app/providers.tsx
 * Design-system provider and brand theme. Every screen renders inside this, so
 * re-theming or swapping the underlying component library is a change here and
 * nowhere else (§8.1).
 * Layer: web.
 */

import enTranslations from '@deservefirst/ui/locales/en.json';
import type { ReactNode } from 'react';
import {
  AppProvider,
  ColorSchemeProvider,
  PendingProvider,
  TopProgress,
  brandStyle,
  polarisThemeFor,
  useColorScheme,
} from '@deservefirst/ui';

/**
 * Split from `Providers` because it has to be INSIDE ColorSchemeProvider to
 * read the resolved scheme, and the design system's provider is what applies
 * the theme to the document.
 */
function ThemedAppProvider({ children }: { children: ReactNode }) {
  const { resolved } = useColorScheme();

  return (
    <AppProvider i18n={enTranslations} theme={polarisThemeFor(resolved)}>
      <div style={brandStyle()}>
        {/* Above every screen, so one indicator serves the whole app. */}
        <TopProgress />
        {children}
      </div>
    </AppProvider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ColorSchemeProvider>
      <PendingProvider>
        <ThemedAppProvider>{children}</ThemedAppProvider>
      </PendingProvider>
    </ColorSchemeProvider>
  );
}
