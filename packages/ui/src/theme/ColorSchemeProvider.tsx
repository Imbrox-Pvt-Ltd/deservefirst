'use client';

/**
 * UI · theme/ColorSchemeProvider.tsx
 * Holds the light/dark preference and hands the resolved theme to the app.
 *
 * The provider does NOT paint anything. It reports which theme should render
 * and lets the design system's own provider apply it, so there is exactly one
 * thing writing theme classes onto the document.
 *
 * Starts at `system` on every render, including the server's, and only reads
 * the stored preference in an effect. Reading localStorage while rendering
 * makes the server and the first client render disagree, which React treats as
 * a hydration error and resolves by throwing away the markup. The boot script
 * has already put the right colours on screen by then, so this correction is
 * invisible — it changes React's idea of the theme, not the pixels.
 * Layer: ui.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  COLOR_SCHEME_STORAGE_KEY,
  readColorSchemePreference,
  resolveColorScheme,
  type ColorSchemePreference,
  type ResolvedColorScheme,
} from './color-scheme';

interface ColorSchemeContextValue {
  /** What was chosen — including `system`, meaning nothing was. */
  readonly preference: ColorSchemePreference;
  /** What is actually rendering right now. */
  readonly resolved: ResolvedColorScheme;
  readonly setPreference: (next: ColorSchemePreference) => void;
}

const ColorSchemeContext = createContext<ColorSchemeContextValue>({
  preference: 'system',
  resolved: 'light',
  setPreference: () => {},
});

export function useColorScheme(): ColorSchemeContextValue {
  return useContext(ColorSchemeContext);
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function ColorSchemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ColorSchemePreference>('system');
  const [prefersDark, setPrefersDark] = useState(false);

  // Adopt what the boot script already acted on.
  useEffect(() => {
    try {
      setPreferenceState(readColorSchemePreference(localStorage.getItem(COLOR_SCHEME_STORAGE_KEY)));
    } catch {
      // Private windows throw rather than returning null. `system` is right.
    }
  }, []);

  /**
   * Kept live, not sampled once. Somebody on `system` whose machine switches to
   * dark at sunset should follow it without reloading — which is the only
   * reason `system` is worth storing as its own value.
   */
  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    setPrefersDark(media.matches);

    const onChange = (event: MediaQueryListEvent) => setPrefersDark(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const setPreference = useCallback((next: ColorSchemePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, next);
    } catch {
      // Not persisting is a worse session, not a broken one.
    }
  }, []);

  const value = useMemo<ColorSchemeContextValue>(
    () => ({
      preference,
      resolved: resolveColorScheme(preference, prefersDark),
      setPreference,
    }),
    [preference, prefersDark, setPreference],
  );

  return <ColorSchemeContext.Provider value={value}>{children}</ColorSchemeContext.Provider>;
}
