'use client';

/**
 * Web · app/providers.tsx
 * Design-system provider and brand theme. Every screen renders inside this, so
 * re-theming or swapping the underlying component library is a change here and
 * nowhere else (§8.1).
 * Layer: web.
 */

import { useState, type ReactNode } from 'react';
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

import { ScreenArriving } from '../components/ScreenArriving';
import { giveActionsAnId } from '../lib/once-id';
import { hearScreenChanges } from '../lib/screen-change';

// Before any screen can send an action, or leave.
if (typeof window !== 'undefined') {
  giveActionsAnId(window);
  hearScreenChanges(window);
}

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
      <ScreenArriving />
    </div>
  );
}

export function Providers({
  children,
  locale = 'en',
  known = true,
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
  /** False when nobody could say who is reading: an open page keeps its language. */
  known?: boolean;
}) {
  const [kept, setKept] = useState(locale);
  if (known && locale !== kept) setKept(locale);
  return (
    <ColorSchemeProvider>
      <TranslationProvider locale={kept}>
        <PendingProvider>
          <ThemedRoot>{children}</ThemedRoot>
        </PendingProvider>
      </TranslationProvider>
    </ColorSchemeProvider>
  );
}
