/**
 * UI · theme/color-scheme.ts
 * Light and dark mode: the preference, and how it becomes a rendered theme.
 *
 * Three values, not two. "Light" and "dark" are choices a person made; "system"
 * is the absence of one, and it has to stay distinguishable from both or we
 * cannot follow the operating system when it changes at sunset. Storing only
 * the resolved answer would freeze whatever it happened to be the first time.
 *
 * The design system ships the themes — we only choose between them. Its dark
 * theme is named `dark-experimental` by its authors, and that name is theirs to
 * change; it is written once, here, so the rest of the codebase never says it.
 * Layer: ui.
 */

import { cssVarsFor } from '../system/colors';

/** What somebody chose. `system` means "no choice — follow the OS". */
export type ColorSchemePreference = 'system' | 'light' | 'dark';

/** What actually renders, once the OS has been consulted. */
export type ResolvedColorScheme = 'light' | 'dark';

/**
 * Read by the boot script before React exists, so it must stay a plain literal
 * rather than anything derived at runtime.
 */
export const COLOR_SCHEME_STORAGE_KEY = 'df-color-scheme';

export const COLOR_SCHEME_PREFERENCES: readonly ColorSchemePreference[] = [
  'system',
  'light',
  'dark',
];

/**
 * The catalogue key naming each preference (**B71-005**).
 *
 * Here rather than in a frame because BOTH frames drew this menu and both kept
 * their own `APPEARANCE_LABEL` map of English words — two copies of one
 * vocabulary, which is how one of them ends up translated and the other does
 * not. The preference is defined in this file; so is what it is called.
 */
export const COLOR_SCHEME_LABEL_KEYS: Readonly<Record<ColorSchemePreference, string>> = {
  system: 'chrome.appearance.system',
  light: 'chrome.appearance.light',
  dark: 'chrome.appearance.dark',
};

/**
 * The class marking the active scheme on <html>.
 *
 * Informational now rather than load-bearing — the colours come from the custom
 * properties the boot script writes, not from this. Kept because it is a useful
 * hook for a stylesheet or a test that wants to ask which scheme is showing.
 */
export function themeClassName(scheme: ResolvedColorScheme): string {
  return `df-scheme-${scheme}`;
}

export function isColorSchemePreference(value: unknown): value is ColorSchemePreference {
  return (
    value === 'system' || value === 'light' || value === 'dark'
  );
}

/** A stored preference, or `system` for anything we do not recognise. */
export function readColorSchemePreference(stored: string | null): ColorSchemePreference {
  return isColorSchemePreference(stored) ? stored : 'system';
}

export function resolveColorScheme(
  preference: ColorSchemePreference,
  prefersDark: boolean,
): ResolvedColorScheme {
  if (preference === 'system') return prefersDark ? 'dark' : 'light';
  return preference;
}

/**
 * The script that runs before the first paint.
 *
 * It exists because the server cannot know the answer. The preference lives in
 * the browser and the OS setting is only readable there, so a server-rendered
 * page is always light — and a dark-mode user would watch it flash white on
 * every navigation. This runs synchronously in <head>, ahead of any paint.
 *
 * Deliberately tiny and total: wrapped in try/catch because reading
 * localStorage THROWS rather than returning null in a Safari private window,
 * and an exception here would leave the page unstyled rather than merely light.
 */
export function colorSchemeBootScript(): string {
  const vars = {
    light: cssVarsFor('light'),
    dark: cssVarsFor('dark'),
  };

  return `(function(){try{
var p=localStorage.getItem(${JSON.stringify(COLOR_SCHEME_STORAGE_KEY)});
var d=p==='dark'||((p===null||p==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);
var e=document.documentElement;
var v=d?${JSON.stringify(vars.dark)}:${JSON.stringify(vars.light)};
for(var k in v){e.style.setProperty(k,v[k]);}
e.classList.toggle(${JSON.stringify(themeClassName('dark'))},d);
e.classList.toggle(${JSON.stringify(themeClassName('light'))},!d);
}catch(_){}})();`;
}
