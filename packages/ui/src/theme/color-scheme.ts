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
 * Our names on the left, the design system's on the right. This mapping is the
 * only place the vendor's theme names appear.
 */
const POLARIS_THEME_NAME = {
  light: 'light',
  dark: 'dark-experimental',
} as const satisfies Record<ResolvedColorScheme, string>;

export type PolarisThemeName = (typeof POLARIS_THEME_NAME)[ResolvedColorScheme];

export function polarisThemeFor(scheme: ResolvedColorScheme): PolarisThemeName {
  return POLARIS_THEME_NAME[scheme];
}

/**
 * The class the design system puts on <html> for a theme.
 *
 * Derived from the same map the React provider uses, because the boot script
 * below has to set exactly the class the provider would later set. Two hand-
 * written copies of "p-theme-dark-experimental" is a flash of the wrong colour
 * that only appears in production and only on first load.
 */
export function themeClassName(scheme: ResolvedColorScheme): string {
  return `p-theme-${polarisThemeFor(scheme)}`;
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
  const classes = {
    light: themeClassName('light'),
    dark: themeClassName('dark'),
  };

  return `(function(){try{
var p=localStorage.getItem(${JSON.stringify(COLOR_SCHEME_STORAGE_KEY)});
var d=p==='dark'||((p===null||p==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);
var e=document.documentElement;
e.classList.toggle(${JSON.stringify(classes.dark)},d);
e.classList.toggle(${JSON.stringify(classes.light)},!d);
}catch(_){}})();`;
}
